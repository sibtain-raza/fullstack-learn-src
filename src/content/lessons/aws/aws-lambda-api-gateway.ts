import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const awsLambdaApiGateway: LessonSource = {
  id: 'aws-lambda-api-gateway',
  title: 'Serverless: Lambda functions behind API Gateway',
  level: 'Intermediate',
  summary:
    'Running code without running servers: the Lambda execution model, cold starts and statelessness, a Java handler for API Gateway HTTP API events, deploying and invoking a function, and when serverless is the right choice.',
  objectives: [
    'Describe how Lambda runs, scales and bills a function',
    'Write a Java handler that turns an API Gateway event into an HTTP response',
    'Explain cold starts and why a function must not keep state in memory',
    'Deploy a function behind HTTP routes and judge when Lambda fits',
  ],
  sections: [
    {
      heading: 'A function instead of a server',
      paragraphs: [
        'Everything you have built so far is a **server**: a process that starts, listens on a port and runs until someone stops it, whether or not requests arrive. **AWS Lambda** turns that around. You upload a **function**, code with one entry point, and say which **events** should trigger it. When an event arrives AWS finds or starts an **execution environment** (a small isolated container with your code), passes the event to your handler and returns the result. When no events arrive, nothing runs and nothing is billed. You pay per request and per millisecond of execution, scaled by the memory you configured.',
        'Events come from many sources: an HTTP request through **API Gateway**, a message on an SQS queue, an object uploaded to S3, a schedule, a record in a DynamoDB stream. The function does not open a port or poll a queue; the platform delivers the event as a JSON document. In Java a handler implements `RequestHandler<I, O>`: one method that receives the event and a `Context` (request id, remaining time) and returns the response.',
        'Scaling is per event. One environment handles **one** event at a time; when ten arrive together, Lambda runs ten environments side by side, and a thousand for a thousand, up to the account\'s **concurrency limit**. You do not configure instances or autoscaling rules. That is the attraction: no servers to patch, no capacity to plan for a spiky workload, and zero cost at zero traffic. The rest of this lesson is about the price of that model.',
      ],
      code: [
        {
          lang: 'java',
          file: 'QuoteHandler.java',
          code: `public class QuoteHandler implements RequestHandler<Map<String, Object>, Map<String, Object>> {

    private static final ObjectMapper JSON = new ObjectMapper();     // created once per environment, reused
    private final String currency = System.getenv().getOrDefault("CURRENCY", "USD");   // configuration

    @Override
    public Map<String, Object> handleRequest(Map<String, Object> event, Context context) {
        return switch (String.valueOf(event.get("routeKey"))) {
            case "GET /health" -> respond(200, Map.of("status", "ok"));
            case "POST /quotes" -> quote(event);
            default -> respond(404, Map.of("error", "no route"));
        };
    }

    private Map<String, Object> respond(int status, Map<String, Object> body) {
        return Map.of("statusCode", status,
                "headers", Map.of("content-type", "application/json"),
                "body", toJson(body));                               // the body is a JSON *string*
    }
}`,
        },
      ],
    },
    {
      heading: 'Cold starts, state and limits',
      paragraphs: [
        'The first event for a new environment pays a **cold start**: Lambda fetches your package, starts the runtime, loads your classes and runs your static initialisers and constructor, and only then calls the handler. For Java that is typically from several hundred milliseconds to a few seconds, more with a large framework. Afterwards the environment stays **warm** for a while and following events skip all of that. So: create expensive things **once**, outside the handler method (SDK clients, an `ObjectMapper`, a connection), and reuse them across invocations. To shrink Java cold starts, keep the package small, avoid classpath scanning, give the function more memory (CPU scales with memory), or enable **SnapStart**, which restores the function from a snapshot taken after initialisation.',
        'The other half of the model is that environments are **disposable and separate**. A warm environment may serve your next request, or a different one may, or yours may be thrown away after a few minutes of silence. Anything you keep in a static field (a counter, a cache, a list of orders) exists in **one** environment only and vanishes with it. A function must therefore be **stateless**: state belongs in DynamoDB, S3, a queue or a database. An in-memory cache is acceptable as an optimisation, never as the source of truth.',
        'There are hard limits. An invocation may run for at most **15 minutes**; you set a timeout and Lambda kills the function when it passes. Memory is from 128 MB to about 10 GB. The local disk `/tmp` is temporary. And every concurrent environment that talks to a relational database opens **its own connection**: a burst to 500 concurrent invocations means 500 connections, far beyond what PostgreSQL accepts. That is the pooling problem from the connection pools lesson in its worst form, and the reason **RDS Proxy** exists; DynamoDB, which is called over HTTP, has no such limit.',
      ],
    },
    {
      heading: 'API Gateway in front',
      paragraphs: [
        'A function has no URL of its own in this setup. **API Gateway** provides the HTTP front door: it terminates TLS, matches the request against **routes**, calls the integration behind the route and turns the result into an HTTP response. There are two products: the older **REST API**, with many features (request validation, usage plans, API keys), and the newer **HTTP API**, simpler, cheaper and faster, which is the default choice for a Lambda backend. Building one takes four objects: the **API**, an **integration** of type `AWS_PROXY` pointing at the function, a **route** per method and path (`POST /quotes`, `GET /catalog/{sku}`) targeting the integration, and a **stage**; the `$default` stage with auto-deploy makes changes live immediately.',
        'With a proxy integration the gateway does not interpret your API; it packages the HTTP request as an event and your code does the rest. In payload format 2.0 the event contains `routeKey` (the matched route), `rawPath`, `pathParameters`, `queryStringParameters`, `headers`, `body` and `isBase64Encoded`. The body is a **string**, and it may be **base64-encoded**, in which case you decode it before parsing. Your handler answers with `statusCode`, `headers` and a string `body`. A request that matches **no route** is answered 404 by the gateway itself and your function is never invoked, and never billed.',
        'Two more things sit at the gateway. **Permission**: API Gateway is a different service from Lambda, so the function needs a **resource-based policy** statement allowing `apigateway.amazonaws.com` to invoke it, scoped to this API\'s ARN; without it every request fails with a 500. And **protection**: the gateway can throttle requests and can check a JWT **before** your code runs. A JWT authorizer pointed at a Cognito user pool rejects requests without a valid token at the door, the same checks the Cognito lesson made in Spring Security.',
      ],
      walkthrough: {
        title: 'One POST /quotes, from curl to JSON',
        steps: [
          'A client sends `POST https://abc123.execute-api.eu-west-1.amazonaws.com/quotes` with a JSON body. API Gateway terminates TLS and looks for a route: `POST /quotes` matches.',
          'The route\'s integration is a Lambda proxy. The gateway builds the event: `routeKey: "POST /quotes"`, the headers, the body (here base64-encoded, with `isBase64Encoded: true`) and a request context.',
          'Lambda looks for a free warm environment of the function. There is none, so it starts one: a **cold start**. The runtime loads the class, runs the constructor (which reads the `CURRENCY` environment variable), then calls `handleRequest`.',
          'The handler switches on `routeKey`, decodes the base64 body, parses the JSON, prices the items and returns `{statusCode: 200, headers: {...}, body: "{\\"totalCents\\":1500,\\"currency\\":\\"EUR\\"}"}`.',
          'API Gateway turns that map into a real HTTP response: status 200, the content-type header and the body string as the payload. The client sees ordinary JSON over HTTPS and cannot tell there is no server.',
          'A second request arrives 200 ms later. The environment is warm, so there is no start-up: the handler runs in a few milliseconds. If two requests arrive at the same instant, a second environment is started, with its own cold start and its own memory.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'A failed function still answers 200 to Invoke',
        body: 'When you call a function directly with the Invoke API and the code throws or times out, the HTTP status of the Invoke call is still 200. The failure is reported in the FunctionError field of the response. Code that only checks the status treats crashes as successes.',
      },
    },
    {
      heading: 'When Lambda fits, and when it does not',
      paragraphs: [
        'Lambda is at its best for **event-driven glue and uneven load**: resize an image when it lands in S3, process messages from a queue, run a nightly job, serve an API that is called a few thousand times a day or in unpredictable bursts. You write the business logic and almost nothing else, and an idle system costs nothing. Small teams ship quickly this way.',
        'It fits badly when the workload is **steady and heavy** (an always-busy service is cheaper on containers, because you pay Lambda for every millisecond at a higher unit price), when **latency must be consistently low** and a cold start of a second is unacceptable, when work runs **longer than 15 minutes**, or when you need long-lived connections such as WebSockets held by your own process, or large in-memory state. A Spring Boot application can run on Lambda, but its start-up time makes cold starts painful without SnapStart; plain handlers or lighter frameworks suit it better.',
        'Errors depend on how the function was invoked. A **synchronous** caller such as API Gateway gets the error back at once and decides itself. An **asynchronous** event (S3, EventBridge) is retried by Lambda twice and can then go to a dead-letter queue or failure destination. For an **SQS** trigger, a failed batch returns to the queue and is redelivered, ending in the queue\'s DLQ, exactly the behaviour from the SQS lesson. In all cases handlers should be **idempotent**, because retries mean the same event can arrive twice. In a real project you also do not create functions by hand as the lab does: the function, its role, the API and the permissions are declared in **infrastructure as code** (SAM, CDK or Terraform) and deployed by the pipeline.',
      ],
    },
  ],
  takeaways: [
    'Lambda runs a function per event, scales by starting more environments, and bills per request and millisecond: nothing runs when idle.',
    'A cold start loads and initialises the code; create clients once outside the handler and keep the package small.',
    'Environments are disposable and separate, so functions are stateless: keep state in a database, S3 or a queue.',
    'An API Gateway HTTP API needs an API, a proxy integration, routes and a stage, plus permission to invoke the function.',
    'The proxy event carries routeKey, pathParameters and a string body that may be base64; the handler returns statusCode, headers and body.',
    'Use Lambda for event-driven and spiky work; prefer containers for steady heavy load, strict latency or long-running work.',
  ],
  exercises: [
    {
      title: 'Lambda or a container?',
      prompt:
        'For each workload choose Lambda or a container service and give the reason: (1) a thumbnail generator triggered when users upload photos, a few hundred a day in bursts; (2) a product search API serving 800 requests per second all day with a 50 ms latency target; (3) a nightly export that takes 40 minutes; (4) an internal admin API used by five people during office hours; (5) a consumer that processes order events from SQS and writes to PostgreSQL, with bursts of 2,000 messages. For the Lambda choices name one thing you must get right. Then run the lab to deploy a real function.',
      hints: [
        'Which of these are idle most of the time?',
        'Which limit does the 40-minute job hit?',
        'How many database connections can 2,000 concurrent invocations open?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. Lambda. Event-driven, bursty, idle most of the day. Get right: idempotency (the S3 event can arrive twice).
2. Containers. Steady heavy traffic is cheaper on always-on capacity, and 50 ms leaves no room for cold starts.
3. Containers (a scheduled ECS task or a Kubernetes CronJob). Lambda stops at 15 minutes.
4. Lambda with an HTTP API. Almost always idle, so it costs close to nothing; a cold start now and then is fine.
5. Lambda can work, but cap the concurrency (reserved concurrency or the event source's maximum) and use RDS Proxy,
   or 2,000 environments will open 2,000 connections. Failed batches must end in a dead-letter queue.`,
        },
      ],
      explanation:
        'The deciding questions are how uneven the load is, how long one unit of work takes, how strict the latency is, and what the function holds on to, above all database connections.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'A Java handler for API Gateway events, deployed by your code as a real Java 17 Lambda function, invoked directly and then over HTTP through an HTTP API with three routes and an invoke permission.',
    minutes: 60,
    steps: [
      'Run `./lab aws-lambda-api-gateway`. `QuoteHandlerTest` calls your handler as a plain class, so start there: the three routes, the 400 cases, the base64 body and the 404 for an unknown route.',
      'Implement `LambdaDeployer.deploy`: create the function (runtime `JAVA17`, 30 s timeout, 512 MB, environment variables) and update it in place when it already exists; wait until it is active. The tests package your compiled handler into the zip.',
      'Implement `invoke`. One test deploys a function whose handler class does not exist: Lambda still answers 200, so check `functionError()`.',
      'Implement `HttpApi.publish` (API, proxy integration, routes, `$default` stage) and `allowApiGateway` (the resource-based permission). The tests then call your function with ordinary HTTP requests.',
      'The first run downloads the Lambda Java runtime image (several hundred MB) and each new function needs a few seconds to cold start, so expect this lab to take a minute or two the first time.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Clients of this function sometimes see order numbers repeat or jump backwards. Why?',
      [
        '`AtomicInteger` is not thread-safe here',
        'Each environment has its own counter',
        'The handler method must be `static`',
        'Lambda resets statics on every call',
      ],
      1,
      'The static counter lives in one execution environment. Concurrent requests run in different environments with separate counters, and a recycled environment starts again from zero. Keep the counter in a database.',
      `public class OrderHandler implements RequestHandler<Map<String, Object>, Map<String, Object>> {
    private static final AtomicInteger NEXT = new AtomicInteger();

    public Map<String, Object> handleRequest(Map<String, Object> event, Context context) {
        return Map.of("statusCode", 200, "body", "{\\"orderNumber\\":" + NEXT.incrementAndGet() + "}");
    }
}`,
    ),
    q(
      undefined,
      'What is a cold start?',
      [
        'The first request after a new deployment only',
        'Starting a new environment before the handler runs',
        'A request that is delayed by throttling',
        'A function that was invoked with no payload',
      ],
      1,
      'When no warm environment is free, Lambda must fetch the code, start the runtime and run initialisation before calling the handler. It happens after idle periods and when concurrency grows, not only after a deployment.',
    ),
    q(
      'Predict the output',
      'A request `DELETE /quotes` reaches an HTTP API whose only routes are `GET /health` and `POST /quotes`. What happens?',
      [
        'The function runs and returns its own 404',
        'The gateway answers 404; the function is not invoked',
        'The gateway forwards it to the `POST` route',
        'The function runs with an empty `routeKey`',
      ],
      1,
      'Route matching happens in API Gateway. With no matching route and no catch-all default route, the gateway answers 404 itself, so the function is neither invoked nor billed.',
    ),
    q(
      'Which is better',
      'Where should a Lambda function create its DynamoDB client?',
      [
        'Inside the handler, once per request',
        'In a field, once per environment',
        'In `/tmp`, serialised between calls',
        'In the API Gateway integration',
      ],
      1,
      'Creating the client during initialisation lets every warm invocation reuse it and its connections. Building it per request repeats that cost on every call.',
    ),
    q(
      undefined,
      'Which workload is a poor fit for Lambda?',
      [
        'Resizing images when they are uploaded',
        'A report that is generated once a night',
        'A video transcode that runs for an hour',
        'An API that is called a few times a day',
      ],
      2,
      'A Lambda invocation can run for at most 15 minutes, so hour-long work needs a container or batch service. The others are short, event-driven or mostly idle, which is where Lambda does well.',
    ),
  ],
  recall: [
    {
      prompt: 'How does Lambda run and scale a function, and what follows for state?',
      answer:
        'Each event is handled by one execution environment that processes one event at a time; more concurrent events start more environments, up to the concurrency limit, and idle ones are discarded. Billing is per request and millisecond. Because environments are separate and disposable, anything in memory exists in one environment only: functions must be stateless, with state in a database, S3 or a queue.',
    },
    {
      prompt: 'What is a cold start and how do you reduce its cost in Java?',
      answer:
        'The work before the first invocation in a new environment: fetching the package, starting the runtime, loading classes and running initialisation. In Java it takes from hundreds of milliseconds to seconds. Reduce it by initialising clients once outside the handler, keeping the package and framework small, giving more memory (more CPU), and using SnapStart.',
    },
    {
      prompt: 'What does it take to put a Lambda function behind an API Gateway HTTP API, and what do the event and response look like?',
      answer:
        'An API, an AWS_PROXY integration with the function ARN (payload format 2.0), a route per method and path targeting the integration, a stage ($default with auto-deploy), and a resource-based permission letting apigateway.amazonaws.com invoke the function. The event has routeKey, pathParameters, headers, a string body and isBase64Encoded; the handler returns statusCode, headers and a string body. Unmatched routes get the gateway\'s own 404.',
    },
  ],
};
