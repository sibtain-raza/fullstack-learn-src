import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mavenGradle: LessonSource = {
  id: 'maven-gradle',
  title: 'Maven, Gradle and dependency hygiene',
  level: 'Beginner',
  summary:
    'What a build tool actually does, how to read a `pom.xml`, how one dependency drags in forty others, and how Maven picks a version when two libraries disagree. These mechanics sit behind every command you will run.',
  objectives: [
    'Read a `pom.xml`: coordinates, parent, properties, dependencies and scopes',
    'Explain transitive dependencies and predict which version Maven selects in a conflict',
    'Keep a build reproducible with managed versions, the wrapper and `dependency:tree`',
  ],
  sections: [
    {
      heading: 'What a build tool does',
      paragraphs: [
        'In the first Java lesson you compiled by hand with `javac -cp`. A real service has hundreds of source files and a hundred library jars, and that command would be unmanageable. A **build tool** takes over four jobs: it downloads the libraries you name (and the ones they need), puts them on the classpath, runs the compiler and tests in the right order, and packages the result. **Maven** and **Gradle** are the two in use. They do the same work with different configuration styles, and this lesson uses Maven because its files are easier to read when you are new. If you know `npm` and `package.json`, you already have the right mental slot for this.',
        'Maven works by convention. Source code is expected in `src/main/java`, resources in `src/main/resources`, tests in `src/test/java`, and output goes to `target/`. Follow the layout and you configure almost nothing.',
        'A build runs through a fixed sequence of **phases** called the lifecycle: `validate`, `compile`, `test`, `package`, `verify`, `install`, `deploy`. Asking for a phase runs every phase before it. So `mvn test` compiles first, and `mvn package` compiles, runs the tests and then builds the jar. `mvn clean` is separate: it deletes `target/`, and is commonly combined, as in `mvn clean verify`.',
      ],
      code: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `./mvnw compile            # compile main code
./mvnw test               # compile + run unit tests
./mvnw package            # ... + build target/app-1.0.0.jar
./mvnw verify             # ... + integration tests and checks: what CI should run
./mvnw clean verify       # delete target/ first: a build from scratch
./mvnw dependency:tree    # show every library and why it is there`,
        },
      ],
    },
    {
      heading: 'Reading a pom.xml',
      paragraphs: [
        'The `pom.xml` is the project description. Every library in the Java world is identified by three **coordinates**: a `groupId` (who publishes it, as a reversed domain), an `artifactId` (the library\'s name) and a `version`. Together they are written `group:artifact:version`, and they map to a location in a repository. By default that is **Maven Central**, the public registry, and downloaded jars are cached in `~/.m2/repository` on your machine.',
        'A Spring Boot project\'s pom has four parts worth recognising. The **parent** is `spring-boot-starter-parent`, which supplies plugin configuration and, most importantly, a tested set of versions for several hundred libraries. **Properties** hold values such as the Java version. **Dependencies** list what your code needs. **Build plugins** add behaviour, such as the Spring Boot plugin that makes the jar runnable.',
        'Notice that most dependencies below have **no version**. The parent already declares which version of each library works with this Spring Boot release, in a section called `dependencyManagement`. A file that only manages versions like this is called a **BOM** (bill of materials). You name the library; the BOM supplies the version. Upgrading Spring Boot then upgrades everything together, to a combination that was tested together. Writing your own version next to a managed dependency overrides that, and is a common source of subtle breakage.',
      ],
      code: [
        {
          lang: 'xml',
          file: 'pom.xml',
          code: `<project>
  <modelVersion>4.0.0</modelVersion>

  <parent>                                  <!-- manages plugin config and library versions -->
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-parent</artifactId>
    <version>3.5.16</version>
  </parent>

  <groupId>com.example</groupId>            <!-- this project's own coordinates -->
  <artifactId>task-api</artifactId>
  <version>1.0.0</version>

  <properties>
    <java.version>17</java.version>
  </properties>

  <dependencies>
    <dependency>                            <!-- no version: managed by the parent -->
      <groupId>org.springframework.boot</groupId>
      <artifactId>spring-boot-starter-web</artifactId>
    </dependency>
    <dependency>
      <groupId>org.postgresql</groupId>
      <artifactId>postgresql</artifactId>
      <scope>runtime</scope>                <!-- needed to run, not to compile -->
    </dependency>
    <dependency>
      <groupId>org.springframework.boot</groupId>
      <artifactId>spring-boot-starter-test</artifactId>
      <scope>test</scope>                   <!-- never shipped in the jar -->
    </dependency>
  </dependencies>
</project>`,
        },
      ],
    },
    {
      heading: 'Scopes: which classpath a library is on',
      paragraphs: [
        'There is not one classpath but several: one for compiling your code, one for running it, one for compiling and running tests. A dependency\'s **scope** says which of them it joins, and choosing correctly keeps unnecessary code out of production.',
        '**`compile`** is the default: the library is available everywhere and is packaged with your application. **`runtime`** means your code does not refer to the library\'s classes directly, but it must be present when the app runs. A JDBC driver is the standard example: you code against the JDBC interfaces, and the driver is found at run time. **`test`** means the library is on the classpath only for tests and is never shipped. JUnit, AssertJ and Mockito belong here. **`provided`** means the environment will supply it, which you will rarely need with Spring Boot.',
        'This connects directly to an error from the first Java lesson. A class that is present when compiling and missing when running gives `NoClassDefFoundError`. The usual cause is a dependency that your main code uses but that was declared with `test` scope, or not declared at all and only present by accident through another library.',
      ],
    },
    {
      heading: 'Transitive dependencies and version conflicts',
      paragraphs: [
        'You declare a handful of dependencies. Each of those declares its own, and so on. Maven resolves the whole graph, and these indirect libraries are called **transitive** dependencies. `spring-boot-starter-web` alone brings in around forty jars. This is convenient, and it creates the central problem of dependency management: two of your libraries can require **different versions of the same third library**, and only one version of a class can be on the classpath.',
        'Maven does not pick the newest version. It applies a rule called **nearest wins**: the version declared closest to your project in the dependency tree is used, and if two are at the same depth, the one declared first in the pom wins. Anything you declare directly is at depth one, so your own declaration always beats a transitive one.',
      ],
      walkthrough: {
        title: 'Which version of `json-lib` ends up on the classpath?',
        steps: [
          'Your pom declares two dependencies: `reports:2.0` and `billing:1.4`.',
          '`reports:2.0` depends on `json-lib:2.9`. From your project that is depth 2: you -> reports -> json-lib.',
          '`billing:1.4` depends on `payments:3.1`, which depends on `json-lib:2.15`. That is depth 3: you -> billing -> payments -> json-lib.',
          'Maven sees two versions of `json-lib`. Nearest wins: depth 2 beats depth 3, so **`json-lib:2.9`** is selected and 2.15 is dropped. The older version won.',
          '`payments` was compiled against 2.15 and calls a method that 2.9 does not have. Everything compiles, because your code never touches that method. At run time the first payment throws `NoSuchMethodError`.',
          'Fix: state the version you want. Add `json-lib:2.15` to your pom\'s `dependencyManagement` (or as a direct dependency). Managed versions apply at every depth, so both libraries now get 2.15.',
        ],
      },
      code: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `./mvnw dependency:tree -Dincludes=com.example:json-lib

# [INFO] com.example:task-api:jar:1.0.0
# [INFO] +- com.example:reports:jar:2.0:compile
# [INFO] |  \\- com.example:json-lib:jar:2.9:compile
# [INFO] \\- com.example:billing:jar:1.4:compile
# [INFO]    \\- com.example:payments:jar:3.1:compile
# [INFO]       \\- (com.example:json-lib:jar:2.15:compile - omitted for conflict with 2.9)`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'NoSuchMethodError means a version conflict',
        body: '`NoSuchMethodError`, `NoSuchFieldError` and `AbstractMethodError` at run time almost never mean your code is wrong. They mean a library was compiled against one version of a dependency and is running against another. Run `dependency:tree` for the class\'s library and look for "omitted for conflict".',
      },
    },
    {
      heading: 'Keeping a build reproducible',
      paragraphs: [
        'A build is **reproducible** when the same commit produces the same result on your laptop, a colleague\'s machine and the CI server, today and in a year. Four habits get you there.',
        '**Use the wrapper.** `mvnw` (or `gradlew`) is a small script committed with the project that downloads the exact build-tool version the project specifies. Everyone runs `./mvnw`, never a globally installed `mvn`, so nobody builds with a different Maven. Commit the wrapper files.',
        '**Pin versions, and let the BOM do most of it.** Never use version ranges, `LATEST` or `RELEASE`: they make the build depend on the day it runs. A version ending in `-SNAPSHOT` means "work in progress, may change at any time" and should not appear in something you release. For libraries the Spring Boot BOM does not cover, declare the version once in `<properties>` and refer to it.',
        '**Remove what you do not use.** Every dependency is code you ship, start-up time, and a possible security advisory. `./mvnw dependency:analyze` lists libraries you declare and do not use, and ones you use without declaring.',
        '**Exclude deliberately.** When a transitive library is unwanted, for example a second logging implementation that conflicts with yours, remove it at the dependency that brings it in with an `<exclusions>` block, and leave a comment saying why.',
        'Gradle expresses the same ideas in a script (`build.gradle.kts`) instead of XML: `implementation` corresponds to compile scope, `runtimeOnly` to runtime, `testImplementation` to test, and its conflict rule defaults to the **highest** requested version instead of the nearest. Builds are faster and the files shorter; the concepts in this lesson are identical. Learn one tool properly and the other takes an afternoon.',
      ],
      code: [
        {
          lang: 'xml',
          file: 'pom.xml (fragment)',
          code: `<properties>
  <commons-csv.version>1.11.0</commons-csv.version>   <!-- one place to change it -->
</properties>

<dependency>
  <groupId>org.apache.commons</groupId>
  <artifactId>commons-csv</artifactId>
  <version>\${commons-csv.version}</version>           <!-- not managed by the BOM: pin it -->
</dependency>

<dependency>
  <groupId>com.example</groupId>
  <artifactId>legacy-client</artifactId>
  <version>4.2.0</version>
  <exclusions>
    <exclusion>                                        <!-- clashes with our logging setup -->
      <groupId>commons-logging</groupId>
      <artifactId>commons-logging</artifactId>
    </exclusion>
  </exclusions>
</dependency>`,
        },
      ],
    },
  ],
  takeaways: [
    'A build tool resolves dependencies, builds the classpath, compiles, tests and packages.',
    'Asking for a lifecycle phase runs all the phases before it: `verify` is what CI should run.',
    'Let the Spring Boot parent (a BOM) choose versions; omit `<version>` for managed libraries.',
    'Scope decides the classpath: `runtime` for drivers, `test` for test libraries.',
    'Maven resolves conflicts by nearest-wins, not newest; `NoSuchMethodError` signals a conflict.',
    'Use the wrapper, pin versions, and inspect `dependency:tree`.',
  ],
  exercises: [
    {
      title: 'Resolve the tree by hand',
      prompt:
        'Your pom declares, in this order: `web:1.0`, `search:2.0` and `audit:1.0`. Their dependencies are listed below. For each of `util`, `codec` and `log`, say which version Maven puts on the classpath and why. Then say what single change guarantees `util:3.0` everywhere.',
      starter: {
        lang: 'text',
        file: 'tree.txt',
        code: `web:1.0     -> util:1.0
            -> codec:1.5
search:2.0  -> indexer:4.0 -> util:3.0
            -> codec:1.9
audit:1.0   -> log:2.0
log:1.0     (also declared directly in your pom, after audit)`,
      },
      hints: [
        'Write the depth of each occurrence, counting your own declarations as depth 1.',
        'At equal depth, the first declaration in the pom wins.',
        'What you declare yourself is always nearest.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `util   1.0   web -> util is depth 2; search -> indexer -> util is depth 3. Nearest wins.
codec  1.5   Both are depth 2 (web -> codec, search -> codec). Tie: web is declared first.
log    1.0   Your direct declaration is depth 1 and beats audit -> log:2.0 at depth 2.

To get util:3.0 everywhere: declare util:3.0 in <dependencyManagement>
(or as a direct dependency). A managed version overrides every transitive request.`,
        },
      ],
      explanation:
        'In two of the three cases the older version wins, which is why "it compiled" tells you nothing about run-time compatibility. Managing the version explicitly is the only durable fix.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A broken `pom.xml` is repaired so that it is reproducible and correctly scoped, and a small resolver reproduces Maven\'s nearest-wins rule.',
    minutes: 35,
    steps: [
      'Run `./lab maven-gradle`. The tests read `exercise-pom.xml` (next to the Java files in `core/src/main/java/labs/maven_gradle/`) and check it against the rules in this lesson.',
      'Fix the pom one failing test at a time: set Java 17, remove versions the parent already manages, give the test library and the database driver the right scopes, replace `LATEST` with a pinned version held in a property, remove the duplicate declaration, and exclude `commons-logging` from `legacy-client`.',
      'Then implement `Resolver.resolve`: given a project\'s dependency tree, return the version selected for each library using nearest-wins, with ties going to the first declaration.',
      'Finally, run `mvn dependency:tree -pl web` in the labs folder and find one transitive dependency you did not know you had.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Your pom declares `reports` then `billing`. Which version of `json-lib` does Maven use?',
      ['2.15, the newest', '2.9, the nearest', 'Both, side by side', 'Neither: the build fails'],
      1,
      'Maven uses nearest-wins: `json-lib:2.9` is at depth 2 and `2.15` at depth 3, so 2.9 is chosen even though it is older.',
      `you -> reports:2.0 -> json-lib:2.9
you -> billing:1.4 -> payments:3.1 -> json-lib:2.15`,
    ),
    q(
      'Spot the bug',
      'Tests pass, but the packaged application fails at startup with `NoClassDefFoundError` for a CSV class used in `ReportService`. What is wrong?',
      [
        'The version must be a property',
        'The artifact id is misspelled',
        'The scope should not be `test`',
        'The group id needs a prefix',
      ],
      2,
      'Main code uses the library, but `test` scope keeps it off the run-time classpath and out of the jar. It should have the default `compile` scope.',
      `<dependency>
  <groupId>org.apache.commons</groupId>
  <artifactId>commons-csv</artifactId>
  <version>1.11.0</version>
  <scope>test</scope>
</dependency>`,
    ),
    q(
      undefined,
      'Why do most dependencies in a Spring Boot pom have no `<version>`?',
      [
        'Maven always downloads the newest',
        'The parent manages their versions',
        'Versions are stored in the wrapper',
        'They are resolved at run time only',
      ],
      1,
      'The Spring Boot parent contains a BOM: a managed, tested set of versions. You name the library and the BOM supplies a compatible version.',
    ),
    q(
      undefined,
      'At run time a library throws `NoSuchMethodError` from inside its own code. What is the most likely cause?',
      [
        'A typo in your own source code',
        'The JVM heap being too small',
        'A missing `main` method in a jar',
        'Two versions of a dependency clashing',
      ],
      3,
      'The library was compiled against a different version of one of its dependencies than the one selected for the classpath. `mvn dependency:tree` will show the version that was omitted for conflict.',
    ),
    q(
      'Which is better',
      'Which command should a CI pipeline run to check a change?',
      ['`mvn compile`', '`mvn package -DskipTests`', '`./mvnw clean verify`', '`mvn install`'],
      2,
      'The wrapper guarantees the same Maven version everywhere, `clean` builds from scratch, and `verify` runs compilation, unit tests, packaging and integration checks.',
    ),
  ],
  recall: [
    {
      prompt: 'How does Maven decide which version to use when two dependencies need different versions of the same library, and how do you override it?',
      answer:
        'Nearest wins: the version closest to your project in the dependency tree is used, and at equal depth the first one declared in the pom. It is not the newest. Override it by declaring the version yourself in `dependencyManagement` (or as a direct dependency), which applies at every depth.',
    },
    {
      prompt: 'What do the scopes `compile`, `runtime` and `test` mean, with an example of each?',
      answer:
        '`compile` (default): on every classpath and packaged, such as spring-boot-starter-web. `runtime`: not needed to compile your code but needed to run, such as a JDBC driver. `test`: only on the test classpath and never shipped, such as JUnit or spring-boot-starter-test.',
    },
    {
      prompt: 'Name four habits that keep a Maven build reproducible.',
      answer:
        'Run the committed wrapper (`./mvnw`) so everyone uses the same Maven. Pin versions and let the BOM manage them: no ranges, `LATEST` or stray SNAPSHOTs. Remove unused dependencies. Inspect `dependency:tree` and exclude or manage conflicting transitive libraries deliberately.',
    },
  ],
};
