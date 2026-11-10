import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const exceptionsResources: LessonSource = {
  id: 'exceptions-resources',
  title: 'Exceptions and resource safety',
  level: 'Intermediate',
  summary:
    'What actually happens when an exception is thrown, which kind to use, how to guarantee that connections and files are closed, and how to pass a failure upwards without losing the information that explains it.',
  objectives: [
    'Trace how an exception unwinds the call stack and where it can be caught',
    'Choose between checked and unchecked exceptions, and design a custom exception',
    'Close resources with try-with-resources, and wrap exceptions without losing the cause',
  ],
  sections: [
    {
      heading: 'What throwing does',
      paragraphs: [
        'In JavaScript you have mostly met errors as rejected promises. In Java the mechanism is more direct and worth picturing precisely, because every failure on a server travels this way. Each thread has a **call stack**: one frame per method currently running, with the newest on top. `throw` creates an exception object, records the current stack in it (that record is the **stack trace**), and then starts abandoning frames from the top down.',
        'At each frame the JVM asks: is the current line inside a `try` block with a `catch` whose type matches this exception? If so, execution continues in that `catch`. If not, the method is abandoned at once, nothing after the failing line in it runs, and the question is asked of the caller. This is called **unwinding**. If no frame catches the exception, the thread ends. In a web server that thread belongs to the framework, which catches everything at the very top and turns it into a 500 response.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Unwinding.java',
          code: `void handleRequest() {                 // frame 1
    try {
        placeOrder();
        log("order placed");           // skipped when placeOrder throws
    } catch (OutOfStockException e) {
        respond(409, e.getMessage());  // handled here
    }
}

void placeOrder() {                    // frame 2
    reserveStock();
    chargeCard();                      // never runs if reserveStock throws
}

void reserveStock() {                  // frame 3
    throw new OutOfStockException("A-1");
}`,
        },
      ],
      walkthrough: {
        title: 'One throw, three frames',
        steps: [
          '`reserveStock` executes `throw`. An `OutOfStockException` is created and captures the stack: reserveStock, placeOrder, handleRequest.',
          'Frame 3 has no `try` around the throwing line. `reserveStock` is abandoned.',
          'Control returns to frame 2 at the call to `reserveStock()`. That line is not inside a `try` either. `placeOrder` is abandoned, so `chargeCard()` never runs.',
          'Control returns to frame 1 at the call to `placeOrder()`. That line **is** inside a `try`, and there is a `catch (OutOfStockException e)`. The type matches.',
          'The rest of the `try` block is skipped, so "order placed" is not logged. The `catch` block runs and sends a 409.',
          'Execution continues normally after the `try`/`catch`. The exception is over.',
        ],
      },
    },
    {
      heading: 'Checked and unchecked',
      paragraphs: [
        'Java divides exceptions into two families, and the compiler treats them differently. **Checked** exceptions (subclasses of `Exception` other than `RuntimeException`, for example `IOException` and `SQLException`) must be either caught or declared with `throws` in the method signature. The compiler refuses to build otherwise. **Unchecked** exceptions (subclasses of `RuntimeException`, for example `IllegalArgumentException`, `NullPointerException`, `IllegalStateException`) need no declaration and can travel up the stack freely.',
        'The original idea was that checked exceptions represent conditions a caller can reasonably recover from. In practice most callers cannot do anything useful about a broken database connection three layers up, so they wrote empty `catch` blocks to satisfy the compiler, which is far worse than not catching. Modern Java practice, and all of Spring, therefore leans on unchecked exceptions. Spring converts `SQLException` into its own unchecked hierarchy for exactly this reason.',
        'A workable rule for your own code: throw **unchecked** exceptions. Use the built-in ones for programming mistakes (`IllegalArgumentException` for a bad argument, `IllegalStateException` for a call at the wrong time). Define your own unchecked types for business failures that a caller may want to handle specifically, such as `OutOfStockException` or `OrderNotFoundException`. Give them fields with the facts (which product, how many requested), not just a message string, so the handler can build a proper response. In the Spring track these types map directly onto HTTP status codes.',
      ],
      code: [
        {
          lang: 'java',
          file: 'OutOfStockException.java',
          code: `public class OutOfStockException extends RuntimeException {
    private final String sku;
    private final int requested;
    private final int available;

    public OutOfStockException(String sku, int requested, int available) {
        super("Only " + available + " of " + sku + " left, " + requested + " requested");
        this.sku = sku;
        this.requested = requested;
        this.available = available;
    }

    public String sku() { return sku; }
    public int requested() { return requested; }
    public int available() { return available; }
}`,
        },
      ],
    },
    {
      heading: 'Resources must be closed, even when things fail',
      paragraphs: [
        'Some objects hold something outside the JVM: an open file, a network socket, a database connection. The garbage collector does not release these in any timely way. They must be closed explicitly, and the difficult part is closing them on **every** path out of the method, including the ones taken by exceptions. Unwinding abandons a method immediately, so a `close()` call written at the end of the method is skipped exactly when something went wrong.',
        'On a server this is not a tidiness issue. A database connection pool might hold ten connections. A method that leaks one per failed request will, after ten failures, leave the pool empty, and every later request hangs waiting for a connection. The symptom, "the whole service froze", appears far from the cause, "one error path forgot to close".',
        '**try-with-resources** solves it. Any object whose class implements `AutoCloseable` can be declared in the parentheses after `try`, and Java guarantees its `close()` is called when the block ends, whether normally or by exception. Several resources are closed in reverse order of declaration. Use it for every closeable you create. The older `try`/`finally` form achieves the same thing with more code and more room for error.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Resources.java',
          code: `// Leaks the connection whenever the query throws:
Connection connection = dataSource.getConnection();
ResultSet rows = connection.createStatement().executeQuery(sql);
process(rows);
connection.close();                       // skipped on failure

// Always closed, in reverse order (statement first, then connection):
try (Connection connection = dataSource.getConnection();
     PreparedStatement statement = connection.prepareStatement(sql)) {
    process(statement.executeQuery());
}`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Do not return or throw from finally',
        body: 'A `finally` block runs on the way out of a `try`, even while an exception is unwinding. If the `finally` itself returns a value or throws, the original exception is discarded and you lose the real cause. Keep `finally` for cleanup only, and prefer try-with-resources, which handles this correctly.',
      },
    },
    {
      heading: 'Translate at boundaries, and keep the cause',
      paragraphs: [
        'Low-level exceptions describe mechanisms: "unexpected end of stream", "For input string: \\"12x\\"". Callers higher up think in terms of the task: "row 14 of the import has an invalid quantity". A good layer **translates**: it catches the low-level exception and throws one that speaks its own caller\'s language.',
        'When you do this, always pass the original exception as the **cause**: `throw new ImportFailedException("could not read orders.csv", e)`. The stack trace then prints your exception followed by `Caused by:` and the original, with the line where the real problem happened. Dropping the cause (`throw new ImportFailedException("failed")`) is one of the most expensive small mistakes in Java. The service fails in production, and the log tells you only that something failed, with no trace of what or where.',
        'Translation also suits the choice between failing fast and collecting errors. A request to change one order should fail completely on the first problem. An import of 10,000 rows should usually not stop at the first bad row: catch the row-level exception inside the loop, record it with its line number, continue, and report all of them at the end. The decision is about what the user needs, and exceptions support either.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Translate.java',
          code: `int parseQuantity(String text, int lineNumber) {
    try {
        return Integer.parseInt(text.trim());
    } catch (NumberFormatException e) {
        // new meaning for the caller, original kept as the cause
        throw new InvalidRowException(lineNumber, "quantity is not a number: '" + text + "'", e);
    }
}`,
        },
      ],
    },
    {
      heading: 'Four rules for catch blocks',
      paragraphs: [
        '**Never swallow.** An empty `catch`, or one that only prints, turns a loud failure into a silent wrong answer. The program continues with missing data and fails later, somewhere unrelated. If you truly intend to ignore an exception, say why in a comment and log it.',
        '**Catch the narrowest type you can handle.** `catch (Exception e)` also catches `NullPointerException` and every other bug, and then treats your programming mistake as if it were the expected failure. Catch `OutOfStockException` if that is what you know how to handle.',
        '**Catch where you can do something useful.** That is usually either very close to the failure (to translate, or to retry) or at the very top (to turn it into a response and log it once). Code in the middle should mostly let exceptions pass through untouched.',
        '**Log or rethrow, not both.** Logging an exception and then rethrowing it means every layer logs the same stack trace, and one failure appears as five in the logs. Log once, at the place that finally handles it.',
        'There is also a rule for the other side: do not use exceptions for ordinary outcomes. "User not found" during a login attempt is an expected result and reads better as an `Optional` or a result type. Exceptions are for the cases where the method cannot do what its name promises.',
      ],
    },
  ],
  takeaways: [
    'A thrown exception abandons frames until a matching `catch`; code after the failing line does not run.',
    'Throw unchecked exceptions, with custom types carrying the facts for business failures.',
    'Anything `AutoCloseable` goes in try-with-resources so it closes on every path.',
    'When wrapping an exception, always pass the original as the cause.',
    'Never swallow, catch narrowly, handle where you can act, and log once.',
  ],
  exercises: [
    {
      title: 'What runs, and what is lost?',
      prompt:
        'Read the code and answer without running it. (a) If `charge` throws `PaymentDeclinedException`, which of the lines marked 1 to 4 execute, and in what order? (b) What does the caller of `checkout` receive? (c) Name two things wrong with the `catch` block and rewrite the method.',
      starter: {
        lang: 'java',
        file: 'CheckoutService.java',
        code: `Receipt checkout(Cart cart) {
    Connection connection = pool.take();
    try {
        reserve(cart);                         // 1
        charge(cart);                          // throws here
        return receiptFor(cart);               // 2
    } catch (Exception e) {
        System.out.println("checkout failed"); // 3
        return null;
    } finally {
        connection.close();                    // 4
    }
}`,
      },
      hints: [
        'Which statements after `charge(cart)` inside the `try` can still run?',
        'What information about the failure survives to the caller, or to the log?',
        'What else would `catch (Exception e)` catch, apart from a declined payment?',
      ],
      solution: [
        {
          lang: 'java',
          file: 'CheckoutService.java',
          code: `// (a) 1, then 3, then 4.  Line 2 never runs.
// (b) null, with no idea why. The next line in the caller probably throws NullPointerException.
// (c) It swallows the exception (no cause, no type, no stack trace), and it catches
//     every exception, including bugs, as if they were a declined payment.

Receipt checkout(Cart cart) {
    try (Connection connection = pool.take()) {     // closed on every path
        reserve(cart);
        charge(cart);
        return receiptFor(cart);
    }
    // PaymentDeclinedException travels up to the layer that can turn it into a 402 response.
}`,
        },
      ],
      explanation:
        'The best fix here removes the `catch` altogether: this method cannot do anything useful about a declined payment, so it should let the exception through and only guarantee cleanup.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'An order importer closes its source on every path, reports bad rows with their line numbers and causes, and keeps importing the good ones.',
    minutes: 35,
    steps: [
      'Run `./lab exceptions-resources`. Start with `RowParser.parse`: turn `"A-1,3"` into an `OrderRow`, and throw `InvalidRowException` (with the line number, and the original exception as the cause where there is one) for anything malformed.',
      'In `OrderImporter.importFrom`, read lines until `readLine()` returns null. Use try-with-resources: the tests check the source was closed, including when reading fails halfway.',
      'A bad row must not stop the import: record the `InvalidRowException` in the result and continue with the next line.',
      'An `IOException` from the source is different: nothing sensible can continue. Wrap it in `ImportFailedException` with the cause attached, and let it propagate.',
      'Read the test `theCauseIsKept` to see what a lost cause would cost you.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What does this print?',
      ['A B C D', 'A C D', 'A B D', 'A C'],
      1,
      '"A" prints, then `parseInt` throws, so "B" is skipped. The `catch` prints "C", and `finally` always runs and prints "D".',
      `try {
    System.out.print("A ");
    Integer.parseInt("x");
    System.out.print("B ");
} catch (NumberFormatException e) {
    System.out.print("C ");
} finally {
    System.out.print("D");
}`,
    ),
    q(
      'Spot the bug',
      'After a few failed imports, every request to this service hangs. What is the cause?',
      [
        'The reader is never closed on failure',
        'The method should return a `Set`',
        '`readLine` cannot return a null',
        'The exception type should be unchecked',
      ],
      0,
      'If `parse` throws, `reader.close()` is skipped and the file handle or connection leaks. Declare the reader in try-with-resources so it is closed on every path.',
      `List<Row> load(Source source) throws IOException {
    BufferedReader reader = source.open();
    List<Row> rows = new ArrayList<>();
    String line;
    while ((line = reader.readLine()) != null) rows.add(parse(line));
    reader.close();
    return rows;
}`,
    ),
    q(
      'Which is better',
      'A repository catches `SQLException` and needs to signal failure to the service layer. Which is best?',
      [
        'Return null and log nothing',
        'Throw `new RuntimeException("db error")`',
        'Print the stack trace and continue',
        'Throw `new OrderStoreException("...", e)`',
      ],
      3,
      'A domain-specific exception that carries the original as its cause speaks the caller\'s language and keeps the real stack trace. The others either hide the failure or discard the cause.',
    ),
    q(
      undefined,
      'Which statement about checked exceptions is true?',
      [
        'They extend `RuntimeException`',
        'They are only thrown by the JVM',
        'They must be caught or declared',
        'They cannot carry a cause',
      ],
      2,
      'The compiler requires a checked exception to be caught or listed in `throws`. Unchecked exceptions, which extend `RuntimeException`, have no such requirement.',
    ),
    q(
      undefined,
      'Why is `catch (Exception e) { return defaultValue; }` dangerous?',
      [
        'It makes the method run more slowly',
        'It hides bugs as if they were expected',
        'It prevents `finally` blocks running',
        'It converts the error to a checked one',
      ],
      1,
      'It also catches `NullPointerException` and every other programming error, then carries on with a default. The bug becomes a silent wrong result.',
    ),
  ],
  recall: [
    {
      prompt: 'Describe what happens, frame by frame, when a method three calls deep throws an exception that the outermost method catches.',
      answer:
        'The exception object captures the stack trace. The throwing method is abandoned; its caller is checked for an enclosing `try` with a matching `catch`, has none, and is abandoned too, so nothing after the failing call in either runs. The outermost method has a matching `catch`: the rest of its `try` block is skipped, the `catch` runs, then execution continues after it.',
    },
    {
      prompt: 'Why does a `close()` call at the end of a method leak resources, and what guarantees closing?',
      answer:
        'An exception abandons the method at the failing line, so the `close()` at the end is skipped exactly when something goes wrong. try-with-resources calls `close()` on every `AutoCloseable` declared in its parentheses when the block exits, normally or by exception, in reverse order.',
    },
    {
      prompt: 'What does it mean to translate an exception, and what must you never drop when doing it?',
      answer:
        'Catch a low-level exception and throw one that describes the failure in the caller\'s terms (for example `InvalidRowException` for a `NumberFormatException`). Always pass the original as the cause, so the stack trace shows `Caused by:` with the place the real problem occurred.',
    },
  ],
};
