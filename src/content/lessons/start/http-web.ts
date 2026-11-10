import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const httpWeb: LessonSource = {
  id: 'http-web',
  title: 'How a request reaches your code',
  level: 'Beginner',
  summary:
    'What actually travels between the browser and your server: the request line, headers, body, status code, and the rules about methods that make an API safe to retry.',
  objectives: [
    'Read a raw HTTP request and response and name every part',
    'Choose the right method and status code, and say which methods are safe to retry',
    'Use `curl -v` to decide whether a bug is in the client or the server',
  ],
  sections: [
    {
      heading: 'HTTP is text with rules',
      paragraphs: [
        'You have used HTTP through `fetch`, which hides the wire format. On the server you are much closer to it, so it pays to see the raw thing once. An HTTP/1.1 exchange is two blocks of text. The client sends a **request**: a request line, headers, a blank line, and an optional body. The server sends a **response**: a status line, headers, a blank line, and an optional body.',
        'The request line has three parts: the **method** (what you want to do), the **path** (which resource), and the protocol version. Headers are `Name: value` pairs carrying metadata: what format the body is in (`Content-Type`), what the client can accept back (`Accept`), who is asking (`Authorization`). The blank line matters: it is how the receiver knows the headers have ended.',
        'A framework such as Spring parses this text for you and calls one of your methods. But every annotation you will learn is a way of saying something about this text: `@GetMapping("/tasks/{id}")` matches the request line, `@RequestBody` reads the body, `ResponseEntity.status(201)` writes the status line. When something goes wrong, the text is the ground truth.',
      ],
      code: [
        {
          lang: 'http',
          file: 'request and response',
          code: `POST /tasks HTTP/1.1                      <- method, path, version
Host: api.example.com                     <- which site (many share one IP)
Content-Type: application/json            <- format of the body I am sending
Accept: application/json                  <- format I want back
Authorization: Bearer eyJhbGciOi...       <- who I am
Content-Length: 25
                                          <- blank line: headers are over
{"title":"Write the lab"}

HTTP/1.1 201 Created                      <- version, status code, reason
Location: /tasks/42                       <- where the new thing lives
Content-Type: application/json
Content-Length: 46

{"id":42,"title":"Write the lab","done":false}`,
        },
      ],
    },
    {
      heading: 'What happens before your code runs',
      paragraphs: [
        'Between the user pressing Enter and your controller method being called, five things happen. Each one is a place a request can fail, and knowing the order lets you read an error message and know which layer produced it.',
      ],
      walkthrough: {
        title: 'One request, end to end',
        steps: [
          '**DNS.** The client turns `api.example.com` into an IP address. If this fails you see "could not resolve host", and your server never hears about it.',
          '**TCP.** The client opens a connection to that IP on a port (443 for HTTPS, 8080 for a local Spring Boot app). "Connection refused" means nothing is listening on that port: the server is down or on a different port.',
          '**TLS.** For HTTPS, the two sides agree on encryption and the server proves its identity with a certificate. Certificate errors happen here, still before any HTTP.',
          '**HTTP request.** The client sends the text you saw above. From this point your server is involved.',
          '**Routing.** The server matches method and path to one handler. No match on the path gives **404**; the path exists but not for that method gives **405**.',
          '**Your code.** The body is parsed and validated (failure: **400**), identity is checked (**401** not logged in, **403** not allowed), your logic runs, and the return value is written as the response.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Timeouts and "connection refused" are not HTTP errors',
        body: 'A status code means the server answered. No status code at all (refused, reset, timed out, could not resolve) means the problem is in steps 1 to 3: the name, the network or the process. Do not go looking in your controller for those.',
      },
    },
    {
      heading: 'Methods: what the client is promising',
      paragraphs: [
        'The method is not decoration. It tells every piece of software between the client and you what is safe to do with the request, and two properties matter.',
        'A method is **safe** if it does not change anything on the server. `GET` and `HEAD` are safe. That is why browsers prefetch links, crawlers follow them and caches store their responses. If your `GET /tasks/7/delete` endpoint deletes a task, a link preview can delete your data.',
        'A method is **idempotent** if sending it twice has the same effect as sending it once. `GET`, `PUT` and `DELETE` are idempotent: setting a task\'s title to "x" twice leaves it "x"; deleting task 7 twice leaves it deleted. `POST` is not: two `POST /tasks` create two tasks. This matters because networks fail in an awkward way: the client sends a request, the connection drops, and the client cannot tell whether the server did the work. For idempotent methods the answer is easy, retry. For `POST` a retry may charge a card twice, and you will later learn to fix that with an idempotency key.',
      ],
      code: [
        {
          lang: 'text',
          file: 'methods.txt',
          code: `Method   Meaning                         Safe   Idempotent   Typical success
GET      read a resource                 yes    yes          200 OK
POST     create, or run an action        no     no           201 Created + Location
PUT      replace a resource entirely     no     yes          200 OK or 204 No Content
PATCH    change part of a resource       no     not always   200 OK
DELETE   remove a resource               no     yes          204 No Content`,
        },
      ],
    },
    {
      heading: 'Status codes: who has to act',
      paragraphs: [
        'The first digit says whose move it is. **2xx**: it worked. **3xx**: look somewhere else. **4xx**: the client sent something wrong, and repeating the same request will fail the same way. **5xx**: the server failed, and the same request may succeed later. Clients, load balancers and monitoring all act on this digit. A retry library retries 503 and does not retry 400. An alert fires on a rise in 5xx and not on 4xx.',
        'That is why returning the right class matters more than picking the perfect code. The classic mistake is answering `200 OK` with `{"error": "not found"}` in the body. The frontend\'s `response.ok` is true, the monitoring sees a healthy service, and every consumer has to parse the body to learn that it failed. The opposite mistake is letting a validation problem escape as a 500: now your alerts fire for something the user typed.',
        'You need about ten codes for most APIs: 200, 201, 204 for success; 400 (malformed or invalid input), 401 (not authenticated), 403 (authenticated but not allowed), 404 (no such resource), 409 (conflicts with current state, such as a duplicate), 422 or 400 for failed validation, 429 (too many requests); and 500 and 503 for failures on your side.',
      ],
      callout: {
        tone: 'warn',
        title: '401 and 403 are different questions',
        body: '401 means "I do not know who you are": log in and try again. 403 means "I know who you are and the answer is no": logging in again will not help. Mixing them up sends frontends into login loops.',
      },
    },
    {
      heading: 'Debugging with curl',
      paragraphs: [
        '`curl -v` shows the conversation as it really happened: lines starting with `>` are what was sent, lines starting with `<` are what came back. It is the fastest way to split a bug in half. If curl gets the right response, the server is fine and the bug is in how the frontend builds the request. If curl gets the wrong response, the frontend is irrelevant and you can stop reading React code.',
        'Use `-X` to choose the method, `-H` to add a header, and `-d` to send a body. Use `-i` when you only want the response headers and body. Get into the habit of reproducing a bug with one curl command before changing any code: that command is also the perfect thing to paste into a bug report or a test.',
        'HTTP is also **stateless**: the server does not remember the previous request from the same client. Everything needed to handle a request, including who is asking, must be in that request. That is the rule that lets you run three copies of your server behind a load balancer, and it is the same rule that made the cart in the previous lesson a bug.',
      ],
      code: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `curl -v -X POST http://localhost:8080/tasks \\
     -H "Content-Type: text/plain" \\
     -d "Write the lab"

> POST /tasks HTTP/1.1
> Host: localhost:8080
> Content-Type: text/plain
> Content-Length: 13
>
< HTTP/1.1 201 Created
< Location: /tasks/1
< Content-Type: application/json
<
{"id":1,"title":"Write the lab","done":false}`,
        },
      ],
    },
  ],
  takeaways: [
    'A request is a method, a path, headers and a body; a response is a status code, headers and a body.',
    'No status code means the failure happened before HTTP: name, network or process.',
    'GET must never change data; GET, PUT and DELETE are safe to retry, POST is not.',
    'The first digit of the status says who must act: 4xx the client, 5xx the server.',
    'Reproduce with `curl -v` before touching code.',
  ],
  exercises: [
    {
      title: 'Pick the status codes',
      prompt:
        'For each situation, write the method, path and the status code a well-behaved task API should return. Do it from memory, then compare.\n\n(a) Create a task successfully. (b) Read task 99, which does not exist. (c) Create a task with an empty title. (d) Delete task 7, which exists. (e) Send `PUT /tasks` (the collection) when only GET and POST are supported there. (f) Read a task without being logged in. (g) Read a task that belongs to another user.',
      hints: [
        'Three of these are the client\'s mistake in different ways: bad input, missing identity, not permitted.',
        'A successful create should tell the client where the new resource lives. Which header does that?',
        'For (e) the path exists but the method does not. That has its own code, and a header listing what is allowed.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) POST   /tasks      201 Created, with Location: /tasks/{id}
(b) GET    /tasks/99   404 Not Found
(c) POST   /tasks      400 Bad Request (or 422), naming the failing field
(d) DELETE /tasks/7    204 No Content
(e) PUT    /tasks      405 Method Not Allowed, with Allow: GET, POST
(f) GET    /tasks/7    401 Unauthorized
(g) GET    /tasks/7    403 Forbidden (or 404, to avoid revealing it exists)`,
        },
      ],
      explanation:
        'Each code tells the client what to do next: fix the input (400), log in (401), stop asking (403), stop looking (404), use another method (405). For (g), many APIs answer 404 so that an attacker cannot learn which ids exist.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A small task API, written without a framework, answers real HTTP requests with the correct status codes and headers.',
    minutes: 35,
    steps: [
      'Run `./lab http-web`. The tests start a real server on a free port and call it with Java\'s `HttpClient`.',
      'Open `TaskApi.java`. Everything goes through one method, `handle(Request)`, which returns a `Response`. `Server.java` already turns sockets into `Request` objects for you; do not change it.',
      'Implement the routes one test at a time: `GET /tasks`, `GET /tasks/{id}`, `POST /tasks` (201 plus `Location`), `DELETE /tasks/{id}` (204).',
      'Then the failure paths: unknown id (404), blank title (400), unsupported method on a known path (405 with an `Allow` header), unknown path (404).',
      'Try it by hand: run `TaskApi.main`, then use the `curl -v` command from this lesson against `localhost:8080`.',
    ],
  },
  quiz: [
    q(
      undefined,
      '`curl` prints "Connection refused" for `http://localhost:8080/tasks`. Where is the problem?',
      [
        'The controller threw an exception',
        'The path `/tasks` has no handler',
        'Nothing is listening on that port',
        'The request body failed validation',
      ],
      2,
      'A refused connection happens at the TCP step, before any HTTP is exchanged. The server process is not running or is on another port. A handler or validation problem would produce a status code.',
    ),
    q(
      'Predict the output',
      'The server supports only `GET` and `POST` on `/tasks`. What status does this request get?',
      ['404 Not Found', '405 Method Not Allowed', '400 Bad Request', '501 Not Implemented'],
      1,
      'The path exists, but not for this method, so the answer is 405 with an `Allow: GET, POST` header. 404 would mean the path itself is unknown.',
      `DELETE /tasks HTTP/1.1
Host: localhost:8080`,
    ),
    q(
      'Spot the bug',
      'A frontend developer says "the API always succeeds but sometimes nothing is saved". What is wrong with this response to a request with an empty title?',
      [
        'It should not include a JSON body',
        'The content type should be text',
        'It reports a failure as a success',
        'It is missing a Location header',
      ],
      2,
      'The status line says the request worked. `response.ok` is true, monitoring sees success, and clients must parse the body to find the error. Invalid input should be a 400.',
      `HTTP/1.1 200 OK
Content-Type: application/json

{"error":"title must not be blank"}`,
    ),
    q(
      'Which is better',
      'A request times out and the client cannot tell whether the server processed it. Which of these is unsafe to resend automatically?',
      ['GET /tasks/7', 'PUT /tasks/7', 'DELETE /tasks/7', 'POST /tasks'],
      3,
      '`POST` is not idempotent: sending it twice may create two tasks. The others leave the server in the same state however many times they arrive.',
    ),
    q(
      undefined,
      'A logged-in user requests an invoice that belongs to a different customer. Which status fits?',
      ['401 Unauthorized', '403 Forbidden', '400 Bad Request', '409 Conflict'],
      1,
      'The server knows who the user is; they are simply not allowed. 401 would tell the client to log in again, which cannot help. (Answering 404 is also common, to hide that the invoice exists.)',
    ),
  ],
  recall: [
    {
      prompt: 'List the steps between typing a URL and your handler method running. For each, say what failure looks like.',
      answer:
        'DNS (could not resolve host), TCP connect (connection refused or timeout), TLS (certificate error), HTTP request sent, routing (404 unknown path, 405 wrong method), then parsing, validation and auth in your code (400, 401, 403). Failures before the HTTP step have no status code.',
    },
    {
      prompt: 'What do "safe" and "idempotent" mean, and which common methods are each?',
      answer:
        'Safe: does not change server state (GET, HEAD). Idempotent: repeating it has the same effect as doing it once (GET, PUT, DELETE). POST is neither, which is why retrying a POST can duplicate work.',
    },
    {
      prompt: 'Why is answering `200 OK` with an error message in the body harmful?',
      answer:
        'Everything that acts on the status code is misled: `response.ok` is true, retry logic and caches treat it as success, and monitoring shows a healthy service. The first digit must say who has to act: 4xx for the client, 5xx for the server.',
    },
  ],
};
