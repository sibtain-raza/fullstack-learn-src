import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const jvmToolchain: LessonSource = {
  id: 'jvm-toolchain',
  title: 'How Java actually runs',
  level: 'Beginner',
  summary:
    'What happens between a `.java` file and a running server: the compiler, bytecode, the JVM, the classpath and the jar. Knowing this turns the most common startup errors into one-minute fixes.',
  objectives: [
    'Describe the path from source file to running process: javac, bytecode, JVM, JIT',
    'Explain the classpath and diagnose `ClassNotFoundException` and `NoClassDefFoundError`',
    'Read files from the classpath instead of from a disk path',
  ],
  sections: [
    {
      heading: 'Two steps: compile, then run',
      paragraphs: [
        'JavaScript is handed to an engine as source text. Java has an extra step in between, and that step is the source of both its safety and its early confusion. First the **compiler**, `javac`, reads `.java` files, checks every type, and writes `.class` files containing **bytecode**: instructions for an imaginary machine, not for your actual CPU. Then the **Java Virtual Machine**, started with the `java` command, loads those class files and executes them.',
        'This split gives Java two properties you will rely on. The compiler catches a whole category of mistakes before the program ever runs: a misspelt method, a `String` passed where a number is expected, a missing `return`. And bytecode is portable: the same `.class` file runs on macOS, Linux or Windows, because only the JVM is platform-specific. You build once on your laptop or in CI and run the identical artifact on the server.',
        'Three names get mixed up. The **JDK** (Java Development Kit) is what you install as a developer: it contains the compiler, the JVM and tools such as `jar` and `jcmd`. The **JRE** is the run-only subset, and modern Java rarely ships it separately. The **JVM** is the program that actually executes bytecode. "Java 17" refers to a version of all of these together, and it sets both which language features compile and which class files can be loaded.',
      ],
      code: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `java -version          # which JVM runs my code
javac -version         # which compiler builds it (should match)

javac -d out src/app/Main.java     # compile: writes out/app/Main.class
java -cp out app.Main Asha         # run: -cp says where classes live`,
        },
      ],
    },
    {
      heading: 'What the JVM does with a class',
      paragraphs: [
        'The JVM does not load your whole program at startup. It loads each class the first time it is needed, a step called **class loading**. That laziness explains a behaviour that surprises people: a class that is missing at run time causes no error until the line that first uses it executes, which may be minutes after startup.',
        'Once loaded, bytecode starts out being **interpreted**, one instruction at a time. That is slow. The JVM watches which methods run often, and its **JIT** (just-in-time) compiler translates those hot methods into real machine code while the program runs. This is why a Java server is slow for the first few seconds and then speeds up, and why benchmarks that measure only the first call are meaningless. People call it **warm-up**.',
        'The JVM also manages memory. Objects are created on the **heap**, and a garbage collector frees the ones nothing refers to any more. Each thread has its own **stack**, which holds one frame per method call in progress. You will study both properly in the memory lesson. For now, connect two errors to them: `OutOfMemoryError` means the heap is full, and `StackOverflowError` means one thread\'s stack is full, almost always from recursion that never ends.',
      ],
      walkthrough: {
        title: 'From `java -cp out app.Main Asha` to output',
        steps: [
          'The `java` command starts a JVM process and reads its options. `-cp out` sets the classpath to the folder `out`.',
          'The JVM is asked to run the class `app.Main`. It turns the name into a path, `app/Main.class`, and looks for it under each classpath entry. It finds `out/app/Main.class`.',
          'The class is loaded and **verified**: the JVM checks the bytecode is well formed and was built for a version it supports.',
          'The JVM looks for a method with the exact signature `public static void main(String[] args)` and calls it with `["Asha"]`.',
          '`main` refers to `Greeter`. That class has not been loaded yet, so the JVM searches the classpath for `app/Greeter.class` now, loads it and continues.',
          'When `main` returns and no other non-daemon thread is running, the JVM exits with code 0. An uncaught exception in `main` prints a stack trace and exits with code 1.',
        ],
      },
    },
    {
      heading: 'The classpath, and the two errors it causes',
      paragraphs: [
        'The **classpath** is the list of places the JVM searches for classes and resources: folders of `.class` files and `.jar` files. A **jar** is a zip archive of class files plus a manifest. Every library you depend on is a jar, and your own application is built into one. When you write `import com.fasterxml.jackson.databind.ObjectMapper`, nothing is fetched or bundled; you are promising that a class with that name will be somewhere on the classpath at run time. Maven\'s main job, covered in the build track, is to assemble that list for you.',
        'Package names map directly onto folders. A class declared `package app.billing;` must be at `app/billing/Invoice.class` relative to a classpath entry. That is why source trees mirror package names, and why moving a file without changing its `package` line breaks the build.',
        'Two errors come from the classpath, and they mean different things. **`ClassNotFoundException`** is thrown when code asks for a class by name, as a string, and it is not found. You see it when a framework loads a class named in configuration, or a JDBC driver is missing. **`NoClassDefFoundError`** means the class existed when your code was compiled but cannot be loaded now. Typically a dependency was on the compile classpath and is absent at run time, or the class\'s static initialiser threw an exception earlier. In both cases the question to ask is the same: "what is on the run-time classpath, and why is this jar not in it?"',
      ],
      callout: {
        tone: 'warn',
        title: '"Unsupported class version" means a version mismatch',
        body: 'A class compiled for Java 21 will not load on a Java 17 JVM: you get `UnsupportedClassVersionError` ("class file version 65.0, this runtime only recognizes up to 61.0"). Version 61 is Java 17 and 65 is Java 21. Check `java -version` on the machine that fails, not on yours.',
      },
    },
    {
      heading: 'Resources: files that travel with your code',
      paragraphs: [
        'Applications need non-code files: configuration, SQL scripts, templates. If you open them with a disk path such as `new File("src/main/resources/banner.txt")`, the program works when started from the project folder and fails everywhere else, because once the application is packaged those files are inside the jar, not on disk.',
        'The fix is to treat them as **classpath resources**. Maven copies everything in `src/main/resources` into the build output beside the classes, so they are on the classpath, and you ask a class to find them by name. A leading slash means "from the root of the classpath". The result is an `InputStream`, which works the same whether the resource is a file in a folder or an entry inside a jar. It returns `null` when nothing is found, so check for that and fail with a clear message.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Banner.java',
          code: `static String readBanner() throws IOException {
    // Found under src/main/resources/app/banner.txt at build time,
    // and inside the jar at run time. Same code for both.
    try (InputStream in = Banner.class.getResourceAsStream("/app/banner.txt")) {
        if (in == null) {
            throw new IllegalStateException("banner.txt is missing from the classpath");
        }
        return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
}`,
        },
      ],
    },
    {
      heading: 'The shape of `main`',
      paragraphs: [
        'Every word in `public static void main(String[] args)` is there for a reason. `public` so the JVM, which is outside your class, may call it. `static` because no object exists yet when the program starts, so the method must belong to the class itself. `void` because the result of a program is reported through its **exit code**, set with `System.exit(n)` or implied by how `main` ends. `String[] args` holds the command-line arguments, already split on spaces.',
        'A habit worth forming immediately: keep `main` tiny and put the logic in a method that takes its inputs and outputs as parameters. A `run(String[] args, PrintStream out)` method that returns an exit code can be called from a test with a fake output stream. A `main` that prints to `System.out` and calls `System.exit` can only be tested by starting a process. Spring applies the same idea at a larger scale: your code receives what it needs, and so it can be tested without the real thing.',
        'In day-to-day work you will rarely type `javac` or `-cp` yourself; Maven and your IDE do it. But when a build passes and the server dies on startup with one of the errors above, this is the layer the problem lives in, and you now know what each tool was doing on your behalf.',
      ],
    },
  ],
  takeaways: [
    '`javac` turns source into portable bytecode; the JVM loads and runs it, compiling hot code to machine code as it goes.',
    'Classes are loaded lazily, on first use, by searching the classpath.',
    '`ClassNotFoundException` and `NoClassDefFoundError` are classpath problems, not code problems.',
    'A class built for a newer Java will not load on an older JVM.',
    'Read bundled files as classpath resources, never by a path into `src/`.',
  ],
  exercises: [
    {
      title: 'Diagnose the startup failure',
      prompt:
        'A service builds successfully in CI and fails on the server with each of the messages below. For each one, say what it means and what you would check first. Answer from memory before revealing the solution.',
      starter: {
        lang: 'text',
        file: 'errors.txt',
        code: `(a) Error: Could not find or load main class app.Main
(b) java.lang.NoClassDefFoundError: org/postgresql/Driver
(c) java.lang.UnsupportedClassVersionError: app/Main has been compiled by a more
    recent version of the Java Runtime (class file version 65.0), this version
    of the Java Runtime only recognizes class file versions up to 61.0
(d) java.lang.IllegalStateException: banner.txt is missing from the classpath
    (the code calls new File("src/main/resources/banner.txt") locally and works)`,
      },
      hints: [
        'Three of the four are about what the JVM can find, and where it looks.',
        'For (c), translate the two version numbers into Java releases.',
        'For (d), ask where that file is once the application is a jar.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) The JVM found no app/Main.class under any classpath entry.
    Check the -cp value (or the jar's manifest) and the package declaration.
(b) The class was there at compile time but is not on the run-time classpath.
    The PostgreSQL driver jar is missing from the deployed artifact:
    check the dependency's scope and how the jar is packaged.
(c) Built for Java 21 (65), running on Java 17 (61).
    Run java -version on the server; align the build target and the runtime.
(d) src/main/resources does not exist on the server; the file is inside the jar.
    Load it with getResourceAsStream("/banner.txt") instead of a disk path.`,
        },
      ],
      explanation:
        'None of these is a logic bug. Each is a mismatch between what was built and what the run-time environment provides: a path, a jar, a version, or a file location.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A small command-line program whose logic is testable: it reads its arguments, loads a banner from the classpath, and reports success or failure through an exit code.',
    minutes: 25,
    steps: [
      'Run `./lab jvm-toolchain`. The tests call `Greeter.run(args, out)` directly with a fake output stream, which is why the logic is not in `main`.',
      'Implement `run`: with one argument, print the banner followed by a greeting and return 0.',
      'Load the banner with `getResourceAsStream`. The file is `core/src/main/resources/labs/jvm_toolchain/banner.txt`. Do not open it with a disk path.',
      'With no arguments, print a usage line and return 2. Too many arguments also returns 2.',
      'Compile and run it by hand once: `mvn -q -pl core compile`, then `java -cp core/target/classes labs.jvm_toolchain.Greeter Asha`. Then run it with the wrong `-cp` and read the error.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What does `javac` produce from a `.java` file?',
      [
        'Machine code for the current CPU',
        'Bytecode in `.class` files',
        'A runnable `.exe` or binary',
        'A jar with all dependencies',
      ],
      1,
      'The compiler writes platform-independent bytecode. The JVM later interprets it and compiles the hot parts to machine code while the program runs.',
    ),
    q(
      'Predict the output',
      '`Report` is on the classpath at compile time but its jar is missing at run time. The program is started with no arguments. What happens?',
      [
        'It fails at startup, before `main` runs',
        'It prints "skipped" and exits normally',
        'It fails to compile in the first place',
        'It prints "skipped" then throws an error',
      ],
      1,
      'Classes are loaded on first use. With no arguments the line that needs `Report` never executes, so the missing class is never looked for.',
      `public static void main(String[] args) {
    if (args.length > 0) {
        new Report().print();
    } else {
        System.out.println("skipped");
    }
}`,
    ),
    q(
      'Spot the bug',
      'This works when run from the IDE and throws `FileNotFoundException` when run as a jar on the server. Why?',
      [
        'The file is inside the jar, not on disk',
        'The reader needs an explicit charset',
        'The path must start with a slash',
        'Jars cannot contain `.sql` files',
      ],
      0,
      'After packaging there is no `src/` folder; resources live inside the jar. Load them with `getResourceAsStream("/schema.sql")`, which works in both situations.',
      `var reader = new FileReader("src/main/resources/schema.sql");`,
    ),
    q(
      undefined,
      'A server logs `UnsupportedClassVersionError ... class file version 65.0 ... up to 61.0`. What is wrong?',
      [
        'A dependency jar is corrupted',
        'The classpath order is incorrect',
        'The JVM is older than the build target',
        'The heap is too small for the class',
      ],
      2,
      'The code was compiled for Java 21 (class version 65) and the server runs Java 17 (61). Either lower the build target or upgrade the runtime.',
    ),
    q(
      'Which is better',
      'You want to unit-test a command-line tool. Where should its logic live?',
      [
        'In `main`, printing straight to `System.out`',
        'In a static initialiser block',
        'In a script that calls the jar',
        'In a method that takes args and an output',
      ],
      3,
      'A method that receives its inputs and its output stream can be called from a test with fakes. Logic inside `main` can only be exercised by launching a process.',
    ),
  ],
  recall: [
    {
      prompt: 'Describe what happens from running `javac` to your `main` method executing.',
      answer:
        '`javac` type-checks the source and writes bytecode into `.class` files. `java` starts a JVM, which searches the classpath for the named class, loads and verifies it, and calls `public static void main(String[])`. Other classes load lazily on first use. Bytecode is interpreted at first and hot methods are compiled to machine code by the JIT.',
    },
    {
      prompt: 'What is the classpath, and what is the difference between `ClassNotFoundException` and `NoClassDefFoundError`?',
      answer:
        'The classpath is the list of folders and jars the JVM searches for classes and resources. `ClassNotFoundException`: a class asked for by name (a string) was not found. `NoClassDefFoundError`: a class that was present at compile time cannot be loaded at run time. Both mean a jar is missing from the run-time classpath.',
    },
    {
      prompt: 'Why should a bundled file be read with `getResourceAsStream` and not `new File("src/main/resources/...")`?',
      answer:
        'Once packaged, resources are entries inside the jar and the `src/` folder does not exist on the server. `getResourceAsStream` finds the resource on the classpath whether it is in a folder or in a jar. It returns null when missing, so check for that.',
    },
  ],
};
