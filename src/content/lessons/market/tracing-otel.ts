import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const tracingOtel: LessonSource = {
  id: 'mk-tracing-otel',
  title: 'Distributed tracing with OpenTelemetry: one request across services, queries and Kafka',
  level: 'Advanced',
  summary:
    'Follow a single checkout from the gateway through services, database queries and a Kafka consumer: spans and parent-child links, W3C trace context propagation over HTTP and message headers, naming spans by route, sampling, and the habits (always pass the context) that make a trace complete.',
  objectives: [
    'Describe a trace, a span, the parent-child relationship and the context that carries them',
    'Propagate trace context over HTTP and in Kafka record headers so both sides join one trace',
    'Instrument database calls as child spans, name spans by route, and record errors on spans',
    'Choose a sampling strategy and explain what a trace cannot tell you',
  ],
  sections: [
    {
      heading: 'What a trace is',
      paragraphs: [
        'A metric says the checkout is slow. It does not say why, because one checkout touches the gateway, the orders service, PostgreSQL, the payments service and a payment provider. **Distributed tracing** records the path of one request through all of them. A **trace** is the whole story of one request, identified by a 16-byte **trace id**. It is made of **spans**: each span is one unit of work (an HTTP handler, a database query, a call to another service) with a name, a start time, a duration, a **span id**, and a **parent span id** that links it to the span that caused it. Drawn on a timeline, the spans form a tree, and the widest bar is where the time went.',
        'We recorded a real trace of a request that passes through two services. Its four spans were: `GET /checkout` (the gateway\'s server span, the root, with no parent), `HTTP GET` (the gateway\'s **client** span for the outgoing call), `GET /orders/1` (the orders service\'s server span, whose parent is the gateway\'s client span) and `db.query` (a child of the orders span). All four share one trace id. That chain, **server span, client span, server span, query span**, is the shape of nearly every trace, and reading it is the skill: find the longest span, then ask what its children were doing.',
        '**OpenTelemetry** (OTel) is the vendor-neutral standard for this: an API your code calls to create spans, an SDK that samples and batches them, **exporters** that send them to a backend (Jaeger, Tempo, Honeycomb, a cloud service), and **propagators** that carry the context between processes. Instrumenting with OTel means you can change the backend without touching application code, which is why the marketplace uses it rather than a vendor library.',
      ],
    },
    {
      heading: 'Context propagation: how two services join one trace',
      paragraphs: [
        'A trace crosses a process boundary only if the **trace context** travels with the request. The standard is **W3C Trace Context**: a header named `traceparent` containing the version, the trace id, the id of the caller\'s span (which becomes the new span\'s parent) and a flags byte (sampled or not). The caller\'s HTTP client **injects** the header; the callee\'s server handler **extracts** it and starts its span as a child. In Go, the `otelhttp` package does both: `otelhttp.NewHandler` wraps a server handler, and `otelhttp.NewTransport` wraps a client. All services must use the **same propagation format**, or the trace breaks at the first boundary that disagrees.',
        'Inside one process the trace context lives in the `context.Context`. That is the strongest reason for the rule you have followed all course: **pass `ctx` into every function that does I/O**. A function that calls the database with `context.Background()` instead of the request\'s context creates a query span with **no parent**, and the trace shows a hole: the query appears in a separate, orphan trace, or not at all. The same goes for goroutines (pass the context in) and for outgoing HTTP calls (`http.NewRequestWithContext(ctx, ...)`). In the test the gateway builds its outgoing request with the incoming request\'s context, which is exactly what makes the orders span hang under it.',
        'Asynchronous hops need manual propagation because there is no HTTP header to carry the context. For Kafka, the producer **injects** the current trace context into the record\'s **headers** and the consumer **extracts** it before starting its span, so the consumer\'s work appears in the same trace as the checkout that caused it, even though it runs seconds later in another process. The marketplace `KafkaCarrier` adapts a record\'s headers to OTel\'s carrier interface, and the test shows the consumer span has the producer\'s trace id and the producer span as its parent, with the context in a `traceparent` header. The same technique works for job queues (store the context in the job row), and for SQS (message attributes). Note the alternative: for a **fan-out** (one event, many consumers) or a batch, use span **links** instead of a parent, because the consumer is related to many causes rather than a child of one.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/obs/tracing.go',
          code: `// InjectKafka stores the current trace in the record so the consumer's span joins the producer's trace.
func InjectKafka(ctx context.Context, rec *kgo.Record) { Propagator.Inject(ctx, KafkaCarrier{rec}) }

// ExtractKafka returns a context carrying the trace the producer started.
func ExtractKafka(ctx context.Context, rec *kgo.Record) context.Context {
	return Propagator.Extract(ctx, KafkaCarrier{rec})
}

// PgxTracer turns every database statement into a child span of the request that issued it.
func (PgxTracer) TraceQueryStart(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryStartData) context.Context {
	ctx, _ = Tracer().Start(ctx, "db.query", trace.WithSpanKind(trace.SpanKindClient),
		trace.WithAttributes(attribute.String("db.system", "postgresql"), attribute.String("db.statement", d.SQL)))
	return ctx
}`,
        },
      ],
      walkthrough: {
        title: 'A checkout from the browser to the notification',
        steps: [
          'The gateway receives `POST /checkout` with no `traceparent`, so `otelhttp` starts a **new trace**: a root server span with a fresh trace id. The request id is also set.',
          'The gateway calls the orders service with a context-carrying HTTP client. The client span is created as a child of the server span, and a `traceparent` header with the trace id and the **client span id** is added to the request.',
          'The orders service extracts the header and starts its server span as a **child of that client span**. Its `pgx` tracer opens a `db.query` span for each statement, each a child of the orders span, and the slow one is visible by its width.',
          'When checkout commits, the outbox relay later publishes `order paid`. The relay injects the current trace context into the Kafka record headers (the context was stored with the event).',
          'The notification consumer extracts the headers and starts its span as a child of the publishing span. In the trace viewer the email sent seconds later appears under the same trace id as the original click.',
        ],
      },
    },
    {
      heading: 'Spans in practice: names, attributes, errors and sampling',
      paragraphs: [
        '**Name spans by what the work is, not by its inputs.** A span named `GET /products/3c345d85-...` is unique to one request, so the backend cannot group or aggregate them, and cardinality (the same trap as metric labels) swells its index. Name it `GET /products/{id}`. The router knows the pattern only **after** matching, so the marketplace middleware `NameSpanByRoute` renames the span once the handler returns; the test sends four requests for four different ids and gets **four spans with one name**, `GET /products/{id}`. Put the variable parts in **attributes** (`order.id`, `http.status_code`) where they can be searched but do not define identity.',
        '**Attributes and events** make a span useful: the database system and statement, the HTTP status, the number of rows, a cache hit or miss. Be careful about **what you record**. The `db.statement` attribute holds the SQL text with placeholders (`WHERE email = $1`), not the parameter values, which is the safe default; recording argument values or request bodies puts personal data and secrets into your trace backend. Record **errors** with `span.RecordError(err)` and `span.SetStatus(codes.Error, ...)` so failing spans are highlighted and can be filtered; the pgx tracer does this when a query fails.',
        '**Sampling** controls cost. Recording every span of every request at scale is expensive in CPU, network and storage, so you keep a fraction. **Head-based sampling** decides at the start of the trace (keep 10%): simple and cheap, but it will often drop exactly the rare slow or failing request you wanted. `ParentBased(TraceIDRatioBased(0.1))` makes the decision at the root and has every downstream service **follow the parent\'s decision** (the `sampled` flag in `traceparent`), so you never get half a trace. **Tail-based sampling** decides after the trace is complete (in a collector), keeping all errors and all slow traces plus a sample of the rest; it needs more infrastructure but answers "show me the failures". Start with head sampling at a modest rate and always sample errors if your tooling allows.',
        'Know the limits. A trace shows **one request\'s** path, so it cannot show a pattern across millions (that is a metric\'s job) nor explain **why** a function took 400 ms inside one span (that is a profile\'s job: the `pprof` lesson). Traces are only as complete as the instrumentation and the context passing: a call made with the wrong context, a library with no instrumentation, or a service that does not propagate leaves a gap. Treat a gap as a bug to fix, and check completeness with a test like the two-service one, which fails if the trace splits.',
      ],
      callout: {
        tone: 'tip',
        title: 'Put the trace id where people will find it',
        body: 'Return the trace id in an error response header (or in the error body for support), and keep it in the log lines (the logger does this automatically). A customer who reports "my checkout failed at 14:05, reference 5f3a..." gives an engineer the trace in one click instead of an hour of searching.',
      },
    },
  ],
  takeaways: [
    'A trace is the story of one request: spans linked by parent ids under one trace id; read it by finding the widest span and asking what its children did.',
    'Services join a trace through the W3C traceparent header (otelhttp injects and extracts it); every service must use the same propagator.',
    'Pass the context everywhere (database calls, goroutines, outgoing requests) or the trace has holes; for Kafka, inject into and extract from record headers.',
    'Name spans by route pattern, not raw URL (four ids gave one name), put variable parts in attributes, never record secrets or parameter values, and record errors on spans.',
    'Sample to control cost, with parent-based head sampling so traces stay whole, or tail-based sampling to keep errors and slow traces; know that traces show one request, not patterns or in-function time.',
  ],
  recall: [
    {
      prompt: 'What does the traceparent header carry and who sets it?',
      answer: 'The trace id, the calling span id (the new span\'s parent) and a sampled flag. The caller\'s client injects it and the callee\'s server extracts it.',
    },
    {
      prompt: 'Why does calling the database with context.Background() break a trace?',
      answer: 'The query span has no parent, so it appears in an orphan trace or not at all; the request\'s context carries the active span that the query should hang under.',
    },
    {
      prompt: 'How does a Kafka consumer join the producer\'s trace?',
      answer: 'The producer injects the trace context into the record headers; the consumer extracts it and starts its span from the extracted context.',
    },
    {
      prompt: 'Why name a span "GET /products/{id}" rather than the raw path?',
      answer: 'A name per URL makes every span unique, so a backend cannot group them and its index grows. The pattern groups requests, and the id goes in an attribute.',
    },
  ],
  exercises: [
    {
      title: 'Propagate the trace through the outbox into the consumer',
      prompt:
        'The outbox relay publishes events long after the request ended, so the request\'s context is gone. Store the trace context with the event: add a `trace` text column to `outbox` and have `outbox.AddEvent` save `traceparent` from the **caller\'s context**; have the relay put it into the Kafka record headers with the same header name. Write a test: create an event inside a span, publish it, consume the record with `ExtractKafka`, start a span, and assert it has the original trace id and that the consumer span\'s parent is the span that wrote the event.',
      hints: [
        'Use `obs.Propagator.Inject(ctx, propagation.MapCarrier(m))` to put the context into a `map[string]string`, then store `m["traceparent"]` in the column.',
        'On publish, create the record and set the header `traceparent` from the stored value; `ExtractKafka` then reads it.',
        'A span writing the event is the parent: assert `consumerSpan.Parent().SpanID() == writerSpan.SpanContext().SpanID()`.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/outbox/trace.go',
          code: `// traceparentOf returns the W3C traceparent for the span active in ctx, or "" if there is none.
func traceparentOf(ctx context.Context) string {
	carrier := propagation.MapCarrier{}
	obs.Propagator.Inject(ctx, carrier)
	return carrier["traceparent"]
}

// In AddEvent: INSERT ... (aggregate, aggregate_id, kind, payload, trace) VALUES (..., $5) with traceparentOf(ctx).
// In the Kafka publisher: rec.Headers = append(rec.Headers, kgo.RecordHeader{Key: "traceparent", Value: []byte(e.Trace)}).
// In the consumer: ctx := obs.ExtractKafka(ctx, rec); ctx, span := obs.Tracer().Start(ctx, "consume order.paid").`,
        },
      ],
      explanation:
        'The event outlives the request, so the trace context has to be stored with it, exactly like the payload. Then the work done by a consumer minutes later still appears under the checkout that caused it.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'OpenTelemetry tracing in your marketplace: server spans with the caller\'s trace continued, spans named by route, a pgx tracer producing query spans, trace context carried in Kafka headers, and a test with two in-process services proving one request is one trace.',
    minutes: 120,
    steps: [
      'Create a tracer provider with an in-memory span recorder for tests and install the W3C propagator; wrap handlers with `otelhttp.NewHandler` and the outgoing client with `otelhttp.NewTransport`.',
      'Write the two-service test (gateway calling orders over HTTP with the request context) and assert four spans, one trace id, and the parent-child chain server, client, server, query.',
      'Add `NameSpanByRoute` and a test that four product ids produce four spans with one name; add the pgx tracer and confirm query spans appear under a request.',
      'Write `KafkaCarrier`, `InjectKafka` and `ExtractKafka` and the test that a consumer span continues the producer\'s trace; run the service with stdout tracing and read one real trace.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A request passes gateway, orders and a database. What links the three spans into one trace?',
      [
        'A shared trace id carried by the traceparent header and context',
        'A shared server clock that stamps every span at the same time',
        'A shared database table that stores all the spans together',
        'A shared log file that every service appends its spans to',
      ],
      0,
      'The trace id travels with the request: over HTTP in traceparent and inside a process in the context.',
    ),
    q(
      undefined,
      'A handler calls the database with context.Background(). What does the trace show?',
      [
        'A missing or orphaned query span that has no parent request',
        'A query span nested correctly under the request\'s own span',
        'Two copies of the query span, one for each of the contexts',
        'An error on the request span because the context was lost',
      ],
      0,
      'Only the request\'s context carries the active span. A fresh background context starts an unrelated trace, leaving a hole in the real one.',
    ),
    q(
      undefined,
      'Which span name is best for an HTTP request to /products/3c345d85-9f2a?',
      [
        'GET /products/{id}',
        'GET /products/3c345d85-9f2a',
        'GET all products request',
        'request 1747382910',
      ],
      0,
      'A route-pattern name groups all such requests. Raw URLs make each span unique and bloat the trace backend\'s index.',
    ),
    q(
      'Spot the bug',
      'Why will the notification consumer\'s span not appear under the checkout trace?',
      [
        'The trace context is not injected into the Kafka record headers',
        'The record uses a key so all events reach a single partition',
        'The span is started with a name that contains a space in it',
        'The consumer commits the offset after handling the record',
      ],
      0,
      'Asynchronous hops have no HTTP header, so the producer must inject the context into the record headers and the consumer extract it.',
      `rec := &kgo.Record{Topic: "market.events", Key: key, Value: value}
client.ProduceSync(ctx, rec) // nothing was injected into rec.Headers

// consumer
ctx, span := tracer.Start(context.Background(), "consume order.paid") // starts a brand new trace`,
    ),
    q(
      undefined,
      'You sample 10% of traces at the root. A downstream service decides on its own whether to keep its spans. What goes wrong?',
      [
        'Traces become partial, with some services\' spans missing',
        'The sampling rate rises to one hundred percent of the traces',
        'The root service is no longer able to export any spans at all',
        'Nothing, because every service keeps the same random traces',
      ],
      0,
      'Independent decisions give half-traces. Parent-based sampling makes downstream services follow the root\'s sampled flag.',
    ),
    q(
      undefined,
      'Which question is a trace the wrong tool for?',
      [
        'Which function inside one span burned the CPU time',
        'Which downstream call made one slow request slow',
        'Which services a single failing request had passed through',
        'How long a request waited for its database query to return',
      ],
      0,
      'A span\'s duration says a function was slow, not why. A CPU profile (pprof) explains the time inside it.',
    ),
  ],
};
