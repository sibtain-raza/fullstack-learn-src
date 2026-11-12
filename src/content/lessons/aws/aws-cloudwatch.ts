import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const awsCloudwatch: LessonSource = {
  id: 'aws-cloudwatch',
  title: 'CloudWatch: custom metrics, alarms, logs and error budgets',
  level: 'Advanced',
  summary:
    'Make a service observable on AWS: publish custom metrics with dimensions, read statistics, define alarms that page on symptoms, ship and search structured logs, and turn an availability target into an error budget and burn-rate alerts.',
  objectives: [
    'Publish custom metrics with namespaces and dimensions and read them back as statistics',
    'Design alarms: statistic, period, evaluation periods and missing-data behaviour',
    'Ship structured logs to CloudWatch Logs and search them with filter patterns',
    'Compute error budgets and burn rates from request and error counts',
  ],
  sections: [
    {
      heading: 'Metrics: namespaces, dimensions and statistics',
      paragraphs: [
        'The observability lesson in the production track introduced the three signals: metrics, logs and traces. **Amazon CloudWatch** is the AWS service behind the first two. AWS services publish their own metrics automatically (CPU of an instance, depth of an SQS queue, consumer lag of an MSK cluster, errors of a Lambda function); your application can publish **custom metrics** for what only it knows: orders placed, payments failed, checkout latency.',
        'A metric is identified by a **namespace** (a group such as `Shop/Checkout`), a **name** (`Latency`) and a set of **dimensions** (name and value pairs such as `Service=checkout`, `Environment=prod`). **Each distinct combination is its own time series**, and that matters twice. Reading: you query a series with its exact dimensions, so `Latency` for `Service=search` and `Service=billing` are separate lines. Cost: custom metrics are billed **per series**, so putting a high-cardinality value in a dimension (a user id, a request id) creates millions of series and a huge bill. Dimensions are for low-cardinality facts such as service, environment and region; per-request detail belongs in logs.',
        'You publish with `PutMetricData` (single samples or batches in one request) and read with `GetMetricStatistics`, which aggregates samples into **periods** (a minute, five minutes) and returns **statistics** per period: `SampleCount`, `Sum`, `Minimum`, `Maximum` and `Average`, or **percentiles** such as p99 through extended statistics. Choose the statistic to suit the question. **Average hides the tail**, as the performance lesson showed: a service with an average latency of 150 ms may have a p99 of 2 seconds, so alarm on p99 or Maximum for user-facing latency. Counts (requests, errors) are best as `Sum` per period. Standard resolution is one minute; high-resolution metrics go down to one second at a higher price.',
      ],
    },
    {
      heading: 'Alarms that are worth waking up for',
      paragraphs: [
        'An **alarm** watches one metric (or a calculation over several) and is always in one of three states: `OK`, `ALARM`, or `INSUFFICIENT_DATA` (not enough data to decide). You define the **statistic**, the **period**, a **threshold** with a comparison, and **how many periods must breach**: "average latency greater than 200 ms for 1 evaluation period of 60 seconds". Requiring **several consecutive periods** (say 3 out of 5, the *datapoints to alarm* setting) filters out one-off blips so the pager does not ring for a single slow minute. When the state changes, the alarm triggers **actions**: notify an SNS topic (which fans out to email, chat, a pager, as in the SNS lesson), scale an Auto Scaling group, or run an automation.',
        'Two settings are easy to get wrong. **Missing data**: if the application is down, it publishes **nothing**, and the default treatment leaves the alarm at `INSUFFICIENT_DATA` or `OK`, so the most serious failure is invisible. For "requests per minute" style metrics you usually want missing data treated as **breaching**. And **alarm on symptoms, not causes**. High CPU is a cause that may or may not hurt anyone; high error rate or high latency seen by users is the symptom you must act on. An alarm should tell a human **something is wrong for users and needs action now**; everything else belongs on a dashboard or in a ticket queue. Too many noisy alarms train people to ignore them, which is worse than too few.',
        'In the lab you can create an alarm and read its configuration, and you can **force** its state with `SetAlarmState`, which is how you test that a notification reaches the right topic without causing a real incident. The emulator evaluates alarms on its own schedule, so forced states are the reliable way to practise; on real AWS the next evaluation would overwrite a forced state.',
      ],
    },
    {
      heading: 'Logs and error budgets',
      paragraphs: [
        'Metrics say **that** something is wrong; logs say **why**. **CloudWatch Logs** organises events into **log groups** (usually one per application or service, with a **retention** setting so they do not accumulate and cost forever) and **log streams** (one per instance or container). Applications, Lambda functions and containers can ship to it. Write **structured logs**, one JSON object per line with fields such as `level`, `message`, `orderId` and `traceId`: you can then filter on fields, and tie a log line to a trace. **Filter patterns** search a group (`ERROR`, or `{ $.level = "ERROR" && $.orderId = 17 }` for JSON), and **CloudWatch Logs Insights** runs queries with aggregations across groups. A **metric filter** turns log lines into a metric (count lines matching `ERROR` per minute), so you can alarm on log content. Searching returns **pages** (a token to continue), so code must follow the token, as with S3 and DynamoDB.',
        'Finally, connect the numbers to a promise. A **service level objective (SLO)** states how reliable the service should be, for example **99.9% of requests succeed over 30 days**. The remainder, 0.1%, is the **error budget**: the failures you may spend. At 10 million requests in the period, 10,000 may fail. This changes decisions: while budget remains you can ship risky changes; when it is nearly spent you slow down and fix reliability. The key number is the **burn rate**: the error rate divided by the budget fraction. A burn rate of 1 uses the budget exactly over the period; **10 means spending it ten times too fast** and exhausting a month\'s budget in about three days.',
        'Good alerting uses burn rates over **two windows**. A **fast burn** (burn rate 10 or more over the last hour, confirmed over the last few minutes) pages someone immediately: users are being hurt now. A **slow burn** (burn rate above 1 but modest, sustained over hours or days) opens a ticket: the budget will be gone before the period ends, but nothing is on fire. This beats alerting on a fixed error percentage, which either pages for harmless spikes or misses slow leaks. The lab computes these from real request and error counts that you publish and read back, so the arithmetic is connected to actual metrics.',
      ],
      code: [
        {
          lang: 'java',
          file: 'ErrorBudget.java',
          code: `// 99.9% target: the budget is 0.1% of requests
double allowedFailures = total * (1 - 0.999);                 // 10,000,000 requests -> 10,000 may fail
double errorRate = (double) failures / total;
double burnRate = errorRate / (1 - 0.999);                    // 1 = exactly on budget, 10 = ten times too fast

if (budgetRemaining <= 0)      return Status.EXHAUSTED;       // stop risky changes
if (burnRate >= 10)            return Status.FAST_BURN;       // page now
if (burnRate > 1)              return Status.SLOW_BURN;       // open a ticket
return Status.HEALTHY;`,
        },
      ],
      walkthrough: {
        title: 'From a latency spike to the right alert',
        steps: [
          'The checkout service publishes `Latency` (milliseconds), `Requests` and `Errors` once per request, with the dimension `Service=checkout`. The dashboard shows latency normally around 120 ms.',
          'A bad deployment makes a database query slow. For five minutes, a quarter of the requests take about 900 ms. The **average** over the minute rises to about 330 ms; the **p99** to 1,200 ms.',
          'An alarm on `Average > 200` for 3 of 5 one-minute periods fires after three bad minutes and notifies the on-call topic. An alarm on the average alone would have missed a smaller problem; the p99 alarm would have fired sooner.',
          'The on-call engineer opens the dashboard, sees the spike begin at the deploy time, and then searches the `/shop/checkout` log group with the pattern `{ $.level = "ERROR" }`. The structured lines show `db timeout` with the same `traceId`s.',
          'They roll back. Over the incident, 6,000 of 200,000 requests failed: the burn rate over that hour was (6,000 / 200,000) / 0.001 = **30**, a fast burn, which is exactly what should page.',
          'For the month, the incident used 6,000 of the 20,000 allowed failures (30% of the budget). The team sees 70% remaining and carries on shipping, but the postmortem adds a query timeout and a canary deployment.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Cardinality is the hidden cost',
        body: 'Every distinct dimension combination is a separate billed metric. Put the service, environment and region in dimensions; put user ids, order ids and URLs in logs. One mistaken dimension can turn a small bill into a very large one.',
      },
    },
  ],
  takeaways: [
    'A metric series is namespace + name + exact dimensions; use low-cardinality dimensions, and put per-request detail in logs.',
    'Average hides the tail: alarm user-facing latency on p99 or Maximum, and use Sum for counts.',
    'Alarms have three states, need a period, a threshold and several evaluation periods, and need a missing-data policy.',
    'Alarm on symptoms users feel, not on causes; page only for things that need action now.',
    'Ship structured JSON logs to a log group with retention; search with filter patterns and follow the paging token.',
    'An SLO gives an error budget; burn rate = error rate / (1 - target); page on a fast burn and ticket a slow burn.',
  ],
  exercises: [
    {
      title: 'Design the alerts',
      prompt:
        'A payments API has an SLO of 99.95% successful requests over 30 days and handles 5 million requests a day. (1) How many failures does the budget allow over the month? (2) An incident fails 0.5% of requests for 2 hours at 200,000 requests an hour: what is the burn rate and how much budget did it use? (3) Choose alerts for fast and slow burn. (4) Say what happens to the alarm if the API crashes and publishes nothing, and what you would configure. Then run the lab.',
      hints: [
        'Budget fraction = 1 - 0.9995.',
        'Burn rate = error rate / budget fraction.',
        'Which missing-data treatment makes silence an alert?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `(1) 5 M x 30 = 150 M requests; budget 0.05% = 75,000 failures a month.
(2) error rate 0.5% / 0.05% = burn rate 10 (a fast burn). Failures: 0.005 x 400,000 = 2,000 = 2.7% of the 75,000 budget.
(3) Page: burn rate >= 10 over the last hour (and still true over the last 5 minutes).
    Ticket: burn rate > 1 (for example 2-3) sustained over 6 hours or more.
(4) With no data the alarm sits in INSUFFICIENT_DATA or OK: a crashed service looks healthy. Treat missing data as breaching for the
    request-count metric (or alarm on requests per minute dropping to zero), so silence pages.`,
        },
      ],
      explanation:
        'A burn rate links a short incident to the monthly promise, so you can say how serious it is in one number and decide between a page and a ticket.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'Observability against the emulator\'s CloudWatch: publish metrics with dimensions in batches and read combined statistics, create and force-set alarms, ship structured logs and search them across pages, and compute error budgets and burn rates from published counts.',
    minutes: 55,
    steps: [
      'Start the emulator and run `./lab aws-cloudwatch`. Every test uses its own namespace, alarm names and log groups, cleaned up afterwards.',
      '`MetricsPublisher.publish` and `publishAll` call `PutMetricData` (batches of at most 100). `stats(metric, dimensions, window)` calls `GetMetricStatistics` for `SampleCount`, `Sum`, `Minimum` and `Maximum` with 60-second periods, and combines the data points into one `Stats` (average = sum / samples).',
      '`AlarmManager` creates an alarm on the average being greater than a threshold (period 60, one evaluation period), describes it, reads its state and forces a state with `SetAlarmState`. `LogShipper.ship` creates the group and stream when needed and sends the lines in time order; `search` follows `nextToken` (the test uses a page size of 5 for 17 matches).',
      '`Slo` is plain arithmetic: allowed failures, burn rate, remaining budget (never negative) and a status that is EXHAUSTED, FAST_BURN (burn at least 10), SLOW_BURN (above 1) or HEALTHY. Compare burn rates with a tiny tolerance: floating point makes 10 failures in 1,000 at 99.9% come out just under 10.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'You want to alarm when users experience slow checkouts. Which statistic best reflects what the slowest users feel?',
      [
        'The Average latency',
        'The p99 or Maximum latency',
        'The SampleCount of requests',
        'The Minimum latency',
      ],
      1,
      'The average hides the slow tail, so a service can look fine while one request in a hundred takes seconds. p99 or Maximum shows what the unluckiest users see.',
    ),
    q(
      'Spot the bug',
      'The monthly bill for custom metrics explodes after this change. What is the cause?',
      [
        'The namespace name is too long',
        'A user id is used as a dimension',
        'The unit is set to Milliseconds',
        'The metric is published every second',
      ],
      1,
      'Each distinct dimension combination is a separate billed time series. A user id creates one series per user. Keep dimensions low-cardinality and put per-user detail in logs.',
      `cloudwatch.putMetricData(b -> b.namespace("Shop").metricData(MetricDatum.builder()
    .metricName("Latency").value(ms)
    .dimensions(Dimension.builder().name("UserId").value(userId).build())    // millions of values
    .build()));`,
    ),
    q(
      'Predict the output',
      'A service has a 99.9% SLO. In one hour it handles 1,000 requests and 12 fail. What is the burn rate?',
      ['1.2', '12', '120', '0.012'],
      1,
      'The error rate is 12 / 1,000 = 1.2% and the budget fraction is 0.1%. 1.2% / 0.1% = 12, so the budget is being spent twelve times too fast: a fast burn.',
    ),
    q(
      undefined,
      'The service crashes and stops publishing metrics. Why might the error-rate alarm stay green?',
      [
        'Alarms only check on weekdays',
        'Missing data is not treated as breaching',
        'Dimensions were not set on it',
        'The period was set to 60 seconds',
      ],
      1,
      'With no data points the alarm cannot evaluate and, by default, goes to INSUFFICIENT_DATA or stays OK. Configure missing data as breaching, or alarm on request counts dropping to zero.',
    ),
    q(
      undefined,
      'Which alert is better practice for a user-facing API?',
      [
        'CPU above 70 percent on a node',
        'Error budget burning ten times fast',
        'Free disk space below fifty percent',
        'Any single failed request occurs',
      ],
      1,
      'A burn-rate alert is tied to what users experience and to the promise made to them. Causes such as CPU or disk, and single failures, create noise that trains people to ignore alerts.',
    ),
  ],
  recall: [
    {
      prompt: 'Explain how CloudWatch identifies metrics and why dimension choice matters.',
      answer:
        'A series is a namespace, a metric name and an exact set of dimensions; each combination is separate to query and separately billed. So dimensions must be low-cardinality (service, environment, region); ids and URLs belong in logs. Read with statistics per period (SampleCount, Sum, Min, Max, Average, percentiles); average hides the tail, so alarm on p99 or Maximum for latency.',
    },
    {
      prompt: 'Describe alarm design: states, evaluation, missing data and what to alarm on.',
      answer:
        'States OK, ALARM and INSUFFICIENT_DATA; defined by statistic, period, threshold and how many periods must breach (use several to ignore blips); actions notify SNS, scale or automate. Set missing data to breaching where silence is a failure. Alarm on user-visible symptoms (errors, latency, burn rate), not causes, and page only for things needing action now.',
    },
    {
      prompt: 'Define error budget and burn rate and how to alert with them.',
      answer:
        'An SLO of 99.9% leaves a 0.1% error budget (10,000 failures per 10 million requests). Burn rate = error rate / budget fraction: 1 spends the budget exactly over the period, 10 spends it ten times too fast. Page on a fast burn (at least 10 over a short window), open a ticket on a slow burn (above 1, sustained), and slow risky changes when the budget is exhausted.',
    },
  ],
};
