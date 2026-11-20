import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const backgroundJobs: LessonSource = {
  id: 'mk-background-jobs',
  title: 'Background jobs in Go: a PostgreSQL queue, worker pools, leases, retries and graceful shutdown',
  level: 'Advanced',
  summary:
    'Move slow work out of the request: store a job as a row, claim it with FOR UPDATE SKIP LOCKED and a lease, run it on a bounded pool of goroutines, retry with backoff, mark hopeless jobs dead, and drain in-flight work on shutdown.',
  objectives: [
    'Decide which work belongs in a background job and why enqueueing can share the request transaction',
    'Implement claim with SKIP LOCKED and a lease, so many workers cooperate and a dead worker only delays its job',
    'Bound concurrency with a semaphore and wait for in-flight jobs with a WaitGroup on shutdown',
    'Retry with exponential backoff and jitter, dead-letter after max attempts, and keep handlers idempotent',
  ],
  sections: [
    {
      heading: 'What belongs in a job',
      paragraphs: [
        'A request should do the work the user is waiting for and hand off the rest. When an image upload completes, the buyer-facing request should return in milliseconds; resizing it into three sizes, stripping its metadata and scanning it can take seconds and may fail, and none of that should delay or break the response. The same goes for sending a receipt email, generating a seller\'s monthly report, recalculating a search ranking, or calling a slow third-party API. These are **background jobs**: work recorded now and performed soon by a separate worker.',
        'A job queue gives you three things. **Latency**: the response returns without waiting. **Reliability**: a failed job can be retried without the user doing anything. **Smoothing**: a burst of 10,000 uploads becomes a queue the workers drain at a steady rate, instead of 10,000 simultaneous resize operations that exhaust memory. The price is that the result is **eventually** there, so the interface must say "processing" and the work must be safe to run more than once.',
        'We build the queue in PostgreSQL, which you already run, rather than adding a broker. The big advantage is **atomic enqueueing**: `jobs.Enqueue(ctx, tx, ...)` takes the caller\'s transaction, so the job exists if and only if the change that needs it was committed. No more "the image row was saved but the thumbnail job was lost" (or the reverse). The limits are throughput (thousands per second is fine, hundreds of thousands is not) and the usual caveat that polling uses database connections. At larger scale, move to SQS or a workflow engine; the worker design below carries over.',
      ],
    },
    {
      heading: 'Claim, lease, run, finish',
      paragraphs: [
        'A job row has a `kind` (which handler runs it), a JSON `payload`, a `status` (`queued`, `done` or `dead`), `attempts` and `max_attempts`, a `run_at` (do not start before this time, used for delays and retries) and a `locked_until` (a lease). The worker\'s core is one statement that **claims** ready jobs: select rows where `status = \'queued\' AND run_at <= now() AND (locked_until IS NULL OR locked_until < now())`, ordered by `run_at`, `LIMIT n`, **`FOR UPDATE SKIP LOCKED`**, and in the same statement update them to set `locked_until = now() + lease` and `attempts = attempts + 1`, returning the rows.',
        '`SKIP LOCKED` is what lets many workers share the table. Each worker locks the rows it selects, and a worker that finds a row already locked by another simply skips it and takes the next one, so workers never block each other and never take the same job. We ran two worker processes with two jobs each (four in parallel) over **200 jobs**: every job ran **exactly once** and the peak concurrency never exceeded four.',
        'The **lease** handles crashes. A claimed job is hidden for `Lease` (five minutes) because `locked_until` is in the future. If the worker finishes, it sets `status = \'done\'`. If it **dies** (killed, out of memory, a network partition), nothing updates the row, the lease **expires**, and the job becomes ready again for another worker. The test claims a job with a 300 ms lease and "crashes"; while the lease holds, a second claim returns nothing, and after it expires a healthy worker runs the job. The lease must be **longer than the longest job**, or a slow but healthy worker will have its job taken by another and the work will run twice, which is why handlers must be idempotent.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/jobs/jobs.go',
          code: `// claim takes up to n ready jobs and leases them. FOR UPDATE SKIP LOCKED lets several workers claim at
// the same time without ever taking the same row. A job whose lease has expired (its worker died) is ready again.
rows, err := w.Pool.Query(ctx,
	\`UPDATE jobs SET locked_until = now() + make_interval(secs => $2), attempts = attempts + 1
	  WHERE id IN (
	        SELECT id FROM jobs
	         WHERE status = 'queued' AND run_at <= now() AND (locked_until IS NULL OR locked_until < now())
	         ORDER BY run_at, id LIMIT $1
	           FOR UPDATE SKIP LOCKED)
	RETURNING id, kind, payload, attempts, max_attempts\`, n, w.Lease.Seconds())`,
        },
      ],
      walkthrough: {
        title: 'One worker\'s loop, including a shutdown',
        steps: [
          'The worker computes how many slots are free (`Concurrency` minus the jobs running) and claims that many ready jobs. If none are ready, it sleeps for the poll interval, or until shutdown.',
          'For each claimed job it takes a slot from a buffered-channel **semaphore** (`sem <- struct{}{}`; this blocks if all slots are busy), adds to a `WaitGroup` and starts a goroutine that runs the handler for the job\'s `kind`.',
          'When the handler returns, the goroutine records the result and frees its slot: success sets `done`; an error before the last attempt sets a later `run_at` and releases the lease; the last failed attempt sets `dead` and keeps `last_error`.',
          'A SIGTERM cancels the context. The loop stops claiming new jobs, but `Run` then calls `wg.Wait()`, so the jobs already running **finish** and their results are recorded, using `context.WithoutCancel` so the cancellation cannot abort the bookkeeping.',
          'Only then does `Run` return, so `main` can exit. In the test a 400 ms job is running when the context is cancelled; `Run` does not return until the job has finished and is marked `done`.',
        ],
      },
    },
    {
      heading: 'Retries, dead jobs and the worker pool',
      paragraphs: [
        'Failures follow the same rules as for events. A retry is just a **later `run_at`**: the worker releases the lease and sets `run_at = now() + backoff`, where backoff doubles with each attempt (`Backoff << (attempts-1)`) plus up to 25% jitter, so a downstream outage does not turn into a synchronised retry storm. After `max_attempts` the job becomes **`dead`** with its `last_error` stored; a dead job is an alert, and a person can inspect it, fix the cause and re-queue it. The test runs a job that always fails with three allowed attempts: it runs three times, the attempts are spread by the backoff (more than 55 ms between the first and the last at 20 ms and 40 ms), and the final state is `dead` with the error text.',
        'The **worker pool** is a concurrency limit. Without one, a burst of claimed jobs would launch a goroutine each, and goroutines are cheap but the things they do are not: database connections, memory for image buffers, calls to a rate-limited API. A buffered channel as a counting semaphore bounds it: `sem := make(chan struct{}, N)`; acquire with a send, release with a receive. Choose N from the scarcest resource the job uses, not from the CPU count: if each job holds a database connection and the pool has 10, N of 4 leaves room for requests.',
        'Rules for handlers. Make them **idempotent**: key external effects by job id, check before writing, and use upserts. Keep them **bounded**: pass the context and a timeout so a hung call cannot hold a slot forever (and keep the job shorter than the lease). **Do not hold a transaction open** across a slow call. Log the job id and kind in every line so one job\'s story can be reconstructed. And **monitor the table**: the count of queued jobs, the age of the oldest ready job (queue latency), and the number of dead jobs are the three numbers that tell you whether the system is healthy.',
      ],
      callout: {
        tone: 'tip',
        title: 'Delayed jobs are free',
        body: 'Because run_at is just a column, scheduling is built in: "remind the seller to ship in 48 hours" is an Enqueue with a future run_at, and "expire this unpaid order in 30 minutes" is the same. Periodic work becomes a job that enqueues its own next run when it finishes.',
      },
    },
  ],
  takeaways: [
    'Move slow, failure-prone or bursty work into jobs so requests stay fast and failures retry without the user; the result is eventually consistent.',
    'A PostgreSQL job table lets you enqueue in the caller\'s transaction, so the job exists if and only if the change committed.',
    'Claim with FOR UPDATE SKIP LOCKED and a lease: workers never take the same row, and a dead worker only delays its job until the lease expires.',
    'Bound concurrency with a channel semaphore sized to the scarcest resource, and wait for in-flight jobs with a WaitGroup so shutdown is graceful.',
    'Retry with exponential backoff and jitter by moving run_at, mark jobs dead after max attempts, keep handlers idempotent, and alert on queue age and dead jobs.',
  ],
  recall: [
    {
      prompt: 'Why enqueue a job inside the request\'s transaction?',
      answer: 'The job and the change commit together, so you never have a saved change with a lost job or a queued job for a change that rolled back.',
    },
    {
      prompt: 'What do SKIP LOCKED and the lease each do?',
      answer: 'SKIP LOCKED lets workers claim different rows without blocking each other. The lease hides a claimed job and expires if the worker dies, so the job is retried.',
    },
    {
      prompt: 'How does a graceful shutdown work in the worker?',
      answer: 'The context cancel stops new claims, then Run waits on a WaitGroup for running jobs to finish and records their results before returning.',
    },
    {
      prompt: 'How is a retry implemented, and when does a job die?',
      answer: 'The worker releases the lease and sets run_at to now plus a doubling, jittered delay. After max_attempts it sets the status to dead and stores the last error.',
    },
  ],
  exercises: [
    {
      title: 'Requeue a dead job and extend a lease',
      prompt:
        'Add two functions. `Requeue(ctx, pool, id)` moves a `dead` job back to `queued` with `attempts = 0` and `run_at = now()` and reports whether it did. `Heartbeat(ctx, pool, id, extend)` extends `locked_until` for a job a worker is still running, only if the lease has not already expired. Test both: requeue a dead job and watch a worker finish it; a heartbeat on a live lease succeeds while one on an expired lease reports false.',
      hints: [
        'Requeue is `UPDATE jobs SET status = \'queued\', attempts = 0, run_at = now(), locked_until = NULL WHERE id = $1 AND status = \'dead\'`; check `RowsAffected()`.',
        'Heartbeat must refuse an expired lease: add `AND locked_until > now()` so a job another worker may already have claimed is not extended.',
        'Use short leases in the test (300 ms) and `time.Sleep` past expiry.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/jobs/admin.go',
          code: `// Requeue gives a dead job a fresh start. It reports whether the job was dead.
func Requeue(ctx context.Context, pool *pgxpool.Pool, id int64) (bool, error) {
	tag, err := pool.Exec(ctx,
		\`UPDATE jobs SET status = 'queued', attempts = 0, run_at = now(), locked_until = NULL
		  WHERE id = $1 AND status = 'dead'\`, id)
	return tag.RowsAffected() == 1, err
}

// Heartbeat extends the lease of a job this worker is still running. It does nothing, and reports false,
// if the lease already expired: another worker may have claimed the job, and extending it would hide that.
func Heartbeat(ctx context.Context, pool *pgxpool.Pool, id int64, extend time.Duration) (bool, error) {
	tag, err := pool.Exec(ctx,
		\`UPDATE jobs SET locked_until = now() + make_interval(secs => $2)
		  WHERE id = $1 AND status = 'queued' AND locked_until > now()\`, id, extend.Seconds())
	return tag.RowsAffected() == 1, err
}`,
        },
      ],
      explanation:
        'Both are guarded updates. Requeue only touches dead jobs, and Heartbeat refuses an expired lease so a slow worker cannot silently keep a job another worker has already taken.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A PostgreSQL job queue in your marketplace with enqueue in a transaction, a worker that claims with SKIP LOCKED and a lease, a bounded pool, backoff and dead jobs, and tests for exactly-once across workers, crash recovery, delays and a graceful shutdown.',
    minutes: 120,
    steps: [
      'Create the `jobs` table with `run_at`, `locked_until` and a partial index on queued jobs, and write `Enqueue` accepting a pool or a transaction.',
      'Write `claim` with `FOR UPDATE SKIP LOCKED` and the worker loop with a channel semaphore, a WaitGroup and `context.WithoutCancel` for the final bookkeeping.',
      'Write the five tests: 200 jobs over four workers run once each with peak concurrency 4, retry-then-dead with backoff, a delayed job, recovery after a lease expires, and shutdown waiting for a running job.',
      'Add `Requeue` and `Heartbeat`, enqueue an `image.thumbnail` job from the upload completion in the same transaction, and print the three health numbers (queued, oldest ready age, dead).',
    ],
  },
  quiz: [
    q(
      undefined,
      'Two workers run the claim query at the same moment. What does FOR UPDATE SKIP LOCKED guarantee?',
      [
        'They take different rows and neither waits for the other',
        'They both take the same rows and merge their results later',
        'The second one waits until the first has finished fully',
        'The query fails for the second worker with a lock error',
      ],
      0,
      'Each worker locks the rows it selects, and rows locked by another worker are skipped, so claims never overlap or block.',
    ),
    q(
      undefined,
      'A worker claims a job and the process is killed. What happens to the job?',
      [
        'It is lost because its worker never reported a result',
        'It runs again once the lease has expired, on another worker',
        'It is moved straight to the dead state by the database',
        'It stays locked until an engineer clears it by hand',
      ],
      1,
      'The lease expires, locked_until passes, and the claim query treats the job as ready again.',
    ),
    q(
      undefined,
      'A job usually takes four minutes but the lease is two minutes. What is the likely problem?',
      [
        'Another worker claims the job while it is still running',
        'The job is marked done before the handler has returned',
        'The semaphore will refuse to start any further job after it',
        'The database rejects leases that are shorter than the job',
      ],
      0,
      'After two minutes the lease expires and a second worker takes the same job, so the work runs twice. Keep the lease longer than the job, and make handlers idempotent.',
    ),
    q(
      'Spot the bug',
      'What happens to jobs running at the moment the context is cancelled with this Run?',
      [
        'Run waits for them and records their results before returning',
        'Run returns at once, abandoning the goroutines still running',
        'Run retries each running job immediately after the cancel',
        'Run marks every running job dead because of the cancel',
      ],
      1,
      'Without wg.Wait(), Run returns while jobs are mid-flight and main may exit, killing them and losing the results.',
      `func (w *Worker) Run(ctx context.Context) {
	for ctx.Err() == nil {
		batch, _ := w.claim(ctx, w.Concurrency)
		for _, j := range batch {
			go w.run(ctx, j)
		}
		time.Sleep(w.Poll)
	}
}`,
    ),
    q(
      undefined,
      'A job fails on every attempt and max_attempts is 3. What is its final state?',
      [
        'queued, with run_at moved ever further into the future',
        'done, because it was attempted the maximum number of times',
        'dead, with last_error holding the final error message text',
        'deleted, because the table keeps only successful or live jobs',
      ],
      2,
      'After the last allowed attempt the job is marked dead with its error, ready for a person to inspect and requeue.',
    ),
    q(
      undefined,
      'How should the size of the worker pool be chosen?',
      [
        'Always equal to the number of CPU cores on the machine',
        'As large as possible so every job starts at once always',
        'From the scarcest resource a job uses, such as database connections',
        'Always one, so that jobs can never run at the same time',
      ],
      2,
      'The pool protects whatever is limited: connections, memory or a rate-limited API. CPU count is rarely the constraint for I/O-bound jobs.',
    ),
  ],
};
