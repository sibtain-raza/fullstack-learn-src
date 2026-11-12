import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const asyncCommunication: LessonSource = {
  id: 'async-communication',
  title: 'Asynchronism and communication: queues, TCP, UDP, RPC and REST',
  level: 'Intermediate',
  summary:
    'When to answer now and when to answer later: queues and back pressure, the 202-and-poll pattern, and how TCP, UDP, RPC and REST differ as ways for services to talk.',
  objectives: [
    'Decide when to make work asynchronous and name the cost of doing so',
    'Describe a queue with back pressure and the 202 Accepted plus polling pattern',
    'Compare TCP and UDP and say which kinds of traffic suit each',
    'Compare REST with RPC and choose between them for an internal or public API',
  ],
  sections: [
    {
      heading: 'Why answer later',
      paragraphs: [
        'A request that does a lot of work should not make the caller wait while it finishes. Generating a report, resizing a video, sending ten thousand emails, calling a slow partner: if the user\'s request holds a thread for the whole job, you run out of threads long before you run out of CPU, and the user stares at a spinner. **Asynchronous** processing splits the work in two. The request does the cheap part (validate, record the intent, put the job on a **queue**) and answers immediately. A separate **worker** does the expensive part when it can.',
        'The queue is also a **shock absorber**. Traffic arrives in bursts; workers run at a steady rate. The queue holds the difference, so a spike that would overwhelm a synchronous system just makes the queue longer for a while. You scale workers independently of the web tier, and a slow downstream system slows the queue instead of breaking requests. The cost is that the answer is no longer immediate: the user must learn the outcome some other way, you must handle jobs that fail, and you need to watch the queue depth.',
        'Two designs follow from this. For work the user waits for, return **202 Accepted** with a job id straight away, and let the client **poll** `GET /jobs/{id}` (or receive a callback or a push) until the status is done. For work nobody waits for, such as emailing or indexing, simply enqueue and move on. The Kafka and message-broker lessons covered the infrastructure; this lesson is about the design decision.',
      ],
    },
    {
      heading: 'Queues, back pressure and failure',
      paragraphs: [
        'An unbounded queue is a hidden outage. If producers add faster than workers consume, the queue grows without limit, memory fills, and every job waits behind a growing backlog, so latency becomes unbounded long before anything crashes. **Back pressure** means pushing the problem back to the producer: bound the queue, and when it is full **reject** (HTTP 429 or 503 with `Retry-After`), block briefly, or shed the least important work. Rejecting early is kinder than accepting work you cannot finish.',
        'Jobs fail, so design for it. Give each job a **status** (pending, running, done, failed), retry transient failures with backoff, and move jobs that keep failing to a **dead-letter queue** for a human to inspect instead of retrying forever. Because retries and redelivery mean a job can run **more than once**, workers must be **idempotent**: running it twice must have the same effect as once. The later idempotency lesson shows how.',
        'Choose how the result gets back. **Polling** is simplest and works everywhere, at the cost of requests that mostly return "not yet" (poll at a sensible interval, and return a `Retry-After`). **Webhooks** call the client when the work finishes, which is efficient but needs the client to expose an endpoint and you to handle delivery failures. **Server-sent events or WebSockets** push to a browser that is already connected. The right choice follows from who the client is.',
      ],
      walkthrough: {
        title: 'A report export with 202 and polling',
        steps: [
          '**POST /exports** with the filters. The handler validates them, inserts a row `{id: 42, status: PENDING}`, puts `42` on the queue and returns **202 Accepted** with `Location: /exports/42`. It took a few milliseconds.',
          'A worker takes `42` off the queue, sets `RUNNING`, builds the file, uploads it to object storage, then sets `DONE` with the file URL. If it throws, it sets `FAILED` with a reason, or re-queues with a delay for a transient error.',
          'The client calls **GET /exports/42** every few seconds. While not finished it receives `200 {status: RUNNING}` (with `Retry-After: 5`). When done it receives `200 {status: DONE, url: ...}`.',
          'If the queue is full when the POST arrives, the server returns **429** with `Retry-After`, instead of accepting a job it cannot run for an hour. This is back pressure.',
          'If the worker crashes mid-job and the message is redelivered, a second worker may start the same export. The job writes its file to a **deterministic key** (`exports/42.csv`), so running twice leaves one correct file: idempotent.',
        ],
      },
    },
    {
      heading: 'TCP, UDP, RPC and REST',
      paragraphs: [
        '**TCP** is a connection-oriented transport: a handshake sets up the connection, data arrives **in order** and **without loss** (lost packets are retransmitted), and the sender slows down when the network is congested. That reliability costs latency (the handshake, retransmission waits, head-of-line blocking) and is the right choice for almost everything: HTTP, databases, file transfer. **UDP** sends independent packets with no handshake, no ordering and no retransmission. It is faster and lighter, so it suits traffic where a late packet is worthless: live video, voice calls, game state, DNS queries, metrics. If you use UDP you handle loss yourself. (HTTP/3 builds a reliable transport on top of UDP to avoid TCP\'s head-of-line blocking.)',
        '**REST** models the system as **resources** identified by URLs and manipulated with standard HTTP verbs (GET, POST, PUT, DELETE), usually as JSON. It is human-readable, cacheable by HTTP infrastructure, works from any language and any browser, and is the default for public APIs. Its costs are verbose payloads and that it is resource-shaped, which fits actions like "approve this payment" awkwardly.',
        '**RPC** (remote procedure call, for example gRPC) models the system as **functions** you call across the network: `payments.Approve(request)`. It usually uses a compact binary format (Protocol Buffers) over HTTP/2 with a strict, generated contract, giving smaller messages, lower latency, streaming and type-safe clients. It is a good fit for **internal service-to-service** calls where you control both ends. It is less friendly to browsers and to casual debugging, and it makes it easy to forget that a remote call can fail and be slow, which a local method call cannot.',
        'A common split is REST (or GraphQL) at the edge for public and browser clients, and gRPC or messages between internal services. Whatever you choose, remember the first fallacy of distributed computing: **the network is not reliable**. Every remote call needs a timeout, and calls that change state need to be safe to retry.',
      ],
      callout: {
        tone: 'tip',
        title: 'Sync for answers, async for work',
        body: 'If the caller needs the result to continue and it is fast, call synchronously with a timeout. If the work is slow, bursty or can happen later, queue it, answer with 202, and design the status, retries and idempotency from the start.',
      },
    },
  ],
  takeaways: [
    'Asynchronous processing answers fast with the cheap part and does the heavy part on workers.',
    'A bounded queue with back pressure (reject, block or shed) beats an unbounded one that hides an outage.',
    '202 Accepted plus a pollable status resource is the standard shape for slow work.',
    'Jobs fail and repeat: track status, retry with backoff, dead-letter the hopeless, and make workers idempotent.',
    'TCP is ordered and reliable; UDP is faster and lossy, for traffic where late means useless.',
    'REST suits public and browser clients; RPC suits internal calls. Every remote call needs a timeout.',
  ],
  exercises: [
    {
      title: 'Make the export asynchronous',
      prompt:
        'An endpoint `POST /reports` currently builds a PDF in 30 to 90 seconds and returns it in the response, and the web tier runs out of threads under load. Redesign it: list the endpoints and status codes, the job states, what happens when the queue is full, what happens when a worker dies mid-job, and how the client learns the result. Then run the lab to build the job tracker.',
      hints: [
        'What status code means "accepted, not done"?',
        'What must be true of the worker so redelivery is harmless?',
        'Who is the client, and what can it support?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `POST /reports        -> 202 Accepted, Location: /reports/{id}, body {id, status: PENDING}
GET  /reports/{id}   -> 200 {status: PENDING|RUNNING|DONE|FAILED, url?, error?}, Retry-After while not done
Queue full           -> 429 Too Many Requests with Retry-After (back pressure), nothing is enqueued
Worker dies mid-job  -> the message is redelivered; the worker is idempotent (writes reports/{id}.pdf), so a
                        second run overwrites the same object; after N attempts the job goes to a dead-letter queue
Client learns result -> poll every few seconds (browser), or a webhook for server clients
Threads              -> the web tier now holds a thread for milliseconds, not a minute`,
        },
      ],
      explanation:
        'The thread problem disappears because the long work moved off the request path; the new problems (status, retries, duplicates) are the price, and each has a standard answer.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A job tracker behind a bounded queue: submit returns an id or rejects when full, workers move jobs through pending, running, done or failed, and failed jobs retry a limited number of times.',
    minutes: 40,
    steps: [
      'Run `./lab async-communication`. `JobTracker` is the in-process version of the 202-and-poll design. The worker is driven by calling `runNext()`, so the tests are deterministic.',
      '`submit(payload)` returns a new id (1, 2, 3...) and records the job as PENDING, or throws `QueueFullException` when `capacity` jobs are already waiting (pending, not running or finished).',
      '`runNext(worker)` takes the oldest pending job, marks it RUNNING, calls the worker, and records DONE with the result. If the worker throws, the job goes back to PENDING until it has failed `maxAttempts` times, then FAILED with the message. It returns false when nothing is pending.',
      '`status(id)` returns the current `Job` snapshot or throws `NoSuchElementException` for an unknown id.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A request triggers a 60-second video conversion. What should the endpoint return?',
      [
        '200 after the conversion ends',
        '202 with a job to poll',
        '204 with no content at all',
        '500 so the client retries',
      ],
      1,
      '202 Accepted means the work has been queued but is not done. The client polls the job resource, and no web thread is held for a minute.',
    ),
    q(
      'Spot the bug',
      'Under a traffic spike the service runs out of memory and latency climbs for minutes before it crashes. What is the design flaw?',
      [
        'Workers run too slowly always',
        'The queue is unbounded',
        'Jobs are retried too rarely',
        'The jobs are not logged',
      ],
      1,
      'An unbounded queue accepts everything, so the backlog and every job\'s wait grow without limit. Bounding the queue and rejecting with 429 pushes back on producers instead.',
      `private final Queue<Job> pending = new LinkedList<>();   // no limit

void submit(Job job) { pending.add(job); }`,
    ),
    q(
      'Predict the output',
      'A job is delivered twice because the worker crashed after doing the work but before acknowledging it. The worker charges a card each time it runs. What happens?',
      [
        'The card is charged twice',
        'The queue drops the second copy',
        'The second run is skipped safely',
        'The charge is rolled back for free',
      ],
      0,
      'Queues redeliver when no acknowledgement arrives, so the work can run twice. Without an idempotency key the second run charges again. Workers must be idempotent.',
    ),
    q(
      undefined,
      'Which traffic is the best fit for UDP rather than TCP?',
      [
        'Bank transfers between services',
        'Live voice where late packets are useless',
        'Downloading a large software update',
        'Database replication between nodes',
      ],
      1,
      'For a live call a retransmitted packet arrives too late to matter, so waiting for it only adds delay. The other examples need every byte in order.',
    ),
    q(
      undefined,
      'Which fits internal service-to-service calls best where you control both ends?',
      [
        'RPC with a generated contract',
        'Server-rendered HTML responses',
        'Unversioned query strings in URLs',
        'Browser cookies between services',
      ],
      0,
      'gRPC-style RPC gives compact messages, streaming and typed clients you can generate. Its weaker browser support matters less when both ends are your own services.',
    ),
  ],
  recall: [
    {
      prompt: 'Why make work asynchronous, and what does it cost?',
      answer:
        'The request does only the cheap part and queues the rest, so threads are not held for slow work, the queue absorbs bursts and workers scale independently. The cost: the result is not immediate (you need status, polling or callbacks), jobs can fail or run twice (retries, dead letters, idempotency) and queue depth must be monitored.',
    },
    {
      prompt: 'What is back pressure and what is the 202-and-poll pattern?',
      answer:
        'Back pressure bounds the queue and, when full, rejects (429/503 with Retry-After), blocks briefly or sheds work, instead of accepting jobs it cannot finish. 202-and-poll: POST returns 202 Accepted with a job id and Location; the client polls GET /jobs/{id} for PENDING, RUNNING, DONE or FAILED.',
    },
    {
      prompt: 'Compare TCP vs UDP and REST vs RPC in a sentence each.',
      answer:
        'TCP is ordered and reliable with handshake and retransmission; UDP is connectionless and lossy but low latency, for live or disposable traffic. REST is resource-and-verb over HTTP/JSON, cacheable and universal, good for public APIs; RPC calls remote functions with a compact generated contract, good for internal calls.',
    },
  ],
};
