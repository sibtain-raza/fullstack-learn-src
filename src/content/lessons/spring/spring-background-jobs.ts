import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const springBackgroundJobs: LessonSource = {
  id: 'spring-background-jobs',
  title: 'Background work: @Async, @Scheduled and running on many instances',
  level: 'Intermediate',
  summary:
    'How to move work out of the request and run jobs on a timer in Spring: @Async with a bounded pool, where its exceptions go, the cases where it silently does nothing, @Scheduled with cron, and a shared lock so a job runs once when the service has several instances.',
  objectives: [
    'Run a method on a bounded thread pool with @Async and return a future',
    'Explain what happens when the pool is full and where an async exception goes',
    'Recognise the cases where @Async silently runs synchronously or loses work',
    'Schedule a job with @Scheduled and stop it running once per instance',
  ],
  sections: [
    {
      heading: 'Work that should not happen inside the request',
      paragraphs: [
        'A request thread should answer and go back to the pool. Some work does not fit that: generating a PDF report takes ten seconds, sending a confirmation email depends on a mail server, recalculating statistics touches a million rows. If the request does that work itself, the user waits and a thread is occupied the whole time. Spring offers two simple tools. **`@Async`** runs a method on another thread while the caller carries on. **`@Scheduled`** runs a method on a timer with no caller at all.',
        'To use `@Async`, put `@EnableAsync` on a configuration class and annotate a `public` method of a bean. Spring wraps the bean in a **proxy** (the same mechanism as `@Transactional`): the proxy hands the call to an executor and returns immediately. The method may return `void`, or a `CompletableFuture<T>` when the caller wants the result later. Inside the method you return `CompletableFuture.completedFuture(value)`; the proxy gives the caller a future that completes when the method has finished on the pool thread.',
        'A common shape is: the controller stores a job record, calls the async method, and answers **202 Accepted** with a URL where the client can ask for the status. The request is finished in milliseconds and the report is built in the background.',
      ],
      code: [
        {
          lang: 'java',
          file: 'ReportService.java',
          code: `@Configuration
@EnableAsync
class JobsConfig {
    @Bean
    ThreadPoolTaskExecutor reportExecutor() {
        var executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(2);
        executor.setMaxPoolSize(2);
        executor.setQueueCapacity(5);                  // bounded: at most 5 reports wait
        executor.setThreadNamePrefix("report-");       // shows up in logs and thread dumps
        return executor;
    }
}

@Service
class ReportService {
    @Async("reportExecutor")
    public CompletableFuture<Report> generate(long customerId) {
        Report report = build(customerId);             // runs on a report- thread
        return CompletableFuture.completedFuture(report);
    }
}`,
        },
      ],
    },
    {
      heading: 'Bounded pools, and what happens when they fill',
      paragraphs: [
        'Every `@Async` call lands on an executor, and the executor decides how your service behaves under load. A `ThreadPoolTaskExecutor` has a **core size**, a **queue** and a **maximum size**, and it uses them in an order that surprises people: it starts threads up to the core size, then **fills the queue**, and only when the queue is full does it start threads beyond the core size up to the maximum. With an unbounded queue the maximum is never reached, and work piles up in memory without limit.',
        'Spring Boot\'s default async executor has 8 core threads and an **unbounded queue**. That is convenient and dangerous: if reports arrive faster than they finish, the queue grows until the heap is full, and every queued job is lost when the process dies. For real work declare **your own pool** per kind of work, with a queue capacity you chose. Name its threads; a thread dump full of `report-3` is far easier to read than `task-17`.',
        'A bounded pool can be **full**, and you must decide what happens then. The default policy **rejects** the task with `TaskRejectedException`, which the caller sees immediately: the controller can answer 503 or 429 and the client tries later. That is **backpressure**: telling callers the truth instead of accepting work you cannot do. The alternative `CallerRunsPolicy` runs the task on the calling thread, which slows callers down instead of refusing them. Both are better than a queue that grows silently.',
      ],
    },
    {
      heading: 'Three ways @Async goes wrong without telling you',
      paragraphs: [
        '**It runs synchronously.** The proxy only intercepts calls that come from **outside** the bean. If a method calls `this.generate(...)` on its own class, the call never passes through the proxy and runs on the caller\'s thread, with no warning. The same happens when the method is `private`, when the object was created with `new` instead of being a Spring bean, or when `@EnableAsync` is missing. The check is simple: log the thread name. If it says `http-nio-8080-exec-4`, the method is not asynchronous.',
        '**Its exception disappears.** When a method returns a future, an exception completes the future exceptionally and whoever reads the future sees it. When the method returns `void` there is nobody to tell: the caller has long since moved on. Spring passes the exception to an `AsyncUncaughtExceptionHandler`, and the default one only logs it. Register your own (implement `AsyncConfigurer`) so failures are counted and alerted on, and prefer returning a future when the outcome matters.',
        '**The work is lost.** The queue lives in memory. A deploy, a crash or a scale-down throws away everything queued and everything half done. That is fine for work you can lose (warming a cache) and not fine for work you promised (sending the invoice). For work that must happen, store the job durably first, in a database table or a message queue, and let a worker take it from there; the outbox pattern in the Kafka lessons is the standard form. Note also that a new thread starts **without** the caller\'s transaction, security context and logging context unless you propagate them deliberately.',
      ],
    },
    {
      heading: '@Scheduled, and the problem of many instances',
      paragraphs: [
        'With `@EnableScheduling`, a method annotated `@Scheduled` runs on a timer. `fixedRate = 60_000` starts it every 60 seconds measured from start to start; `fixedDelay = 60_000` waits 60 seconds after the previous run **finished**, which avoids overlap for slow jobs; `cron = "0 0 3 * * *"` uses a calendar expression. Spring cron has **six** fields: second, minute, hour, day of month, month, day of week, so that example means 03:00:00 every day. Always set `zone`, or the job moves by an hour with the server\'s time zone and daylight saving. By default all scheduled methods share **one** thread, so one slow job delays the rest; give the scheduler a small pool if you have several.',
        'The bigger problem appears in production. You run three instances of the service for availability, each instance has its own scheduler, and at 03:00 **all three** run the nightly job. Three cleanup runs may be harmless; three billing runs are not. The usual fix is a **shared lock**: before working, the job tries to take a named lock in something all instances share, a database row or a Redis key. Only the winner runs; the others skip this round. The library **ShedLock** does exactly this with an annotation.',
        'The lock needs two properties. Taking it must be **atomic** (one statement such as an insert with a unique key, or `SET NX` in Redis), otherwise two instances both see it free and both take it. And it needs an **expiry** (`lockAtMost`): if the instance holding the lock is killed mid-job it will never release it, so the lock must free itself after a time longer than the job ever takes. Even with a lock, write jobs to be **idempotent**: an expiry or a clock difference can still, rarely, let a job run twice.',
      ],
      walkthrough: {
        title: 'Three instances at 03:00',
        steps: [
          'At 03:00:00 UTC the scheduler fires on instances A, B and C at practically the same instant.',
          'Each calls `tryAcquire("cleanup", me, now, 10 minutes)`. The store runs the three attempts one after another because the check-and-set is atomic.',
          'A wins: the store records owner A with expiry 03:10. B and C get `false`, log "skipped, another instance is running the job" and return. Their part took a millisecond.',
          'A runs the cleanup for 40 seconds and then releases the lock in a `finally` block, so a failure inside the job also releases it.',
          'Variation: A is killed by a deploy at 03:00:20. Nobody releases the lock. It stays held until 03:10, then expires by itself.',
          'The next night all three compete again. If the job must not skip a night after a crash, a retry schedule (for example every hour, with a "done for today" marker) picks it up once the lock has expired.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'In-process jobs versus a job platform',
        body: '@Scheduled with a lock is right for small periodic housekeeping. When jobs need retries with history, a dashboard, manual triggers or long runtimes, move them out of the web service: a Kubernetes CronJob, a queue with workers, or a scheduler such as Quartz or a cloud scheduler triggering a function.',
      },
    },
  ],
  takeaways: [
    '@Async runs a public bean method on an executor through a proxy; return a CompletableFuture when the result matters.',
    'Give each kind of background work its own bounded, named pool; an unbounded queue hides overload until memory runs out.',
    'A full pool should reject or slow the caller: backpressure is better than silently queued work.',
    'Self-invocation, private methods and non-beans make @Async run synchronously without any warning.',
    'Exceptions from async void methods go to the AsyncUncaughtExceptionHandler; in-memory queued work is lost on restart.',
    'Every instance runs its own @Scheduled jobs: use an atomic shared lock with an expiry, and keep jobs idempotent.',
  ],
  exercises: [
    {
      title: 'Plan the invoice run',
      prompt:
        'Your service runs on four instances. Every night at 02:00 Europe/Berlin time it must create invoices for the day, about 20 minutes of work, and each invoice triggers an email. Decide: the `@Scheduled` settings, how you stop four instances doing the run, the lock expiry, what happens if the instance dies after 5 minutes, and whether sending the emails with `@Async` is good enough. Then run the lab to build the pool, the lock and the job.',
      hints: [
        'What must be true of the lock expiry compared with the 20 minutes?',
        'If half the invoices exist when the instance dies, what must the next run do with them?',
        'What happens to queued `@Async` emails during a deploy?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Schedule:  @Scheduled(cron = "0 0 2 * * *", zone = "Europe/Berlin")
One run:   a shared lock "invoice-run" in the database (ShedLock style), taken atomically; three instances skip.
Expiry:    lockAtMost about 45 minutes: clearly longer than the 20 minute job, short enough to recover the same night.
Crash:     the lock expires; an hourly retry schedule takes it and runs again. The job is idempotent: it creates an
           invoice only for orders that have none (unique key on order id), so the first 5 minutes are not repeated.
Emails:    not @Async alone. Queued emails vanish on restart. Write an "email to send" row (outbox) in the same
           transaction as the invoice and let a worker send and mark them; @Async is fine for the sending itself.`,
        },
      ],
      explanation:
        'The lock makes the common case run once, the expiry handles a dead holder, and idempotency plus durable storage make the rare repeat and the restart harmless.',
    },
  ],
  lab: {
    module: 'web',
    goal: 'A bounded, named async pool that rejects work when full, an async void failure that reaches a handler, an atomic lock store with expiry, and a nightly job that runs once across instances and always releases its lock.',
    minutes: 45,
    steps: [
      'Run `./lab spring-background-jobs`. Start with `JobsConfig`: enable async and scheduling and declare the `reportExecutor` pool (2 threads, queue of 5, prefix `report-`).',
      'Annotate `ReportService.generate` and `audit` with `@Async`. The tests check the thread name, that the caller is not blocked, and that the eighth concurrent report is rejected with `TaskRejectedException`.',
      'Make `JobsConfig` implement `AsyncConfigurer` and return a handler that records failures of async void methods in `FailureLog`.',
      'Implement `LockStore.tryAcquire` and `release`. Sixteen threads race for each lock in the test and exactly one may win, so the check and the set must be one atomic step.',
      'Implement `CleanupJob.runOnce` (skip when the lock is taken, release in `finally`) and schedule `nightly()` for 03:00 UTC with a six-field cron expression.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'The log shows `send` running on `http-nio-8080-exec-3` and the request takes 4 seconds. Why is `send` not asynchronous?',
      [
        '`@Async` needs a `void` return type',
        'It is called on `this`, not the proxy',
        'The executor has too few threads',
        '`@Service` beans cannot be async',
      ],
      1,
      'The call `send(order)` inside the same class goes straight to the object and bypasses the proxy that would hand it to the executor. Move `send` to another bean, or inject and call the proxied bean.',
      `@Service
class OrderService {
    public void place(Order order) {
        save(order);
        send(order);                     // confirmation email
    }

    @Async
    public void send(Order order) { mail.send(order.email(), render(order)); }
}`,
    ),
    q(
      'Predict the output',
      'The pool is idle. Ten slow tasks are submitted one after another. What happens to them?',
      [
        '2 run, 5 wait, 3 are rejected',
        '4 run, 5 wait, 1 is rejected',
        '2 run and 8 wait in the queue',
        '4 run and 6 wait in the queue',
      ],
      1,
      'The pool starts 2 core threads, then fills the queue with 5, then grows to the maximum of 4 threads for the next 2. That is 9 accepted; the tenth is rejected.',
      `executor.setCorePoolSize(2);
executor.setMaxPoolSize(4);
executor.setQueueCapacity(5);`,
    ),
    q(
      undefined,
      'An `@Async` method returns `void` and throws. Where does the exception go?',
      [
        'To the caller, on its next statement',
        'To the `@RestControllerAdvice` handler',
        'To the async uncaught exception handler',
        'Nowhere: the JVM discards it silently',
      ],
      2,
      'The caller has already moved on, so Spring passes the exception to the AsyncUncaughtExceptionHandler, which by default only logs it. Register your own to count and alert.',
    ),
    q(
      undefined,
      'A service with a `@Scheduled` nightly job is scaled from one instance to three. What changes?',
      [
        'The job runs on the oldest instance',
        'Spring elects one instance to run it',
        'The job runs three times each night',
        'The job stops until it is reconfigured',
      ],
      2,
      'Each instance has its own scheduler and knows nothing about the others, so each one fires. A shared lock, or moving the job out of the service, makes it run once.',
    ),
    q(
      'Which is better',
      'Why must the shared job lock have an expiry time (`lockAtMost`)?',
      [
        'So that the job finishes faster',
        'So a dead holder cannot block it forever',
        'So two instances can share the work',
        'So the cron expression can be shorter',
      ],
      1,
      'An instance that is killed while holding the lock never releases it. The expiry frees the lock after a time longer than the job takes, so later runs are not blocked forever.',
    ),
  ],
  recall: [
    {
      prompt: 'How does a ThreadPoolTaskExecutor use core size, queue capacity and max size, and what should happen when it is full?',
      answer:
        'It starts threads up to the core size, then fills the queue, and only then adds threads up to the max size. With an unbounded queue (the Spring Boot default) the max is never used and work piles up in memory. Use a bounded queue per kind of work; when full, reject (TaskRejectedException, answer 503/429) or run on the caller, so callers feel backpressure.',
    },
    {
      prompt: 'Name the ways @Async silently fails to do what you expect.',
      answer:
        'It runs synchronously when called on this (self-invocation), on a private method, on an object that is not a Spring bean, or without @EnableAsync. Exceptions from void methods go only to the AsyncUncaughtExceptionHandler. Queued and running work is lost on restart because the queue is in memory, and the transaction, security and logging context do not follow to the new thread.',
    },
    {
      prompt: 'How do you make a @Scheduled job run once when the service has several instances?',
      answer:
        'Take a named lock in a store all instances share (a database row or Redis key, as ShedLock does) before working. Acquiring must be atomic so only one wins, the lock needs an expiry longer than the job so a dead holder cannot block forever, it is released in finally, and the job should still be idempotent in case it rarely runs twice.',
    },
  ],
};
