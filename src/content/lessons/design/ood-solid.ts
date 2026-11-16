import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const oodSolid: LessonSource = {
  id: 'ood-solid',
  title: 'SOLID principles in Java, and when not to apply them',
  level: 'Intermediate',
  summary:
    'The five SOLID principles explained through one order-processing class that grows badly and is repaired step by step, with the symptoms that tell you each principle is being broken, and the over-engineering that follows if you apply them everywhere.',
  objectives: [
    'State each SOLID principle as a rule about change, not as a slogan',
    'Recognise the code smell that each principle fixes in a real class',
    'Refactor a class with several reasons to change into small collaborators wired by constructor injection',
    'Judge when a principle is not worth applying yet',
  ],
  sections: [
    {
      heading: 'Why principles at all: design is about change',
      paragraphs: [
        'Code that works today and is painful to change next month is the usual failure of backend projects, not code that does not work. **SOLID** is a set of five heuristics that came out of decades of that pain. They are not laws, and they are not about class diagrams: each one is a rule about **what should have to change when a requirement changes**. If adding a payment method means editing the class that also sends emails and writes SQL, the design is working against you, and one of the five principles usually names why.',
        'Interviewers ask about SOLID in low-level design rounds because it is a compact vocabulary for design review. The useful skill is not reciting the acronym, but looking at a class and saying "this has three reasons to change" or "this subclass breaks the promise of its parent". The sections below use a single running example: an `OrderService` that starts simple and picks up responsibilities, as real classes do.',
      ],
      code: [
        {
          lang: 'java',
          file: 'OrderService.java',
          code: `// The class every codebase grows. Count the reasons it might have to change.
public class OrderService {
  public void checkout(Order order, String paymentType) {
    // 1. business rule: pricing and discounts
    double total = 0;
    for (Item item : order.items()) total += item.price() * item.quantity();
    if (order.customer().isVip()) total *= 0.9;

    // 2. payment: one branch per provider
    if (paymentType.equals("CARD")) {
      new CardGateway().charge(order.customer().cardToken(), total);
    } else if (paymentType.equals("PAYPAL")) {
      new PayPalClient().pay(order.customer().email(), total);
    } else {
      throw new IllegalArgumentException("Unknown payment " + paymentType);
    }

    // 3. persistence: raw SQL inside the service
    try (Connection c = DriverManager.getConnection(System.getenv("DB_URL"))) {
      c.createStatement().executeUpdate("INSERT INTO orders ...");
    } catch (SQLException e) { throw new RuntimeException(e); }

    // 4. notification
    new SmtpMailer().send(order.customer().email(), "Thanks for your order");
  }
}`,
        },
      ],
    },
    {
      heading: 'S and O: one reason to change, open for extension',
      paragraphs: [
        'The **Single Responsibility Principle** says a class should have one reason to change, meaning one **actor** or concern that can demand a change. The class above has at least four: the pricing rules (changed by the business), the list of payment providers (changed by finance), the storage (changed by the platform team) and the email text (changed by marketing). They are tangled, so a marketing wording change risks a bug in pricing, and testing the discount rule needs a database and an SMTP server. The fix is to split by reason to change: a `PricingPolicy`, a `PaymentGateway`, an `OrderRepository` and a `Notifier`, with `OrderService` only **coordinating** them. Note what SRP is not: it does not mean "one method per class". A cohesive class with ten methods that all change for the same reason is fine.',
        'The **Open/Closed Principle** says code should be open for extension and closed for modification: adding a new case should mean **adding** code, not editing tested code. The `if/else` on `paymentType` breaks it, because every new provider edits `checkout`, and a typo in the new branch can break card payments. The fix is polymorphism: define a `PaymentGateway` interface with a `charge` method, one class per provider, and select the implementation by a map or by Spring injecting all beans of the type. A new provider is a new class and a registration, and `checkout` never changes. You can often spot a missing OCP by a `switch` or `if/else if` chain on a type or a string that appears in more than one place.',
        'Both principles have a cost, so apply them when you feel the change pressure, not before. With one payment provider and no plan for a second, an interface adds a file and an indirection for nothing. The rule of thumb is to wait for the **second** case, then abstract. That is cheap to do, and by then you know what the abstraction really needs to look like, which is rarely what you guessed up front.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Payments.java',
          code: `public interface PaymentGateway {
  PaymentType type();
  void charge(Customer customer, Money amount);
}

@Component
class CardGateway implements PaymentGateway {
  public PaymentType type() { return PaymentType.CARD; }
  public void charge(Customer c, Money amount) { /* call the card API */ }
}

@Component
class PayPalGateway implements PaymentGateway {
  public PaymentType type() { return PaymentType.PAYPAL; }
  public void charge(Customer c, Money amount) { /* call PayPal */ }
}

@Service
class Payments {
  private final Map<PaymentType, PaymentGateway> byType;

  Payments(List<PaymentGateway> gateways) {          // Spring injects every implementation
    this.byType = gateways.stream().collect(Collectors.toMap(PaymentGateway::type, g -> g));
  }

  void charge(PaymentType type, Customer customer, Money amount) {
    PaymentGateway gateway = byType.get(type);
    if (gateway == null) throw new IllegalArgumentException("Unsupported payment " + type);
    gateway.charge(customer, amount);                // a new provider: add a class, change nothing here
  }
}`,
        },
      ],
    },
    {
      heading: 'L and I: honour the contract, keep interfaces small',
      paragraphs: [
        'The **Liskov Substitution Principle** says that anywhere code expects a parent type, any subtype must work without surprising the caller. A subtype that throws `UnsupportedOperationException` for an inherited method, tightens a precondition (accepts less than the parent), or weakens a postcondition (returns less) breaks the contract. The textbook example is a `Square` that extends `Rectangle`: code that sets width and height independently and then asserts the area fails for a square, because setting one side changes the other. The lesson is that "is-a" in English does not guarantee substitutability in code. When a subtype cannot honour the parent\'s promises, the hierarchy is wrong, and **composition** or a different interface is the fix. In Java, a `List.of(...)` that throws on `add` is a well-known partial violation, which is why you should return `List` only when callers should not mutate it, and document it.',
        'The **Interface Segregation Principle** says that clients should not be forced to depend on methods they do not use. A fat `OrderRepository` interface with 20 methods forces every test double to implement all of them and every consumer to depend on operations it never calls. The fix is several small interfaces (`OrderReader`, `OrderWriter`) that a class can implement together, so a reporting job depends only on `OrderReader`. The smell is an implementation full of empty methods or methods that throw "not supported". Small, role-based interfaces are also what make fakes in unit tests short, which connects ISP to the testing track.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Segregation.java',
          code: `// Violates ISP and LSP: every Notifier must implement everything
interface Notifier {
  void sendEmail(String to, String body);
  void sendSms(String to, String body);
  void sendPush(String deviceId, String body);
}
class EmailOnlyNotifier implements Notifier {
  public void sendEmail(String to, String body) { /* works */ }
  public void sendSms(String to, String body)   { throw new UnsupportedOperationException(); }  // contract broken
  public void sendPush(String d, String body)   { throw new UnsupportedOperationException(); }
}

// Better: one small role each, composed where several are needed
interface EmailSender { void send(String to, String body); }
interface SmsSender   { void send(String to, String body); }
interface PushSender  { void send(String deviceId, String body); }

class WelcomeFlow {
  private final EmailSender email;                 // depends only on what it uses
  WelcomeFlow(EmailSender email) { this.email = email; }
  void run(User u) { email.send(u.email(), "Welcome"); }
}`,
        },
      ],
    },
    {
      heading: 'D: depend on abstractions, and wire from outside',
      paragraphs: [
        'The **Dependency Inversion Principle** says high-level policy should not depend on low-level detail; both should depend on an abstraction, and the abstraction is owned by the high-level side. In the original `OrderService`, the business rule calls `new SmtpMailer()` and `DriverManager` directly, so it cannot be tested without them and cannot change them without being edited. The inversion is to let the service declare what it needs (`Notifier`, `OrderRepository`) as interfaces **in its own package**, and have the SMTP and JDBC code implement those interfaces. The source dependency now points inward, from the detail to the policy, which is exactly the "dependency rule" of the layering lesson and the "ports and adapters" idea.',
        'DIP is a design principle, and **dependency injection** is the technique that makes it practical: the class receives its collaborators through its **constructor** instead of creating them, and a container such as Spring (or plain `main` code) supplies the real ones. That is why constructor injection with `final` fields is the standard style, and why a unit test can pass a fake `Notifier` in one line. Do not confuse the two: you can invert dependencies by hand without Spring, and you can use Spring while still hard-wiring concrete classes everywhere.',
        'Finally, a warning, because **over-applying SOLID is its own failure**. A codebase where every class has an interface with exactly one implementation, a factory for the factory, and a five-line class per concept is as hard to change as the tangled one, because the reader must jump through six files to follow one request. Apply a principle when you can name the change it will make cheaper, keep an interface only if it has a second implementation or is a real boundary (the database, the network, the clock), and prefer a simple concrete class for pure logic. A useful test in review is to ask "what requirement would this abstraction absorb?" If nobody can answer, remove it.',
      ],
      walkthrough: {
        title: 'Repairing OrderService in five small steps',
        steps: [
          '**Find the reasons to change.** List who could ask for edits: pricing (business), payment providers (finance), storage (platform), email wording (marketing). Four reasons in one method means the Single Responsibility Principle is broken.',
          '**Extract the ports.** Declare `PricingPolicy`, `PaymentGateway`, `OrderRepository` and `Notifier` as small interfaces in the order package. `OrderService` will depend only on these, which is Dependency Inversion and Interface Segregation together.',
          '**Move the details out.** Put the SQL in `JdbcOrderRepository`, the SMTP code in `SmtpNotifier`, and the discount maths in `VipPricingPolicy`. Each class has one reason to change and can be tested alone.',
          '**Replace the `if/else` on `paymentType`** with one `PaymentGateway` implementation per provider and a map from type to gateway. Adding a provider now adds a class and edits nothing, which is Open/Closed.',
          '**Inject through the constructor.** `OrderService` takes the four collaborators as `final` fields. In production Spring supplies them; in a unit test you pass a fake `Notifier` and an in-memory repository and check the discount without any network.',
          '**Check the contracts.** Every `PaymentGateway` must either charge or throw the same documented exception, with no `UnsupportedOperationException` surprises (Liskov). If a provider cannot do something the interface promises, the interface is too big, so split it.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'An interface with one implementation is a question, not an answer',
        body: 'Keep an interface when it marks a real boundary (database, network, clock, a second implementation). For pure logic with no second variant, a plain class is easier to read, and you can extract the interface later in a minute when the second case arrives.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Robert C. Martin\'s [The Principles of OOD](http://butunclebob.com/ArticleS.UncleBob.PrinciplesOfOod) is the original source, and his book *Clean Architecture* extends it. Sandi Metz\'s *Practical Object-Oriented Design* is the best treatment of when abstraction pays off. Read Dan North\'s [CUPID](https://dannorth.net/cupid-the-back-story/) as a counterweight that values simple, composable, domain-based code over rule recitation, and Baeldung\'s [SOLID guide](https://www.baeldung.com/solid-principles) for Java examples.',
      ],
    },
  ],
  takeaways: [
    'SOLID is a set of rules about change: what should have to be edited when a requirement moves.',
    'Single Responsibility: one reason to change per class. Split by who asks for the change, not by method count.',
    'Open/Closed: replace `if/else` on a type with polymorphism so that new cases are added, not edited in.',
    'Liskov: a subtype must honour the parent\'s contract. `UnsupportedOperationException` in a subtype is a red flag.',
    'Interface Segregation: small role-based interfaces keep consumers and fakes simple.',
    'Dependency Inversion: the policy owns the interface, the detail implements it, and constructor injection wires it. Do not abstract before the second case.',
  ],
  recall: [
    {
      prompt: 'State the Single Responsibility Principle as a rule about change.',
      answer: 'A class should have only one reason to change: one actor or concern that can demand an edit. It does not mean one method per class.',
    },
    {
      prompt: 'What code smell tells you that the Open/Closed Principle is broken?',
      answer: 'An `if/else` or `switch` chain on a type or string that must be edited, in several places, every time a new case is added. Replace it with polymorphism so you add a class instead.',
    },
    {
      prompt: 'Why does `Square extends Rectangle` break the Liskov Substitution Principle?',
      answer: 'Code written for a Rectangle can set width and height independently and expect the area to follow. A Square cannot honour that, since changing one side changes the other, so substituting it surprises the caller.',
    },
    {
      prompt: 'What is the difference between Dependency Inversion and dependency injection?',
      answer: 'Dependency Inversion is the design principle (policy owns an abstraction, the detail implements it). Dependency injection is the technique of passing collaborators in from outside, typically through the constructor.',
    },
    {
      prompt: 'Give one sign that you have over-applied SOLID.',
      answer: 'Every class has an interface with exactly one implementation, requests jump through many tiny files, and nobody can name the change an abstraction will absorb.',
    },
  ],
  exercises: [
    {
      title: 'Refactor a report generator',
      prompt:
        'The class below formats a report as CSV or JSON, reads rows from a database, and emails the result. (1) List its reasons to change. (2) Refactor it so that adding an XML format edits no existing class. (3) Make it testable without a database or a mail server by constructor injection. (4) Write the one-line unit test that checks the CSV output with a fake data source.',
      starter: {
        lang: 'java',
        file: 'ReportService.java',
        code: `public class ReportService {
  public void send(String format, String to) throws Exception {
    List<String[]> rows = new ArrayList<>();
    try (Connection c = DriverManager.getConnection(System.getenv("DB_URL"));
         ResultSet rs = c.createStatement().executeQuery("SELECT name, total FROM sales")) {
      while (rs.next()) rows.add(new String[] { rs.getString(1), rs.getString(2) });
    }
    String body;
    if (format.equals("csv")) {
      StringBuilder sb = new StringBuilder("name,total\\n");
      for (String[] r : rows) sb.append(r[0]).append(',').append(r[1]).append('\\n');
      body = sb.toString();
    } else if (format.equals("json")) {
      body = "[" + rows.stream().map(r -> "{\\"name\\":\\"" + r[0] + "\\"}").collect(Collectors.joining(",")) + "]";
    } else throw new IllegalArgumentException(format);
    new SmtpMailer().send(to, "Report", body);
  }
}`,
      },
      hints: [
        'Count who could ask for a change: the data source, each output format, and the delivery channel.',
        'A format is a strategy: one small interface with a method from rows to a string, one class per format, found by a name.',
        'The service should only ask a SalesSource for rows, a formatter for text, and a Mailer to deliver, all as constructor parameters.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Report.java',
          code: `interface SalesSource { List<Sale> findAll(); }
interface Mailer { void send(String to, String subject, String body); }

interface ReportFormat {
  String name();
  String render(List<Sale> sales);
}

class CsvFormat implements ReportFormat {
  public String name() { return "csv"; }
  public String render(List<Sale> sales) {
    return "name,total\\n" + sales.stream().map(s -> s.name() + "," + s.total()).collect(Collectors.joining("\\n"));
  }
}
class JsonFormat implements ReportFormat { /* name() = "json" ... */ }
// XML later: a new class, nothing else changes

class ReportService {
  private final SalesSource source;
  private final Mailer mailer;
  private final Map<String, ReportFormat> formats;

  ReportService(SalesSource source, Mailer mailer, List<ReportFormat> formats) {
    this.source = source;
    this.mailer = mailer;
    this.formats = formats.stream().collect(Collectors.toMap(ReportFormat::name, f -> f));
  }

  void send(String format, String to) {
    ReportFormat f = Optional.ofNullable(formats.get(format))
        .orElseThrow(() -> new IllegalArgumentException("Unknown format " + format));
    mailer.send(to, "Report", f.render(source.findAll()));
  }
}

// Test: no database, no SMTP
@Test void sendsCsv() {
  var sent = new ArrayList<String>();
  var service = new ReportService(
      () -> List.of(new Sale("tea", 3)),
      (to, subject, body) -> sent.add(body),
      List.of(new CsvFormat()));
  service.send("csv", "a@b.c");
  assertEquals("name,total\\ntea,3", sent.get(0));
}`,
        },
      ],
      explanation:
        'The reasons to change were the data source, each output format and the delivery channel. Each is now behind a small interface owned by the service, formats are chosen through a map so adding XML adds a class, and constructor injection lets the test use a lambda for the source and the mailer.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A refactored order flow where adding a payment provider or a notification channel changes no existing class, with unit tests that need no database or network.',
    minutes: 45,
    steps: [
      'In a scratch Maven or Gradle project, write the tangled `OrderService` from the lesson with two payment types. Count its reasons to change and write them in a comment.',
      'Refactor it into `PricingPolicy`, `PaymentGateway`, `OrderRepository` and `Notifier`, with `OrderService` as a coordinator that takes them in its constructor.',
      'Add a third payment provider and prove with `git diff` that only new files were added. Add a fake `Notifier` and an in-memory repository and write a JUnit test for the VIP discount.',
      'Find one place where you over-abstracted (an interface with one implementation and no boundary) and inline it. Write one sentence on why that was or was not the right call.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Which SOLID principle does this code most clearly break?',
      [
        'Open/Closed: each new discount type edits this method',
        'Liskov: a subclass changes the meaning of the parent method',
        'Interface Segregation: callers depend on methods they never call',
        'Dependency Inversion: the method creates its own collaborators',
      ],
      0,
      'The chain of `if/else` on a type string must be edited for every new case. Replacing it with a `DiscountPolicy` interface and one class per type lets new cases be added without editing this method.',
      `double price(Order o, String type) {\n  if (type.equals("VIP")) return o.total() * 0.9;\n  else if (type.equals("STAFF")) return o.total() * 0.5;\n  else return o.total();\n}`,
    ),
    q(
      'Spot the bug',
      'A caller uses a `Bird` and calls `fly()`. What is wrong with this hierarchy?',
      [
        'Penguin cannot honour the Bird contract, so substitution breaks',
        'Penguin should be declared final so nothing can extend it',
        'Bird should be an abstract class instead of a plain class',
        'fly() should return a boolean value instead of void in Bird',
      ],
      0,
      'Code written against Bird expects every Bird to fly. A subtype that throws breaks the Liskov Substitution Principle. Split the types (a Flyer interface) instead of forcing penguins into the hierarchy.',
      `class Bird { void fly() { /* flies */ } }\nclass Penguin extends Bird {\n  @Override void fly() { throw new UnsupportedOperationException(); }\n}`,
    ),
    q(
      undefined,
      'Which change best applies Dependency Inversion to a service that calls `new SmtpMailer()` inside a method?',
      [
        'Declare a Notifier interface in the service package and inject it by constructor',
        'Make SmtpMailer a static utility class so it can be called from anywhere',
        'Move the new SmtpMailer() call into a private helper method of the service',
        'Create the SmtpMailer in a field initialiser instead of inside the method',
      ],
      0,
      'The high-level service should own an abstraction (Notifier) and receive an implementation from outside. Moving or hiding the `new` call keeps the hard dependency on SMTP.',
    ),
    q(
      'Which is better',
      'You have one payment provider and no plans for another. What is the best design today?',
      [
        'A plain concrete class now, extracted to an interface when a second provider arrives',
        'An interface, a factory, an abstract base class and a registry for future providers',
        'A static method with a switch statement for every provider you might add later',
        'An interface with a single implementation for every class in the codebase',
      ],
      0,
      'Abstractions pay off at the second case, when you know what they need to look like. Building the whole machinery early adds indirection for a change that may never come.',
    ),
    q(
      undefined,
      'An interface has 15 methods, and most test fakes implement 12 of them as empty bodies. Which principle suggests the fix?',
      [
        'Interface Segregation: split it into small role-based interfaces',
        'Single Responsibility: move the 15 methods into a single class',
        'Open/Closed: make the interface extend a larger parent interface',
        'Dependency Inversion: replace the interface with a concrete class',
      ],
      0,
      'Empty or throwing methods mean clients are forced to depend on operations they do not use. Smaller role interfaces such as `OrderReader` and `OrderWriter` fix it and make fakes short.',
    ),
    q(
      'Fill the blank',
      'Which constructor lets a unit test supply a fake `Notifier` while production code supplies the real one?',
      [
        'OrderService(Notifier notifier) with a final field',
        'OrderService() that calls new SmtpNotifier() inside',
        'OrderService() that reads the notifier from a static field',
        'OrderService() that looks up the notifier by class name',
      ],
      0,
      'Receiving the collaborator through the constructor is dependency injection. Creating it internally, or reaching for a static, hides the dependency and makes the class untestable in isolation.',
      `class OrderService {\n  private final Notifier notifier;\n  // constructor goes here\n}`,
    ),
  ],
};
