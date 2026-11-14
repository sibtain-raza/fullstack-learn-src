import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const springHttpClients: LessonSource = {
  id: 'spring-http-clients',
  title: 'Calling other services: RestClient, timeouts and retries',
  level: 'Intermediate',
  summary:
    'How a Spring service calls another service over HTTP without being taken down by it: RestClient, connect and read timeouts, which failures to retry, backoff, idempotency keys and mapping HTTP errors to your own exceptions.',
  objectives: [
    'Call a JSON API with RestClient and read the response into a record',
    'Set connect and read timeouts and explain what happens without them',
    'Decide which failures are worth retrying and retry them with backoff',
    'Make a retried POST safe with an idempotency key and map HTTP errors to domain exceptions',
  ],
  sections: [
    {
      heading: 'A remote call is not a method call',
      paragraphs: [
        'So far your controllers have answered requests. Most real services also **make** requests: the orders service asks inventory for stock, asks payments to charge a card, asks a third party for an exchange rate. In code that looks like one more method call, and that is the trap. A method call either returns or throws, in nanoseconds. A remote call can also be **slow**, can **never answer**, can fail **after** the other side did the work, or can return an error that has nothing to do with your request. Code that ignores those outcomes works on your laptop and fails in production, usually by taking your service down together with the one it depends on.',
        'Spring gives you three HTTP clients. `RestTemplate` is the old one and is in maintenance mode. `WebClient` is the reactive one and needs the WebFlux stack. **`RestClient`** (Spring 6.1, Spring Boot 3.2 and later) is the one to use in an ordinary Spring MVC service: a fluent, blocking API. You build one instance per remote service, with its base URL, default headers and timeouts, and reuse it; it is thread-safe. In a Spring Boot application inject the auto-configured `RestClient.Builder`, so the client picks up the JSON converters, metrics and tracing that Boot has prepared.',
        'By default `retrieve()` throws when the status is an error: `HttpClientErrorException` for 4xx (with subclasses such as `NotFound` and `Conflict`), `HttpServerErrorException` for 5xx, and `ResourceAccessException` when there was no HTTP answer at all: a refused connection, a DNS failure, a timeout. Those three groups are exactly the three decisions you have to make, as the rest of this lesson shows.',
      ],
      code: [
        {
          lang: 'java',
          file: 'InventoryClient.java',
          code: `@Component
class InventoryClient {
    private final RestClient http;

    InventoryClient(RestClient.Builder builder, @Value("\${inventory.url}") String baseUrl) {
        var jdk = HttpClient.newBuilder().connectTimeout(Duration.ofMillis(500)).build();
        var factory = new JdkClientHttpRequestFactory(jdk);
        factory.setReadTimeout(Duration.ofSeconds(2));              // never wait longer than this for an answer
        this.http = builder.baseUrl(baseUrl).requestFactory(factory).build();
    }

    Stock stock(String sku) {
        return http.get().uri("/stock/{sku}", sku)                  // the variable is URL-encoded for you
                .retrieve()
                .body(Stock.class);                                 // JSON to a record
    }
}`,
        },
      ],
    },
    {
      heading: 'Timeouts: the setting that is missing by default',
      paragraphs: [
        'Many HTTP clients wait **forever** by default. That is the most expensive default in backend programming. Picture the inventory service hanging: it accepts connections and never answers. Each request to your orders service calls inventory and blocks. Tomcat has 200 request threads by default; within seconds all 200 are parked inside that call, and your service stops answering **everything**, including endpoints that never touch inventory and the health check. One sick dependency has become two sick services, and whoever calls you is next. This is a **cascading failure**, and a timeout is the first defence against it.',
        'There are two timeouts and you set both. The **connect timeout** limits how long to wait for the TCP connection to open; a healthy network connects in milliseconds, so a few hundred milliseconds is plenty. The **read timeout** (also called response or socket timeout) limits how long to wait for the answer once connected. Choose it from the dependency\'s real behaviour: if its 99th percentile is 300 ms, a read timeout around 1 second is generous, and 30 seconds is no protection at all. Also think about **your own caller**: if the browser gives up on you after 5 seconds, waiting 10 seconds for inventory only produces answers nobody is listening for.',
        'A timeout is not an error in the other service only; it is a decision in yours. When it fires you free the thread and choose: retry, answer from a cache, degrade (show the product without a stock count), or fail fast with a clear error. All of those are better than hanging.',
      ],
    },
    {
      heading: 'What to retry, and how',
      paragraphs: [
        'Many failures are **transient**: a deploy restarted an instance, a packet was lost, a load balancer shed load for a second. Trying again a moment later often works, so a client should retry, but only the right things. A **4xx** says your request is wrong: the same request will fail the same way, so retrying a 400 or a 404 only doubles the load (429 Too Many Requests and 408 are the exceptions: retry later). A **5xx**, a **timeout** or a **connection failure** may succeed next time and is worth retrying.',
        'How you retry matters as much. Retrying **immediately** hits a struggling service at its worst moment, and if a thousand clients do it together they keep it down: a **retry storm**. So wait between tries, and wait longer each time: **exponential backoff** (100 ms, 200 ms, 400 ms). Add **jitter**, a random part, so clients that failed together do not all come back together. And **cap the attempts** at a small number such as three: a call that fails three times is not transient. Remember that retries multiply across layers: three tries in the gateway times three in your service times three in the client library is 27 calls for one user click.',
        'The last question is whether a retry is **safe**. A timeout does not tell you whether the server did the work: maybe the reservation was created and only the answer was lost. Repeating a `GET` is harmless because it changes nothing. Repeating a `POST` may reserve stock twice or charge a card twice. The standard fix is an **idempotency key**: the client generates one unique id per logical operation, sends it in a header on the first try and on **every retry**, and the server remembers which keys it has completed and answers a repeat with the stored result instead of doing the work again.',
      ],
      walkthrough: {
        title: 'One reservation, one lost answer',
        steps: [
          'The orders service wants to reserve 2 pens. It generates the key `7f3a…` for this operation and sends `POST /reservations` with the header `Idempotency-Key: 7f3a…`.',
          'Inventory creates reservation `r-9` and stores it under that key. Its answer is delayed by a slow network link.',
          'After 2 seconds the read timeout fires in the orders service. The thread is free again. The client cannot know whether the reservation exists.',
          'The failure is a timeout, so it is retryable. The client waits 100 ms (the first backoff) and sends the **same request with the same key**.',
          'Inventory looks up `7f3a…`, finds `r-9`, and returns it with 201 again. It does **not** reserve two more pens.',
          'The orders service receives `r-9`. One reservation exists, the customer was charged once, and the only trace of the incident is one retry in the metrics. With a fresh key on the retry there would now be four pens reserved.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Never retry a POST that has no idempotency key',
        body: 'If the server does not support idempotency keys, a timed-out write is in an unknown state. Report the failure and let a human or a reconciliation job sort it out; a blind retry turns one unknown into a possible duplicate.',
      },
    },
    {
      heading: 'Map errors at the boundary, and test against real HTTP',
      paragraphs: [
        'The rest of your code should not know that inventory is reached over HTTP. If `HttpClientErrorException` escapes into a service class, HTTP details leak everywhere, and a `@RestControllerAdvice` may even turn the **other** service\'s 404 into **your** 404. Translate at the client: a 404 for a stock lookup becomes `Optional.empty()`, a 409 on a reservation becomes `OutOfStockException`, any other 4xx becomes an exception that says your request was rejected (a bug to fix), and exhausted retries become `InventoryUnavailableException`, which your API can report as 503. Each outcome then has one meaning and one handler.',
        'Test the client against **real HTTP**, because the interesting behaviour (timeouts, status codes, headers) lives there. The lab starts a small HTTP server on a free port and scripts its answers; in a project you would use **WireMock** or Spring\'s `MockRestServiceServer`. Mocking the client class itself in other tests is fine, but something must prove the client handles a slow server and a 503.',
        'Timeouts and retries are the base layer. Under sustained failure you also want a **circuit breaker**, which stops calling a dependency that keeps failing and gives it time to recover, and a **bulkhead**, which limits how many threads one dependency may occupy. Libraries such as Resilience4j provide them; the resilience lesson in the system design track builds them from scratch. Finally, record **metrics** per dependency (latency, error rate, retries): the first question in an incident is which downstream call is slow.',
      ],
    },
  ],
  takeaways: [
    'A remote call can be slow, never answer, or fail after the work was done; plan for all three.',
    'Use RestClient in Spring MVC services: one configured, reused instance per remote service.',
    'Always set a connect timeout and a read timeout; without them one hanging dependency exhausts your request threads.',
    'Retry 5xx, timeouts and connection failures; do not retry 4xx. Use exponential backoff with jitter and a small cap.',
    'A retried write needs an idempotency key that stays the same on every attempt.',
    'Translate HTTP errors into domain results at the client and test the client against a real HTTP server.',
  ],
  exercises: [
    {
      title: 'Design the payment call',
      prompt:
        'Your checkout endpoint calls a payment provider with `POST /charges`. The provider\'s p99 latency is 800 ms, it supports an `Idempotency-Key` header, and the browser waits at most 10 seconds for checkout. Decide the connect and read timeouts, how many attempts with what waits, which responses are retried, where the idempotency key comes from, and what the customer sees when every attempt fails. Then run the lab to build a client with these rules.',
      hints: [
        'Add up the worst case: attempts times read timeout plus the waits. Does it fit in 10 seconds?',
        'If the key were generated inside the retry loop, what would the provider see?',
        'Is a 402 Payment Required worth sending again?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Timeouts:  connect 500 ms, read 2 s (well above the 800 ms p99, well below the browser's 10 s).
Attempts:  3 in total, waiting about 200 ms then 400 ms with jitter. Worst case 3 x 2 s + 0.6 s = 6.6 s, inside 10 s.
Retried:   5xx, timeouts, connection failures, and 429 after the Retry-After delay.
Not retried: 4xx such as 400 (our bug) and 402 (card declined): the same request gets the same answer.
Key:       generated once when the checkout attempt is created and stored with the order, so every retry
           (and a user double-click) sends the same key and the card is charged once.
All fail:  the order stays "payment pending", the customer sees "we could not confirm your payment, you have
           not been charged twice", and a job checks the charge status by key later.`,
        },
      ],
      explanation:
        'The timeout comes from the dependency\'s latency and the caller\'s patience, the retry budget must fit inside the caller\'s deadline, and the idempotency key belongs to the business operation, not to the HTTP attempt.',
    },
  ],
  lab: {
    module: 'web',
    goal: 'An inventory client built on RestClient with both timeouts, retries with exponential backoff for server errors and network failures only, an idempotency key that survives retries, and HTTP errors mapped to domain exceptions.',
    minutes: 45,
    steps: [
      'Run `./lab spring-http-clients`. The tests start a real HTTP server on a free port and script its answers, including slow ones.',
      'In the constructor build the `RestClient` with the base URL, an `Accept: application/json` header and **both** timeouts from `Settings`.',
      'Implement `stock`: 200 gives the `Stock`, 404 gives `Optional.empty()`, another 4xx throws `ClientRejectedException` with the status. None of those are retried.',
      'Add the retry loop for 5xx, timeouts and refused connections: up to `maxAttempts` tries, calling the `sleeper` with the backoff, then twice that, before each retry. After the last failure throw `InventoryUnavailableException`.',
      'Implement `reserve`: a JSON `POST` with the `Idempotency-Key` header, the same key on every retry, and 409 mapped to `OutOfStockException` without a retry.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Inventory starts hanging without answering. Within a minute this service stops responding on every endpoint. What is missing?',
      [
        'A larger Tomcat thread pool',
        'A read timeout on the client',
        'A `@Transactional` annotation',
        'A JSON message converter',
      ],
      1,
      'With no read timeout each request thread waits forever inside the call, until all request threads are stuck and nothing else can be served. More threads only delays the same end.',
      `RestClient http = RestClient.builder().baseUrl(inventoryUrl).build();

Stock stock(String sku) {
    return http.get().uri("/stock/{sku}", sku).retrieve().body(Stock.class);
}`,
    ),
    q(
      'Which is better',
      'Which of these responses from a dependency should a client retry?',
      [
        'A 400 Bad Request',
        'A 404 Not Found',
        'A 503 Service Unavailable',
        'A 422 Unprocessable Entity',
      ],
      2,
      'A 503 is a temporary condition on the server, so a later attempt may succeed. The 4xx answers describe a problem with the request itself, which a retry repeats unchanged.',
    ),
    q(
      'Predict the output',
      'The backoff is 100 ms and `maxAttempts` is 4. Every attempt gets a 503. Which waits does the sleeper see?',
      [
        '100, 100, 100 and 100 ms',
        '100, 200 and 400 ms',
        '100, 200, 400 and 800 ms',
        '200, 400 and 800 ms',
      ],
      1,
      'There is a wait before each retry, not after the last attempt: four attempts have three gaps, and each gap doubles, giving 100, 200 and 400 ms.',
      `for (int attempt = 1; attempt <= maxAttempts; attempt++) {
    if (attempt > 1) sleeper.accept(backoff.multipliedBy(1L << (attempt - 2)));
    try { return call.get(); } catch (HttpServerErrorException e) { last = e; }
}
throw new InventoryUnavailableException(maxAttempts, last);`,
    ),
    q(
      undefined,
      'A `POST /reservations` times out and the client retries it. What makes that retry safe?',
      [
        'Using a longer read timeout on the retry',
        'Sending the same idempotency key again',
        'Generating a new idempotency key',
        'Sending the retry as a `PUT` instead',
      ],
      1,
      'The server recognises the repeated key and returns the stored result instead of reserving again. A new key would look like a new operation and create a duplicate.',
    ),
    q(
      undefined,
      'Why add random jitter to the wait between retries?',
      [
        'It makes each retry faster on average',
        'It spreads out clients that failed together',
        'It lets 4xx responses be retried safely',
        'It replaces the need for a read timeout',
      ],
      1,
      'Clients that failed at the same moment would otherwise all retry at the same moment and hit the recovering service in waves. Jitter spreads them over time.',
    ),
  ],
  recall: [
    {
      prompt: 'What are the connect timeout and the read timeout, and what happens without them?',
      answer:
        'Connect timeout: how long to wait for the TCP connection to open (hundreds of milliseconds). Read timeout: how long to wait for the response once connected (chosen from the dependency\'s p99 and the caller\'s own deadline). Without them a hanging dependency parks every request thread inside the call and the calling service stops answering everything: a cascading failure.',
    },
    {
      prompt: 'Which failures should an HTTP client retry, and how?',
      answer:
        'Retry 5xx, timeouts and connection failures (and 429 after its delay); never ordinary 4xx, because the same request fails the same way. Use exponential backoff with jitter, cap the attempts at a small number, and keep the total inside the caller\'s deadline. Retries multiply across layers.',
    },
    {
      prompt: 'How does an idempotency key make a retried POST safe?',
      answer:
        'The client creates one unique key per business operation and sends it on the first attempt and every retry. The server stores the result under the key and answers a repeated key with the stored result instead of doing the work again, so a retry after a lost response cannot create a duplicate.',
    },
  ],
};
