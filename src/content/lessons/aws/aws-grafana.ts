import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const awsGrafana: LessonSource = {
  id: 'aws-grafana',
  title: 'Grafana dashboards on top of CloudWatch',
  level: 'Advanced',
  summary:
    'Run Grafana, connect it to CloudWatch, build dashboards that show the golden signals, and create them from code through the HTTP API so monitoring is reviewed, versioned and repeatable.',
  objectives: [
    'Explain what Grafana adds on top of a metrics store and how data sources, dashboards and panels relate',
    'Design a service dashboard around the four golden signals and the RED method',
    'Create data sources and dashboards through Grafana\'s HTTP API',
    'Choose between dashboards, alerts and logs for a given question',
  ],
  sections: [
    {
      heading: 'What Grafana is for',
      paragraphs: [
        'A metrics store such as CloudWatch holds the numbers, and its console can graph them, but real teams use **Grafana** for the screens people actually look at. Grafana is an open-source **visualisation and alerting front end**: it stores no metrics itself. It connects to many **data sources** (CloudWatch, Prometheus, Loki for logs, Elasticsearch, SQL databases, Tempo for traces) and lets one **dashboard** combine panels from several of them side by side: your application latency from Prometheus, the SQS queue depth from CloudWatch, a business metric from PostgreSQL, and the matching error logs, on one page. It also supports **template variables** (a drop-down to switch the service or environment on the whole dashboard), annotations (deploy markers on the graphs), folders and permissions, and its own alert rules.',
        'Three concepts structure it. A **data source** is a configured connection (type, endpoint, credentials); the CloudWatch data source takes a region, an authentication method and, for local work, a custom endpoint. A **dashboard** is a JSON document with a title, a unique **uid**, variables and a list of **panels**. A **panel** is one visualisation (a time series graph, a stat, a gauge, a table) with one or more **queries** (targets) against a data source. Because a dashboard is just JSON, it can be exported, reviewed, kept in Git and recreated, which is the basis of "dashboards as code".',
        'In this track Grafana runs in a Docker container (`monitoring/grafana.sh start`, then `http://localhost:3000`, user `admin`, password `admin`) and reads the emulator\'s CloudWatch. From inside the Grafana container the emulator is not `localhost`; it is reached at `host.docker.internal:4566`, which is the endpoint you give the data source. `monitoring/load.sh` publishes a stream of fake metrics (latency, requests, errors, with a slow patch every minute) so there is something to see. On real AWS you would choose the authentication method that uses an IAM role with read-only CloudWatch permissions, never long-lived keys in the data source.',
      ],
    },
    {
      heading: 'Dashboards that answer questions',
      paragraphs: [
        'A wall of 40 graphs is not a dashboard, it is decoration. Design each dashboard for a **question** and an **audience**. The service dashboard answers "is this service healthy right now, and if not, where is it hurting?" Use the **four golden signals** from Google\'s site reliability practice: **latency** (how long requests take, and separately how long **failed** ones take), **traffic** (requests per second), **errors** (the rate of failed requests), and **saturation** (how full the most constrained resource is: CPU, memory, connections, queue depth). For request-driven services the **RED method** (Rate, Errors, Duration) is the short form, and for infrastructure resources the **USE method** (Utilisation, Saturation, Errors). Put the top-level health first (rate, error rate, p99 latency), the resource detail below, and show the **SLO and its remaining error budget** where a person can see it.',
        'Some habits make dashboards useful during an incident, when people are stressed and the page is read in seconds. Put the **most important panels at the top left**. Use **titles that say what is wrong** ("Checkout p99 latency (ms)", not "Panel 7"), consistent **units** and **time ranges**, and thresholds drawn as lines or colours so "bad" is visible without reading numbers. Share the same time axis across panels so a spike lines up between latency, errors and queue depth. Add **deploy annotations**, since the cause of most incidents is a change. And prune: a dashboard nobody has opened in three months is clutter.',
        'Dashboards, alerts and logs have **different jobs**. A **dashboard** is for **looking**: it shows trends and context when someone is paying attention. An **alert** is for **acting**: it interrupts a human only when users are affected and action is needed, so it is defined on symptoms and SLO burn, not on every graph. **Logs** are for **explaining**: once a panel shows a spike, you drill into the logs of that time window to find out why. Grafana\'s alert rules and CloudWatch alarms can both do alerting; keep one source of truth so the team is not paged twice or, worse, not at all.',
      ],
      code: [
        {
          lang: 'json',
          file: 'one-panel.json',
          code: `{
  "id": 1, "type": "timeseries", "title": "Checkout p99 latency (ms)",
  "gridPos": { "h": 8, "w": 12, "x": 0, "y": 0 },
  "datasource": { "type": "cloudwatch", "uid": "<data source uid>" },
  "targets": [{
    "refId": "A",
    "datasource": { "type": "cloudwatch", "uid": "<data source uid>" },
    "queryMode": "Metrics", "metricQueryType": 0, "metricEditorMode": 0, "matchExact": true,
    "region": "us-east-1", "namespace": "Labs/Shop", "metricName": "Latency",
    "dimensions": { "Service": "checkout" }, "statistic": "p99", "period": "60"
  }]
}`,
        },
      ],
    },
    {
      heading: 'Monitoring as code through the HTTP API',
      paragraphs: [
        'Everything the Grafana interface does is an HTTP call, which is how teams automate it. `POST /api/datasources` creates a data source (and `GET /api/datasources/name/{name}` checks whether it exists, which makes creation **idempotent**). `POST /api/dashboards/db` with `{"dashboard": {...}, "overwrite": true}` creates or **replaces** a dashboard identified by its `uid`. `GET /api/dashboards/uid/{uid}` reads one back. `POST /api/ds/query` runs a query through a data source exactly as a panel would, which is also how you test that a panel\'s query returns data **without opening a browser**. Authentication here is HTTP basic with the admin user; in production you use **service account tokens** with the minimum role.',
        'The usual production workflow is to keep dashboards as JSON (or generated from code, with libraries such as Grafonnet or the Grafana Foundation SDK) in the same repository as the service, review changes in pull requests, and **provision** them: Grafana can load data sources and dashboards from files in a directory at startup, or CI can call the API. This gives you history ("who changed this alert and when"), review, and the ability to recreate monitoring for a new environment in minutes instead of clicking it together by hand. In the lab you write the small Java client that does this: find or create the data source, build the dashboard JSON from a list of panel descriptions, post it, read it back and run a panel query through Grafana.',
      ],
      walkthrough: {
        title: 'From an empty Grafana to a working service dashboard',
        steps: [
          '**Start** the stack: the emulator, then `monitoring/grafana.sh start`, then `monitoring/load.sh` in a second terminal so the metrics `Latency`, `Requests` and `Errors` for `Service=checkout` keep arriving in `Labs/Shop`.',
          '**Data source**: your code calls `ensureCloudWatchDatasource("shop-cloudwatch", "http://host.docker.internal:4566")`. It GETs the data source by name, gets a 404, POSTs a new CloudWatch data source and returns its **uid**. Calling it again finds the existing one.',
          '**Dashboard**: you describe four panels (Requests Sum, Errors Sum, Latency Average, Latency Maximum) and call `createDashboard`. The code builds the JSON (two panels per row, each with a CloudWatch target) and posts it with `overwrite: true`, so re-running it updates the dashboard instead of failing.',
          '**Check without a browser**: `latestValue` posts the Latency panel\'s query to `/api/ds/query` and reads the last non-null value from the returned frame. A number comes back, proving the data source, the credentials, the endpoint and the query all work.',
          '**Look**: open `http://localhost:3000`, find the dashboard, and watch the latency panel spike every minute when `load.sh` simulates a slow patch, with the error panel rising at the same moment on the shared time axis.',
          '**Decide**: the spike is a symptom worth an alert (p99 above a threshold for several minutes, or SLO burn rate), the dashboard stays for diagnosis, and the logs for that window explain the cause.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Test the query before you trust the panel',
        body: 'A panel that shows "No data" is ambiguous: wrong namespace, wrong dimension, wrong region, wrong credentials, or genuinely no traffic. Running the same target through the query API from code or a test turns that guess into a yes or no.',
      },
    },
  ],
  takeaways: [
    'Grafana is a front end: it stores no metrics but combines CloudWatch, Prometheus, Loki, SQL and more into one dashboard.',
    'A data source is a connection, a dashboard is a JSON document with a uid, and a panel is a visualisation with queries.',
    'Design dashboards around a question using the golden signals (latency, traffic, errors, saturation) or RED, with the SLO visible.',
    'Dashboards are for looking, alerts for acting on symptoms, logs for explaining; keep one source of truth for alerts.',
    'Everything is an HTTP call: create data sources idempotently, create or replace dashboards by uid, and test queries through /api/ds/query.',
    'Keep dashboards as code in Git and provision them; use service account tokens and read-only IAM roles.',
  ],
  exercises: [
    {
      title: 'Critique and rebuild a dashboard',
      prompt:
        'A teammate\'s "Service overview" dashboard has 38 panels titled "Panel 1" to "Panel 38", several graphs of CPU for every node, five different time ranges, and no error rate. On-call engineers say they never use it. Redesign it in at most eight panels: list them with their queries (data source, metric, statistic) and say what decides whether a panel stays. Say which question each panel answers, where the SLO goes and how deploys appear. Then run the lab.',
      hints: [
        'Start from the golden signals.',
        'What should be in the top row so a stressed person sees health first?',
        'What belongs in an alert or in logs rather than on the dashboard?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Top row (is it healthy now?):  Requests per second (Sum / 60), Error rate % (Errors / Requests), p99 latency, SLO error budget remaining.
Second row (where does it hurt?): latency p50 vs p99 together, errors by type, saturation: queue depth and DB connections in use.
Third row (resources, one panel each): CPU and memory as one aggregated panel with a threshold line, not 20 node graphs.
Each panel stays only if someone could act on it. Titles say what is bad ("Checkout p99 latency (ms)"), units are consistent,
one shared time range and axis, thresholds drawn as lines.
Deploys: annotations from the CI/CD pipeline on every panel. Alerts live on symptoms (burn rate, p99 for several minutes); logs are linked from the panels.`,
        },
      ],
      explanation:
        'A dashboard earns its place by answering a question quickly during an incident. Everything that does not help someone act is noise.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'Monitoring as code: a small Java client for Grafana\'s HTTP API that creates a CloudWatch data source idempotently, builds and posts a dashboard from panel descriptions, reads it back, and runs a panel query through Grafana.',
    minutes: 55,
    steps: [
      'Start the emulator, then Grafana with `monitoring/grafana.sh start` (user admin, password admin, http://localhost:3000). Optionally run `monitoring/load.sh` in another terminal to see live data in the UI. Then run `./lab aws-grafana`.',
      '`GrafanaClient` uses `java.net.http.HttpClient` and Jackson, with basic authentication. `ensureCloudWatchDatasource(name, endpoint)` GETs the data source by name and returns its uid, or POSTs a new CloudWatch data source (endpoint `http://host.docker.internal:4566`, as seen from the Grafana container) and returns the new uid.',
      '`createDashboard(title, datasourceUid, panels)` derives the uid from the title (lower case, non-alphanumeric runs become one dash, trimmed, 40 characters), builds the dashboard JSON with two panels per row and a CloudWatch target per panel, and POSTs it with `overwrite: true`. `panelTitles(uid)` reads the panels back.',
      '`latestValue(datasourceUid, panel, window)` posts the target to `/api/ds/query` and returns the last non-null value of the first frame (`data.values[1]`). `deleteDashboard` and `deleteDatasource` clean up, and a missing item is not an error. Open the dashboard in the browser if you ran the load script.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'On-call engineers need to see within seconds whether a service is healthy. Which top row serves them best?',
      [
        'Thirty graphs of CPU per node',
        'Rate, error percentage, p99, budget',
        'Every metric sorted alphabetically',
        'One panel with all logs in it',
      ],
      1,
      'The golden signals (traffic, errors, latency) plus the SLO budget answer "is it healthy?" at a glance. Resource detail and logs are for the drill-down, not the first screen.',
    ),
    q(
      'Spot the bug',
      'Re-running the provisioning code fails the second time with a conflict, and the data source list shows duplicates after a retry. What is the flaw?',
      [
        'It posts JSON instead of YAML',
        'It creates without checking existence',
        'It uses the wrong HTTP library',
        'It sets the wrong content length',
      ],
      1,
      'Creation should be idempotent: look up the data source by name first and reuse its uid, and create dashboards with a fixed uid and overwrite set to true so a re-run updates them.',
      `String uid = post("/api/datasources", cloudwatchDatasourceJson(name))   // every run creates another one
        .get("datasource").get("uid").asText();`,
    ),
    q(
      'Predict the output',
      'A dashboard JSON is posted twice with the same uid and "overwrite": true. How many dashboards with that uid exist afterwards?',
      ['One', 'Two', 'Zero', 'It depends on the title'],
      0,
      'The uid identifies the dashboard. With overwrite the second post replaces the first instead of failing or creating a copy, so exactly one exists.',
    ),
    q(
      undefined,
      'From inside the Grafana container, how should the data source reach an emulator running on your laptop at port 4566?',
      [
        'localhost on port 4566',
        'host.docker.internal on port 4566',
        'The container name grafana',
        'The address 0.0.0.0 on 3000',
      ],
      1,
      'Inside a container, localhost is the container itself. host.docker.internal resolves to the machine running Docker, which is where the emulator listens.',
    ),
    q(
      undefined,
      'A panel shows "No data". What is the quickest way to find out whether the query itself is wrong?',
      [
        'Redraw the panel at a larger size',
        'Run its target through /api/ds/query',
        'Delete and recreate the dashboard',
        'Wait an hour and refresh the page',
      ],
      1,
      'Posting the same target to the query API returns the raw result or an error, separating a bad query, data source or credentials from a genuine lack of data, without guessing in the UI.',
    ),
  ],
  recall: [
    {
      prompt: 'Explain what Grafana is and how data sources, dashboards and panels relate.',
      answer:
        'An open-source visualisation and alerting front end that stores no metrics itself and combines many data sources (CloudWatch, Prometheus, Loki, SQL, traces) on one page. A data source is a configured connection; a dashboard is a JSON document with a uid, variables and panels; a panel is one visualisation with queries (targets) against a data source. Being JSON, dashboards can be kept as code.',
    },
    {
      prompt: 'How do you design a service dashboard and what are dashboards, alerts and logs each for?',
      answer:
        'Start from a question and audience, using the golden signals (latency, traffic, errors, saturation) or RED, health first at the top left, clear titles, consistent units and a shared time axis, thresholds and deploy annotations, and the SLO budget visible. Dashboards are for looking, alerts for acting on user-facing symptoms and burn rate, and logs for explaining; keep one source of truth for alerts.',
    },
    {
      prompt: 'Which Grafana API calls make monitoring repeatable?',
      answer:
        'GET /api/datasources/name/{name} then POST /api/datasources for idempotent data sources; POST /api/dashboards/db with a fixed uid and overwrite true to create or replace dashboards; GET /api/dashboards/uid/{uid} to read them; POST /api/ds/query to run a panel\'s target and test it without a browser. Use service account tokens in production and keep the JSON in Git.',
    },
  ],
};
