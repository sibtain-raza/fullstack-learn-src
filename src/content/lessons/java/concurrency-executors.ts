import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const concurrencyExecutors: LessonSource = {
  id: 'concurrency-executors',
  title: 'Thread pools, futures and timeouts',
  level: 'Advanced',
  summary:
    'How to run work in parallel on purpose: executors and why they must be bounded, `CompletableFuture` for combining slow calls, timeouts and fallbacks so one slow dependency cannot take the service down, and what virtual threads change in Java 21.',
  objectives: [
    'Create a bounded thread pool and explain what happens when it is full',
    'Run independent calls in parallel with `CompletableFuture` and combine their results',
    'Apply timeouts and fallbacks, and shut a pool down cleanly',
  ],
  sections: [
    {
      heading: 'Threads are expensive, so pool them',
      paragraphs: [
        'The previous lesson was about protecting shared data from threads you did not ask for. This one is about using threads deliberately, to do several slow things at once.',
        'A Java **platform thread** is an operating-system thread. Each one reserves around a megabyte of memory for its stack, and creating one takes real time. A server that started a new thread for every task would be fine at ten tasks a second and would die at ten thousand, having exhausted memory. So you never write `new Thread(...).start()` in application code. You hand tasks to an **executor**, which owns a fixed set of reusable threads (a **pool**) and a queue of tasks waiting for one.',
        'An `ExecutorService` has three settings that matter: how many threads it may run, how many tasks may wait in its queue, and what it does when both are full. The convenient factory methods hide dangerous defaults. `Executors.newFixedThreadPool(n)` has a fixed number of threads and an **unbounded** queue: if tasks arrive faster than they finish, the queue grows until the heap is full. `Executors.newCachedThreadPool()` has no queue and an unbounded number of threads. Both fail in the same way under overload: slowly, and then completely.',
        'The safe pattern is to build the pool yourself with a bounded queue and decide what "full" means. Rejecting work when you are saturated is called **backpressure**, and it is a feature. A service that says "busy, try again" to some requests keeps serving the rest. A service that accepts everything serves nobody.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Pools.java',
          code: `ExecutorService pool = new ThreadPoolExecutor(
        8, 8,                                   // exactly 8 threads
        0L, TimeUnit.MILLISECONDS,
        new ArrayBlockingQueue<>(100),          // at most 100 tasks waiting
        new ThreadPoolExecutor.AbortPolicy());  // beyond that: RejectedExecutionException

try {
    pool.execute(task);
} catch (RejectedExecutionException full) {
    // saturated: answer 503 or 429 now instead of queueing without limit
}`,
        },
      ],
    },
    {
      heading: 'Futures: a result that is not ready yet',
      paragraphs: [
        'Submitting a task that returns a value gives you a **`Future`**: a handle to a result that will exist later. It is Java\'s equivalent of a promise, with one important difference. A plain `Future` can only be waited on: `future.get()` blocks the calling thread until the result arrives. That is acceptable when you really do need the value before continuing, but always use the overload with a timeout, `future.get(2, TimeUnit.SECONDS)`. A `get()` with no timeout on a task that never finishes holds your thread for ever.',
        '**`CompletableFuture`** is the version you will actually use, and it will feel familiar from promises. `supplyAsync(supplier, executor)` starts work on a pool and returns immediately. `thenApply` transforms the result (like `.then` returning a value). `thenCompose` chains another asynchronous call (like `.then` returning a promise). `thenCombine` joins two futures when both are done. `exceptionally` supplies a fallback when something failed (like `.catch`). `CompletableFuture.allOf(...)` waits for many.',
        'Always pass your own executor as the second argument to `supplyAsync`. Without it the work runs on the JVM-wide **common pool**, which is sized for CPU work and shared with every parallel stream. A few blocking HTTP calls on it can stall unrelated code elsewhere in the application.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Dashboard.java',
          code: `CompletableFuture<Profile> profile =
        CompletableFuture.supplyAsync(() -> profiles.load(userId), pool);
CompletableFuture<List<Order>> orders =
        CompletableFuture.supplyAsync(() -> orderClient.recent(userId), pool);
CompletableFuture<List<String>> tips =
        CompletableFuture.supplyAsync(() -> recommender.tipsFor(userId), pool)
                .completeOnTimeout(List.of(), 500, TimeUnit.MILLISECONDS)   // too slow: empty list
                .exceptionally(error -> List.of());                         // failed: empty list

CompletableFuture.allOf(profile, orders, tips).get(2, TimeUnit.SECONDS);   // wait, with a limit
Dashboard dashboard = new Dashboard(profile.join(), orders.join(), tips.join());`,
        },
      ],
      walkthrough: {
        title: 'Three calls of 300 ms each: sequential versus parallel',
        steps: [
          '**Sequential.** The request thread calls `profiles.load` and waits 300 ms. Then `orderClient.recent`, another 300 ms. Then `recommender.tipsFor`, another 300 ms. The user waits 900 ms, and the request thread was blocked the whole time.',
          '**Parallel.** At 0 ms the request thread calls `supplyAsync` three times. Each call puts a task on the pool and returns a future at once. Three pool threads start the three calls.',
          'The request thread now calls `get(2, SECONDS)` on the `allOf` future and waits.',
          'At about 300 ms all three calls finish on their own threads and each future completes, which completes the `allOf` future too.',
          'The request thread wakes, reads the three results with `join()` (they are ready, so it does not block) and builds the `Dashboard`. The user waited about 300 ms, the time of the slowest call, not the sum.',
          'If the recommender had hung, `completeOnTimeout` would have completed its future with an empty list at 500 ms, and the dashboard would have been returned without tips at about 500 ms.',
        ],
      },
    },
    {
      heading: 'Every wait needs a timeout, and a plan',
      paragraphs: [
        'The most common way a healthy service is taken down is by a dependency that becomes slow rather than failing. If the recommender starts taking 30 seconds to answer, every request that calls it holds a thread for 30 seconds. Within moments all 200 request threads are waiting on recommendations, and the service stops answering anything, including endpoints that have nothing to do with recommendations. The dependency did not crash you. Your unlimited patience did.',
        'So every wait on something outside your process gets a **timeout**, chosen from what the caller can tolerate, not from what the dependency usually takes. `orTimeout(d, unit)` fails the future with a `TimeoutException` after the limit. `completeOnTimeout(value, d, unit)` completes it with a default instead. Both exist since Java 9.',
        'Then decide what a failure of each call means. Some data is **essential**: without the profile there is no page, so that failure should propagate as an error. Some is **optional**: the page is fine without recommendations, so that failure should be replaced by an empty result, and logged. Making this decision per dependency is most of what "resilience" means in practice, and you will meet it again as a circuit breaker in the system design track.',
      ],
      callout: {
        tone: 'warn',
        title: 'A timed-out task is still running',
        body: 'When a future times out, the caller stops waiting, but the task keeps occupying its pool thread until the underlying call returns. A timeout on the future must be paired with a timeout on the call itself (the HTTP client\'s connect and read timeouts, the JDBC query timeout), or a hung dependency will still fill your pool.',
      },
    },
    {
      heading: 'How many threads?',
      paragraphs: [
        'Pool size depends on what the tasks do. **CPU-bound** work (compression, image resizing, heavy calculation) keeps a core busy the whole time, so more threads than cores only adds switching overhead: size the pool at about the number of cores. **I/O-bound** work (waiting for a database or an HTTP response) spends most of its time blocked, using no CPU, so many more threads than cores can be productive.',
        'For I/O, though, the real limit is usually not the thread count. It is the thing the threads are waiting for. A pool of 200 threads all calling a database through a connection pool of 10 has 190 threads waiting for a connection. Size the pool to the resource behind it, and keep separate pools for separate dependencies, so that one slow dependency can only exhaust its own pool. This isolation is called a **bulkhead**, after the walls that stop one flooded compartment sinking a ship.',
      ],
    },
    {
      heading: 'Shutting down, and virtual threads',
      paragraphs: [
        'Pool threads keep the JVM alive, and tasks in the queue represent work someone asked for. On shutdown, stop accepting new tasks with `shutdown()`, give running and queued tasks a bounded time to finish with `awaitTermination`, and only then force the rest with `shutdownNow()`, which interrupts the workers. Spring does this for the pools it manages; a pool you create yourself is yours to close.',
        'Java 21 added **virtual threads**, and you will see them in current material. A virtual thread is scheduled by the JVM, not the operating system, and costs a few hundred bytes instead of a megabyte. When it blocks on I/O, the JVM parks it and uses the underlying platform thread for something else. That makes it practical to give every task its own thread (`Executors.newVirtualThreadPerTaskExecutor()`) and to write plain blocking code that scales like asynchronous code.',
        'This path\'s labs run on Java 17, which does not have them, and the ideas in this lesson carry over unchanged. Virtual threads make *threads* cheap. They do not make database connections, downstream services or CPU cores any more plentiful. You still need timeouts, you still need to limit how many calls reach each dependency (with a semaphore instead of a pool size), and shared state still needs protecting exactly as in the previous lesson.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Shutdown.java',
          code: `pool.shutdown();                                   // no new tasks; queued ones still run
try {
    if (!pool.awaitTermination(10, TimeUnit.SECONDS)) {
        pool.shutdownNow();                        // interrupt whatever is still running
    }
} catch (InterruptedException e) {
    pool.shutdownNow();
    Thread.currentThread().interrupt();            // keep the interrupt flag set for our caller
}`,
        },
      ],
    },
  ],
  takeaways: [
    'Never create threads by hand: use an executor with a bounded queue and a rejection policy.',
    '`newFixedThreadPool` has an unbounded queue; under overload it grows until memory runs out.',
    'Run independent slow calls with `CompletableFuture.supplyAsync(task, yourPool)` and combine them.',
    'Every wait on an external call needs a timeout; decide per dependency whether failure is fatal or has a fallback.',
    'Size pools by the resource behind them, and isolate dependencies in separate pools.',
    'Virtual threads (Java 21) make blocking cheap, not the resources you block on.',
  ],
  exercises: [
    {
      title: 'What happens at 3 a.m.?',
      prompt:
        'A service handles each request by calling `emails.submit(() -> mailer.send(receipt))` and returning immediately. `emails` is `Executors.newFixedThreadPool(4)`. One night the mail provider slows down: each `send` now takes 60 seconds instead of 100 ms. Requests keep arriving at 50 per second. Describe what happens over the next hour, name the two design flaws, and propose a fix for each.',
      hints: [
        'How many sends can complete per minute with four threads at 60 seconds each?',
        'Where do the other tasks go, and what limits how many can be there?',
        'What should happen to a single `send` that takes far longer than normal?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Four threads finish 4 sends per minute. 3,000 tasks arrive per minute.
The other 2,996 go into the pool's queue, which is unbounded.
After an hour about 180,000 tasks (each holding a receipt) sit in memory.
The heap fills, garbage collection takes over the CPU, and the whole
service fails with OutOfMemoryError: including endpoints unrelated to email.

Flaw 1: unbounded queue. Use a ThreadPoolExecutor with a bounded queue and
        handle rejection (for example: store the receipt in a table and
        let a background job send it later).
Flaw 2: no timeout on the send. Configure connect and read timeouts on the
        mail client (a few seconds), so a slow provider frees the thread.`,
        },
      ],
      explanation:
        'A slow dependency plus an unbounded queue converts a partial outage (late emails) into a total one. Bounding the queue and timing out the call keep the damage contained.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A dashboard loads three slow sources in parallel with a timeout and a fallback, and a bounded worker rejects overload and shuts down cleanly.',
    minutes: 45,
    steps: [
      'Run `./lab concurrency-executors`. Start with `Dashboard.load`: the three clients each take 300 ms in the tests, and the whole call must finish in well under their sum.',
      'Use `CompletableFuture.supplyAsync(..., executor)` with the executor passed to the constructor. Do not use the common pool.',
      'Tips are optional: if they fail, or take longer than the given timeout, the dashboard has an empty tips list. The profile is essential: its failure becomes a `DashboardException` with the cause attached.',
      'Then `BoundedWorker`: build a `ThreadPoolExecutor` with the given number of threads and queue capacity. `trySubmit` returns false when the pool is saturated instead of throwing.',
      'Implement `shutdown`: stop accepting work, wait up to the timeout for tasks to finish, then interrupt the rest. It returns whether everything finished in time.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'This service is fine in testing. In production it runs out of memory whenever the report generator slows down. Why?',
      [
        'Four threads are too few to start',
        'The task queue has no upper limit',
        'A lambda cannot capture `request`',
        '`submit` blocks the calling thread',
      ],
      1,
      '`newFixedThreadPool` uses an unbounded queue. When tasks arrive faster than four threads can finish them, the queue grows without limit until the heap is exhausted.',
      `private final ExecutorService reports = Executors.newFixedThreadPool(4);

void handle(Request request) {
    reports.submit(() -> generator.build(request));
}`,
    ),
    q(
      'Predict the output',
      'Each client call takes about 400 ms and the pool has 8 threads. Roughly how long does `load` take?',
      ['About 400 ms', 'About 800 ms', 'About 1200 ms', 'About 0 ms'],
      0,
      'The three calls start at once on separate pool threads, so the total is the slowest one, about 400 ms, not the sum of 1200 ms.',
      `var a = CompletableFuture.supplyAsync(() -> profiles.load(id), pool);
var b = CompletableFuture.supplyAsync(() -> orders.recent(id), pool);
var c = CompletableFuture.supplyAsync(() -> tips.forUser(id), pool);
CompletableFuture.allOf(a, b, c).get(2, TimeUnit.SECONDS);`,
    ),
    q(
      'Which is better',
      'A page shows a profile (essential) and recommendations (nice to have). The recommendation service starts timing out. What should the endpoint do?',
      [
        'Wait however long the call takes',
        'Fail the whole request with a 500 status',
        'Retry recommendations in a loop',
        'Return the page without recommendations',
      ],
      3,
      'Optional data gets a timeout and a fallback, so its failure degrades the page instead of breaking it. Waiting or retrying holds threads and spreads the outage.',
    ),
    q(
      undefined,
      'Why pass your own executor to `CompletableFuture.supplyAsync` for blocking calls?',
      [
        'The default pool cannot return values',
        'The default pool is shared JVM-wide',
        'Custom pools make calls non-blocking',
        'The default pool has unlimited threads',
      ],
      1,
      'Without an executor the task runs on the common pool, which is small and shared with parallel streams and other code. Blocking it stalls unrelated work.',
    ),
    q(
      undefined,
      'What do virtual threads (Java 21) not change?',
      [
        'The memory cost of each thread',
        'The cost of blocking on I/O',
        'The limits of downstream resources',
        'How many threads can exist at once',
      ],
      2,
      'Virtual threads are cheap to create and to block, so you can have very many. Database connections, other services and CPU cores remain finite, so timeouts and concurrency limits are still needed.',
    ),
  ],
  recall: [
    {
      prompt: 'Why is `Executors.newFixedThreadPool(n)` dangerous under overload, and what do you use instead?',
      answer:
        'It has a fixed number of threads but an unbounded task queue, so when tasks arrive faster than they finish the queue grows until the heap is full. Build a `ThreadPoolExecutor` with a bounded queue (for example `ArrayBlockingQueue`) and handle rejection explicitly: that is backpressure.',
    },
    {
      prompt: 'How do you run three independent slow calls in parallel and combine them, with one of them optional?',
      answer:
        'Start each with `CompletableFuture.supplyAsync(call, yourExecutor)`. Give the optional one `completeOnTimeout(default, ...)` and `exceptionally(e -> default)`. Combine with `thenCombine` or `allOf`, and wait with `get(timeout)`. Total time is roughly the slowest call, and an essential failure propagates as an error.',
    },
    {
      prompt: 'Describe how a slow dependency without timeouts takes down a whole service.',
      answer:
        'Each request that calls it holds a thread for as long as the dependency takes. With a fixed pool of request threads, they are soon all blocked waiting, so no thread is free for any other request, including unrelated endpoints. Timeouts on every external call, plus separate pools per dependency (bulkheads), contain it.',
    },
  ],
};
