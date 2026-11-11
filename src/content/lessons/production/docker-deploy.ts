import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const dockerDeploy: LessonSource = {
  id: 'docker-deploy',
  title: 'Containers and zero-downtime deploys',
  level: 'Intermediate',
  summary:
    'How to package a Spring Boot application as a small, secure image, make the JVM behave inside container limits, and replace running instances without dropping a single request: readiness, graceful shutdown, health-gated rollout and a rollback that works.',
  objectives: [
    'Write a multi-stage Dockerfile for a Spring Boot jar that caches dependencies and runs as a non-root user',
    'Make the JVM respect container memory limits instead of the host\'s',
    'Explain the shutdown and readiness sequence that makes a rolling deploy invisible to users',
  ],
  sections: [
    {
      heading: 'What a container image is',
      paragraphs: [
        'Until now, "deploy" meant: copy a jar to a server that already has the right Java version, the right configuration and nothing conflicting installed, and start it. That works until the second server is slightly different from the first, which it always is. A **container image** removes the difference by packaging the application together with everything it needs to run: the operating-system files, the Java runtime and the jar. A **container** is a running instance of an image, isolated from the others on the machine with its own file system and process space and with limits on how much CPU and memory it may use. The same image runs identically on your laptop, in CI and in production.',
        'An image is built from a **Dockerfile**, a recipe of steps, and it is made of **layers**: each instruction produces a layer that is stored and cached. If an instruction and everything before it are unchanged since the last build, Docker reuses the cached layer instead of running it again. That single fact drives most Dockerfile design: put the things that change **rarely** early and the things that change **often** late, so that a code change rebuilds only the last layers.',
        'For a Java project the slow, rarely-changing part is downloading dependencies, and the fast, constantly-changing part is your source code. So the Dockerfile copies `pom.xml` first and resolves dependencies, **then** copies the source and compiles. A change to one class then reuses the cached dependency layer and the build takes seconds, not minutes.',
      ],
    },
    {
      heading: 'A small, safe image',
      paragraphs: [
        'The pattern is the **multi-stage build**. One stage has everything needed to **build**: the full JDK and Maven, the source, hundreds of megabytes of tooling. A second stage starts from a slim base that has only a **runtime** (a JRE) and copies in just the finished jar from the first. Everything used to build the application is then left behind, so the final image is far smaller, starts faster and has far less in it that can be attacked.',
        'Several habits go with it. **Pin the base image to a specific version** (`eclipse-temurin:17.0.12_7-jre`), never `latest`: `latest` changes under you and makes two builds of the same commit different. **Run as a non-root user**: by default a container\'s process is root inside it, and if the application is compromised the attacker has the most powerful account available. Create an unprivileged user and switch to it with `USER`. **Use the exec form of `ENTRYPOINT`** (`["java", "-jar", "app.jar"]`, a JSON array) so that Java is process 1 and receives the termination signal directly; the shell form wraps it in `/bin/sh`, which swallows the signal and breaks graceful shutdown. **Keep secrets out of the image**: anything in an `ENV`, an `ARG` or a copied file is stored in a layer for ever, and anyone with the image can read it. Pass secrets at run time. And add a **`.dockerignore`** (`target/`, `.git`, local config), so the build does not send junk or private files into the build context.',
        'You can also skip the Dockerfile: `./mvnw spring-boot:build-image` uses Cloud Native Buildpacks to produce a well-layered, secure image with sensible defaults. A hand-written Dockerfile gives you full control and is worth understanding, because the same ideas apply to whatever builds the image.',
      ],
      code: [
        {
          lang: 'docker',
          file: 'Dockerfile',
          code: `# ---- build stage: JDK + Maven, thrown away afterwards ----
FROM maven:3.9.9-eclipse-temurin-17 AS build
WORKDIR /workspace
COPY pom.xml .
RUN mvn -q dependency:go-offline            # cached until pom.xml changes
COPY src ./src
RUN mvn -q package -DskipTests              # changes whenever the code does

# ---- runtime stage: just a JRE and the jar ----
FROM eclipse-temurin:17.0.12_7-jre
RUN useradd --system --uid 10001 appuser
WORKDIR /app
COPY --from=build /workspace/target/app.jar app.jar
USER appuser                                 # never run as root
EXPOSE 8080
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75"
ENTRYPOINT ["java", "-jar", "app.jar"]       # exec form: java is PID 1 and gets SIGTERM`,
        },
        {
          lang: 'text',
          file: '.dockerignore',
          code: `target/
.git
.idea/
*.log
.env`,
        },
      ],
    },
    {
      heading: 'The JVM inside a container',
      paragraphs: [
        'A container has a **memory limit** (say 512 MB), enforced by the operating system. Cross it and the kernel kills the process instantly, with no Java exception and nothing in the application log, just a restart and the status `OOMKilled`. The JVM\'s memory is more than its heap: thread stacks, class metadata, code cache, direct buffers and the garbage collector\'s own structures all sit on top. A heap sized to the whole limit therefore guarantees a kill.',
        'Modern JVMs read the container\'s limit, but you still choose how much of it the **heap** may take. `-XX:MaxRAMPercentage=75` means "the heap may use up to 75% of the container\'s memory", leaving a quarter for everything else, and is far better than a hard-coded `-Xmx` that silently stops matching when someone changes the limit. Set **requests and limits** deliberately in the orchestrator, and watch the real usage.',
        'CPU limits matter too. The JVM sizes thread pools and the garbage collector from the number of CPUs it believes it has, and a container limited to one CPU on a 64-core host should behave as a one-CPU machine, which current JVMs do detect. A heavily throttled JVM, though, is slow in ways that look like application bugs, so leave some headroom and compare CPU usage with the limit.',
      ],
    },
    {
      heading: 'Replacing instances without dropping requests',
      paragraphs: [
        'A **rolling deploy** replaces instances a few at a time: start new ones, wait until they are healthy, send them traffic, and stop old ones. If it is done carelessly, users see errors on every deploy, and the errors are easy to miss because they vanish in the logs afterwards. Three mechanisms make it invisible.',
        '**Readiness.** The orchestrator (Kubernetes, for example) routes traffic only to instances that report themselves **ready**. A new instance must not receive requests until it has finished starting: configuration loaded, database connected, caches warm. Spring Boot Actuator exposes `/actuator/health/readiness` for exactly this. **Liveness** is a separate question, "is the process stuck and in need of a restart?", and mixing the two causes restart storms, since a slow dependency should make an instance *unready*, not kill it.',
        '**Graceful shutdown.** When an old instance is told to stop (a `SIGTERM` signal), it must stop receiving **new** requests but finish the ones **in flight**. Spring Boot does this with `server.shutdown=graceful`: the server stops accepting new connections, waits for active requests to complete up to a timeout, and then exits. The order matters: the instance should first be marked **not ready** so the load balancer stops sending it traffic, and only then drain. The orchestrator gives it a **grace period** (30 seconds by default) before it forcibly kills it with `SIGKILL`, so the drain timeout must be shorter than the grace period.',
        '**Rollback.** Not every release works. Keep the previous image available, deploy by **immutable tag** (the git commit SHA, never `latest`, so "the version running" is unambiguous), and make rolling back the same operation as rolling forward: redeploy the previous tag. This works only if the database schema supports both versions at once, which is the expand-and-contract rule from the migrations lesson. Two strategies reduce risk further. **Blue-green** runs the new version beside the old and switches all traffic at once, with an instant switch back. A **canary** sends a small percentage of traffic to the new version first and watches error rate and latency, promoting it gradually, or rolling back automatically, based on the metrics from the observability lesson.',
      ],
      walkthrough: {
        title: 'One pod replaced, with and without graceful shutdown',
        steps: [
          'The service runs three pods. A deploy starts a new pod, and Kubernetes waits for its **readiness** probe to pass before adding it to the load balancer. Only then does it begin to terminate an old pod.',
          'It sends `SIGTERM` to the old pod, and at the same time starts removing it from the Service\'s endpoints. These two things happen in parallel, so for a moment requests may still arrive.',
          '**Without graceful shutdown**, the JVM exits immediately. The 40 requests in progress are cut off, and the users who sent them get connection resets or 502 errors from the load balancer. Every deploy produces a small burst of errors.',
          '**With graceful shutdown**, the application reports **not ready** and stops accepting new connections, but lets the 40 in-flight requests complete. They finish in 2 seconds and are answered normally.',
          'Once the server is drained, the process exits cleanly, well inside the 30-second grace period. If a request hung, the drain timeout (say 20 s) ends the wait and the exit proceeds.',
          'The deploy repeats for the other two pods. At no point did capacity fall below two ready pods, and no user saw an error. Had the shell form of `ENTRYPOINT` been used, `SIGTERM` would never have reached Java, and the pod would have been killed after 30 seconds with its requests dropped.',
        ],
      },
    },
  ],
  takeaways: [
    'An image packages the app and its runtime; layers are cached, so put rarely changing steps first.',
    'Multi-stage builds ship only a JRE and the jar; pin base images, run as non-root, use exec-form `ENTRYPOINT`.',
    'Never put secrets in an image; use a `.dockerignore`; scan images for known vulnerabilities.',
    'Size the heap as a percentage of the container limit: exceeding it gets the process silently OOM-killed.',
    'Readiness gates traffic, liveness restarts; do not mix them.',
    'Graceful shutdown: go unready, drain in-flight requests within the grace period, then exit; roll back by redeploying the previous immutable tag.',
  ],
  exercises: [
    {
      title: 'Fix the Dockerfile',
      prompt:
        'This Dockerfile builds and runs, and has **six** problems that will hurt in production. List each, say what goes wrong, and write the corrected line.',
      starter: {
        lang: 'docker',
        file: 'Dockerfile',
        code: `FROM maven:latest
COPY . .
RUN mvn package
ENV DB_PASSWORD=hunter2
EXPOSE 8080
ENTRYPOINT java -jar target/app.jar`,
      },
      hints: [
        'Count the things that change on every build and where the dependency download happens.',
        'What is in this final image besides the application?',
        'What user does it run as, and which form of ENTRYPOINT is it?',
      ],
      solution: [
        {
          lang: 'docker',
          file: 'Dockerfile',
          code: `FROM maven:3.9.9-eclipse-temurin-17 AS build           # 1. pinned version, not "latest"
WORKDIR /workspace
COPY pom.xml .
RUN mvn -q dependency:go-offline                        # 2. dependencies in their own cached layer
COPY src ./src
RUN mvn -q package -DskipTests

FROM eclipse-temurin:17.0.12_7-jre                      # 3. multi-stage: a JRE only, not Maven and the source
RUN useradd --system --uid 10001 appuser
WORKDIR /app
COPY --from=build /workspace/target/app.jar app.jar
USER appuser                                            # 4. not root
# 5. no ENV DB_PASSWORD: the secret is supplied at run time by the platform
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75"         #    and the heap respects the container limit
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]                  # 6. exec form: Java is PID 1 and receives SIGTERM`,
        },
      ],
      explanation:
        '`latest` makes builds unrepeatable; `COPY . .` first invalidates the dependency cache on every edit; the single stage ships Maven and the source; the process is root; the password is baked into a layer that anyone with the image can read; and the shell-form ENTRYPOINT hides Java from `SIGTERM`, so graceful shutdown never runs.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'You write a production Dockerfile and `.dockerignore` that pass a lint suite of the rules from this lesson, and implement the graceful-shutdown coordinator a drained deploy depends on.',
    minutes: 50,
    steps: [
      'Run `./lab docker-deploy`. Open `core/src/main/java/labs/docker_deploy/Dockerfile` and `.dockerignore`: both contain only comments describing what to write. The tests read and check them as text, so you do not need Docker.',
      'Write a two-stage Dockerfile: a named build stage with Maven and a JDK, `pom.xml` copied and dependencies resolved **before** the source is copied, then a runtime stage on a JRE image with a pinned tag.',
      'In the runtime stage: copy the jar from the build stage, create and switch to a non-root user, expose 8080, set `-XX:MaxRAMPercentage`, and use the **exec form** of `ENTRYPOINT`. Keep every secret out. The lint tests name the rule that each failure breaks.',
      'Fill in `.dockerignore` so that `target/` and `.git` are not sent to the build.',
      'Then implement `GracefulShutdown`: `ready()`, `beginShutdown()`, `tryEnter()` / `exit()` for in-flight requests, and `awaitDrained(timeout)`. The tests run requests on several threads.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Every deploy drops some in-flight requests, and `docker stop` always takes the full 30 seconds. What is wrong?',
      [
        'The base image is too large',
        'The shell form hides Java\'s PID',
        'The jar is built with tests on',
        'The port is not exposed at all',
      ],
      1,
      'In the shell form the container\'s PID 1 is `/bin/sh`, which does not forward `SIGTERM` to Java, so the application never starts a graceful shutdown and is killed after the grace period. Use the exec form array.',
      `FROM eclipse-temurin:17-jre
COPY app.jar app.jar
ENTRYPOINT java -jar app.jar`,
    ),
    q(
      'Which is better',
      'Where should the database password for production come from?',
      [
        'An `ENV` line in the Dockerfile',
        'A `COPY` of a `.env` file',
        'Supplied to the container at run time',
        'A build argument in the Dockerfile',
      ],
      2,
      'Anything in an ENV, ARG or copied file is stored in an image layer and can be read by anyone who can pull the image. Pass secrets when the container is started, from the platform\'s secret store.',
    ),
    q(
      'Which is better',
      'Why does the Dockerfile copy `pom.xml` and resolve dependencies BEFORE copying `src`?',
      [
        'Maven requires the pom first',
        'Docker caches the dependency layer',
        'The jar becomes smaller that way',
        'It makes the container start faster',
      ],
      1,
      'Layers are cached while their inputs are unchanged. Code changes constantly and dependencies rarely, so resolving them in an earlier layer means an edit rebuilds only the later steps.',
    ),
    q(
      undefined,
      'A container with a 512 MB limit runs with `-Xmx512m` and is repeatedly killed with `OOMKilled`. What is the most likely reason?',
      [
        'Heap alone fills the entire limit',
        'The JVM cannot read its limit',
        'The jar is compiled for Java 8',
        'The image is built as non-root',
      ],
      0,
      'The JVM needs memory beyond the heap (stacks, metaspace, buffers). A heap equal to the limit leaves nothing for them, so the kernel kills the process. Use `MaxRAMPercentage` to leave headroom.',
    ),
    q(
      undefined,
      'During a rolling deploy, in what order should an old instance act when it receives the stop signal?',
      [
        'Exit, then report not ready',
        'Report not ready, drain, then exit',
        'Drain, then accept new traffic',
        'Ignore the signal until killed',
      ],
      1,
      'Reporting not ready stops new traffic arriving, draining lets in-flight requests finish, and then the process exits, all within the grace period before a forced kill.',
    ),
  ],
  recall: [
    {
      prompt: 'Describe a good multi-stage Dockerfile for a Spring Boot jar and why each choice is made.',
      answer:
        'A build stage with JDK and Maven copies `pom.xml` and resolves dependencies first (cached layer), then copies the source and builds. A runtime stage on a pinned JRE image copies only the jar, creates and switches to a non-root user, exposes the port, sets `MaxRAMPercentage`, and uses exec-form `ENTRYPOINT` so Java gets SIGTERM. No secrets in the image, and a `.dockerignore` keeps junk out of the build context.',
    },
    {
      prompt: 'Why can a JVM be OOM-killed even though the heap never overflowed, and how do you prevent it?',
      answer:
        'The process uses memory beyond the heap (thread stacks, metaspace, code cache, direct buffers, GC structures). If heap plus these exceeds the container limit, the kernel kills the process with no Java error (`OOMKilled`). Set the heap as a percentage of the limit (`-XX:MaxRAMPercentage=75`), size the limit deliberately, and monitor real usage.',
    },
    {
      prompt: 'Explain readiness, graceful shutdown and rollback as parts of a zero-downtime deploy.',
      answer:
        'Readiness keeps traffic away from instances that are not ready, and liveness (a separate probe) restarts stuck ones. On SIGTERM an instance goes unready, stops accepting new requests, drains in-flight ones within a timeout shorter than the grace period, and exits. Deploy by immutable tag so rollback is redeploying the previous tag, which requires backward-compatible schema changes; canary or blue-green releases limit the blast radius.',
    },
  ],
};
