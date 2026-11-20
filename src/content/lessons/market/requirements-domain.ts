import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const requirementsDomain: LessonSource = {
  id: 'mk-requirements-domain',
  title: 'Requirements and the domain model: what the marketplace has to do',
  level: 'Beginner',
  summary:
    'Turn "build a marketplace" into a short list of testable requirements, name the nouns and the rules that bind them, and choose the boundaries (modules) that the rest of the course will build inside.',
  objectives: [
    'Write functional and non-functional requirements that a test or a number can settle',
    'Find the entities, the invariants and the state machines in a vague idea',
    'Draw module boundaries around business capabilities rather than technical layers',
    'Decide what is out of scope so that the project stays finishable',
  ],
  sections: [
    {
      heading: 'Start from what a user does, not from a database',
      paragraphs: [
        'A marketplace sounds like one thing, but it is three small products stacked together. **Sellers** list products and fulfil orders. **Buyers** search, fill a cart and pay. **Operators** (you, as admin) keep the whole thing honest by handling refunds and bad actors. If you start by drawing tables you will draw the tables for the product you imagined, not the one you need.',
        'So start with sentences that begin "a buyer can" or "a seller can". Each sentence is a **functional requirement**: "a seller can list a product with a price and a stock count", "a buyer can pay for an order and see its status change", "an admin can refund a paid order". Write twelve to fifteen of them. If a sentence cannot be turned into a test that passes or fails, it is not a requirement yet, it is a wish.',
        'Then add the sentences about how well it must do these things, the **non-functional requirements**, and put a number on every one. "It should be fast" cannot be tested. "Product search returns in under 300 ms at the 95th percentile with 10,000 products" can. Do the same for availability ("checkout works while one instance is down"), durability ("a paid order is never lost") and security ("a buyer cannot read another buyer\'s orders"). These numbers decide most of the later phases: caching, replicas and rate limits all exist to meet one of them.',
        'One habit pays off for the whole course: keep the requirements in a file in the repository, next to the code, and refer to them by number in commit messages and tests. When a later lesson asks you to add a cache or a queue, you can point at the requirement that justifies it. If you cannot point at one, you probably do not need the cache yet, and that is a useful discovery to make before writing code rather than after.',
      ],
    },
    {
      heading: 'Find the nouns, then the rules that bind them',
      paragraphs: [
        'Read your requirement sentences and underline the nouns. You will get roughly: user, seller, product, price, stock, cart, order, payment, refund, notification. These are your **entities**. For each one ask two questions. What is its identity (how do we tell two apart, usually an id)? And what is the rule that must always be true about it? That rule is an **invariant**.',
        'Invariants are where the interesting engineering hides. "Stock is never negative." "An order total equals the sum of its lines." "A payment belongs to exactly one order." "Money is stored as whole cents, never as a floating point number." Write them down now, because each one will later become a database constraint, a transaction boundary or a test. An invariant you did not write down is a bug you have not met yet.',
        'Some entities also have a **lifecycle**, a small state machine. An order moves from `pending` to `paid` to `shipped`, or from `pending` to `cancelled`, and some moves are illegal (you cannot ship a cancelled order). Draw the states and the allowed arrows on paper. The walkthrough below does this for an order, and the same drawing becomes the saga in the payments phase.',
      ],
      walkthrough: {
        title: 'Deriving the order lifecycle from the requirements',
        steps: [
          'Take the requirement "a buyer can pay for an order and see its status change". The word **status** tells you the order has states.',
          'List the states the buyer would see in order: the order exists but is unpaid (`pending`), payment succeeded (`paid`), the seller sent it (`shipped`).',
          'Ask what can go wrong before each step. Payment can fail or time out, so `pending` can end in `cancelled`. A paid order can be refunded, so `paid` can end in `refunded`.',
          'Mark the illegal arrows explicitly: no `shipped` straight from `pending`, nothing leaves `cancelled`, and `refunded` is final.',
          'Turn each arrow into a function that checks the current state first. That check is the invariant, and it lives in one place instead of being scattered across handlers.',
        ],
      },
      code: [
        {
          lang: 'go',
          file: 'order_status.go',
          code: `package order

import "fmt"

type Status string

const (
	Pending   Status = "pending"
	Paid      Status = "paid"
	Shipped   Status = "shipped"
	Cancelled Status = "cancelled"
	Refunded  Status = "refunded"
)

// allowed lists every legal move. Anything not in the map is a bug, not a feature.
var allowed = map[Status][]Status{
	Pending: {Paid, Cancelled},
	Paid:    {Shipped, Refunded},
	Shipped: {Refunded},
}

// Move returns the new status, or an error if the move is not allowed.
func Move(from, to Status) (Status, error) {
	for _, next := range allowed[from] {
		if next == to {
			return to, nil
		}
	}
	return from, fmt.Errorf("illegal order move %s -> %s", from, to)
}`,
        },
      ],
    },
    {
      heading: 'Boundaries: cut by capability, not by layer',
      paragraphs: [
        'Now decide where the code is divided. The tempting cut is by technical layer: a `controllers` folder, a `services` folder, a `repositories` folder. It feels tidy and it is a trap, because every feature then touches every folder, and nothing stops a handler from reaching into any table.',
        'Cut by **capability** instead. The marketplace has a handful: `identity` (users and sign-in), `catalog` (products and prices), `inventory` (stock), `orders` (carts and orders), `payments` (charges and refunds), and `notifications`. Each module owns its data and exposes a small set of functions. Other modules call those functions and never read the module\'s tables. This is a **modular monolith**: one deployable program, with the seams of a set of services.',
        'Why start as one program? Because the boundaries you guess on day one are mostly wrong, and moving a boundary inside one codebase costs an afternoon, while moving it between services costs a quarter. You will split services in phase 9, once the seams have proven themselves. The rule that makes that later split possible is the one stated above: no module reads another module\'s tables.',
      ],
      callout: {
        tone: 'tip',
        title: 'Write down what you will not build',
        body: 'A good scope list has a "not now" section: no seller payouts, no shipping-carrier integrations, no recommendations, no mobile apps. Writing it down protects the twelve phases from a thirteenth. You can always add a line later, but you cannot easily remove a promise.',
      },
    },
  ],
  takeaways: [
    'A requirement is a sentence a test or a number can settle; "fast" and "secure" are wishes until they carry a figure or a rule.',
    'Underline the nouns to find entities, then write the invariant for each one: those become constraints, transaction boundaries and tests.',
    'Draw the lifecycle of any entity with a status as a table of allowed moves and enforce it in one function.',
    'Cut modules by business capability and forbid reading another module\'s tables; that single rule keeps a later service split cheap.',
    'Start as a modular monolith because early boundaries are guesses, and keep an explicit "not building" list to protect the scope.',
  ],
  recall: [
    {
      prompt: 'What turns a wish like "it should be fast" into a requirement?',
      answer: 'A number you can measure, for example "search returns in under 300 ms at p95 with 10,000 products". Then a test or a load run can pass or fail it.',
    },
    {
      prompt: 'What is an invariant, and give one for the marketplace.',
      answer: 'A rule that must always be true about an entity, such as "stock is never negative" or "an order total equals the sum of its lines". Each becomes a constraint, a transaction boundary or a test.',
    },
    {
      prompt: 'Why model an order\'s status as a table of allowed moves?',
      answer: 'It puts every legal transition in one place and makes illegal ones (shipping a cancelled order) an error instead of a silent bug spread across handlers.',
    },
    {
      prompt: 'What is the one rule that keeps a modular monolith splittable later?',
      answer: 'A module never reads another module\'s tables; it calls that module\'s functions. Then a function call can later become a network call without touching the data.',
    },
  ],
  exercises: [
    {
      title: 'Write the requirements and the order table',
      prompt:
        'Write **12 functional requirements** ("a buyer can ...", "a seller can ...", "an admin can ...") and **5 non-functional requirements with numbers** for the marketplace. Then list every entity with its identity and at least one invariant. Finally extend the `Move` function above with a `Disputed` status that can follow `Shipped` and end in `Refunded`, and write a table-driven test that proves five legal and five illegal moves.',
      hints: [
        'A test table is a slice of structs with from, to and an expected error flag; loop over it with `t.Run`.',
        'Illegal moves are as important as legal ones: include `Cancelled -> Paid` and `Shipped -> Pending`.',
        'Add `Disputed` to the `allowed` map twice: as a target of `Shipped` and as a source with `Refunded` as its only target.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'order_status_test.go',
          code: `package order

import "testing"

func TestMove(t *testing.T) {
	cases := []struct {
		from, to Status
		ok       bool
	}{
		{Pending, Paid, true},
		{Pending, Cancelled, true},
		{Paid, Shipped, true},
		{Shipped, Disputed, true},
		{Disputed, Refunded, true},
		{Cancelled, Paid, false},
		{Shipped, Pending, false},
		{Refunded, Paid, false},
		{Pending, Shipped, false},
		{Disputed, Shipped, false},
	}
	for _, c := range cases {
		t.Run(string(c.from)+"->"+string(c.to), func(t *testing.T) {
			_, err := Move(c.from, c.to)
			if (err == nil) != c.ok {
				t.Fatalf("Move(%s,%s) error = %v, want ok=%v", c.from, c.to, err, c.ok)
			}
		})
	}
}`,
        },
      ],
      explanation:
        'The test is a table, so adding a new status means adding rows rather than writing new test functions. The illegal rows are the valuable ones: they pin the rules that keep bad data out.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A REQUIREMENTS.md in your own marketplace repository with 12 functional and 5 measurable non-functional requirements, an entity and invariant list, and an order status table with a passing table-driven test.',
    minutes: 60,
    steps: [
      'Create an empty Git repository for your marketplace and add `REQUIREMENTS.md` with the requirement lists and a "not building" section.',
      'List the entities with their identity and invariants, then draw the order lifecycle as a table of allowed moves.',
      'Create the Go package `internal/order` with the `Move` function, the extra `Disputed` status and the table-driven test, and run `go test ./...` until it is green.',
      'Write the module list (identity, catalog, inventory, orders, payments, notifications) and one sentence each saying what data the module owns.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which of these is a testable non-functional requirement?',
      [
        'The site should feel snappy for everyone',
        'Search returns in under 300 ms at p95 with 10,000 products',
        'The system should be highly scalable in future',
        'The code should follow modern best practice',
      ],
      1,
      'It has a metric, a percentile and a data size, so a load run can pass or fail it. The others cannot be checked.',
    ),
    q(
      undefined,
      'A teammate says "stock is never negative". What is that statement called, and where should it ultimately be enforced?',
      [
        'An invariant, enforced at a database constraint or transaction boundary',
        'A user story, enforced by the product owner at review time',
        'A non-functional requirement, enforced by monitoring dashboards',
        'An API contract, enforced by the OpenAPI schema validator only',
      ],
      0,
      'It is a rule that must always hold, so it belongs where no code path can bypass it: a constraint or a guarded transaction.',
    ),
    q(
      undefined,
      'You are splitting the codebase. Which cut matches the advice in this lesson?',
      [
        'controllers, services and repositories folders shared by all features',
        'one package per HTTP verb: get, post, put and delete handlers',
        'catalog, orders, payments and identity, each owning its own data',
        'frontend, backend and database folders at the top level only',
      ],
      2,
      'Cutting by capability keeps a feature and its data together and makes a later service split possible. Layer folders make every feature touch every folder.',
    ),
    q(
      'Predict the output',
      'What does this program print?',
      [
        'Move(paid, shipped): ok, then Move(cancelled, paid): illegal order move cancelled -> paid',
        'Move(paid, shipped): illegal order move paid -> shipped, then ok for the second',
        'Both calls print ok because the status strings are valid constants',
        'It does not compile because Move returns two values and one is unused',
      ],
      0,
      'Paid to shipped is in the allowed map. Cancelled has no outgoing moves, so the second call returns the error.',
      `s, err := order.Move(order.Paid, order.Shipped)
fmt.Println("Move(paid, shipped):", s, err)
_, err = order.Move(order.Cancelled, order.Paid)
fmt.Println("Move(cancelled, paid):", err)`,
    ),
    q(
      undefined,
      'Why does the course start as a modular monolith instead of services?',
      [
        'Services cannot be written in Go without a framework first',
        'Early boundaries are guesses, and moving one inside a codebase is cheap',
        'A monolith always performs better than services at every scale',
        'Microservices are not used by real companies at any size',
      ],
      1,
      'You will get the boundaries wrong at first. Adjusting them in one program costs an afternoon; across services it costs far more.',
    ),
    q(
      undefined,
      'An order must never jump from pending straight to shipped. Where does that rule belong?',
      [
        'In each HTTP handler that touches an order, repeated',
        'In the front end, which hides the ship button',
        'In one function that checks the current status first',
        'In the notification module after the order changes',
      ],
      2,
      'One function that checks the allowed moves cannot be bypassed by a new handler, and it is one place to test.',
    ),
  ],
};
