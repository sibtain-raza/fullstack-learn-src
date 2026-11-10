import type { TrackSource as Track } from './types';

export const startTrack: Track = {
  id: 'start',
  title: 'Start here',
  kicker: 'Before track 01',
  description:
    'The bridge from frontend to backend: what transfers, how a request reaches code, the terminal and Git, and a first Spring Boot endpoint. Begin here if you know some JavaScript or Java and nothing about servers.',
  accent: 'sky',
  requires: [],
  lessons: [
    {
      id: 'frontend-to-backend',
      title: 'What transfers from frontend',
      minutes: 18,
      level: 'Beginner',
      summary:
        'You already speak HTTP, JSON, async and Git. This lesson maps that knowledge onto the server and names the five things that are genuinely new, so you do not underestimate them.',
      objectives: [
        'Map frontend concepts onto their backend equivalents',
        'Name the mental models that do not transfer: shared state, transactions, statelessness',
        'Choose where to start based on what you already know',
      ],
      sections: [
        {
          heading: 'The same request, from the other side',
          paragraphs: [
            'You have called APIs for years. Now you implement them. Your `fetch` becomes a controller method, the JSON you typed becomes a response record, and the dev proxy in your bundler becomes a reverse proxy or load balancer. The protocol does not change — that is a genuine head start over someone learning both at once.',
            'The shift is **where state lives**. Browser state is disposable, per user, and lost on refresh. Server state is shared by every request, changed concurrently, and expected to survive restarts. A React component re-renders and forgets; a Spring bean is created once and reused by every request.',
            'Keep the client-side instinct for boundaries and error states. Apply it to the server: validate at the edge, return typed responses, and make failure a designed path rather than a stack trace.',
          ],
          code: [
            {
              lang: 'text',
              file: 'concept map',
              code: `You know                        You are learning
fetch + JSON                   RestClient / @RestController + DTO records
npm + package.json             Maven + pom.xml (or Gradle)
TypeScript types               Java types, checked by the compiler and JVM
Promise.all                    CompletableFuture.allOf
zod / yup validation           Bean Validation at the API boundary
React component state          Stateless service + Postgres / Redis
local dev server               Embedded Tomcat via Spring Boot
Static site deploy             Container image + health probes + migrations`,
            },
          ],
          callout: {
            tone: 'tip',
            title: 'Your advantage is the contract',
            body: 'Most backend beginners have never debugged a 401, a CORS preflight or a stale cache. You have. You will be faster than you expect at API design and slower than you expect at SQL and concurrency.',
          },
        },
        {
          heading: 'The five genuinely new things',
          paragraphs: [
            '**Static types on the JVM.** TypeScript disappears at runtime; Java types are enforced by the compiler and the virtual machine. There is no `undefined`, no structural typing, and no union types — but records, sealed interfaces and pattern matching cover most of what you used discriminated unions for.',
            '**Concurrency.** JavaScript runs your code on one thread with an event loop. A Spring server handles many requests on different threads at once. That is why singleton beans must not hold request data, why `count++` can lose updates, and why transactions exist.',
            '**Relational data.** The browser gave you a JSON blob; the database gives you tables, joins, indexes and constraints. Fetching everything and filtering in memory is the frontend habit that becomes an N+1 bug and a ten-second endpoint.',
            '**Statelessness.** No localStorage on the server. Identity arrives with every request as a cookie or token, and any instance must be able to serve any request. That is what makes horizontal scaling possible.',
            '**Operations.** You no longer ship files to a CDN. You ship a process that holds connections, runs migrations, emits logs and metrics, and must shut down without dropping requests.',
          ],
          callout: {
            tone: 'warn',
            title: 'The trap: treating the database as a JSON store',
            body: 'Loading an aggregate, editing it in memory and writing it back feels like React state. It produces lost updates, N+1 queries and race conditions. Learn SQL joins, indexes and transactions before you reach for an ORM.',
          },
        },
        {
          heading: 'Where to start in this path',
          paragraphs: [
            'If `fetch`, status codes and Git are second nature, skim [How a request reaches your code](#/lesson/http-web) and [The terminal and Git workflow](#/lesson/terminal-git). Read this lesson, then go straight to [How Java actually runs](#/lesson/jvm-toolchain) and the Java language lessons.',
            'Week 2 is where your TypeScript intuition helps and misleads: streams are not array methods, `Optional` is not `undefined`, and checked exceptions do not exist in your old world. Week 3 maps routing and validation onto Spring. Week 4 is the genuinely foreign part — give it the most time.',
            'Do not skip testing, transactions or observability because the frontend never needed them. They are the difference between an API that works on your machine and one you can be on call for.',
          ],
        },
      ],
      quiz: [
        {
          question: 'Which task is genuinely new when moving from a React frontend to a Spring backend?',
          options: [
            'Sending HTTP requests and parsing JSON',
            'Managing concurrent writes to shared data',
            'Using Git branches and pull requests',
            'Validating user input',
          ],
          answer: 1,
          explanation:
            'The browser serialises your code on one thread. A server runs requests in parallel, so shared state, locking and transactions become your problem.',
        },
        {
          question: 'A `@Service` bean is a singleton by default. What does that require of your code?',
          options: [
            'Every method must be synchronized',
            'The bean must not keep per-request state in its fields',
            'It must be recreated for each request',
            'It cannot have constructor dependencies',
          ],
          answer: 1,
          explanation:
            'One instance serves every request concurrently. Keep request data in parameters and local variables, not fields.',
        },
      ],
      takeaways: [
        'HTTP, JSON, Git, package managers and CI transfer directly; the protocol is not the hard part.',
        'New ground: JVM types, concurrency and shared state, relational data, stateless services, operations.',
        'Skim what you know, then spend your time on SQL, transactions and tests.',
      ],
    },
    {
      id: 'http-web',
      title: 'How a request reaches your code',
      minutes: 20,
      level: 'Beginner',
      summary:
        'DNS, HTTP, JSON and REST in the order you meet them: what the browser sends, what your server returns, and how to inspect both without a framework.',
      objectives: [
        'Trace a URL through DNS, TCP, TLS and HTTP',
        'Read a raw request and response, including status codes and headers',
        'Call a JSON API with curl and explain what makes an API RESTful',
      ],
      sections: [
        {
          heading: 'From a URL to a socket',
          paragraphs: [
            'A URL has four parts: scheme (`https`), host (`api.example.com`), path (`/api/v1/orders/42`) and optional query (`?page=2`). The browser first asks **DNS** to turn the host into an IP address, then opens a TCP connection to port 443 and negotiates TLS. Only then does it send an HTTP request over that encrypted connection.',
            'HTTP is a text protocol with a simple shape: a request line, headers, a blank line, and an optional body. The server answers with a status line, headers and a body. That is the whole contract. Everything Spring, nginx and your load balancer do is shaping and routing these messages.',
            'Your Java process does not see a URL. It sees bytes arrive on a port, and a framework parses them into a method call. When something fails, decide which half you are debugging: did the request arrive (network, DNS, firewall) or did your code throw (application)?',
          ],
          code: [
            {
              lang: 'http',
              file: 'a request and its response',
              code: `GET /api/v1/orders/42 HTTP/1.1
Host: api.example.com
Accept: application/json
Authorization: Bearer eyJhbGciOiJIUzI1NiJ9...

HTTP/1.1 200 OK
Content-Type: application/json
Cache-Control: private, max-age=60

{
  "id": "42",
  "status": "PAID",
  "totalCents": 2599
}`,
            },
          ],
        },
        {
          heading: 'Methods, statuses and headers',
          paragraphs: [
            'The method says what you intend. `GET` reads and must not change anything. `POST` creates. `PUT` replaces a whole resource and is idempotent — sending it twice leaves the same state. `PATCH` changes part of one. `DELETE` removes. Idempotency matters because networks retry.',
            'Status codes are grouped: 2xx success, 3xx redirect, 4xx the client made a mistake, 5xx the server did. `200` is a normal read, `201` a creation, `204` a success with no body, `400` malformed input, `401` not authenticated, `403` authenticated but not allowed, `404` missing, `409` conflict, `500` an unhandled bug. Returning 200 for everything forces clients to parse the body to know whether it worked.',
            'Headers carry metadata. `Content-Type` says how to parse the body (`application/json`), `Accept` says what the client wants, `Authorization` carries credentials, `Cache-Control` tells caches what to keep, and `Location` on a 201 points at the new resource. JSON is just text with a shape both sides agree on — there is no schema unless you add one.',
          ],
          code: [
            {
              lang: 'bash',
              file: 'terminal',
              code: `# Show status line, headers and body
curl -i https://api.example.com/api/v1/orders/42

# Send JSON
curl -i -X POST https://api.example.com/api/v1/orders \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: Bearer TOKEN' \\
  -d '{"customer":"ada","items":[{"sku":"A-1","quantity":2}]}'`,
            },
          ],
          callout: {
            tone: 'tip',
            title: 'Use curl before blaming the frontend',
            body: 'If curl gets a correct response, the server is fine and the problem is in the UI, CORS or the browser. If curl fails, no amount of React debugging will help.',
          },
        },
        {
          heading: 'REST is a style, not a library',
          paragraphs: [
            'REST models **resources** as nouns with URLs (`/orders/42`), uses HTTP methods as verbs, and keeps each request self-contained — the server does not remember your previous call. That statelessness is why a backend can run on ten identical instances behind a load balancer.',
            'Alternative styles exist (GraphQL, gRPC), but HTTP plus JSON is what most backends expose and what every other system in this curriculum speaks: a Kafka consumer publishes JSON, a cache stores the response, a dashboard reads the same metrics endpoint.',
          ],
        },
      ],
      quiz: [
        {
          question: 'What does DNS do for an HTTP request?',
          options: [
            'Encrypts the request body',
            'Resolves a hostname to an IP address',
            'Chooses the HTTP method',
            'Caches the response in the browser',
          ],
          answer: 1,
          explanation:
            'DNS maps `api.example.com` to an address the operating system can connect to; TLS and HTTP happen afterwards.',
        },
        {
          question: 'A request arrives with a valid token for a user who is not allowed to delete the resource. Which status fits?',
          options: ['401 Unauthorized', '403 Forbidden', '404 Not Found', '500 Internal Server Error'],
          answer: 1,
          explanation:
            '401 means the identity is missing or invalid; 403 means the identity is known but lacks permission.',
        },
      ],
      takeaways: [
        'A URL becomes a socket request via DNS, TCP and TLS; HTTP is a text contract on top.',
        'Methods and status codes carry meaning — use them instead of returning 200 for everything.',
        'Test APIs with curl before touching any UI code.',
      ],
    },
    {
      id: 'terminal-git',
      title: 'The terminal and Git workflow',
      minutes: 22,
      level: 'Beginner',
      summary:
        'The two tools every backend job assumes: a shell you can navigate and inspect, and Git branches you can explain in a review.',
      objectives: [
        'Navigate, search and run processes from a shell',
        'Pass configuration through environment variables without committing secrets',
        'Work on a branch, commit deliberately and open a pull request',
      ],
      sections: [
        {
          heading: 'A shell is a debugging tool',
          paragraphs: [
            'Four commands cover most navigation: `pwd` (where am I), `ls -la` (what is here, including hidden files), `cd` (move), and `cat` or `less` (read). Then `grep -r "TODO" src` searches contents, `find . -name "*.java"` searches names, and `|` sends one command output into the next.',
            'Processes and ports matter as soon as you run a server. `ps aux | grep java` shows what is running, `ss -ltnp` shows listening ports, and `kill <pid>` stops a process politely. On macOS, `lsof -i :8080` answers the classic "port already in use" question.',
            'Environment variables are how configuration reaches a program without being compiled into it: `export DATABASE_URL=jdbc:postgresql://localhost:5432/shop` for the current shell, or a `.env` file loaded by your tooling. `env | grep DATABASE` proves what the process will see.',
          ],
          code: [
            {
              lang: 'bash',
              file: 'terminal',
              code: `pwd
ls -la
cd src/main/java
grep -rn "TODO" .
find . -name "*.java" | head -20

ps aux | grep java
ss -ltnp | grep 8080          # Linux; on macOS use: lsof -i :8080
kill 8123

export DATABASE_URL=jdbc:postgresql://localhost:5432/shop
env | grep DATABASE`,
            },
          ],
        },
        {
          heading: 'Git has three places for your code',
          paragraphs: [
            'The **working tree** is your files. The **index** is what you have staged. `HEAD` is your last commit. `git status` shows the difference between them; that is the command you will run more than any other.',
            'A branch is a movable label on a commit graph. Create one per change (`feature/order-cancel`), commit in small steps with messages that explain why, push, and open a pull request. Small diffs get careful reviews; thousand-line diffs get a rubber stamp.',
            'Never commit secrets, build output or editor state. `.gitignore` keeps `target/`, `node_modules/`, `.env` and IDE folders out of the repository. If a secret does land in history, rotate it — deleting the commit does not un-leak it.',
          ],
          code: [
            {
              lang: 'bash',
              file: 'daily Git flow',
              code: `git switch main
git pull --ff-only
git switch -c feature/order-cancel

# ... edit files ...
git status
git diff
git add src/main/java/com/example/orders/OrderService.java
git commit -m "Reject cancellation after an order ships"

git push -u origin feature/order-cancel
# open a pull request, wait for CI, request a review`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Force pushing is not a fix',
            body: '`git push --force` rewrites history other people may have pulled. On a shared branch, prefer a revert commit. Reserve force-push for your own unshared feature branch.',
          },
        },
        {
          heading: 'The loop that actually fixes bugs',
          paragraphs: [
            'Reproduce it with the smallest command you can. In the log, read the **first** error, not the noise that follows it; in a stack trace, read the last `Caused by`. Find the log line just before the failure. Change one thing. Run the same command again. This loop beats guessing every time.',
            'When you ask for help, include the command, the Java and framework version, the full stack trace and what you already tried. You will often solve it while writing that message — and people can actually answer it.',
          ],
        },
      ],
      quiz: [
        {
          question: 'What does a non-zero exit code from a command mean?',
          options: [
            'The command succeeded',
            'The command failed or reported a problem',
            'The terminal is disconnected',
            'The command produced no output',
          ],
          answer: 1,
          explanation:
            'Shells treat 0 as success; anything else is failure. CI pipelines depend on this convention.',
        },
        {
          question: 'Where should a database password live?',
          options: [
            'In application.properties committed to Git',
            'In the README so the team can find it',
            'In environment variables or a secret manager, never in the repository',
            'In the JUnit test class',
          ],
          answer: 2,
          explanation:
            'Configuration belongs in the environment. Committed secrets stay in history and in every clone.',
        },
      ],
      takeaways: [
        'pwd, ls, cd, grep, ps, ss, kill and curl cover most backend debugging.',
        'Git: working tree → index → commit. Small branches, small commits, reviewed PRs.',
        'Secrets go in the environment or a secret manager, never in Git.',
      ],
    },
    {
      id: 'first-spring-app',
      title: 'Your first Spring Boot endpoint',
      minutes: 24,
      level: 'Beginner',
      summary:
        'Generate a project, run it, add one endpoint and see it respond. This is the loop you will repeat for every feature you ever build.',
      objectives: [
        'Generate and run a Spring Boot project from start.spring.io',
        'Add a controller, pass a query parameter and read the JSON response',
        'Diagnose the three most common startup failures',
      ],
      sections: [
        {
          heading: 'Generate, run, verify',
          paragraphs: [
            'Go to `start.spring.io`, choose Maven, Java 21 and the **Spring Web** dependency, then generate and unzip. The project has a wrapper (`mvnw`), one application class and an empty test. Run `./mvnw spring-boot:run` and look for "Tomcat started on port 8080" followed by "Started ... in ... seconds".',
            'What just happened: Spring scanned the package containing your application class, started an embedded Tomcat, and registered any controllers it found. There is no separate server to install and no XML. That is why Spring Boot is the default Java backend.',
            'Verify from outside the IDE, because that is how a real client sees it: `curl -i localhost:8080/actuator/health` once Actuator is added, or your own endpoint. A browser tab is fine too; curl shows the status code and headers.',
          ],
          code: [
            {
              lang: 'bash',
              file: 'terminal',
              code: `curl https://start.spring.io/starter.zip \\
  -d type=maven-project -d language=java \\
  -d javaVersion=21 \\
  -d groupId=com.example -d artifactId=shop \\
  -d dependencies=web -o shop.zip

unzip shop.zip -d shop
cd shop
./mvnw spring-boot:run

# in another terminal
curl -i 'localhost:8080/api/hello?name=ada'   # quotes stop zsh treating ? as a glob`,
            },
            {
              lang: 'java',
              file: 'shop/ShopApplication.java',
              code: `package com.example.shop;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class ShopApplication {
    public static void main(String[] args) {
        SpringApplication.run(ShopApplication.class, args);
    }
}`,
            },
          ],
        },
        {
          heading: 'Add one endpoint',
          paragraphs: [
            'A controller is a class annotated `@RestController`. Each method maps an HTTP method and path to Java code; the return value is serialised to JSON automatically. Put it in the same package or a sub-package of the application class, otherwise component scanning will not find it.',
            '`@RequestParam` reads the query string, `@PathVariable` reads a segment of the path, and `@RequestBody` reads JSON into an object. For now, return a `Map` or a record and let Spring handle the JSON.',
          ],
          code: [
            {
              lang: 'java',
              file: 'shop/web/HelloController.java',
              code: `package com.example.shop.web;

import java.time.Instant;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/hello")
class HelloController {

    @GetMapping
    Map<String, Object> hello(@RequestParam(defaultValue = "backend") String name) {
        return Map.of(
                "message", "Hello, " + name,
                "time", Instant.now().toString());
    }
}`,
            },
          ],
          callout: {
            tone: 'tip',
            title: 'Restart vs reload',
            body: 'Without devtools you restart after every Java change. Adding `spring-boot-devtools` restarts the app automatically when compiled classes change — still a restart, not hot-swapping, but fast enough to keep flow.',
          },
        },
        {
          heading: 'When it will not start',
          paragraphs: [
            '**Port 8080 already in use**: another process owns the port. Find it with `ss -ltnp | grep 8080` (Linux) or `lsof -i :8080` (macOS), stop it, or set `server.port=8081`.',
            '**"Parameter 0 of constructor ... required a bean"**: Spring could not find the class you asked it to inject. Missing `@Service`/`@Component`, or the class sits outside the scanned package. The error names the missing type; fix the annotation or move the class.',
            '**"Communications link failure"** or a Hikari timeout: you added a database dependency but no database is running. Start Postgres (`docker compose up -d postgres`), check the URL, user and password. Read the last `Caused by` — it usually names the real problem.',
          ],
        },
      ],
      quiz: [
        {
          question: 'Which annotation marks a class as an HTTP handler whose return values become the response body?',
          options: ['@Service', '@Repository', '@RestController', '@Configuration'],
          answer: 2,
          explanation:
            '`@RestController` combines `@Controller` and `@ResponseBody`, so returned objects are serialised (usually to JSON).',
        },
        {
          question: 'Spring Boot starts on which port by default?',
          options: ['3000', '5432', '8080', '9092'],
          answer: 2,
          explanation:
            'Embedded Tomcat listens on 8080 unless `server.port` says otherwise.',
        },
      ],
      takeaways: [
        'Generate with Spring Web, run with ./mvnw spring-boot:run, verify with curl.',
        'Controllers in the scanned package turn HTTP requests into method calls.',
        'Read the last Caused by first: port, missing bean or database connection.',
      ],
    },
  ],
};
