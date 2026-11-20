import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const dddPatterns: LessonSource = {
  id: 'mk-ddd-patterns',
  title: 'Domain-driven design in Go: bounded contexts, aggregates, ports and adapters, and the patterns that earn their place',
  level: 'Intermediate',
  summary:
    'Put business rules where they cannot be bypassed. Draw bounded contexts, model a Shipment as an aggregate with a state machine and domain events, hide storage behind a port with two adapters that pass one contract test, and use strategy, factory, decorator and repository only where each solves a real problem.',
  objectives: [
    'Explain ubiquitous language, bounded contexts, entities, value objects and aggregates with marketplace examples',
    'Model an aggregate whose invariants cannot be broken from outside its package',
    'Define a repository port and write two adapters that must pass the same contract test',
    'Recognise strategy, factory, decorator and domain events in Go, and refuse patterns that add only ceremony',
  ],
  sections: [
    {
      heading: 'Language first, then boundaries',
      paragraphs: [
        'Most software problems are misunderstandings that were never written down. **Domain-driven design** starts with the **ubiquitous language**: the words the business uses, used exactly the same way in conversations, documents and code. If sellers say "listing" and the code says `Product`, and finance says "payout" while the code says `Transfer`, every conversation needs a translator and every translation loses something. Write a glossary in Phase 0 and then name types, functions and tables after it.',
        'A word can mean different things in different parts of the business. In the catalog a **product** has a description and photos. In orders it is a line with a price **at the time of purchase**, which must never change when the seller edits the listing. In shipping it is a weight and a box. Forcing one `Product` struct to serve all three produces a type with forty fields that every team is afraid to change. DDD\'s answer is the **bounded context**: a part of the system with its own model and its own meaning for words, with explicit translation at the border. In this course the contexts are identity, catalog, orders, payments, shipping and notifications, and they already map to packages that only talk through small interfaces. That is the **modular monolith**, and the same boundaries are where services were later split out.',
        'Inside a context, three building blocks matter. An **entity** has an identity that persists as its data changes: shipment `s-17` is the same shipment before and after it is packed. A **value object** has no identity and is defined only by its values: an `Address` with the same street, city and postcode is the same address, so it is immutable and validated on construction. An **aggregate** is a cluster of objects treated as one unit for changes, with one **root** that is the only way in. The rule that makes aggregates useful is that **all invariants of the cluster are enforced inside the root**, and a transaction never spans two aggregates.',
      ],
    },
    {
      heading: 'The Shipment aggregate',
      paragraphs: [
        'The package `internal/shipping` is a small context written this way. `Address` is a value object: `NewAddress` trims the fields and refuses an empty street, city or postcode, so an invalid address cannot exist anywhere in the program. `Shipment` is the aggregate root. Its `status` field is unexported, so no code outside the package can set it; the only way to change it is a method that checks the rule: `Pack` only from created, `Ship` only from packed, `Deliver` only from shipped, `Cancel` only before shipping, and `ChangeAddress` only before the parcel leaves. A forbidden move returns `ErrIllegal` and leaves the object unchanged, which a test confirms. This is a **state machine**, and putting it in the aggregate means no handler, job or script can skip a step by writing a column.',
        'Each successful change records a **domain event** in the past tense: `shipment.created`, `shipment.packed`, `shipment.shipped`. The aggregate does not publish anything itself; it collects events and `Events()` hands them over and clears them, so the caller publishes them once, after the save succeeds, typically through the outbox from Phase 5. Events are how one context tells others that something happened without knowing who listens, which keeps the contexts apart.',
        'The way a shipment is priced is a different kind of rule: it changes often and has several alternatives. That is a **strategy**. `Rate` is an interface with one method, `Quote(address, weight)`, and `Flat`, `PerKg` and `FreeInZone` implement it. `PerKg(300, 200, 20000)` charges 300 plus 200 per started kilogram, so 1,001 g costs 700, and refuses over 20 kg. `FreeInZone("4110", inner)` is a **decorator**: it wraps another strategy and waives the price for one delivery zone, otherwise delegating. Strategies stack without the shipment knowing. `New` is a **factory**: the one way to start a shipment, and it refuses a parcel the rate refuses, so an unpriceable shipment cannot be created.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/shipping/domain.go',
          code: `type Shipment struct {
	ID       string
	OrderID  string
	Address  Address
	WeightG  int
	Cost     int64
	Version  int
	status   Status  // unexported: only the methods below can change it
	pending  []Event // facts recorded since the last save
}

func (s *Shipment) move(from []Status, to Status, kind string) error {
	for _, f := range from {
		if s.status == f {
			s.status = to
			s.record(kind)
			return nil
		}
	}
	return fmt.Errorf("%w: %s -> %s", ErrIllegal, s.status, to)
}

func (s *Shipment) Ship() error { return s.move([]Status{Packed}, Shipped, "shipment.shipped") }`,
        },
      ],
      walkthrough: {
        title: 'One change through the architecture',
        steps: [
          'A seller clicks "pack". The HTTP handler (an adapter on the outside) parses the request and calls the application function `PackShipment(id)`. It knows nothing about SQL.',
          'The application function asks the repository port for the shipment. The Postgres adapter reads the row, rebuilds the aggregate with `Rebuild`, and returns it with its version number.',
          'The function calls `shipment.Pack()`. The aggregate checks the status is `created`, sets it to `packed` and records the event `shipment.packed`. If the status had been `shipped`, it would return `ErrIllegal` and the handler would answer 409.',
          'The function calls `Save`. The adapter runs `UPDATE ... WHERE id = $1 AND version = $2`; if another request changed the shipment first, no row matches and `ErrConflict` is returned instead of silently overwriting.',
          'After a successful save the function takes `Events()` and writes them to the outbox in the same transaction, so other contexts hear about it exactly when it is durable.',
        ],
      },
    },
    {
      heading: 'Ports, adapters and the contract test',
      paragraphs: [
        'The domain must not depend on the database. The **repository** is a small interface the domain owns, `Save` and `Get`, and storage is an **adapter** that implements it. This is the idea behind hexagonal and clean architecture: dependencies point **inward**, so the business rules import nothing about SQL, HTTP or Kafka, and each of those is replaceable at the edge. In Go the interface lives next to its user and stays small, because a Go interface is satisfied implicitly and a five-method interface is hard to fake.',
        'An interface is only a promise, so we test the promise. The test file defines one **contract** that any `Repository` must satisfy and runs it against both adapters: the in-memory one used in unit tests and the Postgres one used in production. It checks a round trip with version numbers, that a **stale write is refused** (two readers load version 1, the first saves, the second must get `ErrConflict`), that **an order may have only one live shipment** (a partial unique index in Postgres, a scan in memory) and that a cancelled shipment frees the order for a new one, and that a missing id returns `ErrNotFound`. If the fast in-memory fake behaved differently from the database, every unit test built on it would be quietly lying; the contract test is what keeps the two honest.',
        'Use patterns when they remove a real problem and refuse them when they add only ceremony. **Strategy** earned its place because pricing rules change and multiply. **Factory** earned it because creation has validation. **Decorator** earned it because zone rules stack. **Repository** earned it because the contract test lets us swap storage. But not every table needs an aggregate and a repository: a read-only list of countries is fine as a plain query, and wrapping every function in an interface "for testing" produces code that is harder to read and no safer. Patterns are names for solutions to recurring problems; start with the problem, and keep the simplest code that still protects the invariant.',
      ],
      callout: {
        tone: 'tip',
        title: 'Aggregates are small',
        body: 'Keep aggregates as small as the invariants allow, and refer to other aggregates by id, not by pointer. A giant Order that contains the Customer, the Products and the Shipments forces every change to lock and load everything, which is the opposite of what the boundary is for.',
      },
    },
  ],
  takeaways: [
    'Use the business\'s words in the code (ubiquitous language), and let each bounded context own its own meaning for a word.',
    'An aggregate root enforces every invariant of its cluster; unexported state and methods that check rules make an illegal state unreachable.',
    'Domain events are past-tense facts the aggregate collects and the caller publishes once, after the save, usually through the outbox.',
    'Repository is a small port owned by the domain; one contract test run against the in-memory and Postgres adapters keeps them equivalent, including stale-write and uniqueness rules.',
    'Strategy, factory and decorator solve real problems here; adopt a pattern for the problem it solves, not for ceremony.',
  ],
  recall: [
    {
      prompt: 'What is a bounded context and why does the catalog\'s Product differ from the shipping one?',
      answer: 'A part of the system with its own model and meaning for words; each context needs only the fields relevant to its job, with translation at the border.',
    },
    {
      prompt: 'How does Shipment make an illegal status change impossible?',
      answer: 'The status field is unexported and only methods that check the current state can change it, returning ErrIllegal otherwise.',
    },
    {
      prompt: 'What does the repository contract test protect?',
      answer: 'It forces the in-memory fake and the Postgres adapter to behave identically, including stale writes, uniqueness and not-found.',
    },
    {
      prompt: 'Why does the aggregate collect events instead of publishing them?',
      answer: 'So they are published once, only after the change has been saved, typically in the same transaction as the outbox write.',
    },
  ],
  exercises: [
    {
      title: 'Add a rule and keep both adapters honest',
      prompt:
        'Add the rule that a shipment over 20,000 g needs a `Freight` flag, otherwise `ChangeAddress` to a different city is refused (heavy parcels cannot be rerouted after packing). Implement it in the aggregate with a test, then add one contract test case that proves a rebuilt shipment from each adapter keeps its weight, and run the contract against both adapters.',
      hints: [
        'Add an exported `Freight bool` field and check `WeightG > 20000 && !s.Freight` inside `ChangeAddress` when the status is packed and the city differs.',
        'Return an error wrapping ErrIllegal so callers can map it to a 409.',
        'The contract case saves a heavy shipment and asserts Get returns the same WeightG.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/shipping/domain.go',
          code: `func (s *Shipment) ChangeAddress(a Address) error {
	if s.status != Created && s.status != Packed {
		return fmt.Errorf("%w: cannot change the address of a %s shipment", ErrIllegal, s.status)
	}
	if s.status == Packed && s.WeightG > 20000 && !s.Freight && a.City != s.Address.City {
		return fmt.Errorf("%w: a heavy packed parcel cannot be rerouted to another city", ErrIllegal)
	}
	s.Address = a
	s.record("shipment.address_changed")
	return nil
}`,
        },
      ],
      explanation:
        'The rule lives in the only place that can change the address, so no handler can bypass it. Running the contract against both adapters proves the new field survives storage in each.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A shipping bounded context in your marketplace with an Address value object, a Shipment aggregate whose status only moves through checked methods and records domain events, pricing strategies with a zone decorator, a repository port, and in-memory and Postgres adapters that both pass one shared contract test.',
    minutes: 120,
    steps: [
      'Write a glossary of ten terms for your marketplace and note any word that means different things in two contexts.',
      'Write `Address`, `Shipment`, its state machine and events; test every legal and illegal transition and that a refused change leaves the object unchanged.',
      'Write the `Rate` strategies and the zone decorator with table tests; write the factory so it refuses what the rate refuses.',
      'Write the `Repository` port, the in-memory adapter, the Postgres adapter (with a version column and a partial unique index) and one contract test run against both.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why is the status field of the Shipment aggregate unexported?',
      [
        'Only methods that check the rules can change it, so illegal states are unreachable',
        'Exported fields cannot be stored by a database adapter in a relational table',
        'Unexported fields are faster to read because they skip the access checks',
        'Go does not allow a struct to have an exported field called Status at all',
      ],
      0,
      'Hiding the field forces every change through methods that enforce the state machine.',
    ),
    q(
      undefined,
      'What is the difference between an entity and a value object?',
      [
        'An entity keeps its identity as its data changes; a value object is defined only by its values',
        'An entity is always stored in a database table; a value object only ever lives in memory',
        'An entity can have methods on it; a value object is not allowed to have any methods at all',
        'An entity is created once and never changed; a value object is replaced whenever it is read',
      ],
      0,
      'Shipment s-17 is still s-17 after it is packed, while two equal addresses are interchangeable.',
    ),
    q(
      undefined,
      'Why run the same contract test against the in-memory and the Postgres repository?',
      [
        'So that the fake used in unit tests cannot behave differently from the real database',
        'Because Go requires two implementations of every interface before it will compile it',
        'Because the Postgres adapter needs to be tested with a fake before it is used for real',
        'Because contract tests are faster to run than the unit tests that the package contains',
      ],
      0,
      'If the fake drifted from the database, every test built on it would pass for the wrong reasons.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this handler for an aggregate that has a state machine?',
      [
        'It writes the status directly, bypassing the checks that the aggregate enforces',
        'It loads the shipment from the repository before it makes any change to the data',
        'It returns an error to the caller when the save does not succeed for some reason',
        'It uses a pointer receiver on the method that is used to change the shipment',
      ],
      0,
      'Setting the field from outside skips the state machine, so a shipment can jump from created to delivered.',
      `func MarkDelivered(ctx context.Context, repo Repository, id string) error {
	s, err := repo.Get(ctx, id)
	if err != nil {
		return err
	}
	s.Status = Delivered // skips Pack and Ship
	return repo.Save(ctx, s)
}`,
    ),
    q(
      undefined,
      'A decorator wraps a pricing strategy to waive the price in one zone. What does the shipment need to know about it?',
      [
        'Nothing, because the shipment only calls Quote on the Rate interface',
        'Which zone is waived, so that it can skip the call to the rate in that zone',
        'Whether the strategy it was given is a decorator or one of the plain strategies',
        'The order in which several decorators were wrapped around the base strategy',
      ],
      0,
      'Both the base strategy and the decorator satisfy Rate, so the caller cannot and need not tell them apart.',
    ),
    q(
      undefined,
      'When is a repository and aggregate NOT worth building?',
      [
        'For a read-only list such as countries, where a plain query is simpler and just as safe',
        'For any table that has more than one column, because the aggregate gets too large',
        'For any data that is shared between two contexts, since an aggregate cannot be shared',
        'For any code that is going to be covered by unit tests, as the fake would hide bugs',
      ],
      0,
      'Patterns exist to protect invariants and to swap dependencies. Where neither is needed, they add ceremony only.',
    ),
  ],
};
