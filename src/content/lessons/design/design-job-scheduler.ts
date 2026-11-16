import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designJobScheduler: LessonSource = {
  id: 'design-job-scheduler',
  title: 'Worked design: a distributed job scheduler',
  level: 'Advanced',
  summary:
    'A scheduler that runs millions of one-time and recurring jobs on time, once, across many machines: the job store and its next-run index, claiming due jobs with leases, workers and queues, retries, idempotency and the exactly-once illusion, task dependencies, and what breaks when clocks, workers or the scheduler itself fail.',
  objectives: [
    'Model jobs, schedules and runs, and index them so due work is found in milliseconds',
    'Claim and dispatch due jobs from many scheduler nodes without double execution',
    'Execute with at-least-once delivery, retries and idempotent handlers, and explain why exactly-once is a design goal, not a guarantee',
    'Support dependencies between jobs, and handle failure of workers, schedulers and clocks',
  ],
  designFirst:
    'Before reading on, sketch your own answer. A platform lets teams register jobs ("send the invoice email at 09:00 on the 1st", "run this report every 15 minutes", "retry this payment in 10 minutes"). Millions of jobs exist and thousands become due every second. List the tables, how the system finds the jobs that are due now, how it avoids running one job twice when five scheduler machines are running, and what happens when a worker dies halfway through a job.',
  sections: [
    {
      heading: 'Step 1: requirements and numbers',
      paragraphs: [
        '**Functional requirements.** Submit a job with a payload, a handler (what to run) and a schedule: **one-time** at a timestamp, **delayed** by a duration, or **recurring** by a cron expression or interval. Cancel or update a job, see its status and run history, set a retry policy and a timeout, and optionally declare dependencies ("run B after A succeeds"). Jobs run on a pool of workers, which may be your own service handlers or calls to other services over HTTP or a queue. Out of scope: the business logic of the jobs, and a visual workflow designer.',
        '**Non-functional requirements.** **Timeliness**: jobs should start within a second or two of their due time. **At-least-once execution**: a job must not be silently lost, even when machines fail. **Minimal duplicates**: running twice should be rare, and handlers must tolerate it. **Scalability**: many jobs, with bursts at round times (midnight, the top of the hour, when millions of daily jobs all fire). **Availability**: no single scheduler node is a single point of failure. Numbers: 100 million registered jobs, about 20 million executions a day (230 per second on average), but with **peaks 20 to 50 times higher** at the start of an hour, so plan for 10,000 due jobs per second. A run record of 500 bytes kept for 30 days is 20 million × 500 B × 30 = about 300 GB, so run history needs partitioning by time and expiry.',
        'The key structural insight is that scheduling decomposes into **three separate problems**: (1) **storing** jobs and finding the ones that are due, (2) **dispatching** them exactly once-ish to workers, and (3) **executing** them reliably with retries. Separating them, with a durable queue between 2 and 3, lets each scale independently and fail independently, which is also why systems such as Quartz clusters, Airflow and cloud schedulers all end up with this shape.',
      ],
    },
    {
      heading: 'Step 2: high-level design',
      paragraphs: [
        '**Data model.** `job(id, owner, handler, payload, schedule_type, cron_or_interval, next_run_at, status, retry_policy, timeout_s, version)` and `job_run(id, job_id, scheduled_for, started_at, finished_at, status, attempt, worker_id, error)`. The crucial index is on `(status, next_run_at)`: **finding due jobs is `WHERE status = \'ACTIVE\' AND next_run_at <= now() ORDER BY next_run_at LIMIT N`**, which an index serves in milliseconds even with 100 million rows, because only the earliest entries are read. Recurring jobs do not store every future occurrence: they store only the **next** one, and when it is dispatched, the scheduler computes the following `next_run_at` from the cron expression and updates the row.',
        '**Components.** An **API service** writes jobs. A fleet of **scheduler nodes** scans for due jobs and dispatches them. A **queue** (Kafka, SQS or RabbitMQ) carries "run this job now" messages. **Workers** consume messages, execute handlers and report results. A **run store** records history. A **coordination mechanism** makes sure that scheduler nodes do not all grab the same jobs. A **monitoring** component alerts on lateness and stuck runs. Workers are stateless and scale with queue depth.',
        '**Claiming due jobs without duplicates.** Five scheduler nodes polling the same table will all see the same due jobs. The standard solutions are (a) **row claiming with leases**: each scheduler runs `SELECT ... WHERE next_run_at <= now() AND status = \'ACTIVE\' ORDER BY next_run_at LIMIT 500 FOR UPDATE SKIP LOCKED`, which gives each node a **different** batch without blocking, then in the same transaction inserts a `job_run`, advances `next_run_at` for recurring jobs (or marks one-time jobs `DISPATCHED`), and commits; after commit it publishes the messages. (b) **Partition ownership**: assign each scheduler node a range of job-id hash buckets (via a coordination service such as ZooKeeper or etcd, or consistent hashing), so each node scans only its own partitions. The second scales better at very high volume and the first is simpler, and many systems start with `SKIP LOCKED`.',
        '**The dual-write trap.** If the scheduler commits the database change and then crashes before publishing to the queue, the job is lost: its `next_run_at` has already advanced. The fix is the **transactional outbox** from the Kafka delivery lesson: insert the "run" message into an outbox table in the **same transaction** as the claim, and have a relay publish from the outbox (or CDC) at least once. Alternatively, dispatch **before** advancing, with a lease: mark the job `DISPATCHING` with `lease_until = now() + 30s`, publish, then advance; if the scheduler dies, the lease expires and another node re-dispatches (a possible duplicate, accepted because handlers are idempotent). Either way the system chooses **at-least-once over at-most-once**: a duplicate is recoverable, a lost job is not.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'scheduler.sql',
          code: `CREATE TABLE job (
  id            bigserial PRIMARY KEY,
  handler       text   NOT NULL,
  payload       jsonb  NOT NULL,
  cron          text,                       -- null for one-time jobs
  next_run_at   timestamptz NOT NULL,
  status        text   NOT NULL DEFAULT 'ACTIVE',     -- ACTIVE | DISPATCHED | CANCELLED | DONE
  max_attempts  int    NOT NULL DEFAULT 3,
  timeout_s     int    NOT NULL DEFAULT 300
);
CREATE INDEX job_due_idx ON job (next_run_at) WHERE status = 'ACTIVE';    -- partial index: only live jobs

CREATE TABLE job_run (
  id            bigserial PRIMARY KEY,
  job_id        bigint NOT NULL REFERENCES job(id),
  scheduled_for timestamptz NOT NULL,
  attempt       int    NOT NULL DEFAULT 1,
  status        text   NOT NULL,                       -- QUEUED | RUNNING | SUCCEEDED | FAILED | TIMED_OUT
  lease_until   timestamptz,
  worker_id     text,
  UNIQUE (job_id, scheduled_for, attempt)              -- the same occurrence can never be created twice
);

-- Scheduler tick: each node claims a different batch, without blocking each other
BEGIN;
WITH due AS (
  SELECT id FROM job
  WHERE status = 'ACTIVE' AND next_run_at <= now()
  ORDER BY next_run_at LIMIT 500
  FOR UPDATE SKIP LOCKED
)
UPDATE job j SET status = CASE WHEN j.cron IS NULL THEN 'DISPATCHED' ELSE 'ACTIVE' END,
                 next_run_at = CASE WHEN j.cron IS NULL THEN j.next_run_at ELSE :next_from_cron END   -- computed per row in the app
FROM due WHERE j.id = due.id
RETURNING j.id, j.next_run_at;
-- same transaction: INSERT INTO job_run ... and INSERT INTO outbox ... for each returned row
COMMIT;`,
        },
      ],
    },
    {
      heading: 'Step 3: execution, retries and the exactly-once illusion',
      paragraphs: [
        '**Workers.** A worker takes a "run" message, marks the run `RUNNING` with a **lease** (`lease_until = now() + timeout`), executes the handler with a hard timeout, and records `SUCCEEDED` or `FAILED`. A worker that dies mid-job leaves a run in `RUNNING` with an expired lease; a **reaper** job periodically finds expired leases and either re-queues the run (attempt + 1) or marks it failed once `max_attempts` is reached. Long jobs **extend** their lease with a heartbeat. This means a job can occasionally run **twice** (a slow worker that is not dead, plus the reaper\'s retry), so execution is **at-least-once**.',
        '**Retries.** Failures are normal. Apply a retry policy per job: a maximum number of attempts, **exponential backoff with jitter** (10 s, 20 s, 40 s, each with randomness, so a thousand failed jobs do not retry in the same instant), and a **dead-letter** state after the final failure, with an alert and a way for a person to inspect and re-run. Distinguish **transient** errors (timeouts, 503s), which are retried, from **permanent** ones (invalid payload), which are not. Cap concurrency per handler or per downstream, so a retry storm cannot overload the service that was already failing, as the resilience lesson describes.',
        '**Why exactly-once is a design goal.** No scheduler can guarantee that a handler\'s side effects happen exactly once, because the failure can occur after the effect and before the acknowledgement: the email is sent, then the worker crashes, so the system cannot tell whether it was sent. What you can build is **effectively once**: at-least-once delivery plus **idempotent handlers**. Give each run a stable **idempotency key** (`job_id + scheduled_for`) and pass it to the handler, which records it (a unique constraint) before or while doing the effect, or passes it to the downstream API that supports idempotency keys (payment providers do). A second execution of the same key then does nothing. This is the same principle as the notification and booking designs, and it is the answer interviewers want to hear.',
        '**Dependencies.** Some jobs form a graph (a **DAG**): load data, then transform, then publish. Store edges `(job_id, depends_on_job_id)` and a run-level state per workflow instance. When a run succeeds, the scheduler (or the worker, via an event) checks the downstream jobs: if **all** their upstream runs for this workflow instance have succeeded, enqueue them. Use a counter of unmet dependencies per run (decrement atomically on each upstream success; reaching zero enqueues the job) to avoid scanning. Define behaviour on failure (stop the branch, continue with the rest, or retry the upstream), detect cycles at registration time with a topological sort, and make each node idempotent so a replay of the DAG is safe. Airflow and Temporal are worth naming as systems whose core problem this is.',
      ],
      walkthrough: {
        title: 'A recurring job runs at 09:00, its worker dies, and it is retried safely',
        steps: [
          'Job 4812, "email daily invoice summary", has `cron = 0 9 * * *` and `next_run_at = 09:00:00`. At 09:00:00.3 a scheduler node runs its tick. `FOR UPDATE SKIP LOCKED` gives it a batch of 500 due jobs that includes 4812; the four other scheduler nodes get different batches and do not wait for it.',
          'In one transaction the node inserts `job_run(4812, scheduled_for=09:00, attempt=1, status=QUEUED)`, advances the job\'s `next_run_at` to tomorrow 09:00 using the cron expression, and inserts an outbox row. The commit makes all three changes atomic, so the job cannot be both advanced and forgotten.',
          'The outbox relay publishes the message to the queue. A worker takes it, sets the run to `RUNNING` with `lease_until = now() + 5 min`, and starts the handler with the idempotency key `4812:09:00`.',
          'The handler sends the emails, but the worker\'s machine is terminated at 09:02 before it records success. The lease expires at 09:05. The **reaper** finds the run with an expired lease, sees `attempt 1 < max 3`, and creates attempt 2 with a backoff delay.',
          'A different worker runs attempt 2. The handler checks the idempotency key `4812:09:00` against its table and finds the earlier attempt had already sent the emails for the first 600 recipients, so it continues from the saved progress instead of resending them. The run is marked `SUCCEEDED`.',
          'A monitor compares `now()` with `next_run_at` of ACTIVE jobs and the age of the oldest QUEUED run. Lateness stayed under two seconds for this job, and the one retry is visible in the run history.',
        ],
      },
    },
    {
      heading: 'Step 4: scale, failure and what to measure',
      paragraphs: [
        '**Scaling.** The job table is read by an indexed range scan and written once per execution of a recurring job, so shard it by `job_id` hash once one database cannot take the write rate; each scheduler node then owns shards. The queue scales by partitions, workers scale by queue depth, and the run store is partitioned by time with old partitions dropped. Handle the **thundering herd at round times** by spreading: add small random **jitter** to the schedule of jobs that do not need exact seconds, so a million "daily at midnight" jobs spread across a few minutes, and let users choose a window. Prioritise by queues (a high-priority queue for time-critical jobs, a low-priority queue for batch).',
        '**Failure modes.** A scheduler node dying loses nothing: its claimed rows were committed in transactions (or hold a lease that expires), and other nodes continue. If the whole scheduler is down for ten minutes, jobs become overdue and run on recovery, so define a **misfire policy** per job: run once now, run all missed occurrences, or skip them (a 15-minute report should run once, not 40 times). **Clock skew** matters if nodes compute due time from their own clocks, so use the **database time** (`now()` in SQL) for due checks and leases, rather than each node\'s clock. A poison job that always crashes workers hits its attempt cap and goes to the dead-letter state instead of looping forever.',
        '**What to measure.** **Scheduling lateness** (start time minus due time, p50 and p99, the headline SLO), queue depth and age of the oldest message, run success and retry rates per handler, lease-expiry counts (workers dying), dead-letter count, duplicate executions detected by idempotency keys, and the size of the due backlog (rows with `next_run_at < now()`), which should hover near zero. Alert on lateness and on a growing backlog.',
        'To close, name what you simplified (single region, simple retry policy) and the likely extensions: priorities and fair sharing between tenants (a noisy tenant must not starve the rest, as in the multi-tenancy lesson), rate limits per handler, cron with time zones and daylight-saving rules (compute the next run in the owner\'s zone), and long-running jobs that checkpoint their progress.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Quartz clustering documentation and the Airflow architecture overview show two real designs with a shared job store and a scheduler loop; Temporal\'s documentation on durable execution shows a modern alternative to hand-built retries. For the claiming technique, read the PostgreSQL documentation on [`SKIP LOCKED`](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE), and for lease-based locks and fencing see the distributed-locks lesson. Alex Xu\'s *System Design Interview* volume 2 includes a distributed job scheduler chapter in some editions. Links are cited from memory, so check them.',
      ],
    },
  ],
  takeaways: [
    'Split scheduling into storing and finding due jobs, dispatching them, and executing them, with a durable queue between dispatch and execution.',
    'Index `next_run_at` (partial, on active jobs), store only the next occurrence of recurring jobs, and advance it when you dispatch.',
    'Claim due jobs with `FOR UPDATE SKIP LOCKED` or partition ownership, and use an outbox so a crash cannot lose a dispatched job.',
    'Execution is at-least-once with leases, a reaper, backoff with jitter and a dead-letter state; make handlers idempotent with a per-run key.',
    'Exactly-once side effects are impossible to guarantee; build effectively-once with idempotency.',
    'Plan for round-time spikes with jitter, misfire policies after downtime, database time instead of node clocks, and lateness as the main metric.',
  ],
  recall: [
    {
      prompt: 'How does the scheduler find due jobs quickly among 100 million?',
      answer: 'An index on `next_run_at` for active jobs: the due query reads only the earliest entries. Recurring jobs store only their next occurrence, advanced on dispatch.',
    },
    {
      prompt: 'How do several scheduler nodes avoid claiming the same job?',
      answer: 'Row claiming with `SELECT ... FOR UPDATE SKIP LOCKED` (each node gets a different batch), or partition ownership of job-id hash ranges via a coordinator.',
    },
    {
      prompt: 'Why use an outbox when dispatching?',
      answer: 'Committing the claim and publishing to the queue are two writes. If the node crashes between them the job is lost. Writing the message to an outbox in the same transaction makes dispatch durable and at-least-once.',
    },
    {
      prompt: 'Why can a scheduler not guarantee exactly-once, and what do you do instead?',
      answer: 'A failure can happen after the side effect but before the acknowledgement, so the system cannot know whether it ran. Use at-least-once delivery with idempotent handlers keyed by job id and scheduled time.',
    },
    {
      prompt: 'What is a misfire policy?',
      answer: 'The rule for jobs that became due while the scheduler was down: run once now, run every missed occurrence, or skip them. It is chosen per job (a 15-minute report should run once).',
    },
  ],
  exercises: [
    {
      title: 'Handle the midnight spike and a stuck dependency',
      prompt:
        'Two million jobs are set to run "daily at 00:00" and the scheduler lags by 20 minutes every night. (1) Explain why, and give two changes that fix it without users noticing. (2) A workflow has A, then B and C in parallel, then D after both finish; C fails permanently. Describe the states and what the scheduler does. (3) The scheduler was down from 02:00 to 02:30 and a job runs every 5 minutes: what should happen on recovery, and how is it configured? (4) Two different workers executed the same run: show how an idempotent handler makes this harmless.',
      hints: [
        'Two million claims at one instant is a thundering herd on the job table and the queue.',
        'A dependency counter per run reaching zero enqueues the job; define what a permanent failure does to downstream nodes.',
        'Misfire policies differ per job: collapse the missed occurrences, run each, or skip.',
        'The idempotency key is the run identity, checked or recorded in the handler.',
      ],
      solution: [
        {
          lang: 'markdown',
          file: 'answers.md',
          code: `1. Midnight spike: all 2M rows have next_run_at = 00:00, so every scheduler node fights for the same rows and the queue gets 2M
   messages at once, so workers and downstream services fall behind. Fixes: (a) add per-job jitter (spread next_run_at randomly over
   00:00-00:10 unless the user needs exact time), (b) rate-limit dispatch and shard the due scan by job-id hash so nodes work in parallel,
   (c) pre-scale workers before known peaks and use priorities so exact-time jobs go first.

2. DAG states: each run has pending_deps. A starts. On success, B and C are enqueued. D has pending_deps = 2; each upstream success
   decrements it atomically; at 0 D is enqueued. C fails permanently (after retries): C -> FAILED, D is marked UPSTREAM_FAILED and never
   runs (or the workflow's policy says continue-on-failure), the workflow instance is FAILED, an alert fires, and an operator can fix C
   and "re-run from C", which re-enqueues C and then D when it succeeds. B's output is kept.

3. Recovery after downtime: the due backlog has 6 missed occurrences. A misfire policy per job: COLLAPSE (default for a periodic report:
   run once now, then continue the cadence), CATCH_UP (run each missed occurrence with its original scheduled_for, for jobs that
   process time slices), SKIP (ignore missed ones). Configure it on the job; dispatch uses scheduled_for to tell them apart.

4. Duplicate execution: the run key is "job_id:scheduled_for". The handler inserts it into processed_runs(key PRIMARY KEY) in the same
   transaction as its side effect (or sends it as the Idempotency-Key to the downstream API). The second worker hits the unique
   constraint (or the API returns the first result) and does nothing, so the effect happens once even though the code ran twice.`,
        },
      ],
      explanation:
        'The nightly spike is a thundering herd, so spread and shard the work. Dependencies are counters with an explicit failure policy and a re-run-from-failure operation. Misfire handling is a per-job policy, and duplicate execution is made harmless by recording the run key together with the side effect.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'A Postgres-backed scheduler with two scheduler processes and three workers that runs 1,000 jobs on time with no duplicate execution, recovers a killed worker through a lease and reaper, and honours a misfire policy.',
    minutes: 80,
    steps: [
      'Create the `job`, `job_run` and `outbox` tables with the partial index. Insert 1,000 one-time jobs due within 10 seconds and write the tick query with `FOR UPDATE SKIP LOCKED`. Run two scheduler processes and assert that each job gets exactly one `job_run`.',
      'Add the worker loop: consume runs from a queue (a table or Redis list is fine), set a lease, run a handler that sleeps, and mark success. Kill a worker mid-run and write the reaper that re-queues expired leases with attempt + 1.',
      'Make the handler idempotent with a `processed_runs` table and show that a forced duplicate run changes nothing. Add exponential backoff with jitter and a dead-letter state after three failures.',
      'Add cron support: after dispatch compute the next occurrence with a cron library and update `next_run_at`. Stop the schedulers for one minute with a 10-second job and compare the COLLAPSE and CATCH_UP misfire policies.',
      'Add one dependency edge (A then B) with a pending-dependency counter, fail A, and show the downstream state.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Several scheduler nodes run this tick and some jobs execute twice. What is wrong?',
      [
        'Nodes read the same due rows because nothing makes their claims exclusive',
        'The index on next_run_at should have been a hash index instead',
        'The LIMIT is too high, so the node reads more rows than it needs',
        'The status column should be an integer instead of a text value',
      ],
      0,
      'Without a claim mechanism, every node sees the same due rows. `FOR UPDATE SKIP LOCKED` (or partition ownership) gives each node a different batch.',
      `SELECT id FROM job\nWHERE status = 'ACTIVE' AND next_run_at <= now()\nORDER BY next_run_at LIMIT 500;   -- run by 5 nodes at once`,
    ),
    q(
      undefined,
      'A scheduler commits the advanced next_run_at and then crashes before publishing to the queue. What is the consequence, and the fix?',
      [
        'The job is lost; write the message to an outbox in the same transaction',
        'The job runs twice; add a unique constraint on the queue messages',
        'Nothing happens, because the queue will rediscover the job on restart',
        'The job runs late; increase the polling interval of the scheduler',
      ],
      0,
      'Two separate writes can be split by a crash. An outbox row inserted in the same transaction makes the dispatch durable, and a relay publishes it at least once.',
    ),
    q(
      'Which is better',
      'A worker dies in the middle of a job. How should the system recover?',
      [
        'A lease expires and a reaper retries the run, with an idempotent handler',
        'The job is marked failed forever, so that nobody can run it twice',
        'The scheduler waits for the worker to come back and report its state',
        'The job is re-run immediately by every worker to be certain it finishes',
      ],
      0,
      'Leases make worker death detectable without a heartbeat from a dead process, and the reaper retries. Idempotent handlers make the possible duplicate harmless.',
    ),
    q(
      'Predict the output',
      'The scheduler was down for 30 minutes and a job runs every 5 minutes with the COLLAPSE misfire policy. What happens on recovery?',
      [
        'It runs once immediately and then continues on its normal cadence',
        'It runs six times in a row to make up every missed occurrence',
        'It skips the missed runs and waits until the following midnight',
        'It fails with an error because the scheduled time has already passed',
      ],
      0,
      'COLLAPSE merges the missed occurrences into a single run and resumes the schedule, which is right for jobs where only the latest state matters.',
      `// job: every 5 minutes, misfirePolicy = COLLAPSE\n// scheduler outage: 02:00 - 02:30\n// at 02:30 the due backlog contains 6 occurrences`,
    ),
    q(
      undefined,
      'Why is "exactly-once execution" not something a scheduler can guarantee?',
      [
        'A crash can occur after the side effect and before the acknowledgement',
        'Queues always deliver every message twice by their design',
        'Cron expressions cannot represent a single moment in time',
        'Databases cannot store a job whose handler has side effects',
      ],
      0,
      'If the worker dies after sending the email but before recording success, the system cannot know. Use at-least-once delivery plus idempotent handlers for effectively-once results.',
    ),
    q(
      undefined,
      'Two million jobs are all due at 00:00 and the system lags. What is the most effective first change?',
      [
        'Spread the schedules with jitter and shard the due scan across nodes',
        'Move the whole job table into a single in-memory structure on one node',
        'Disable retries so that fewer messages are placed on the queue',
        'Run the scheduler less often so that fewer jobs are found each tick',
      ],
      0,
      'A synchronized spike overloads one hot range. Jitter spreads the load over minutes, and sharding the scan lets many nodes work in parallel.',
    ),
  ],
};
