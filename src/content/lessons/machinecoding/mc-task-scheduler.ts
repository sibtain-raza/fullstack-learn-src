import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mcTaskScheduler: LessonSource = {
  id: 'mc-task-scheduler',
  title: 'Machine coding: a task scheduler with a worker pool, priorities and dependencies',
  level: 'Advanced',
  summary:
    'A distributed-task-scheduler round reported at Flipkart and in thread-heavy rounds elsewhere. A Java solution with a DelayQueue for timed tasks, a worker pool, priorities, recurring tasks, task dependencies and graceful shutdown, plus the thread-safety questions interviewers ask about each piece.',
  objectives: [
    'Run one-time, delayed and recurring tasks on a fixed worker pool using a DelayQueue',
    'Order due tasks by priority and run tasks that depend on others only after they succeed',
    'Shut the scheduler down gracefully and handle task failures without losing a worker',
    'Explain the concurrency primitives used and what would change in a distributed version',
  ],
  designFirst:
    'Set a 75-minute timer and attempt it first. Build a `Scheduler(workers)` with `schedule(task, delayMillis, priority)`, `scheduleAtFixedRate(task, initialDelay, period)`, `scheduleAfter(task, dependsOnTaskId)` and `shutdown()`. Requirements: tasks run no earlier than their time, never on more than `workers` threads, higher priority first among tasks that are due, a task that throws must not kill a worker, and a dependent task runs only after its prerequisite has succeeded.',
  sections: [
    {
      heading: 'The problem and the right JDK building block',
      paragraphs: [
        'Scheduling problems come in a few flavours, and the first minutes are about recognising which primitives the JDK already gives you. You need three capabilities. **Wait until a time**: a structure that holds tasks and releases each only when it is due. **Run on a bounded set of threads**: a fixed pool of workers that take due tasks. **Order by priority** among due tasks. The JDK\'s **`DelayQueue<E extends Delayed>`** supplies the first: `take()` blocks until the head element\'s delay has expired, and the elements are ordered by their delay. A fixed set of worker threads each looping on `take()` supplies the second, because only due tasks come out and at most `workers` run at once.',
        'Priority is where candidates get stuck, because `DelayQueue` orders by delay only. The cleanest approach is a **two-stage design**: the `DelayQueue` releases a task when its time arrives and moves it into a **`PriorityBlockingQueue`** ordered by priority (and submission order as a tie-break), and workers take from the priority queue. A single thread, the **dispatcher**, moves due tasks from the delay queue to the priority queue. Alternatively, define the `Delayed.compareTo` as "due time first, then priority", which is simpler but only orders correctly among tasks with the same due time; the two-stage design is correct when many tasks are due at once and the workers are all busy. Say this trade-off in the review.',
        'It is also fair to mention the standard library answer, `ScheduledThreadPoolExecutor`, which already handles delays and fixed-rate scheduling. In a machine-coding round the interviewer usually forbids it or expects you to build the mechanism (that is the point of the question), but knowing it exists, and why you are not using it, is a good sign. Real systems use it, or Quartz, for in-process timing, and a database-backed scheduler (as in the job scheduler design) once jobs must survive restarts or run across machines.',
      ],
    },
    {
      heading: 'The solution',
      paragraphs: [
        'A `ScheduledTask` implements `Delayed` with a `runAtNanos` timestamp using `System.nanoTime()` (monotonic, immune to wall-clock changes), a priority, an id, a `Runnable`, and an optional period for recurring tasks. `getDelay` returns the remaining time and `compareTo` orders by `runAtNanos`. The dispatcher thread takes from the `DelayQueue` and puts the task into the priority queue; each worker takes from the priority queue and runs it inside a `try/catch` so a failure is logged and the worker survives.',
        '**Recurring tasks** re-enqueue themselves: after running, a fixed-rate task computes `nextRun = previousScheduledTime + period` (using the scheduled time, not the finish time, so that the rate does not drift) and goes back into the delay queue unless the scheduler is shut down. **Dependencies** use a small registry: a task with prerequisites is not placed in the queue at all. It is held in a `waiting` map, and when a prerequisite **succeeds**, the scheduler decrements the count of unmet dependencies of each dependent, and enqueues those that reach zero. If a prerequisite **fails**, dependents are cancelled (and in a richer version, a policy decides). **Shutdown** stops accepting tasks, sets a flag, and sends a poison pill so that the dispatcher and workers drain and exit; `awaitTermination` joins them.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Scheduler.java',
          code: `import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

class ScheduledTask implements Delayed {
  final long id; final int priority; final Runnable work; final long periodNanos;   // 0 = one-time
  private final long runAtNanos; final long seq;                                    // seq breaks priority ties: FIFO
  private static final AtomicLong SEQ = new AtomicLong();

  ScheduledTask(long id, Runnable work, long runAtNanos, int priority, long periodNanos) {
    this.id = id; this.work = work; this.runAtNanos = runAtNanos; this.priority = priority; this.periodNanos = periodNanos;
    this.seq = SEQ.incrementAndGet();
  }
  long runAtNanos() { return runAtNanos; }
  @Override public long getDelay(TimeUnit unit) { return unit.convert(runAtNanos - System.nanoTime(), TimeUnit.NANOSECONDS); }
  @Override public int compareTo(Delayed o) { return Long.compare(runAtNanos, ((ScheduledTask) o).runAtNanos); }
  ScheduledTask nextRun() { return new ScheduledTask(id, work, runAtNanos + periodNanos, priority, periodNanos); }   // from the SCHEDULED time: no drift
}

class Scheduler {
  private static final ScheduledTask STOP = new ScheduledTask(-1, () -> {}, 0, Integer.MIN_VALUE, 0);
  private final DelayQueue<ScheduledTask> timed = new DelayQueue<>();                       // releases a task when its time arrives
  private final PriorityBlockingQueue<ScheduledTask> ready = new PriorityBlockingQueue<>(11,
      Comparator.<ScheduledTask>comparingInt(t -> -t.priority).thenComparingLong(t -> t.seq));   // highest priority first, then FIFO
  private final List<Thread> threads = new ArrayList<>();
  private final AtomicLong ids = new AtomicLong();
  private volatile boolean running = true;

  // dependency tracking
  private final Map<Long, ScheduledTask> waiting = new ConcurrentHashMap<>();               // task id -> task waiting for prerequisites
  private final Map<Long, AtomicInteger> unmet = new ConcurrentHashMap<>();                  // task id -> number of unfinished prerequisites
  private final Map<Long, List<Long>> dependents = new ConcurrentHashMap<>();                // prerequisite id -> dependents
  private final Set<Long> succeeded = ConcurrentHashMap.newKeySet();

  Scheduler(int workers) {
    Thread dispatcher = new Thread(this::dispatch, "dispatcher");
    threads.add(dispatcher); dispatcher.start();
    for (int i = 0; i < workers; i++) { Thread w = new Thread(this::work, "worker-" + i); threads.add(w); w.start(); }
  }

  long schedule(Runnable task, long delayMillis, int priority) {
    ensureRunning();
    long id = ids.incrementAndGet();
    timed.add(new ScheduledTask(id, task, System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(delayMillis), priority, 0));
    return id;
  }

  long scheduleAtFixedRate(Runnable task, long initialDelayMillis, long periodMillis, int priority) {
    ensureRunning();
    long id = ids.incrementAndGet();
    timed.add(new ScheduledTask(id, task, System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(initialDelayMillis), priority, TimeUnit.MILLISECONDS.toNanos(periodMillis)));
    return id;
  }

  /** Runs only after every prerequisite has succeeded. Registration happens under a lock to avoid missing a prerequisite that finishes meanwhile. */
  synchronized long scheduleAfter(Runnable task, int priority, long... prerequisites) {
    ensureRunning();
    long id = ids.incrementAndGet();
    ScheduledTask t = new ScheduledTask(id, task, System.nanoTime(), priority, 0);
    int pending = 0;
    for (long p : prerequisites) {
      if (succeeded.contains(p)) continue;                                                    // already done
      dependents.computeIfAbsent(p, k -> new ArrayList<>()).add(id);
      pending++;
    }
    if (pending == 0) timed.add(t);
    else { waiting.put(id, t); unmet.put(id, new AtomicInteger(pending)); }
    return id;
  }

  private void dispatch() {                                                                  // moves due tasks to the priority queue
    try {
      while (true) {
        ScheduledTask t = timed.take();                                                      // blocks until the head is due
        if (t == STOP) { ready.add(STOP); return; }
        ready.add(t);
      }
    } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
  }

  private void work() {
    try {
      while (true) {
        ScheduledTask t = ready.take();
        if (t == STOP) { ready.add(STOP); return; }                                          // pass the pill on to the next worker
        boolean ok = true;
        try { t.work.run(); } catch (Throwable e) { ok = false; System.err.println("Task " + t.id + " failed: " + e); }   // a failure never kills the worker
        if (t.periodNanos > 0 && running) timed.add(t.nextRun());                            // recurring: schedule the next occurrence
        else if (t.periodNanos == 0) onFinished(t.id, ok);
      }
    } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
  }

  private synchronized void onFinished(long id, boolean ok) {
    if (ok) succeeded.add(id);
    for (long dep : dependents.getOrDefault(id, List.of())) {
      if (!ok) { waiting.remove(dep); unmet.remove(dep); onFinished(dep, false); continue; }   // prerequisite failed: dependents are cancelled
      if (unmet.get(dep).decrementAndGet() == 0) { timed.add(waiting.remove(dep)); unmet.remove(dep); }
    }
  }

  void shutdown() throws InterruptedException {
    running = false;
    timed.add(STOP);                                                                         // graceful: the pill is due immediately
    for (Thread t : threads) t.join();
  }

  private void ensureRunning() { if (!running) throw new IllegalStateException("Scheduler is shut down"); }
}`,
        },
        {
          lang: 'java',
          file: 'Demo.java',
          code: `import java.util.*;

/** Try it: javac Scheduler.java Demo.java && java Demo */
public class Demo {
  public static void main(String[] args) throws Exception {
    Scheduler scheduler = new Scheduler(1);                              // one worker thread

    long build = scheduler.scheduleAfter(() -> System.out.println("build"), 1);
    long test = scheduler.scheduleAfter(() -> System.out.println("test"), 1, build);          // waits for build
    scheduler.scheduleAfter(() -> System.out.println("deploy"), 1, test);                    // waits for test
    Thread.sleep(300);                                                   // give the chain time to finish

    long flaky = scheduler.scheduleAfter(() -> { throw new RuntimeException("boom"); }, 1);
    scheduler.scheduleAfter(() -> System.out.println("this never runs"), 1, flaky);          // its prerequisite fails
    Thread.sleep(300);

    scheduler.shutdown();
    System.out.println("done");
  }
}`,
        },
      ],
      walkthrough: {
        title: 'A delayed task, a higher-priority task and a dependent task on two workers',
        steps: [
          '`schedule(A, 200 ms, priority 1)` and `schedule(B, 200 ms, priority 5)` are added to the delay queue with the same due time. The dispatcher thread is blocked in `timed.take()`, waiting for the head to expire. Both workers are blocked on `ready.take()`.',
          'At 200 ms the head expires and `take()` returns A, which the dispatcher moves to the priority queue, then returns B straight away. The workers are waiting, so a worker picks up A and another worker picks up B almost simultaneously. If both workers had been **busy**, both tasks would sit in the priority queue and the higher priority B would be taken first, which is why priority lives in the second stage.',
          '`scheduleAfter(C, priority 1, prerequisite A)`: A has not finished, so C is placed in `waiting` with `unmet = 1` and registered as a dependent of A. C is **not** in any queue, so no worker can run it early.',
          'A finishes successfully. `onFinished(A, true)` adds A to `succeeded`, finds C as a dependent, decrements its counter to 0, and moves C into the delay queue with a due time of now. It flows through the dispatcher to a worker.',
          'Suppose D depended on a task E that throws. The worker catches the throwable, logs it, and calls `onFinished(E, false)`. D is removed from `waiting`, treated as failed itself (so tasks that depend on D are cancelled in turn), and never runs. The worker thread continues with the next task.',
          'A fixed-rate task `R` with period 1 s runs at t = 1.0 s, takes 300 ms, and is re-enqueued for `1.0 s + 1 s = 2.0 s` (previous *scheduled* time plus the period), not for 2.3 s. The rate does not drift. `shutdown()` sets `running = false`, adds `STOP`, and the dispatcher and workers drain and exit, so `join()` returns.',
        ],
      },
    },
    {
      heading: 'Concurrency questions and extensions',
      paragraphs: [
        '**Why these primitives?** `DelayQueue` is a thread-safe priority queue whose `take()` waits for the head to expire, which gives you timers without a polling loop or `Thread.sleep` accuracy problems. `PriorityBlockingQueue` is a thread-safe heap with blocking `take()`. Worker threads blocked on `take()` use no CPU. `AtomicInteger` and `ConcurrentHashMap` protect the dependency counters, and `synchronized` on `scheduleAfter` and `onFinished` makes registration and completion mutually exclusive, which closes the race where a prerequisite finishes between "check succeeded" and "register as dependent". Being able to name that race is what the interviewer is looking for.',
        '**Extensions.** **Cancel a task**: keep a map from id to task and a `cancelled` flag checked before running (removing from a `DelayQueue` is O(n) with `remove`). **Retries**: on failure, re-enqueue with `attempt + 1` and exponential backoff, up to a limit, with a dead-letter list (as in the pub-sub lesson). **Per-task timeout**: run the work in a `Future` and cancel it after the limit, understanding that Java cannot forcibly stop a thread, so tasks must be interruptible. **Rate limits per task type**: a semaphore per type. **Cron expressions**: compute the next fire time with a cron library instead of a fixed period. **Persistence**: store tasks and offsets in a database, as the job scheduler design describes.',
        '**The distributed version.** If asked "how would this run on many machines?", the answer follows the job scheduler design: the task table with a `next_run_at` index replaces the `DelayQueue`; nodes **claim** due tasks with `FOR UPDATE SKIP LOCKED` or lease ownership; execution is at-least-once, so tasks are idempotent; dependencies become edges in a table with a counter of unmet prerequisites, decremented atomically; and exactly-once effects come from idempotency keys. Saying that the in-memory design is the single-process form of the same state machine shows that you understand both levels.',
        'Test it with a fake or short real delays: tasks run no earlier than their delay (record `System.nanoTime()` when they run), with 2 workers no more than 2 tasks run at once (an `AtomicInteger` high-water mark), priority order holds when workers are saturated (block both workers with long tasks, then submit tasks of different priorities and check the order), a throwing task does not stop later tasks, and shutdown returns promptly with no thread left alive.',
      ],
    },
  ],
  takeaways: [
    'Use DelayQueue to release tasks when due, a fixed set of workers to bound concurrency, and a PriorityBlockingQueue stage so priority works when workers are busy.',
    'Use System.nanoTime for scheduling, and compute a fixed-rate task\'s next run from its scheduled time so that the rate does not drift.',
    'Catch Throwable around the task so that a failure cannot kill a worker; log it and continue.',
    'Dependencies: hold the task out of the queues, count unmet prerequisites, enqueue at zero, and cancel dependents when a prerequisite fails.',
    'Register dependencies and report completion under one lock to avoid missing a prerequisite that finishes in between.',
    'Shut down with a poison pill that passes from the dispatcher to the workers; the distributed form is a database task table with claiming and idempotency.',
  ],
  recall: [
    {
      prompt: 'Why does the design use both a DelayQueue and a PriorityBlockingQueue?',
      answer: 'DelayQueue releases tasks when they are due but orders only by time. Once tasks are due and workers are busy, the PriorityBlockingQueue orders them by priority, then arrival.',
    },
    {
      prompt: 'Why use System.nanoTime rather than currentTimeMillis for scheduling?',
      answer: 'nanoTime is monotonic, so a wall-clock change (NTP adjustment, daylight saving) cannot make tasks fire early or late.',
    },
    {
      prompt: 'How do you prevent a fixed-rate task from drifting?',
      answer: 'Compute the next run from the previous scheduled time plus the period, not from when the task finished.',
    },
    {
      prompt: 'What race exists when registering a dependency, and how is it avoided?',
      answer: 'The prerequisite might finish between checking whether it succeeded and registering the dependent, so the dependent would wait forever. Registration and completion handling are synchronized, and an already-succeeded prerequisite is skipped.',
    },
    {
      prompt: 'How would you make the scheduler distributed?',
      answer: 'Store tasks in a database with a next_run_at index, claim due tasks with SKIP LOCKED or leases, run at-least-once with idempotent handlers, and track dependency counters in the database.',
    },
  ],
  exercises: [
    {
      title: 'Add cancellation, retries and a timeout',
      prompt:
        'Extend the scheduler: (1) `cancel(taskId)` that prevents a task from running if it has not started (and stops a recurring task); (2) retries: a failing task is retried up to 3 times with exponential backoff (100 ms, 200 ms, 400 ms) and then recorded in a dead-letter list; (3) a per-task timeout of 2 seconds using a future, and an explanation of why the timeout may not stop the work. Name the data structures and the race in (1).',
      hints: [
        'Keep a set of cancelled ids that the worker checks right before running.',
        'The race in (1): the task may start between the check and the cancel, so cancel is best-effort for a running task.',
        'A retry is a new ScheduledTask with attempt + 1 and a later run time.',
        'Future.cancel(true) interrupts the thread, and the task must respond to interruption to stop.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Extensions.java',
          code: `// (1) Cancellation: a concurrent set that the worker consults just before running
private final Set<Long> cancelled = ConcurrentHashMap.newKeySet();
void cancel(long taskId) { cancelled.add(taskId); }              // best effort: a task that has already started runs to completion

// in work(), right after take():
//   if (cancelled.contains(t.id)) { continue; }                 // dropped; a recurring task is never re-enqueued

// (2) Retries with exponential backoff and a dead-letter list
private final List<Long> deadLetters = new CopyOnWriteArrayList<>();
// ScheduledTask gets an 'attempt' field (starts at 1). In work(), when ok == false:
//   if (t.attempt < 3) {
//     long backoffMs = 100L << (t.attempt - 1);                  // 100, 200, 400
//     timed.add(t.retry(System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(backoffMs)));   // same id, attempt + 1, later due time
//   } else {
//     deadLetters.add(t.id);                                     // out of attempts
//     onFinished(t.id, false);                                   // cancels dependents
//   }
// onFinished(t.id, true) is only called after a success, so dependents wait through the retries.

// (3) Timeout: run the work in a Future and cancel it after 2 s
private final ExecutorService runner = Executors.newCachedThreadPool();
boolean runWithTimeout(ScheduledTask t) {
  Future<?> f = runner.submit(t.work);
  try { f.get(2, TimeUnit.SECONDS); return true; }
  catch (TimeoutException e) { f.cancel(true); return false; }   // interrupts the thread, but only an interruptible task actually stops
  catch (ExecutionException | InterruptedException e) { return false; }
}
// Java cannot forcibly stop a thread. A task that ignores interruption keeps running and holding resources,
// so tasks must check Thread.interrupted() or use blocking calls that throw InterruptedException.`,
        },
      ],
      explanation:
        'Cancellation is a set checked before the task runs, so it is best-effort once a task has started. Retries re-enqueue the same task id with a later run time and only then report failure to dependents. A timeout cancels the future, but cooperative stopping depends on the task responding to interruption.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A working scheduler with a delay queue, worker pool, priorities, recurring tasks and dependencies, verified by timing and concurrency tests, including a priority test with saturated workers.',
    minutes: 100,
    steps: [
      'Attempt the scheduler in 75 minutes without looking at the solution, using `ScheduledThreadPoolExecutor` only as a reference for expected behaviour afterwards. Write the timing tests first.',
      'Compare with the solution. Make sure the priority test passes when both workers are blocked on long tasks while five tasks of different priorities become due.',
      'Add a high-water-mark test proving that at most `workers` tasks ever run concurrently across 1,000 tasks, and a test that a throwing task does not stop later ones.',
      'Implement dependencies with the counter approach and test a diamond (A, then B and C, then D) and a failing prerequisite.',
      'Add cancellation, retries with backoff and the dead-letter list. Then write a short note on the changes for a database-backed distributed version.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Among tasks that are all due, higher-priority tasks must run first even when every worker is busy. Which design achieves this?',
      [
        'A delay queue feeding a priority queue that the workers take from',
        'A delay queue only, with the priority used as the first sort key',
        'One thread per task, so that every task starts as soon as it is due',
        'A list that the workers scan for the highest priority every second',
      ],
      0,
      'A delay queue orders by due time only. The second stage orders the due tasks by priority, which matters exactly when workers are saturated.',
    ),
    q(
      'Spot the bug',
      'After one task throws an exception, the scheduler stops running tasks on that worker. What is the defect?',
      [
        'The worker loop does not catch the exception thrown by the task',
        'The task queue should be an ArrayList instead of a BlockingQueue',
        'The worker count should be larger than the number of queued tasks',
        'The dispatcher thread should run the tasks instead of the workers',
      ],
      0,
      'An uncaught exception ends the worker thread. Catching Throwable around the task, logging it and continuing keeps the pool alive.',
      `while (true) {\n  ScheduledTask t = ready.take();\n  t.work.run();      // throws: the thread dies\n}`,
    ),
    q(
      undefined,
      'A fixed-rate task with period 1 s runs at 1.0 s and takes 300 ms. When should the next run be scheduled?',
      [
        'At 2.0 s: the previous scheduled time plus the period',
        'At 2.3 s: the time at which the previous run finished plus the period',
        'At 1.3 s: as soon as the previous run has finished running',
        'At 3.0 s: two periods after the previous scheduled time',
      ],
      0,
      'Fixed-rate scheduling computes from the scheduled time so that the rate does not drift. Using the finish time would be fixed-delay scheduling.',
    ),
    q(
      'Predict the output',
      'Task C depends on A. A fails with an exception. What happens to C?',
      [
        'C is cancelled, and so are tasks that depend on C',
        'C runs anyway, because it was already scheduled before A failed',
        'C runs after a delay, once A has been retried by the worker',
        'C stays in the waiting map forever without being cancelled',
      ],
      0,
      'A dependent runs only after its prerequisites succeed. A failed prerequisite cancels dependents, and the cancellation propagates to their own dependents.',
      `long a = scheduler.schedule(taskThatThrows, 0, 1);\nscheduler.scheduleAfter(taskC, 1, a);   // C depends on A`,
    ),
    q(
      undefined,
      'Why is scheduleAfter synchronized together with the completion handler?',
      [
        'A prerequisite could finish between the check and the registration, leaving the dependent waiting forever',
        'Synchronized methods make the delay queue sort every task by its priority value, so that high priority tasks always run first',
        'It prevents the workers from taking more than one task at the same time',
        'Java requires every method that touches a HashMap to be synchronized',
      ],
      0,
      'Without mutual exclusion, "check whether the prerequisite has succeeded" and "register as a dependent" can be interleaved with the prerequisite finishing, so nobody ever enqueues the dependent.',
    ),
    q(
      undefined,
      'You cancel a future with cancel(true) after a timeout, but the task keeps running. Why?',
      [
        'Java cannot forcibly stop a thread; the task must respond to interruption',
        'The future was created by the dispatcher thread and not by a worker',
        'Cancel only works for tasks that were scheduled with a priority above zero',
        'Cancelling a future removes the task from the queue but never runs it',
      ],
      0,
      'cancel(true) only interrupts the thread. A task that ignores the interrupt flag and does not call interruptible operations carries on, which is why tasks need to be written cooperatively.',
    ),
  ],
};
