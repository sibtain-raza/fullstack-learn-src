import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const dddCqrs: LessonSource = {
  id: 'ddd-cqrs',
  title: 'Domain-driven design, CQRS and event sourcing',
  level: 'Advanced',
  summary:
    'How large codebases keep business rules coherent: ubiquitous language and bounded contexts, entities, value objects and aggregates with their consistency boundary, then CQRS (separate read and write models) and event sourcing (store the events, derive the state), with the costs that make both optional rather than default.',
  objectives: [
    'Split a domain into bounded contexts and explain why one model for everything fails',
    'Design an aggregate with a clear consistency boundary and enforce its invariants in code',
    'Distinguish entities, value objects, domain events and repositories',
    'Explain CQRS and event sourcing, what they buy, and when they are not worth their cost',
  ],
  sections: [
    {
      heading: 'Why domain-driven design exists',
      paragraphs: [
        'Most large systems do not fail because of the database or the framework. They fail because the code stops matching the business, and nobody can say where a rule lives. **Domain-driven design** (DDD) is a set of practices for keeping them aligned, by making the **domain model**, the code that represents the business rules, the centre of the application, with technology (web, database, messaging) arranged around it. The layering lesson showed the structure; DDD adds a way to decide *what the pieces are*.',
        'The first practice is a **ubiquitous language**: engineers and domain experts use the **same words**, and the code uses them too. If the business says "a booking is *confirmed*, then *checked in*, then *completed*", the class is `Booking` with methods `confirm()` and `checkIn()`, not `Reservation` with `setStatus(2)`. When code and conversation use different words, requirements get lost in translation, and bugs hide in the gap. If the experts do not recognise your class names, the model is wrong.',
        'DDD pays off when the **business logic is complex**: pricing rules, insurance claims, logistics, banking. It is poor value for a CRUD admin screen, where a table, a controller and a form are the honest design. Treat DDD as a toolbox, and spend it where the rules are hard.',
      ],
    },
    {
      heading: 'Bounded contexts: one word, several models',
      paragraphs: [
        'In a real company the word "customer" means different things. To **sales**, a customer has leads, a pipeline and a discount tier. To **billing**, a customer has a legal name, a tax id and payment terms. To **shipping**, a customer is a delivery address and a phone number. One shared `Customer` class with every field serves none of them: it is huge, every team edits it, and a change for billing breaks shipping. DDD\'s answer is the **bounded context**: a boundary inside which one model and one meaning of each word hold. Each context has its own `Customer`, with only the fields and rules it needs, and the contexts are **allowed to disagree**.',
        'Contexts need to talk to each other, and the relationship matters. The common shapes are: **customer/supplier** (one context depends on another and negotiates its needs); **shared kernel** (two teams share a small piece of model, at the cost of tight coordination); **conformist** (accept the upstream model as it is); and the **anti-corruption layer** (ACL), a translation layer that stops a messy or foreign model, such as a legacy system or a vendor API, from leaking its concepts into yours. The ACL is the Adapter pattern at the architectural scale, and it is the most useful of these in practice.',
        'Bounded contexts are the natural **seams for microservices**: a service per context follows a boundary the business already has, so it communicates with fewer, coarser calls. Splitting services by technical layer, or by entity table, is the opposite mistake. They are just as valuable inside a **modular monolith**, where each context is a package with a public interface and hidden internals, and that is usually the right first step before any network is involved.',
      ],
    },
    {
      heading: 'Entities, value objects and aggregates',
      paragraphs: [
        'Inside a context, the model is built from a few kinds of object. An **entity** has an **identity** that persists as its data changes: an `Order` is the same order whether or not its status changes, and two orders with identical contents are still different orders. A **value object** has no identity and is defined only by its values: `Money(10, "USD")`, `Address`, `DateRange`. Value objects are **immutable**, compared by value, and carry their own rules (`Money` refuses to add USD to EUR). Java **records** are a natural fit. Replacing primitives such as `String email` or `long cents` with small value types is called avoiding **primitive obsession**, and it moves validation into the type so an invalid `Email` cannot exist.',
        'An **aggregate** is a cluster of entities and value objects treated as **one unit for consistency**, with a single entry point called the **aggregate root**. An `Order` (root) owns its `OrderLine`s: outside code never modifies a line directly, it calls `order.addLine(...)`, and the root enforces the **invariants**, the rules that must always be true ("an order has at least one line", "the total equals the sum of its lines", "a shipped order cannot be changed"). Because the root guards the rules, the aggregate is **saved and loaded as a whole**, and a transaction should change **one aggregate at a time**.',
        'That last rule is the key design guidance and the source of most mistakes. Make aggregates **small**: if `Customer` holds all its `Order`s in a collection, loading a customer loads thousands of rows, and every order change contends on the same row. Instead, keep references **by id** between aggregates (`Order` holds a `customerId`, not a `Customer` object), and accept that a rule spanning two aggregates is **eventually consistent**, handled by a domain event and a saga rather than one big transaction. Design the aggregate around the invariants that need immediate consistency, and nothing more.',
        'Two supporting concepts complete the picture. A **repository** gives the domain the illusion of an in-memory collection of aggregate roots (`orders.findById(id)`, `orders.save(order)`), with the persistence technology hidden behind an interface in the domain layer (Spring Data repositories play this role). A **domain event** is a fact the business cares about, named in the past tense (`OrderPlaced`, `PaymentCaptured`), raised by the aggregate and published after the transaction commits. Events are how contexts and aggregates stay decoupled, and they lead straight into the next topic.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Order.java',
          code: `// Value object: immutable, validated at birth, compared by value
public record Money(long cents, String currency) {
  public Money {
    if (cents < 0) throw new IllegalArgumentException("Negative money");
    Objects.requireNonNull(currency);
  }
  public Money plus(Money other) {
    if (!currency.equals(other.currency)) throw new IllegalArgumentException("Currency mismatch");
    return new Money(cents + other.cents, currency);
  }
  public Money times(int n) { return new Money(cents * n, currency); }
}

// Aggregate root: the only door into the Order cluster. It guards the invariants.
public class Order {
  public enum Status { DRAFT, PLACED, SHIPPED }

  private final OrderId id;
  private final CustomerId customerId;                 // reference by id, not by object
  private final List<OrderLine> lines = new ArrayList<>();
  private Status status = Status.DRAFT;
  private final List<Object> events = new ArrayList<>();   // domain events, published after commit

  public Order(OrderId id, CustomerId customerId) { this.id = id; this.customerId = customerId; }

  public void addLine(ProductId product, int quantity, Money unitPrice) {
    requireStatus(Status.DRAFT);
    if (quantity <= 0) throw new IllegalArgumentException("Quantity must be positive");
    lines.add(new OrderLine(product, quantity, unitPrice));
  }

  public void place() {
    requireStatus(Status.DRAFT);
    if (lines.isEmpty()) throw new IllegalStateException("An order needs at least one line");   // invariant
    status = Status.PLACED;
    events.add(new OrderPlaced(id, customerId, total()));                                       // a fact, past tense
  }

  public Money total() {
    return lines.stream().map(OrderLine::subtotal).reduce(new Money(0, "USD"), Money::plus);
  }

  public List<Object> pullEvents() { var out = List.copyOf(events); events.clear(); return out; }

  private void requireStatus(Status expected) {
    if (status != expected) throw new IllegalStateException("Order is " + status + ", expected " + expected);
  }
}

record OrderLine(ProductId product, int quantity, Money unitPrice) {
  Money subtotal() { return unitPrice.times(quantity); }
}
record OrderPlaced(OrderId orderId, CustomerId customerId, Money total) {}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'The aggregate test',
        body: 'Ask: "what rule must be true at the end of every transaction?" The objects involved in that rule form the aggregate. If two objects can be briefly inconsistent without harm, they belong in different aggregates joined by an event.',
      },
    },
    {
      heading: 'CQRS: separate the reading model from the writing model',
      paragraphs: [
        'The model that is best for **changing** data is rarely the best for **showing** it. The write side needs rich objects that enforce rules (the `Order` aggregate). The read side needs flat, joined, denormalised rows shaped for a screen: "orders with customer name, item count and status label, filtered and paged". Forcing one model to do both gives you either an aggregate loaded with dozens of lazy joins for a list page, or a thin model that has lost its invariants. **Command Query Responsibility Segregation** (CQRS) splits them. **Commands** (`PlaceOrder`) go through the domain model and change state; **queries** (`ListOrders`) bypass the domain model and read straight from a table or a view built for that query, returning DTOs.',
        'CQRS comes in two strengths. The **light** form is a single database with separate code paths: command handlers use aggregates and repositories, query handlers use plain SQL or JPA projections (the "do not load entities" fix from the N+1 lesson). That alone is cheap and often worth it. The **full** form gives the read side its **own datastore**, updated asynchronously from the write side\'s events: a Postgres write model, an Elasticsearch or Redis read model. Reads then scale independently and can be shaped for each screen, at the price of **eventual consistency**: a user who has just placed an order might not see it in the list for a moment. Designs must handle that deliberately, for instance by returning the new resource in the command response and by updating the client state optimistically.',
        'The costs are real: more moving parts, a projection to build and repair, and eventual consistency to explain to users and testers. Use full CQRS when read and write loads or shapes differ strongly, or when you already publish events. For most services, the light version, or none, is the honest choice.',
      ],
    },
    {
      heading: 'Event sourcing: store what happened, derive what is',
      paragraphs: [
        'A normal database stores the **current state**: the `orders` row says the order is `SHIPPED`, and how it got there is lost unless you build an audit table. **Event sourcing** stores the **sequence of events** as the source of truth instead: `OrderCreated`, `LineAdded`, `OrderPlaced`, `OrderShipped`, in an **append-only log** per aggregate. The current state is not stored; it is **derived** by replaying the events in order (**folding** them into an object). The log is never updated or deleted, only appended, which is exactly the model of Kafka, and of a bank ledger, where the balance is the sum of the transactions.',
        'What you gain: a **complete audit trail** for free, the ability to answer questions you did not plan for ("what did the order look like last Tuesday?") by replaying to a point in time, **debugging** by replaying a production sequence locally, and **new read models** built at any time by replaying history into a new projection. It combines naturally with CQRS: the events are what updates the read models.',
        'What it costs is considerable, which is why it should be chosen rarely. **Events are forever**, so their schema must evolve compatibly, with upcasters that translate old versions on read, and a mistake in a published event cannot be edited, only corrected by a new event. **Replaying a long history is slow**, so aggregates need periodic **snapshots**. **Queries need projections**, since you cannot run SQL over an event log. And **deletion is hard**, which conflicts with privacy laws such as the GDPR right to erasure, so personal data is often kept out of events or encrypted per user with a key you can destroy. Frameworks such as Axon help, but the team must understand the model.',
        'The decision rule: use event sourcing when the **history itself is a business requirement** (ledgers, audit-heavy workflows, anything regulated, collaborative editing) and you have the team to run it. Do **not** use it just because events are fashionable. A common middle path, shown in the outbox lesson, is to keep a normal state table and **publish events alongside it**, which gives integration and some audit value without making the log the source of truth.',
      ],
      walkthrough: {
        title: 'One order, from commands to events to state',
        steps: [
          'A user submits `PlaceOrder(customerId, lines)`. The **command handler** loads the `Order` aggregate by id from the repository (in an event-sourced system: reads its events and folds them into an `Order`).',
          'The handler calls the domain methods: `order.addLine(...)` for each line, then `order.place()`. The aggregate checks its **invariants** (at least one line, status is DRAFT) and rejects anything illegal with an exception.',
          'If the rules pass, the aggregate records a fact: `OrderPlaced(orderId, customerId, total)`. In a state-based system the handler saves the `orders` row and writes the event to an outbox table in the **same transaction**. In an event-sourced system, appending the event to the log **is** the save.',
          'After commit, the event is published. A projection consumer (the **read side**) receives `OrderPlaced` and inserts a flat row into `order_summary`, with the customer name looked up from another context\'s data, shaped exactly for the "My orders" screen.',
          'A different context reacts too: the **shipping** context consumes `OrderPlaced` through an anti-corruption layer that translates it into its own `ShipmentRequested`. Neither context imports the other\'s classes.',
          'When the user opens "My orders", the **query handler** reads `order_summary` directly with one simple SELECT, never touching the aggregate. If the projection is a moment behind, the screen shows the order a second later, which the UI is designed to tolerate.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Eric Evans\'s *Domain-Driven Design* is the original, and Vaughn Vernon\'s *Implementing Domain-Driven Design* and the shorter *Domain-Driven Design Distilled* are easier to apply in code. For aggregates, read Vernon\'s [Effective Aggregate Design](https://www.dddcommunity.org/library/vernon_2011/). Martin Fowler\'s articles on [CQRS](https://martinfowler.com/bliki/CQRS.html) and [Event Sourcing](https://martinfowler.com/eaaDev/EventSourcing.html) give the trade-offs honestly, and Microsoft\'s [CQRS pattern guide](https://learn.microsoft.com/en-us/azure/architecture/patterns/cqrs) is a practical reference. Greg Young\'s talks are the source for the event-sourcing approach.',
      ],
    },
  ],
  takeaways: [
    'DDD earns its cost where business rules are complex; for plain CRUD a table and a controller are the honest design.',
    'A ubiquitous language puts the business\'s words into the code; bounded contexts let each model own its own meaning of a word.',
    'Aggregates are consistency boundaries with a root that enforces invariants; keep them small and refer to others by id.',
    'Value objects are immutable and validated at birth, which removes primitive obsession and moves rules into types.',
    'CQRS separates a write model that enforces rules from a read model shaped for screens; the full form brings eventual consistency.',
    'Event sourcing stores events as the truth and derives state, worth it when history is a requirement and costly otherwise.',
  ],
  recall: [
    {
      prompt: 'What is a bounded context, and why does it help?',
      answer: 'A boundary inside which one model and one meaning of each term hold. It lets sales, billing and shipping each have their own Customer instead of one giant shared class that every team edits.',
    },
    {
      prompt: 'How is an entity different from a value object?',
      answer: 'An entity has an identity that persists as its data changes (an Order). A value object has no identity, is immutable and is compared by its values (Money, Address).',
    },
    {
      prompt: 'What is an aggregate, and what is the rule about transactions?',
      answer: 'A cluster of objects treated as one consistency unit, with a root that enforces its invariants. Change one aggregate per transaction, keep aggregates small, reference others by id, and use events for rules that span aggregates.',
    },
    {
      prompt: 'Name the main gain and the main cost of full CQRS.',
      answer: 'Gain: the read side scales and is shaped independently for each screen. Cost: more infrastructure and eventual consistency, since the read model updates asynchronously from the write side.',
    },
    {
      prompt: 'Give two costs of event sourcing.',
      answer: 'Events are permanent and their schema must evolve with upcasters; replay is slow without snapshots; you need projections to query; and deleting personal data is hard.',
    },
  ],
  exercises: [
    {
      title: 'Model a hotel booking',
      prompt:
        'A hotel system has these rules: a booking has a guest, a room type and a date range; the range must be at least one night and in the future; a booking can be confirmed only if a room of that type is free for the whole range; once checked in it cannot be cancelled. (1) Name two bounded contexts and what "guest" means in each. (2) Identify the aggregate root and which rule is an invariant of one aggregate and which spans aggregates. (3) Write `DateRange` as a value object and `Booking` with `confirm()` and `checkIn()`. (4) Describe, in two sentences, the read model you would build for a "today\'s arrivals" screen.',
      hints: [
        'Guest means a profile with preferences to the marketing context, but a name, an id document and a stay to the front desk.',
        'Room availability across all bookings cannot be guaranteed by one Booking aggregate: that rule spans aggregates.',
        'DateRange should validate in its compact constructor so that an invalid range cannot exist.',
        'A read model for arrivals is one flat row per booking arriving today, updated from BookingConfirmed events.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Booking.java',
          code: `public record DateRange(LocalDate from, LocalDate to) {
  public DateRange {
    if (!to.isAfter(from)) throw new IllegalArgumentException("At least one night");
    if (from.isBefore(LocalDate.now())) throw new IllegalArgumentException("Must be in the future");
  }
  public boolean overlaps(DateRange o) { return from.isBefore(o.to) && o.from.isBefore(to); }
}

public class Booking {
  enum Status { REQUESTED, CONFIRMED, CHECKED_IN, CANCELLED }
  private final BookingId id; private final GuestId guestId;       // by id: Guest is another aggregate
  private final RoomType roomType; private final DateRange stay;
  private Status status = Status.REQUESTED;
  private final List<Object> events = new ArrayList<>();

  Booking(BookingId id, GuestId guestId, RoomType roomType, DateRange stay) { this.id = id; this.guestId = guestId; this.roomType = roomType; this.stay = stay; }

  /** The caller (an application service) has already checked availability through the Inventory context. */
  public void confirm() {
    if (status != Status.REQUESTED) throw new IllegalStateException("Cannot confirm a " + status + " booking");
    status = Status.CONFIRMED;
    events.add(new BookingConfirmed(id, guestId, roomType, stay));
  }

  public void checkIn() {
    if (status != Status.CONFIRMED) throw new IllegalStateException("Only a confirmed booking can check in");
    status = Status.CHECKED_IN;
  }

  public void cancel() {
    if (status == Status.CHECKED_IN) throw new IllegalStateException("Cannot cancel after check-in");   // invariant of this aggregate
    status = Status.CANCELLED;
  }
}`,
        },
      ],
      explanation:
        'Guest differs by context (a marketing profile versus a front-desk identity). The rule that a checked-in booking cannot be cancelled is an invariant of one aggregate, whereas "a room is free for the whole range" spans every booking of that room type, so it belongs to an Inventory context and is checked before confirmation, with a reservation to prevent races. The arrivals screen is a read model of flat rows built from BookingConfirmed events and read with one query.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A small order or booking aggregate with value objects and domain events, a command handler, and a separate read-model projection built from the events, with tests for the invariants.',
    minutes: 60,
    steps: [
      'Implement `Money`, `DateRange` (or similar) as records that validate in their compact constructors, and test that invalid values cannot be constructed.',
      'Implement the aggregate root with its invariants, and unit tests that show each illegal transition throws, with no database or Spring involved.',
      'Add an in-memory repository and a command handler that loads the aggregate, calls the method, saves, and publishes the events it recorded.',
      'Add a projection that listens for the events and maintains a flat read model, plus a query function that reads only that model. Write a test that places an order and then queries the summary.',
      'Write two sentences on where you would NOT use this structure in your own project, and why a plain CRUD design is better there.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'The `Customer` entity holds `List<Order> orders` and every order change saves the customer. What is the main design problem?',
      [
        'The aggregate is too large, causing contention and heavy loading',
        'The orders list should be a Set so that duplicates are removed',
        'Customer should be a value object so that it can be compared',
        'The entity needs a repository for each of the orders it holds',
      ],
      0,
      'Aggregates should be small consistency boundaries that reference each other by id. A Customer holding every Order loads thousands of rows and makes unrelated order changes contend on the same aggregate.',
      `class Customer {\n  private final CustomerId id;\n  private final List<Order> orders = new ArrayList<>();\n  void addOrder(Order o) { orders.add(o); }\n}`,
    ),
    q(
      undefined,
      'Sales and billing both need a "customer". What does DDD recommend?',
      [
        'Separate bounded contexts, each with its own Customer model',
        'One shared Customer class with every field either team needs',
        'A Customer table shared directly by both contexts\' code',
        'Merge the two teams so that only one model is ever required',
      ],
      0,
      'Each bounded context owns the model and the meaning it needs. A single shared class grows until every team edits it, and a change for one context breaks the other.',
    ),
    q(
      'Which is better',
      'Which type is the best fit for a price that must never be negative and must not mix currencies?',
      [
        'An immutable Money value object that validates on construction',
        'A long for cents and a String for the currency in the entity',
        'A double for the amount, with checks in the controller layer',
        'A mutable Money entity with setters and an identity column',
      ],
      0,
      'A value object carries its own rules, is immutable and is compared by value. Primitives push validation to every caller, and an entity identity makes no sense for an amount.',
    ),
    q(
      undefined,
      'Which statement about CQRS is correct?',
      [
        'Queries can read a model shaped for the screen without loading aggregates',
        'It requires two databases and a message broker in every implementation',
        'Commands and queries must always use the same domain objects',
        'It guarantees immediate consistency between reads and writes in all forms',
      ],
      0,
      'CQRS separates the write model, which enforces rules, from a read model shaped for queries. The light form uses one database, and only the full form with separate stores brings eventual consistency.',
    ),
    q(
      'Predict the output',
      'The account is built by replaying these events in order. What is the balance after replay?',
      [
        '70: the sum of the deposits minus the withdrawal',
        '100: the balance recorded by the last deposit event',
        '130: all amounts are added regardless of the event type',
        '20: only the last two events are applied during replay',
      ],
      0,
      'Event sourcing derives state by folding the events in order: 100 + 20 - 50 = 70. The events are the truth and the balance is computed.',
      `// Events, oldest first:\n//   Deposited(100), Deposited(20), Withdrawn(50)\nlong balance = 0;\nfor (var e : events) {\n  balance += switch (e) {\n    case Deposited d -> d.amount();\n    case Withdrawn w -> -w.amount();\n  };\n}`,
    ),
    q(
      undefined,
      'A team wants event sourcing for a plain admin screen that edits product descriptions. What is the best advice?',
      [
        'Use a normal table: history is not a requirement and the cost is high',
        'Use event sourcing: it is always the most scalable way to store data',
        'Use event sourcing with snapshots after every single event written',
        'Use event sourcing but keep the events editable to fix any mistakes',
      ],
      0,
      'Event sourcing is worth its cost when history itself is a business requirement. For simple CRUD it adds upcasting, projections and replay with no benefit, and events must never be edited.',
    ),
  ],
};
