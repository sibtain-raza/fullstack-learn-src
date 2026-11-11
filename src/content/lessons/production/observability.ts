import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const observability: LessonSource = {
  id: 'observability',
  title: 'Logs, metrics and traces',
  level: 'Intermediate',
  summary:
    'How to find out what a running system is doing without attaching a debugger. Structured logs with correlation ids, metrics that answer the questions that matter (rate, errors, duration), distributed traces, and alerts that page a person only for symptoms users would notice.',
  objectives: [
    'Emit structured logs that carry a correlation id through a request, and avoid logging secrets',
    'Choose metrics with the RED method, read latency as percentiles, and keep label cardinality low',
    'Define an SLO and error budget, and alert on symptoms and burn rate instead of causes',
  ],
  sections: [
    {
      heading: 'Three kinds of evidence',
      paragraphs: [
        'In development you find a bug by running the code under a debugger. In production you cannot: the system is running on machines you cannot pause, serving users you must not disturb, and the failure may have happened an hour ago. **Observability** is the property of a system that lets you answer "what is it doing, and why is it misbehaving?" from the outside, using what it emits. Three kinds of signal do this, and each answers a different question.',
        '**Logs** are a record of discrete events: "order 7 was rejected because the stock was 0". They give you detail about one thing that happened. **Metrics** are numbers aggregated over time: requests per second, error rate, 95th-percentile latency, queue depth. They tell you **that** something is wrong and how big the problem is, cheaply, across everything. **Traces** follow one request through every service it touched, showing where the time went. Together they form a path: a metric alerts you that errors rose at 14:05, a trace shows that the slow step is the payment call, and the logs for that request show the provider\'s error message.',
        'None of them is free. Each costs storage, money and developer time, and an unread dashboard or an alert nobody trusts is worse than none. The goal is not to collect everything. It is to be able to answer the questions you will actually ask during an incident, and to be told about problems before your users tell you.',
      ],
    },
    {
      heading: 'Logs are events, not prose',
      paragraphs: [
        'A log line such as `Order placed for asha, total 49.99` is readable by a person and almost useless to a machine. To find every order over 40 euros you must write a regular expression against a sentence somebody may reword next week. **Structured logging** writes each event as a record with named fields, usually one JSON object per line: `{"time":"...","level":"INFO","service":"orders","message":"order placed","orderId":7,"customer":"asha","totalCents":4999,"traceId":"..."}`. A log platform can then filter by `orderId`, graph `totalCents`, and group by `level` without parsing prose.',
        'Include on every line the fields you will filter by: a precise timestamp, the **level**, the service and environment, the **message** (a short constant phrase), the relevant ids, and the **correlation id** (below). Put variable data in fields and keep the message constant, so that identical events group together.',
        'Use levels with discipline. `ERROR` means something failed that needs attention and probably a person: do not log an expected condition (a user mistyping a password) as an error, or the real ones drown. `WARN` is something unexpected the system handled. `INFO` is the business events worth a record (order placed, job finished), at a modest volume. `DEBUG` and `TRACE` are for development and are switched on for a package while investigating, as the troubleshooting lesson showed. Log at **boundaries** (a request arrives, a decision is made, a remote call fails), and log an exception **once**, at the place where it is finally handled, with its stack trace and cause.',
        'Treat logs as **public to everyone who can read the log platform**. Never log passwords, tokens, full card numbers, or personal data you do not need. Mask or omit sensitive fields at the source, and review new log statements as you would new endpoints. A secret written to a log has been leaked to your logging vendor, your backups and every engineer\'s screen.',
      ],
    },
    {
      heading: 'Correlation: one id for one request',
      paragraphs: [
        'A single user action touches many log lines, and in a busy service those lines are interleaved with thousands of others from concurrent requests. The tool that restores order is a **correlation id** (a request id, or a trace id): a value generated when a request enters the system, attached to **every** log line it causes, and passed along to every service it calls. Searching for that one value then returns the complete story of that request across every machine, in order.',
        'In Java the usual mechanism is the **MDC** (mapped diagnostic context): a per-thread map that the logging framework adds to each line automatically. A filter at the edge puts the id into the MDC when a request begins and **removes it when the request ends**. That last step matters on pooled threads: a thread is reused for the next request, so an id left behind would be stamped on someone else\'s logs. The id must also travel outward: the HTTP client adds it as a header (`X-Request-Id`, or the W3C `traceparent`), and the next service reads it into its own MDC instead of making a new one. Work handed to another thread, such as an executor, loses the MDC unless you copy it across explicitly.',
      ],
      walkthrough: {
        title: 'Following one failed checkout',
        steps: [
          'A request reaches the API gateway with no id. A filter generates `req-8f2a`, stores it in the MDC, and every log line from this thread now carries `"requestId":"req-8f2a"`.',
          'The orders service calls the payments service over HTTP. The HTTP client reads the id from the MDC and sends it as the header `X-Request-Id: req-8f2a`.',
          'The payments service has the same filter. It finds the header, **reuses** the id and puts it in its own MDC, so its log lines also say `req-8f2a` instead of inventing a new identity.',
          'Payments fails with "card declined" and returns 402. Orders logs a `WARN` with the same id and answers the user with an error.',
          'The user complains. Support searches the log platform for `req-8f2a` and sees, in time order, the gateway line, the orders lines and the payments line, from three services, with the cause visible.',
          'When the request finishes, each filter **clears** the MDC. If it did not, the next request handled by the same thread would appear in the logs under `req-8f2a`.',
        ],
      },
    },
    {
      heading: 'Metrics that answer questions',
      paragraphs: [
        'A metric is a number tracked over time. Collecting thousands of them is easy, and knowing which to look at is the skill. For any **request-driven service** the **RED method** gives three that cover most problems: **Rate** (requests per second), **Errors** (the number or fraction of requests that fail), and **Duration** (how long requests take, as a distribution). For **resources** such as a thread pool, a connection pool or a queue, the **USE method** asks for **Utilisation** (how busy), **Saturation** (how much work is waiting) and **Errors**.',
        'Read durations as **percentiles**, never as an average. The median (p50) is what a typical request experiences. The **p95** and **p99** are what your slowest 5% and 1% experience, and an average hides them completely: a service with an average of 90 ms and a p99 of 4 seconds is slow for one request in a hundred, and a user who makes twenty requests per page meets that slow one regularly. Metrics libraries record durations in **histograms**, fixed buckets that count how many requests fell into each time range, and compute percentiles from them. **Micrometer** is the standard in Spring Boot, and with Actuator it exposes everything, in Prometheus format, at `/actuator/prometheus`.',
        'Be careful with **labels** (also called tags): the dimensions you attach to a metric, such as `route`, `status` and `method`. Each distinct combination of label values is a separate time series that the monitoring system must store. Label by things with a **small, bounded set of values** (the route template `/orders/{id}`, the status class `5xx`). Never label with an unbounded value such as a user id, an order id or a full URL: a million users make a million series, and the metrics system falls over. This is called a **cardinality explosion**, and it is a classic way to take down monitoring with one line of code.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Metrics.java',
          code: `// Spring MVC records http.server.requests automatically: rate, errors and duration per route and status.

@Component
class CheckoutMetrics {
    private final Counter placed;
    private final Timer paymentLatency;

    CheckoutMetrics(MeterRegistry registry) {
        this.placed = Counter.builder("orders.placed").register(registry);
        this.paymentLatency = Timer.builder("payments.call")
                .publishPercentiles(0.5, 0.95, 0.99)           // report p50, p95, p99
                .tag("provider", "stripe")                      // few values: fine
                .register(registry);
        // NEVER: .tag("userId", id)  -> one time series per user
    }

    void orderPlaced() { placed.increment(); }
    <T> T timePayment(Supplier<T> call) { return paymentLatency.record(call); }
}`,
        },
      ],
    },
    {
      heading: 'Traces, and alerts worth waking up for',
      paragraphs: [
        'A **trace** follows one request across services. It is a tree of **spans**: each span is one operation (an incoming HTTP request, a database query, a call to another service) with a start, a duration and attributes, and a link to its parent. Viewed as a waterfall, a trace shows immediately that a 1.8-second checkout spent 1.6 seconds waiting on one downstream call, which a metric cannot tell you and a log can only hint at. **OpenTelemetry** is the vendor-neutral standard: its Java agent or the Micrometer tracing bridge instruments Spring MVC, JDBC, Kafka and HTTP clients automatically, and the trace id doubles as your correlation id. Because tracing every request is costly, systems **sample**: keep all errors and slow requests, and a small fraction of the rest.',
        'The point of collecting all this is to be told when something is wrong, which means **alerting**, and most teams do it badly. An alert that fires constantly teaches people to ignore it (**alert fatigue**), and one that fires on every cause (CPU above 80%, a pod restarted) pages a human for things that harm nobody. The principle is to **alert on symptoms, not causes**: page a person when **users are affected**, such as the error rate or the latency of a user-facing endpoint, and put causes on dashboards for the investigation.',
        'Make "users are affected" precise with a **service level objective (SLO)**: a target for a **service level indicator (SLI)**, such as "99.9% of checkout requests succeed, measured over 30 days". The gap to 100% is the **error budget**: at 99.9% over 30 days, about 43 minutes of failure may occur before the objective is broken. The budget turns reliability into something you can spend and manage: a team that has plenty left can ship quickly, one that has burnt it focuses on stability.',
        'The best alerts are about the **burn rate**: how fast the budget is being consumed. A burn rate of 1 uses exactly the budget over the window; 14 would exhaust a 30-day budget in about two days. Alert when a high burn rate is seen over both a short window (it is happening **now**) and a longer one (it is not a blip), which pages for real, fast outages and stays quiet for brief noise. Every page should link to a **runbook**: what this means, how to check, how to fix. If an alert does not need a human to act right now, it is not a page: make it a ticket or a dashboard.',
      ],
      callout: {
        tone: 'tip',
        title: 'Ask of every alert: what will the person do?',
        body: 'If the answer is "look at it and see if it is a problem", the alert is not ready. A page should state a user-visible symptom, say how bad it is and for how long, and point to what to do first. Everything else belongs on a dashboard.',
      },
    },
  ],
  takeaways: [
    'Logs describe events, metrics show size and trend, traces show where time went; use them together.',
    'Log JSON with constant messages and fields, one correlation id per request, and never secrets.',
    'Set the id in the MDC at the edge, pass it to downstream calls, and clear it when the request ends.',
    'Use RED for services and USE for resources; read latency as p95 and p99, not the average.',
    'Keep metric labels bounded: an unbounded label causes a cardinality explosion.',
    'Alert on symptoms and SLO burn rate, with a runbook; put causes on dashboards.',
  ],
  exercises: [
    {
      title: 'Spot the observability mistakes',
      prompt:
        'Find the problem in each, and give the fix in one sentence.\n\n(a) `log.info("Charged card " + card.number() + " for " + order.id())` (b) `Timer.builder("http.requests").tag("url", request.getRequestURI())` (c) A dashboard shows "average latency 85 ms", while users complain the site is slow. (d) An alert pages on-call whenever any pod\'s CPU exceeds 80%. (e) A request id is put in the MDC at the start of a request and never removed. (f) The error rate is 0.3% against an SLO of 99.9% success over 30 days, the budget is 0.1%, and the incident has run for six hours.',
      hints: [
        'Which of these leak data, which explode the number of time series, and which hide the real distribution?',
        'For (d), does high CPU mean any user was affected?',
        'For (f), compare the failure rate with the allowed rate: how many times faster than the budget?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) Logs a card number. Never log secrets or card data; log a masked value or only the order id.
(b) The url label has unbounded values (a series per distinct URL): use the route template /orders/{id}.
(c) An average hides the slow tail. Show p95 and p99.
(d) A cause, not a symptom: CPU can be high with no user harm. Alert on error rate or latency of user-facing endpoints.
(e) On a pooled thread the next request inherits the id. Clear the MDC in a finally block / filter exit.
(f) The failure rate 0.3% is three times the allowed 0.1%: a burn rate of 3. Six hours at 3x consumes the budget
    three times faster than planned, a ticket-worthy trend that becomes page-worthy if it continues or rises.`,
        },
      ],
      explanation:
        'Most of these are one of: leaking data, creating unbounded labels, or alerting and measuring the wrong thing. The fix is to look at what a person will do with the signal.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Four observability building blocks: a latency histogram with percentiles, a JSON log formatter that escapes correctly, a correlation-id context that cannot leak between requests, and an error-budget calculator with a multi-window burn-rate alert.',
    minutes: 55,
    steps: [
      'Run `./lab observability`. Start with `LatencyHistogram`: `record(millis)` and `percentile(p)` using the nearest-rank method (sort the samples, take the value at rank `ceil(p/100 * n)`); an empty histogram has no percentile.',
      '`JsonLog.format(level, message, fields)` returns one line of JSON with fields in the given order, and escapes quotes, backslashes and control characters in every string so a hostile value cannot break out of a field or forge a second log line.',
      '`CorrelationContext`: a per-thread request id. `open(id)` returns an `AutoCloseable` scope; closing it restores the previous value (nested scopes work), so nothing leaks to the next request on a pooled thread. `current()` reads it.',
      '`ErrorBudget`: `remaining(slo, total, failed)` returns the fraction of the budget left, and `burnRate(slo, total, failed)` how many times faster than allowed the budget is being spent.',
      '`BurnRateAlert.shouldPage`: page only when the burn rate is at least 14 in BOTH the short and the long window.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Which metric label is safe to attach to a request-duration timer?',
      [
        'The user id of the caller',
        'The route template `/orders/{id}`',
        'The full request URL',
        'The order id being fetched',
      ],
      1,
      'Labels must have a small, bounded set of values. The route template has one value per endpoint; user ids, order ids and full URLs create a time series for every distinct value and overwhelm the metrics system.',
    ),
    q(
      'Spot the bug',
      'Log lines for one request sometimes show another request\'s id. What is missing?',
      [
        'A larger thread pool size',
        'Clearing the MDC afterwards',
        'A longer correlation id',
        'Logging at the DEBUG level',
      ],
      1,
      'Request threads are pooled and reused. An id left in the MDC at the end of a request is stamped on the next request handled by that thread, so the filter must remove it in a `finally`.',
      `public void doFilter(ServletRequest req, ServletResponse res, FilterChain chain) throws Exception {
    MDC.put("requestId", UUID.randomUUID().toString());
    chain.doFilter(req, res);
}`,
    ),
    q(
      undefined,
      'A service shows an average latency of 90 ms and a p99 of 4 seconds. What does this mean for users?',
      [
        'Everyone waits about 90 ms',
        'Most are fast and some wait seconds',
        'The p99 figure must be a mistake',
        'Only the median matters to users',
      ],
      1,
      'The average hides the slow tail. One request in a hundred takes four seconds or more, and a page that makes many requests meets those regularly. Percentiles expose it.',
    ),
    q(
      'Which is better',
      'Which of these is the best candidate for paging an engineer at 3 a.m.?',
      [
        'A pod restarted once',
        'CPU above 80% for a minute',
        'Checkout failing for 5% of users',
        'Disk at 60% on one node',
      ],
      2,
      'Alert on user-visible symptoms. A restart, brief CPU, or moderate disk use harms no user by itself and belongs on a dashboard; failing checkouts do need a human now.',
    ),
    q(
      'Predict the output',
      'The SLO is 99.9% success, so the budget is 0.1% failures. Over the last hour 0.5% of requests failed. What is the burn rate?',
      ['0.5', '1', '5', '50'],
      2,
      'The failure rate (0.5%) divided by the allowed rate (0.1%) is 5: the budget is being spent five times faster than the window would allow.',
    ),
  ],
  recall: [
    {
      prompt: 'Distinguish logs, metrics and traces, and say how a correlation id ties them together.',
      answer:
        'Logs record discrete events with detail; metrics are aggregated numbers over time that show whether and how badly something is wrong; traces follow one request across services and show where time went. A correlation or trace id, generated at the edge, put in the MDC, forwarded in headers and stamped on every log line, lets you find everything one request did across all services.',
    },
    {
      prompt: 'What are the RED and USE methods, why use percentiles, and what is a cardinality explosion?',
      answer:
        'RED for request-driven services: rate, errors, duration. USE for resources: utilisation, saturation, errors. Percentiles (p95, p99) expose the slow tail that an average hides. A cardinality explosion is an unbounded label (user id, full URL) creating a time series per value and overwhelming the metrics system.',
    },
    {
      prompt: 'Define SLO, error budget and burn rate, and say what makes a good alert.',
      answer:
        'An SLO is a target for an indicator (99.9% of requests succeed over 30 days); the error budget is the allowed failure (0.1%); burn rate is how many times faster than allowed the budget is being consumed. A good alert is about a user-visible symptom or a high burn rate over both a short and a long window, links to a runbook, and needs a human to act now; causes go on dashboards.',
    },
  ],
};
