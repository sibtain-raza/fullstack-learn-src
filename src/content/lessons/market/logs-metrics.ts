import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const logsMetrics: LessonSource = {
  id: 'mk-logs-metrics',
  title: 'Logs and metrics: structured logging with correlation ids, redaction and bounded-cardinality Prometheus metrics',
  level: 'Advanced',
  summary:
    'Make the running system explain itself: write structured JSON logs that carry a request id and trace id and never contain a secret, and record Prometheus counters and histograms whose labels cannot explode, so that "is it slow, and for whom?" is answered by data instead of guessing.',
  objectives: [
    'Explain the three pillars (logs, metrics, traces) and what question each one answers best',
    'Write structured logs with slog, correlation ids from the context, and redaction of secrets',
    'Record counters, gauges and histograms with Prometheus and choose bucket boundaries around a latency target',
    'Prevent a cardinality explosion by labelling with the route pattern, never the raw path, and read the real metric output',
  ],
  sections: [
    {
      heading: 'Three questions, three tools',
      paragraphs: [
        'When the marketplace misbehaves at 3 am you need answers fast: Is something wrong? Where? Why? **Observability** is the property that lets you answer those questions about a running system **without shipping new code**, from the data it already emits. Three kinds of data do different jobs. **Metrics** are numbers aggregated over time (requests per second, the 99th percentile of latency, the length of the outbox backlog): cheap, small, great for "is something wrong?" and for alerting and dashboards, but they cannot tell you about one specific request. **Logs** are timestamped records of discrete events: expensive per event, rich in detail, and the place you look for "what exactly happened to this request?". **Traces** follow one request across services and show where its time went (next lesson).',
        'The usual workflow uses all three in order. An **alert** fires from a metric ("5xx rate above 1.4% for an hour"). A **dashboard** narrows it ("only `/orders/{id}/pay`, and only since the 14:05 deploy"). A **trace** of a slow or failing request shows which hop is guilty ("the payments call spent 8 seconds waiting"). The **logs** for that request id say why ("provider returned 503: breaker open"). Each step is only possible if the data was **joinable**: the same request id and trace id appear in the metric exemplars, the trace and the log lines.',
        'Observability is a feature to design, not something added at the end. The cost of the data is real (storage, query cost, and the engineering time to keep it useful), so the question for each signal is: **what decision will this let someone make?** A log line nobody will ever query, or a metric with a label nobody will ever slice by, is cost with no benefit.',
      ],
    },
    {
      heading: 'Structured logs: events as data',
      paragraphs: [
        'A traditional log line is a sentence: `2026-11-20 21:40:12 GET /products/7 404 3ms`. A human can read it, and a machine can only read it by guessing a pattern with a regular expression that breaks when someone rewords the message. A **structured** log line is a record of key-value pairs, one JSON object per line: `{"msg":"request","method":"GET","status":404,"ms":3,"request_id":"demo-123"}`. A log system can then filter, count and graph by any field. Go\'s `log/slog` produces this out of the box: `log.InfoContext(ctx, "request", "method", r.Method, "status", code)`.',
        'The marketplace logger adds three things. **Correlation ids**: a `ContextHandler` wraps the JSON handler and, for every record logged with a context, adds `request_id` and, when a span is active, `trace_id` and `span_id`. The access log line from a real run shows all of them: `"request_id":"demo-123","trace_id":"b59ec06db85573727cee597925c44fc3","span_id":"52aa7aeda9e66bbf"`. Searching for the request id in the log system now returns every line any service wrote for that request, and the trace id jumps to its trace. For this to work, **always log with the request\'s context** (`InfoContext`, not `Info`).',
        '**Redaction**: a `ReplaceAttr` function inspects every attribute and replaces the value with `[redacted]` when the key contains `password`, `token`, `authorization`, `secret`, `cookie`, `card`, `api_key` or a signature header. Logs are copied to a log service, to backups, to an engineer\'s laptop during an investigation, and retained for months, so a password or a token that reaches a log has effectively been published. The test logs a password and an Authorization header and asserts that neither value appears anywhere in the output, while ordinary fields (email, attempt count) survive. Redaction by key name is a safety net, not a licence: also keep secrets out of **values** (never `log.Info("request", "body", string(body))`) and out of error messages that echo input. Treat personal data (emails, addresses) with the same care and apply a retention limit.',
        '**Levels and volume**: `DEBUG` for development detail, `INFO` for notable events (one access line per request is fine), `WARN` for something unexpected that was handled (a retry, a fallback), `ERROR` for something that needs a human. Do not log inside tight loops, do not log the same error at every layer as it propagates (log it once, where it is handled), and make errors carry **context** with `%w` wrapping so a single log line explains the chain. If logs are your only signal you will eventually be paged by a cost alert; counting with a metric is thousands of times cheaper than logging each event.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/obs/logging.go',
          code: `// ContextHandler adds request_id, trace_id and span_id to every record logged with a context that has them.
func (h ContextHandler) Handle(ctx context.Context, r slog.Record) error {
	if id, ok := ctx.Value(ridKey{}).(string); ok && id != "" {
		r.AddAttrs(slog.String("request_id", id))
	}
	if sc := trace.SpanContextFromContext(ctx); sc.IsValid() {
		r.AddAttrs(slog.String("trace_id", sc.TraceID().String()), slog.String("span_id", sc.SpanID().String()))
	}
	return h.Handler.Handle(ctx, r)
}

var sensitive = []string{"password", "token", "authorization", "secret", "cookie", "card", "api_key", "psp-signature"}

func redact(_ []string, a slog.Attr) slog.Attr {
	k := strings.ToLower(a.Key)
	for _, s := range sensitive {
		if strings.Contains(k, s) {
			return slog.String(a.Key, "[redacted]")
		}
	}
	return a
}`,
        },
      ],
    },
    {
      heading: 'Metrics with Prometheus, and the cardinality trap',
      paragraphs: [
        'Prometheus works by **scraping**: your service exposes `/metrics` as plain text and the server fetches it every 15 seconds. The data model is a **time series** per unique combination of a metric name and its **labels**. Three metric types cover most needs. A **counter** only goes up (`http_requests_total`) and you graph its rate. A **gauge** goes up and down (`http_requests_in_flight`, the outbox backlog, the number of open streams). A **histogram** counts observations into buckets (`http_request_duration_seconds_bucket{le="0.3"}`) so the server can compute percentiles across all instances; this is why percentiles are computed from histograms and never averaged from per-instance percentiles, which is mathematically meaningless.',
        '**Choose histogram buckets around your target.** The marketplace\'s latency objective is 300 ms, so the boundaries include `0.2`, `0.3` and `0.5`: the fraction of requests under 300 ms is read exactly from one bucket instead of interpolated between two distant ones. Default buckets that do not include your threshold make an SLO either approximate or impossible to measure.',
        'The trap that takes down monitoring systems is **label cardinality**. Each distinct label value combination is a separate series in memory and on disk. Label requests with the **raw path** (`/products/3c345d85-...`) and a million product ids make a million series: Prometheus runs out of memory and the dashboard that was meant to help you is the next thing to fail. The same goes for user ids, email addresses, order ids and error messages as labels. The marketplace middleware labels with the **route pattern** from the router (`/products/{id}`) and the **status class** (`2xx`, `4xx`, `5xx`), and paths that match no route all share one label, `unmatched`. The test sends **1,000 different product ids and 50 scanner paths** and counts the series for `http_requests_total`: exactly **2** (one pattern, one `unmatched`). Rule of thumb: the possible values of a label must be a small, **fixed** set, ideally under a hundred, and never derived from user input.',
        'The metrics output from a real run shows what you get: `http_requests_total{code="4xx",method="GET",route="/products/{id}"} 1` and `http_request_duration_seconds_count{method="POST",route="/auth/register"} 1`. Keep `/metrics` on the **admin** listener with `pprof`, not the public port; the metric names and label values reveal your endpoints and traffic. Beyond HTTP, export the numbers specific to this system: the **outbox lag** (age of the oldest pending event), the **job queue** depth and dead count, the **circuit breaker state**, the **cache hit ratio** and the **database pool** usage. These "business and internals" metrics catch problems the HTTP numbers cannot, such as a stuck relay while every request still returns 200.',
      ],
      walkthrough: {
        title: 'How one request becomes a metric',
        steps: [
          'A request `GET /products/3c34...` enters the router. The metrics middleware increments the in-flight gauge and records the start time.',
          'The handler runs and returns a 404. The middleware\'s status-recording writer saw the status code.',
          'After the handler returns, chi has filled in the matched route. The middleware reads `RoutePattern()`, which is `/products/{id}`, never the raw path.',
          'It increments `http_requests_total{method="GET",route="/products/{id}",code="4xx"}` and observes the duration into `http_request_duration_seconds{method="GET",route="/products/{id}"}`, then decrements the in-flight gauge.',
          'Every 15 seconds Prometheus scrapes `/metrics` on the admin port and stores the new values, so a thousand different ids still produce one series.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Measure what users feel, from the edge',
        body: 'A service that returns 200 to its own health check can still be failing users: a bad deploy, a broken dependency, a slow page. Alert on what a user experiences (the share of requests that succeed quickly, measured at the gateway or the load balancer) rather than on CPU, which is a cause and not an experience.',
      },
    },
  ],
  takeaways: [
    'Metrics tell you something is wrong, traces show where, and logs say why; they only help together if they share a request id and trace id.',
    'Use structured JSON logs through slog, log with the request context so ids are attached, and log an event once where it is handled.',
    'Redact secrets by key name in the logger, never log request bodies or tokens in values, and treat logs as published data kept for months.',
    'Counters rise, gauges move both ways, histograms feed percentiles; pick bucket boundaries at your latency target so an SLO is read exactly.',
    'Label with route patterns and status classes only; a label derived from user input explodes cardinality (1,000 ids and 50 junk paths made 2 series).',
  ],
  recall: [
    {
      prompt: 'What question does each of metrics, logs and traces answer best?',
      answer: 'Metrics: is something wrong and how bad. Traces: where in the request path is the time or error. Logs: what exactly happened, with detail.',
    },
    {
      prompt: 'Why log with InfoContext rather than Info?',
      answer: 'The context carries the request id and trace id, which the handler attaches to the record. Without it the line cannot be correlated with its request or trace.',
    },
    {
      prompt: 'What is a cardinality explosion and how does the middleware avoid it?',
      answer: 'Labels with unbounded values (raw paths, ids) create a series per value and overwhelm Prometheus. The middleware labels with the route pattern and status class, and unmatched paths share one label.',
    },
    {
      prompt: 'Why choose histogram buckets that include the SLO threshold?',
      answer: 'Then the fraction of requests under the target is read exactly from one bucket rather than interpolated between distant ones.',
    },
  ],
  exercises: [
    {
      title: 'Export the outbox lag and the breaker state as gauges',
      prompt:
        'Add two gauges to `obs.Metrics`: `outbox_lag_seconds` (the age of the oldest unpublished event, from `outbox.Lag`) and `circuit_breaker_open{name}` (1 when open, 0 otherwise). Use Prometheus **gauge functions** (`NewGaugeFunc`) so the value is computed at scrape time, not on a timer. Test with a fake lag source returning 42 seconds and a breaker you force open, and assert both values appear with the right numbers in the `/metrics` text.',
      hints: [
        '`prometheus.NewGaugeFunc(opts, func() float64 { ... })` evaluates the function every time `/metrics` is scraped.',
        'For the breaker use `NewGaugeFunc` with `ConstLabels: prometheus.Labels{"name": name}`, returning 1 when `b.State() == "open"`.',
        'Gather with `m.Registry.Gather()` or render the handler and search the text for `outbox_lag_seconds 42`.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/obs/gauges.go',
          code: `// RegisterLag exposes how long the oldest unpublished event has waited. A growing value means the relay is stuck,
// even while every HTTP request still returns 200.
func (m *Metrics) RegisterLag(lag func() time.Duration) {
	m.Registry.MustRegister(prometheus.NewGaugeFunc(prometheus.GaugeOpts{
		Name: "outbox_lag_seconds", Help: "Age of the oldest event not yet published.",
	}, func() float64 { return lag().Seconds() }))
}

// RegisterBreaker exposes 1 while the named breaker is open, 0 otherwise.
func (m *Metrics) RegisterBreaker(name string, state func() string) {
	m.Registry.MustRegister(prometheus.NewGaugeFunc(prometheus.GaugeOpts{
		Name: "circuit_breaker_open", Help: "1 if the circuit breaker is open.",
		ConstLabels: prometheus.Labels{"name": name},
	}, func() float64 {
		if state() == "open" {
			return 1
		}
		return 0
	}))
}`,
        },
      ],
      explanation:
        'A gauge function reads the current truth at scrape time, so it cannot go stale, and these two numbers expose failures (a stuck relay, a dead provider) that request metrics alone would hide.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A logger with request and trace ids and redaction, and Prometheus metrics with route-pattern labels in your marketplace, with tests for correlation ids, hidden secrets, exactly two series after 1,000 ids and 50 junk paths, and a /metrics output you capture from a real run.',
    minutes: 110,
    steps: [
      'Write `NewLogger` with a `ContextHandler` and a `ReplaceAttr` redaction list; test that ids appear, a password and an Authorization header are replaced and ordinary fields survive.',
      'Write the metrics middleware with a counter, a latency histogram with a 0.3 bucket and an in-flight gauge; label by `RoutePattern()` and status class, with one shared label for unmatched paths.',
      'Write the cardinality test (1,000 ids and 50 junk paths must produce 2 series) and a test that `/metrics` contains the bucket line and the in-flight gauge.',
      'Run the service with `MARKET_ADMIN_ADDR` set, send a few requests, and paste one access-log line and the matching `/metrics` lines into `OBSERVABILITY.md`; add the outbox lag and breaker gauges from the exercise.',
    ],
  },
  quiz: [
    q(
      undefined,
      'An alert says the 5xx rate is high. Which signal best shows which endpoint is responsible?',
      [
        'Metrics broken down by route label',
        'A single trace of one slow request',
        'The CPU graph of one application server',
        'The text of the most recent error log',
      ],
      0,
      'Metrics aggregate across all requests and can be sliced by route, which is exactly the "where in the system" narrowing step.',
    ),
    q(
      undefined,
      'A developer labels http_requests_total with the raw URL path. What is the likely result in production?',
      [
        'A cardinality explosion that overloads Prometheus',
        'More accurate dashboards for each product page',
        'No change, because labels are free to add anywhere',
        'Lower memory use because paths are short strings',
      ],
      0,
      'Every distinct path becomes its own time series. With ids in the path the number is unbounded and the metrics system runs out of memory.',
    ),
    q(
      undefined,
      'Why do the logs need the request id and trace id on every line?',
      [
        'So all records of one request can be found and linked to its trace',
        'So the log files are smaller and cheaper to store long term',
        'So that the JSON handler can validate the shape of each line',
        'So that log lines can be sorted by when they were written',
      ],
      0,
      'A shared id is what lets you go from an alert to a trace to the exact log lines of one request.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this log statement?',
      [
        'It writes the request body, which can contain a password',
        'It uses structured fields instead of a formatted message',
        'It logs at the INFO level for every single request made',
        'It passes the request context as the first argument given',
      ],
      0,
      'Key-based redaction cannot see a secret inside a value. Never log whole request bodies or tokens.',
      `log.InfoContext(r.Context(), "login attempt",
	"body", string(body), // {"email":"ana@example.com","password":"hunter2"}
	"status", status)`,
    ),
    q(
      undefined,
      'The latency target is 300 ms. Which histogram buckets make the SLO exact?',
      [
        'Buckets that include a 0.3 second boundary',
        'The default buckets from the client library',
        'One bucket per millisecond up to ten seconds',
        'Only a single bucket at one second and above',
      ],
      0,
      'With a bucket at 0.3, the share of requests under 300 ms is read directly from that bucket instead of being interpolated.',
    ),
    q(
      undefined,
      'Why compute percentiles from histograms rather than average each instance\'s p99?',
      [
        'Averages of percentiles are not the percentile of the combined traffic',
        'Histograms use less memory than averages in every single case',
        'Percentiles cannot be calculated on a single application server',
        'Prometheus does not store plain numbers, only histogram buckets',
      ],
      0,
      'A percentile is a property of the whole distribution. Combining buckets across instances preserves it; averaging per-instance percentiles does not.',
    ),
  ],
};
