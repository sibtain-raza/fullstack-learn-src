import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const firstSpringApp: LessonSource = {
  id: 'first-spring-app',
  title: 'Your first Spring Boot endpoint',
  level: 'Beginner',
  summary:
    'Generate a project, run it, add an endpoint and watch it answer. Then look underneath: what each annotation does, how a return value becomes JSON, and how to read the errors everyone hits on day one.',
  objectives: [
    'Generate, run and stop a Spring Boot application',
    'Write a controller that reads query and path parameters and returns JSON',
    'Diagnose the common first-day failures from the log and the status code',
  ],
  sections: [
    {
      heading: 'What Spring Boot gives you',
      paragraphs: [
        'In the HTTP lesson\'s lab you wrote a server by hand: parse the path, switch on the method, build the response text. That is the work a web framework exists to remove. **Spring** is the framework: it creates your objects, connects them and routes requests to your methods. **Spring Boot** is the layer that makes Spring start with almost no configuration. It does that in three ways, and naming them now will explain a lot of later "magic".',
        '**Starters** are dependencies that pull in a working set of libraries. Adding `spring-boot-starter-web` gives you Spring MVC, a JSON library (Jackson) and a web server in one line. **Auto-configuration** looks at what is on the classpath and sets up sensible defaults: it sees the web starter, so it configures a web server and a JSON converter without being asked. **An embedded server**: the web server (Tomcat) is a library inside your application, so running your app *is* running the server. There is nothing to install and no separate server to deploy to. The result of a build is one runnable `.jar` file.',
      ],
      code: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `# 1. Generate at https://start.spring.io
#    Project: Maven   Language: Java   Java: 17   Dependencies: Spring Web
# 2. Unzip, then:
cd demo
./mvnw spring-boot:run

#   Tomcat started on port 8080 (http) with context path '/'
#   Started DemoApplication in 1.412 seconds

# 3. In another terminal:
curl -i localhost:8080/hello
# HTTP/1.1 404   <- the server works; there is just no /hello yet`,
        },
      ],
    },
    {
      heading: 'The three files that matter',
      paragraphs: [
        'A generated project looks large, but only three files carry meaning at this stage. `pom.xml` lists the dependencies and the Java version; it is your `package.json`. `src/main/resources/application.properties` holds configuration such as `server.port=9090`. And the main class, shown below, is the entry point.',
        '`@SpringBootApplication` on that class does two jobs worth knowing. It switches on auto-configuration. And it starts **component scanning** from the package the class is in: Spring looks through that package and every package below it for classes carrying annotations such as `@RestController` and `@Service`, and creates one object of each. This has a consequence that catches nearly everyone once. A controller in `com.example.demo.web` is found. A controller in `com.example.other` is silently ignored, the app starts cleanly, and every request to it returns 404.',
      ],
      code: [
        {
          lang: 'java',
          file: 'src/main/java/com/example/demo/DemoApplication.java',
          code: `package com.example.demo;

@SpringBootApplication          // auto-configure + scan com.example.demo and below
public class DemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(DemoApplication.class, args);   // starts Tomcat, blocks
    }
}`,
        },
      ],
    },
    {
      heading: 'A controller, annotation by annotation',
      paragraphs: [
        'A controller is an ordinary class whose methods are mapped to requests. Each annotation is a statement about the HTTP text you studied two lessons ago.',
        '`@RestController` tells Spring two things: create one of these at startup, and write whatever its methods return into the response body. `@GetMapping("/hello")` maps requests whose method is GET and whose path is `/hello` to that method. `@RequestParam` binds a query-string parameter (`?name=Asha`) to a method argument, and `defaultValue` covers the case where it is missing. `@PathVariable` binds a segment of the path itself, for URLs like `/greetings/asha`.',
        'The return type is where Java earns its keep. The method returns a `Greeting` **record**, an immutable data class declared in one line. Spring hands it to Jackson, which writes one JSON property per record component. You did not write any JSON. More important, the shape of the response is now a type that the compiler checks, so renaming a field is a compile error in every place that used it, not a surprise in production.',
      ],
      code: [
        {
          lang: 'java',
          file: 'HelloController.java',
          code: `package com.example.demo;

@RestController
public class HelloController {

    public record Greeting(String message) {}

    // GET /hello            -> {"message":"Hello, world!"}
    // GET /hello?name=Asha  -> {"message":"Hello, Asha!"}
    @GetMapping("/hello")
    public Greeting hello(@RequestParam(defaultValue = "world") String name) {
        return new Greeting("Hello, " + name + "!");
    }

    // GET /greetings/asha   -> {"message":"Hello, asha!"}
    @GetMapping("/greetings/{name}")
    public Greeting greet(@PathVariable String name) {
        return new Greeting("Hello, " + name + "!");
    }
}`,
        },
      ],
      walkthrough: {
        title: 'GET /hello?name=Asha, inside the application',
        steps: [
          'Tomcat, running inside your process, accepts the connection and parses the HTTP text into a request object. It takes a thread from its pool to handle this request.',
          'The request reaches Spring\'s **DispatcherServlet**, the single entry point for every request. It asks: which controller method is mapped to `GET /hello`?',
          'It finds `HelloController.hello`. It sees one argument marked `@RequestParam`, reads `name=Asha` from the query string, and converts it to a `String`.',
          'It calls your method on the one `HelloController` object created at startup. Your code runs and returns a `Greeting`.',
          'Because the class is a `@RestController`, Spring passes the return value to Jackson, which writes `{"message":"Hello, Asha!"}`.',
          'Spring sets status 200 and `Content-Type: application/json`, Tomcat sends the response, and the thread goes back to the pool.',
        ],
      },
    },
    {
      heading: 'The edit and run loop',
      paragraphs: [
        'Java is compiled, so a change is not live until the code is recompiled and the application restarted. The basic loop is: stop the app with Ctrl+C, run `./mvnw spring-boot:run` again, call the endpoint with curl. A restart takes a second or two for an app this size. Adding the `spring-boot-devtools` dependency makes the application restart itself whenever your IDE recompiles a class, which brings the loop close to what you are used to from a dev server.',
        'Get used to reading the startup log, because Spring tells you a great deal in it. The last lines report the port and the time taken. If startup fails, the log ends with a block headed `APPLICATION FAILED TO START`, followed by a **Description** and an **Action**. Read those two paragraphs before anything else. They are written for humans and are usually correct.',
        'Notice also what you did not do. You wrote no `main` loop, opened no socket, and never called `new HelloController()`. Spring created the object and calls it when a matching request arrives. That reversal, where the framework calls your code and not the other way round, is called **inversion of control**, and it is the idea the Spring track starts from.',
      ],
      callout: {
        tone: 'tip',
        title: 'Test without starting the server',
        body: 'Spring can route a fake request through the same DispatcherServlet in a test, with no port and no curl. The tool is called **MockMvc**, and this lesson\'s lab uses it. You will write such tests yourself in the testing track; for now, read them as executable examples of what each endpoint should do.',
      },
    },
    {
      heading: 'First-day failures and what they mean',
      paragraphs: [
        'Four problems account for most early confusion, and each has a recognisable signature.',
        '**404 on an endpoint you definitely wrote.** The server is up, so this is routing. In order of likelihood: the controller\'s package is not under the main class\'s package, so it was never scanned; the class is missing `@RestController`; the path in the mapping does not match what you requested (a missing slash, a typo, `/hello` versus `/api/hello`); or you did not restart after the change.',
        '**405 Method Not Allowed.** The path matched but the method did not: you sent POST to a `@GetMapping`. **400 Bad Request** with a message about a missing parameter means a `@RequestParam` without a default was not supplied, or a value could not be converted, such as `?page=abc` for an `int`.',
        '**"Port 8080 was already in use."** An earlier run is still alive. Find it with `lsof -i :8080` and stop it, as in the previous lesson. **A "Whitelabel Error Page" in the browser** is not an error in itself: it is Spring Boot\'s default page for any error status when no custom error handling exists. Look at the status code on it, not at the page.',
      ],
    },
  ],
  takeaways: [
    'Spring Boot = starters + auto-configuration + an embedded server, packaged as one runnable jar.',
    'Component scanning starts at the main class\'s package; classes outside it are ignored without warning.',
    '`@RestController` methods return objects, and Jackson turns them into JSON.',
    '`@RequestParam` reads the query string, `@PathVariable` reads the path.',
    'A 404 on your own endpoint is a routing problem: package, annotation, path or a missing restart.',
  ],
  exercises: [
    {
      title: 'Why is it 404?',
      prompt:
        'The application starts without errors, but `curl localhost:8080/api/ping` returns 404. Find **three** separate reasons in the code below, each of which alone would cause the 404, and say how to fix each.',
      starter: {
        lang: 'java',
        file: 'two files',
        code: `// src/main/java/com/example/demo/DemoApplication.java
package com.example.demo;

@SpringBootApplication
public class DemoApplication { /* main method */ }

// src/main/java/com/example/api/PingController.java
package com.example.api;

@Controller
public class PingController {

    @GetMapping("ping")
    public String ping() {
        return "pong";
    }
}`,
      },
      hints: [
        'Where does component scanning start, and is `com.example.api` underneath it?',
        'Compare the path in the curl command with the path in the mapping.',
        '`@Controller` and `@RestController` treat a returned `String` differently. One of them looks for a page template with that name.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'src/main/java/com/example/demo/api/PingController.java',
          code: `package com.example.demo.api;            // 1. now under com.example.demo, so it is scanned

@RestController                          // 3. the return value is the response body
@RequestMapping("/api")                  // 2. the request was for /api/ping
public class PingController {

    @GetMapping("/ping")
    public String ping() {
        return "pong";
    }
}`,
        },
      ],
      explanation:
        'One: `com.example.api` is not below `com.example.demo`, so the class is never created. Two: the mapping is `/ping`, the request is `/api/ping`. Three: plain `@Controller` treats the string "pong" as the name of a view template to render, which does not exist; `@RestController` writes it to the body.',
    },
  ],
  lab: {
    module: 'web',
    goal: 'A Spring Boot controller answers three endpoints with the right JSON, using a query parameter, a path variable and a record.',
    minutes: 25,
    steps: [
      'Run `./lab first-spring-app`. The first run downloads Spring Boot, so give it a minute. The tests send requests through MockMvc and all get 404.',
      'Open `HelloController.java`. `FirstApp.java` beside it is the main class and is already complete.',
      'Add `GET /health`, returning a record that serialises to `{"status":"ok"}`.',
      'Add `GET /hello` with an optional `name` query parameter that defaults to `world`.',
      'Add `GET /greetings/{name}` using a path variable, with the name in upper case in the message.',
      'Start it for real with `mvn -q -pl web spring-boot:run -Dspring-boot.run.main-class=labs.first_spring_app.FirstApp` and call each endpoint with `curl -i`.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What is the response body for `GET /hello` with no query string?',
      [
        '{"message":"Hello, null!"}',
        '{"message":"Hello, world!"}',
        '{"name":"world"}',
        'Hello, world!',
      ],
      1,
      'The parameter is missing, so `defaultValue` supplies "world". The method returns a record, which Jackson writes as a JSON object with one property per component.',
      `record Greeting(String message) {}

@GetMapping("/hello")
Greeting hello(@RequestParam(defaultValue = "world") String name) {
    return new Greeting("Hello, " + name + "!");
}`,
    ),
    q(
      'Spot the bug',
      'The app starts cleanly, but `GET /orders` returns 404. The main class is in package `com.shop.app`. What is wrong?',
      [
        'The method must be declared public',
        'A list cannot be written as JSON',
        'The package is outside the scan',
        'The mapping needs a trailing slash',
      ],
      2,
      'Component scanning covers `com.shop.app` and its sub-packages. `com.shop.orders` is a sibling, so the controller is never created and no route exists.',
      `package com.shop.orders;

@RestController
class OrderController {
    @GetMapping("/orders")
    List<String> all() { return List.of("A-1"); }
}`,
    ),
    q(
      undefined,
      'A request for `/tasks/42` should pass 42 to the method. Which annotation binds it?',
      ['@RequestParam', '@RequestBody', '@PathVariable', '@RequestHeader'],
      2,
      '`@PathVariable` reads a segment of the path, declared as `{id}` in the mapping. `@RequestParam` would read `?id=42` from the query string.',
    ),
    q(
      undefined,
      'What does "embedded server" mean in Spring Boot?',
      [
        'The web server is a library inside your jar',
        'Tomcat must be installed before the app',
        'The server runs inside the user\'s browser',
        'Requests are handled with no web server',
      ],
      0,
      'Tomcat ships as a dependency and starts when your `main` method runs. The build output is one jar that is both the application and its server.',
    ),
    q(
      'Which is better',
      'You send `POST /hello` to an endpoint declared with `@GetMapping("/hello")`. Which status should you expect?',
      ['404 Not Found', '400 Bad Request', '500 Internal Server Error', '405 Method Not Allowed'],
      3,
      'The path matches a mapping but the method does not, which is exactly what 405 means. A 404 would mean no mapping exists for the path at all.',
    ),
  ],
  recall: [
    {
      prompt: 'What three things does Spring Boot add on top of Spring to make a project start with almost no setup?',
      answer:
        'Starters (one dependency brings a working set of libraries), auto-configuration (defaults chosen from what is on the classpath), and an embedded web server (Tomcat runs inside your application, so the build produces one runnable jar).',
    },
    {
      prompt: 'Trace `GET /hello?name=Asha` from the socket to the JSON response.',
      answer:
        'Tomcat accepts the connection and parses the request on a pooled thread. The DispatcherServlet finds the method mapped to GET /hello, binds `name` from the query string, and calls it on the single controller object. The returned record is written as JSON by Jackson, with status 200 and an `application/json` content type.',
    },
    {
      prompt: 'Your endpoint returns 404 although the app started without errors. List the causes to check.',
      answer:
        'The controller is in a package outside the main class\'s package, so it was not scanned; it lacks `@RestController`; the mapped path differs from the requested one (prefix, slash, typo); or the app was not restarted after the change.',
    },
  ],
};
