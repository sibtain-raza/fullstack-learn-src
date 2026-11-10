import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const oopInterfaces: LessonSource = {
  id: 'oop-interfaces',
  title: 'Objects, records and interfaces',
  level: 'Beginner',
  summary:
    'How backend Java actually uses objects: records for data, classes that protect their own rules, interfaces as seams, and the `equals`/`hashCode` contract that every collection depends on.',
  objectives: [
    'Choose between a record, a class and an interface for a given job',
    'Implement `equals` and `hashCode` correctly and explain what breaks when they disagree',
    'Prefer composition and interfaces over inheritance, and say why Spring depends on that',
  ],
  sections: [
    {
      heading: 'Two jobs: carrying data and enforcing rules',
      paragraphs: [
        'Object-oriented tutorials start with `Animal` and `Dog`. Real backend code uses objects for two much plainer jobs, and it helps to keep them apart.',
        'The first job is **carrying data**: a request body, a database row, a value such as an amount of money. For this Java has **records**. A record is declared in one line, and the compiler generates the constructor, an accessor per component (`name()`, not `getName()`), and sensible `equals`, `hashCode` and `toString`. Its fields are final, so a record cannot be changed after creation. You will use records for almost every DTO in the rest of this path.',
        'The second job is **enforcing rules**. An object that has rules about its own state (a balance that must not go negative, an order that cannot ship before it is paid) should be a class that keeps its fields private and offers methods that either perform a valid change or refuse. Those rules are called **invariants**, and the point of encapsulation is that they are checked in one place. If `balance` is a public field, the rule "never negative" has to be re-checked by every piece of code that touches it, and one of them will forget.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Account.java',
          code: `// Data: a record. Validation goes in the compact constructor.
public record Money(long cents, String currency) {
    public Money {
        if (cents < 0) throw new IllegalArgumentException("cents must not be negative");
        Objects.requireNonNull(currency, "currency");
    }
}

// Rules: a class that guards its own state.
public class Account {
    private long balanceCents;                    // nobody outside can set this

    public void withdraw(long cents) {
        if (cents <= 0) throw new IllegalArgumentException("amount must be positive");
        if (cents > balanceCents) throw new InsufficientFundsException(balanceCents, cents);
        balanceCents -= cents;                    // the only way the balance goes down
    }

    public long balanceCents() { return balanceCents; }
}`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Records are only shallowly immutable',
        body: 'A record\'s fields cannot be reassigned, but if a field is a `List`, the list itself can still be changed by whoever holds a reference to it. Copy collections on the way in with `List.copyOf(items)` in the compact constructor. That also rejects nulls.',
      },
    },
    {
      heading: 'Interfaces are seams',
      paragraphs: [
        'An **interface** lists methods without saying how they work. A class that `implements` it promises to provide them. Code written against the interface then works with any implementation, without knowing which one it has. That is **polymorphism**, and its value on a server is practical, not philosophical.',
        'Take a checkout that needs to send a receipt. If `CheckoutService` creates a `SmtpEmailSender` itself, it is welded to SMTP: you cannot test checkout without a mail server, and you cannot switch to another provider without editing checkout. If it instead depends on an interface `ReceiptSender` and is handed an implementation, a test can pass a fake that records what was sent, and production can pass the real one. The place where one implementation can be swapped for another is called a **seam**. Spring\'s dependency injection, the subject of the Spring track, is machinery for filling seams.',
        'A useful test for whether an interface earns its place: is there more than one implementation, counting test fakes? Interfaces for things that cross a boundary (the database, another service, the clock, email) nearly always pass. An interface for every class "just in case" is noise.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Checkout.java',
          code: `public interface ReceiptSender {
    void send(String email, Receipt receipt);
}

public class CheckoutService {
    private final ReceiptSender receipts;         // depends on the interface

    public CheckoutService(ReceiptSender receipts) {
        this.receipts = receipts;                 // handed in, not created here
    }

    public Receipt checkout(Cart cart) {
        Receipt receipt = Receipt.from(cart);
        receipts.send(cart.email(), receipt);
        return receipt;
    }
}

// In a test: no mail server needed.
List<Receipt> sent = new ArrayList<>();
var service = new CheckoutService((email, receipt) -> sent.add(receipt));`,
        },
      ],
    },
    {
      heading: 'Composition over inheritance',
      paragraphs: [
        'Inheritance (`class B extends A`) lets a class reuse another\'s code, and it is the tool beginners reach for most and experienced developers least. The trouble is that it is the tightest coupling Java offers. A subclass depends on how the parent works internally, not just on what it promises. When the parent changes, subclasses break in ways the compiler cannot see. A class can also extend only one parent, so the first reuse decision blocks every later one.',
        '**Composition** means building behaviour by holding other objects and delegating to them. `CheckoutService` above does not extend an email class; it has a `ReceiptSender`. Want retries? Wrap the sender in another `ReceiptSender` that retries and then calls the real one. Want two discounts applied in order? Write a discount that holds two discounts. Each piece stays small, testable on its own, and replaceable.',
        'Use inheritance when there is a real "is a" relationship with shared behaviour you control, typically a small abstract base class in your own code. Use interfaces plus composition for nearly everything else. When the set of variants is fixed and known, Java 17 gives you a sharper tool: a **sealed interface** lists exactly which classes may implement it, so the compiler knows the full set.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Payment.java',
          code: `// A closed set of variants, each carrying its own data.
public sealed interface Payment permits Card, BankTransfer, Wallet {
    long feeCents(long amountCents);
}

public record Card(String last4) implements Payment {
    public long feeCents(long amountCents) { return amountCents * 29 / 1000 + 30; }
}
public record BankTransfer(String iban) implements Payment {
    public long feeCents(long amountCents) { return 0; }
}
public record Wallet(String provider) implements Payment {
    public long feeCents(long amountCents) { return amountCents * 15 / 1000; }
}`,
        },
      ],
    },
    {
      heading: 'equals and hashCode: the contract collections rely on',
      paragraphs: [
        'The previous lesson showed that `==` compares identity and `equals` compares content. For your own classes, `equals` does whatever you write. If you write nothing, it falls back to identity, and two objects with identical fields are "not equal". Records generate it for you. For a hand-written class you must write it, and you must write `hashCode` to match.',
        'The rule is one sentence: **if two objects are equal, they must have the same hash code.** Hash-based collections (`HashMap`, `HashSet`) depend on it completely, because they use the hash code to decide where to look and only then call `equals`.',
      ],
      walkthrough: {
        title: 'What goes wrong when equals is overridden and hashCode is not',
        steps: [
          '`ProductId` overrides `equals` to compare the `value` field, but leaves `hashCode` as the default, which is based on the object\'s identity.',
          'You run `stock.put(new ProductId("A-1"), 5)`. The map calls `hashCode()` on the key, gets (say) 1 173 230, and stores the entry in the bucket for that number.',
          'Later a request arrives for product A-1. You build a new key, `new ProductId("A-1")`, and call `stock.get(key)`.',
          'The map calls `hashCode()` on the new object. It is a different object, so the default hash is different: 856 419. The map looks in that bucket.',
          'That bucket is empty. The map returns `null` without ever calling `equals`. The entry is in the map, and can never be found by an equal key.',
          'Fix: override `hashCode` using the same fields as `equals`, for example `Objects.hash(value)`. Both keys now hash to the same bucket, `equals` is called, and the entry is found.',
        ],
      },
      code: [
        {
          lang: 'java',
          file: 'ProductId.java',
          code: `public final class ProductId {
    private final String value;

    public ProductId(String value) { this.value = Objects.requireNonNull(value); }

    @Override
    public boolean equals(Object other) {
        if (this == other) return true;
        if (!(other instanceof ProductId that)) return false;    // also handles null
        return value.equals(that.value);
    }

    @Override
    public int hashCode() {
        return Objects.hash(value);          // same fields as equals, always
    }
}
// Or simply:  public record ProductId(String value) {}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Keys should be immutable',
        body: 'If a field used in `hashCode` changes while the object is a key in a `HashMap`, the entry is stranded in its old bucket and lookups fail. Make key and value types immutable. A record with final components gives you this for free.',
      },
    },
    {
      heading: 'Choosing the right shape',
      paragraphs: [
        'With these four tools the choice is usually quick. Is it **just data** passing between layers, or a small value like an id or an amount? Use a record, and validate in its compact constructor. Does it **own state with rules**? Use a class with private fields and methods that enforce the rules. Is it a **capability that can be provided in more than one way**, or something you will want to fake in tests? Define an interface and pass an implementation in. Is it **one of a fixed set of named options** with no data of its own, such as an order status? Use an `enum`, which also gives you exhaustive `switch`. Is it one of a fixed set of variants that each **carry different data**? Use a sealed interface with records.',
        'One habit ties them together: make things immutable unless there is a reason not to. Immutable objects can be shared between threads without locks, used as map keys, cached, and passed anywhere without defensive worry. On a server, where one object may be seen by many requests at once, that removes whole categories of bugs before you have to think about them.',
      ],
    },
  ],
  takeaways: [
    'Records carry data; classes with private fields enforce invariants in one place.',
    'Depend on interfaces at boundaries so implementations can be swapped and faked.',
    'Build behaviour by composition; inherit rarely and only from classes you control.',
    'Equal objects must have equal hash codes, or hash maps and sets silently lose them.',
    'Prefer immutable types, and copy collections passed into a record.',
  ],
  exercises: [
    {
      title: 'Which shape, and why?',
      prompt:
        'For each item, choose **record**, **class with private state**, **interface**, **enum** or **sealed interface with records**, and give a one-sentence reason.\n\n(a) The JSON body of `POST /tasks`: a title and a due date. (b) An inventory item whose quantity must never drop below zero. (c) "Something that can store uploaded files", with a local-disk version for development and a cloud version for production. (d) An order status: NEW, PAID, SHIPPED, CANCELLED. (e) A notification that is either an email (address, subject), an SMS (phone number) or a push message (device token).',
      hints: [
        'Ask: does it have rules about its own state, or is it only values?',
        'Ask: is there more than one way to provide it?',
        'Ask: is the set of options fixed, and do the options carry different data?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) record          Pure data crossing a boundary; immutable, validated in the constructor.
(b) class           It owns a rule (quantity >= 0), so the field is private and
                    changes go through methods that enforce it.
(c) interface       One capability, several implementations, and a fake for tests.
(d) enum            A fixed set of named constants with no per-value data;
                    switch can be checked for completeness.
(e) sealed interface + records
                    A fixed set of variants that each carry different fields.`,
        },
      ],
      explanation:
        'The deciding questions are always the same three: does it guard rules, can it be provided in more than one way, and is the set of variants closed?',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A small order model that behaves correctly in hash collections, cannot be corrupted from outside, and prices payments and discounts through interfaces.',
    minutes: 35,
    steps: [
      'Run `./lab oop-interfaces`. Start with `Sku`: give it `equals` and `hashCode` so that an equal key finds its entry in a `HashMap`. Watch the walkthrough above happen in the failing test first.',
      'Make `Order` safe: its item list must not be changeable by the caller after construction, and an order with no items or a null customer is rejected.',
      'Implement `feeCents` on the three `Payment` records. The formulas are in each record\'s comment.',
      'Implement the two `Discount` implementations, then `Discount.then(...)`, which composes two discounts into one.',
      'Finish `Pricing.total`, which depends only on the `Discount` and `Payment` interfaces.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      '`Sku` overrides `equals` to compare `code`, but does not override `hashCode`. What does this print?',
      ['5', '0', 'null', 'An exception is thrown'],
      2,
      'The second `Sku` is equal to the first but has a different identity-based hash code, so the map looks in a different bucket and returns null without calling `equals`.',
      `Map<Sku, Integer> stock = new HashMap<>();
stock.put(new Sku("A-1"), 5);
System.out.println(stock.get(new Sku("A-1")));`,
    ),
    q(
      'Spot the bug',
      'An `Order` is supposed to be immutable. After this code runs, the order contains "free laptop". What should the record do?',
      [
        'Declare the component as `final`',
        'Copy the list in its constructor',
        'Use an array instead of a list',
        'Mark the record itself `sealed`',
      ],
      1,
      'The record stores the caller\'s list, so the caller can still change it. `items = List.copyOf(items)` in the compact constructor stores an unmodifiable copy.',
      `record Order(String id, List<String> items) {}

List<String> items = new ArrayList<>(List.of("keyboard"));
Order order = new Order("o-1", items);
items.add("free laptop");`,
    ),
    q(
      'Which is better',
      '`ReportService` needs the current time, and tests must control it. What should it depend on?',
      [
        'A `Clock` passed to its constructor',
        'A call to `Instant.now()` inline',
        'A static field set by each test',
        'A subclass that overrides the time',
      ],
      0,
      'Injecting a `Clock` is a seam: production passes the system clock, tests pass a fixed one. Calling `Instant.now()` directly leaves nothing to swap.',
    ),
    q(
      undefined,
      'Why is composition usually preferred to inheritance for reusing behaviour?',
      [
        'Inheritance is slower at run time',
        'Interfaces cannot contain any method bodies',
        'Subclasses depend on parent internals',
        'Composition needs fewer objects',
      ],
      2,
      'A subclass is coupled to how its parent is implemented, so parent changes break it invisibly, and it can extend only one class. Holding a collaborator and delegating keeps each piece independent.',
    ),
    q(
      undefined,
      'A notification is exactly one of: email, SMS or push, each with different fields. Which type models this best?',
      [
        'An enum with three constants',
        'A class with nullable fields',
        'An abstract class with flags',
        'A sealed interface with records',
      ],
      3,
      'A sealed interface fixes the set of variants, and each record carries only its own data. An enum cannot hold different fields per constant instance, and nullable fields allow invalid combinations.',
    ),
  ],
  recall: [
    {
      prompt: 'State the `equals`/`hashCode` contract and describe what happens in a `HashMap` when it is broken.',
      answer:
        'Equal objects must return the same hash code. A `HashMap` uses the hash code to choose a bucket and only then calls `equals`. If `equals` is overridden but `hashCode` is not, an equal key hashes to a different bucket and the lookup returns null even though the entry exists.',
    },
    {
      prompt: 'What is a seam, and why does depending on an interface create one?',
      answer:
        'A seam is a place where one implementation can be swapped for another without editing the code that uses it. If a class depends on an interface and is handed an implementation, production can supply the real one and a test can supply a fake. If it creates the concrete class itself, there is nothing to swap.',
    },
    {
      prompt: 'When do you use a record, a class with private state, an enum, and a sealed interface?',
      answer:
        'Record: immutable data and small values. Class with private fields: state that has rules (invariants) to enforce. Enum: a fixed set of named constants without per-value data. Sealed interface with records: a fixed set of variants that carry different data.',
    },
  ],
};
