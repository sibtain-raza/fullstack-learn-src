import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const debuggingJava: LessonSource = {
  id: 'debugging-java',
  title: 'Reading stack traces and debugging',
  level: 'Beginner',
  summary:
    'Most of your first months on the backend are spent on things that do not work. This lesson gives you a method: how to read a stack trace, including the "Caused by" chain, how to read a failing test, and how to use the debugger to stop guessing.',
  objectives: [
    'Read a stack trace and find the line in your own code that matters',
    'Follow a "Caused by" chain to the root cause',
    'Narrow a bug down with a failing test and the debugger, not by changing code at random',
  ],
  sections: [
    {
      heading: 'A stack trace is a precise report',
      paragraphs: [
        'When beginners see forty lines of red text, they scroll past it and start changing code. That is the single most expensive habit to bring to backend work. A stack trace is not noise. It states what went wrong, the exact line where it went wrong, and the chain of calls that led there. Reading it properly takes thirty seconds and usually tells you the answer.',
        'A trace has three parts. The first line is the **exception type and message**: what kind of failure, and the details. Below it are the **frames**, each starting with `at`: the method that was running, then the method that called it, and so on down to the thread\'s starting point. The top frame is where the exception was thrown. Each frame ends with a file name and line number.',
        'You do not read all the frames. You read the first line, then scan downwards for the **first frame that is in your own code**: your package name, not `java.util` or `org.springframework`. That line is almost always where to look. The library frames above it are the mechanism (a map being read, a string being parsed), and the framework frames below it are plumbing.',
      ],
      code: [
        {
          lang: 'text',
          file: 'a stack trace',
          code: `java.lang.NullPointerException: Cannot invoke "shop.Address.country()"
        because the return value of "shop.Customer.address()" is null       <- WHAT
    at shop.TaxCalculator.rateFor(TaxCalculator.java:18)                    <- WHERE (your code)
    at shop.InvoiceService.totalFor(InvoiceService.java:42)                 <- who called it
    at shop.InvoiceController.get(InvoiceController.java:27)
    at java.base/jdk.internal.reflect.DirectMethodHandleAccessor.invoke(...)
    at org.springframework.web.method.support.InvocableHandlerMethod.doInvoke(...)
    ... 48 more                                                             <- plumbing`,
        },
      ],
      walkthrough: {
        title: 'Reading the trace above',
        steps: [
          '**Type**: `NullPointerException`. A method was called on a reference that pointed at nothing.',
          '**Message**: Java names the culprit. `address()` returned null, and the code then tried to call `country()` on it. You already know which value was null without opening a file.',
          '**First frame in your code**: `TaxCalculator.java:18`. Open that line. It will contain something like `customer.address().country()`.',
          '**The frame below**: `InvoiceService.totalFor`, line 42, called it. That tells you which customer was involved if you need to trace the data back.',
          '**The question is now specific**: is a customer without an address valid? If yes, line 18 must handle it. If no, the bug is wherever that customer was created or loaded.',
          'Ignore the reflection and Spring frames. They are how every request reaches your controller, and they are the same in every trace.',
        ],
      },
    },
    {
      heading: '"Caused by": read from the bottom',
      paragraphs: [
        'The previous lesson told you to wrap low-level exceptions and keep the cause. This is where that pays off. When an exception has a cause, the trace prints the outer exception first, then `Caused by:` and the inner one, and so on. A Spring startup failure can have five levels.',
        'The outer exceptions say what was being attempted. The **last** `Caused by` says what actually went wrong. So for a chained trace, jump to the bottom-most `Caused by` first, read its type and message, then read upwards to understand the context. People who read only the top line of the trace below would conclude "configuration is broken". The bottom line says precisely what is wrong: the port value has a trailing space.',
      ],
      code: [
        {
          lang: 'text',
          file: 'a chained trace',
          code: `java.lang.IllegalStateException: Could not start the server                <- what was attempted
    at app.Server.start(Server.java:31)
    at app.Main.main(Main.java:12)
Caused by: app.ConfigException: invalid value for 'server.port'            <- narrower
    at app.Config.intValue(Config.java:55)
    at app.Server.start(Server.java:28)
    ... 1 more
Caused by: java.lang.NumberFormatException: For input string: "8080 "      <- ROOT CAUSE
    at java.base/java.lang.Integer.parseInt(Integer.java:661)
    at app.Config.intValue(Config.java:52)
    ... 2 more`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Copy the whole trace, not the first line',
        body: 'When you ask a colleague, search the web or file a bug, include the full trace down to the last `Caused by`. The first line alone ("IllegalStateException: Could not start the server") matches a thousand unrelated problems. The root cause line usually matches exactly one.',
      },
    },
    {
      heading: 'The exceptions you will meet every week',
      paragraphs: [
        'A small set of exception types covers most failures, and each one points at a specific kind of mistake. Learn to translate the type into a question.',
        '`NullPointerException`: which reference was null, and should it ever be? `IllegalArgumentException`: a method rejected what it was given; read the message and look at the caller. `IllegalStateException`: a method was called at the wrong time, such as using something that is closed or not yet initialised. `IndexOutOfBoundsException`: a loop or calculation went one past the end; check `<` versus `<=` and empty collections. `ClassCastException`: an object was not the type the code assumed. `NumberFormatException`: text that was meant to be a number is not; look for spaces, commas and empty strings. `ConcurrentModificationException`: a collection was changed during iteration. `ArithmeticException: / by zero`: an integer division where the divisor can be zero, usually an empty list being averaged.',
        'The other half of your failures will not be exceptions at all: the program runs and gives the wrong answer. Those need the method in the next section.',
      ],
    },
    {
      heading: 'A method instead of guessing',
      paragraphs: [
        'Random changes sometimes make a bug disappear, which is the worst outcome: you do not know why, so it will come back. Follow the same five steps every time.',
        '**1. Reproduce it.** Find the smallest input that triggers the problem, and turn it into a failing test if you can. A bug you can trigger on demand is half solved. A failing test also proves, later, that you fixed it.',
        '**2. Read what the system is telling you.** The full stack trace. For a failing test, the assertion message: it states the **expected** value and the **actual** value. The difference between those two is often the whole diagnosis. Expected `[a, b, c]` but was `[a, b]`? Something stops one step early.',
        '**3. Form one hypothesis** you can state in a sentence: "the last element is skipped because the loop uses `<` on `size() - 1`". If you cannot state it, you are not ready to change code.',
        '**4. Test the hypothesis by looking, not by editing.** Inspect the actual values at the suspicious line with the debugger or a log statement. If the values contradict your hypothesis, you have learned something and lost nothing. When the suspect area is large, halve it: check the state in the middle. If it is already wrong there, the bug is in the first half.',
        '**5. Fix the cause, then run the test.** Fix the place where the wrong value was created, not the place where it finally exploded. A null check at the crash site makes the exception go away and leaves the wrong data in the system.',
      ],
    },
    {
      heading: 'The debugger',
      paragraphs: [
        'A debugger pauses the running program at a line you choose and lets you look at everything: local variables, fields, the call stack. It answers "what is actually in this variable?" in seconds, where print statements need an edit, a rebuild and a rerun for each question.',
        'You need five features. A **breakpoint** (click in the margin beside a line) pauses execution just before that line runs. **Step over** runs the current line and stops at the next one. **Step into** enters the method being called on the current line. **Step out** finishes the current method and stops in its caller. **Evaluate expression** lets you type any Java expression and see its value in the paused context, including calling methods, which is ideal for testing a hypothesis without changing code.',
        'Two more are worth knowing early. A **conditional breakpoint** pauses only when an expression is true (`order.id() == 4711`), which is essential when a line runs thousands of times and only one call is wrong. An **exception breakpoint** pauses at the moment a given exception type is thrown, with all the variables still alive, which is the fastest way to investigate a `NullPointerException` whose origin is unclear.',
        'The easiest way in: right-click a failing test in your IDE and choose Debug instead of Run. On a server, where you cannot attach a debugger to production, the equivalent is good logging: a log line at the decision points that records the ids and values involved. Use a logger, not `System.out.println`, because a logger records the time, thread and class, and can be turned up or down without a rebuild.',
      ],
      callout: {
        tone: 'warn',
        title: 'Do not fix it by catching it',
        body: 'Wrapping the failing line in `try { ... } catch (Exception e) { }` makes the red text go away and the bug permanent. If an exception surprises you, the program has reached a state you did not think was possible. Find out how.',
      },
    },
  ],
  takeaways: [
    'Read the exception type and message, then find the first frame in your own code.',
    'For chained traces, the last "Caused by" is the root cause: start there.',
    'A failing test\'s expected and actual values are the diagnosis in miniature.',
    'Reproduce, read, form one hypothesis, check it by looking, then fix the cause.',
    'Use breakpoints and Evaluate to inspect real values; never silence an exception to make it go away.',
  ],
  exercises: [
    {
      title: 'Diagnose from the trace alone',
      prompt:
        'You are sent only this trace from production. Without seeing any code, answer: (a) what is the root cause, in one sentence? (b) which file and line would you open first? (c) what would the top line alone have led you to believe? (d) what is the likely fix?',
      starter: {
        lang: 'text',
        file: 'trace.txt',
        code: `shop.ReportFailedException: Could not build the monthly report
    at shop.ReportService.monthly(ReportService.java:64)
    at shop.ReportController.monthly(ReportController.java:22)
    ... 52 more
Caused by: java.lang.ArithmeticException: / by zero
    at shop.Stats.averageCents(Stats.java:17)
    at shop.ReportService.monthly(ReportService.java:58)
    ... 53 more`,
      },
      hints: [
        'Start at the last `Caused by`, not the first line.',
        'Which frame under that `Caused by` is the first one in the application\'s own package?',
        'When is the divisor of an average zero?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) An integer division by zero while computing an average: the list being
    averaged was empty (a month with no orders).
(b) Stats.java, line 17.  ReportService.java:58 shows where it was called from.
(c) Only that "the report could not be built", which says nothing about why.
(d) Decide what the average of no orders means (0, or "no data") and handle the
    empty case in Stats.averageCents before dividing.`,
        },
      ],
      explanation:
        'The outer exception names the task that failed; the innermost names the defect. The fix belongs where the wrong assumption lives (an average always has data), not in a `catch` around the report.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Four bugs in a small billing module are found from their stack traces and failing assertions, and fixed at the cause.',
    minutes: 40,
    steps: [
      'Run `./lab debugging-java`. Four tests fail. Before opening any source file, read each failure and write down the exception type, the message, and the first frame in `labs.debugging_java`.',
      '`shippingCountryOf...`: the NullPointerException message names the null value. Decide where the fix belongs; the test tells you what a customer without an address should produce.',
      '`portIsRead...`: a chained exception. Read the last "Caused by" before anything else.',
      '`averageOf...`: two problems in one method. The first is an exception; the second only shows as a wrong number in the assertion.',
      '`lastPage...`: no exception at all, only expected versus actual. Open the test in your IDE with Debug, put a breakpoint in `Paging.lastPage`, and use Evaluate to try the arithmetic.',
      'Fix each at the cause. Do not add a `try`/`catch` to make a test pass.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Where should you look first to find the cause of this failure?',
      [
        'ReportService.java, line 64',
        'ReportController.java, line 22',
        'Integer.java, line 661',
        'Config.java, line 52',
      ],
      3,
      'Start at the last `Caused by` (the root cause) and take the first frame in the application\'s own code: `Config.java:52`. `Integer.java` is the JDK doing its job on bad input.',
      `app.ReportFailedException: Could not build report
    at app.ReportService.build(ReportService.java:64)
    at app.ReportController.get(ReportController.java:22)
Caused by: java.lang.NumberFormatException: For input string: "12,5"
    at java.base/java.lang.Integer.parseInt(Integer.java:661)
    at app.Config.intValue(Config.java:52)
    at app.ReportService.build(ReportService.java:60)`,
    ),
    q(
      'Predict the output',
      'A test fails with the message below. What does it tell you about the code under test?',
      [
        'It returned the items in reverse',
        'It left out the final element',
        'It threw an unexpected exception',
        'It returned one element too many',
      ],
      1,
      'The actual result is the expected one minus its last element, which points at a loop or range that stops one step early (an off-by-one).',
      `Expecting actual:
  ["a", "b"]
to contain exactly (and in same order):
  ["a", "b", "c"]
but could not find the following elements:
  ["c"]`,
    ),
    q(
      'Which is better',
      'A method throws `NullPointerException` because `customer.address()` is null. Which response is the right first step?',
      [
        'Wrap the line in a broad try/catch',
        'Return a default without investigating',
        'Find out why the address is missing',
        'Restart the server and retry it',
      ],
      2,
      'The exception shows the program reached a state you did not expect. Decide whether a missing address is valid, then fix the place where that assumption is wrong. Silencing it leaves wrong data in the system.',
    ),
    q(
      undefined,
      'A line runs 10,000 times and misbehaves only for order 4711. Which debugger feature fits best?',
      [
        'A conditional breakpoint',
        'Step over, repeatedly',
        'A plain line breakpoint',
        'Step out of the method',
      ],
      0,
      'A conditional breakpoint pauses only when its expression (`order.id() == 4711`) is true, so you land directly on the interesting call.',
    ),
    q(
      undefined,
      'In a stack trace, what does the top `at ...` frame represent?',
      [
        'The first method the thread ran',
        'The method that caught the error',
        'The framework\'s request handler',
        'The method where it was thrown',
      ],
      3,
      'Frames are listed newest first: the top one is where the exception was thrown, and each line below is the caller of the one above.',
    ),
  ],
  recall: [
    {
      prompt: 'Describe how you read a stack trace that has two "Caused by" sections.',
      answer:
        'Go to the last `Caused by`: its type and message are the root cause. Under it, find the first frame in your own package: that file and line is where to look. Then read upwards: the outer exceptions tell you what was being attempted when it happened. Ignore JDK and framework frames.',
    },
    {
      prompt: 'List the five steps of the debugging method from this lesson.',
      answer:
        'Reproduce it (ideally as a failing test). Read the trace or the expected/actual values. Form one hypothesis you can state in a sentence. Check it by inspecting real values (debugger or log), halving the search area if needed. Fix the cause, not the crash site, and rerun the test.',
    },
    {
      prompt: 'What do step over, step into, evaluate expression and a conditional breakpoint each do?',
      answer:
        'Step over runs the current line and pauses on the next. Step into enters the method called on the current line. Evaluate runs any expression in the paused context so you can inspect or test values. A conditional breakpoint pauses only when its condition is true.',
    },
  ],
};
