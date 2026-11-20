import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const goLayoutModules: LessonSource = {
  id: 'mk-go-layout-modules',
  title: 'A Go module for a modular monolith: packages, internal/ and the direction of dependencies',
  level: 'Beginner',
  summary:
    'Lay out the marketplace repository so the compiler enforces your module boundaries: one module, a thin cmd/ entry point, packages under internal/, and a one-way dependency rule that keeps the later service split cheap.',
  objectives: [
    'Create a Go module and explain what go.mod, go.sum and a package are',
    'Use cmd/ and internal/ so that only your own code can import your packages',
    'Keep dependencies pointing one way and define interfaces where they are used',
    'Run gofmt, go vet and go test as the minimum quality gate',
  ],
  sections: [
    {
      heading: 'Modules, packages and what the compiler checks for you',
      paragraphs: [
        'A Go **module** is a tree of code with a `go.mod` file at the root. That file holds the module path (here simply `market`), the Go version, and the third-party modules you depend on with their exact versions. A companion file, `go.sum`, stores cryptographic hashes of those dependencies so that a build next month fetches byte-identical code. Commit both. Run `go mod tidy` after adding or removing an import and it will fix the two files for you.',
        'Inside a module the unit of code is the **package**, which is one directory. Every file in a directory declares the same `package name`, and other packages use it by import path, `market/internal/config`. Names that start with a capital letter are exported (visible outside the package) and lower-case names are private. That one rule is Go\'s entire access-control system, and it is why small packages with small exported surfaces are the idiom: whatever you do not capitalise, nobody else can depend on.',
        'The compiler also refuses **import cycles**. If `orders` imports `payments` and `payments` imports `orders`, the build fails. At first this feels like an obstacle. It is actually a free architecture check: it forces you to decide which module sits above which, and a cycle is nearly always a sign that two modules are really one, or that a shared idea needs its own small package.',
      ],
    },
    {
      heading: 'The shape of the repository',
      paragraphs: [
        'Two directory names carry special meaning. Code under **`cmd/`** is for programs: each subdirectory is a `main` package that builds one binary, so `cmd/market` builds the server. Keep `main` tiny. Its only job is to read configuration, construct the pieces, connect them and start. All real logic lives in packages that tests can import.',
        'Code under **`internal/`** is private by compiler rule: only code in the parent of `internal` and its subtree may import it. Since our module is `market`, only code inside `market` can import `market/internal/...`. This matters for a long-lived project because it lets you reorganise freely. Nothing outside can depend on your internals, so renaming a package never breaks a stranger. Put every business package there.',
        'For the marketplace the layout follows the capabilities from the last lesson, not the layers. As the course grows it will look like the tree below. Each folder under `internal/` is a module that owns its data and offers a few functions. The `httpapi` package is the exception: it is the delivery mechanism, so it may import the modules, but no module imports it.',
      ],
      code: [
        {
          lang: 'text',
          file: 'layout',
          code: `market/
  go.mod  go.sum  Makefile
  cmd/
    market/main.go        # builds the server: wire and start, nothing else
  internal/
    config/               # reads env once, fails fast
    httpapi/              # router, middleware, JSON helpers (delivery layer)
    identity/             # users, passwords, tokens        (phase 1)
    catalog/              # products and prices             (phase 2)
    orders/               # carts, orders, stock            (phase 4)
    payments/             # charges, webhooks               (phase 5)`,
        },
      ],
    },
    {
      heading: 'Dependencies point one way; interfaces live with the user',
      paragraphs: [
        'Draw the packages as boxes and arrows from importer to imported. The picture should be a layered diagram with no arrow pointing back up: `main` imports everything, `httpapi` imports the modules, the modules import small shared helpers, and nothing imports `main`. Whenever you want an arrow in the wrong direction, you have found a design question, and Go\'s compiler will make you answer it.',
        'The standard answer is an **interface**, and Go has a distinctive rule about where it goes: define the interface in the package that **uses** it, not the one that implements it. If `orders` needs to charge a card, `orders` declares `type Charger interface { Charge(...) error }` and the payments module happens to satisfy it. Go interfaces are satisfied implicitly, with no `implements` keyword, so `payments` does not even need to know the interface exists. This is what keeps modules decoupled and makes testing easy: a test passes a three-line fake that satisfies `Charger`.',
        'Keep interfaces small, usually one to three methods. A large interface is a sign that you are describing an implementation rather than a need. And do not create an interface until there is a second implementation or a test that needs a fake; one concrete type behind an interface "just in case" is ceremony. The walkthrough below shows how the first useful interface appears naturally.',
      ],
      walkthrough: {
        title: 'How an interface appears when orders needs payments',
        steps: [
          'The orders module needs to charge a buyer, so you are tempted to write `import "market/internal/payments"` and call `payments.Charge`.',
          'Check the arrow: payments will later need to read an order to know the amount, which would be `payments` importing `orders`. That is a cycle, and the compiler will reject it.',
          'Instead declare, inside `orders`, only what it needs: `type Charger interface { Charge(ctx context.Context, orderID string, cents int64) error }`.',
          'Give `orders.Service` a field of type `Charger` and have `main` pass in the real payments implementation. `orders` now depends on nothing but its own interface.',
          'In a test, pass a fake struct with a `Charge` method that returns nil or an error on demand, so you can test failed payments without a payment provider.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Do not copy a layer-cake layout from another language',
        body: 'A `models` package that every other package imports becomes a dumping ground and a cycle waiting to happen. In Go, put a type in the package that owns the concept (an `Order` lives in `orders`) and let other packages refer to it by import.',
      },
    },
    {
      heading: 'The minimum quality gate',
      paragraphs: [
        'Go ships its own tooling, so a project needs no configuration to have a good baseline. **`gofmt`** reformats code to the one canonical style, which ends all style arguments; run it as a check (`gofmt -l .` lists unformatted files). **`go vet`** finds suspicious constructs such as printf formatting mistakes, copied locks and unreachable code. **`go test -race ./...`** runs every test with the race detector, which catches unsynchronised access to shared memory at the moment it happens rather than months later in production.',
        'Wrap the three in a `make check` target now, and call that same target from CI in the last lesson of this phase. A rule worth adopting on day one: the build is red if any of the three fails, and nobody merges on red. It is dramatically cheaper to hold the line at the start than to restore it after two hundred warnings have accumulated.',
      ],
    },
  ],
  takeaways: [
    'go.mod pins the module and its dependencies; go.sum pins their hashes; commit both and run `go mod tidy` after import changes.',
    'A package is a directory, capitalised names are exported, and import cycles are a compile error that doubles as an architecture check.',
    'cmd/ holds thin main packages and internal/ holds the real code that nothing outside the module may import.',
    'Arrows between packages point one way; define a small interface in the package that uses it, and let the implementer satisfy it implicitly.',
    'gofmt, go vet and go test -race are the free baseline: wrap them in make check and keep the build green from day one.',
  ],
  recall: [
    {
      prompt: 'What does the internal/ directory do, and why is that useful?',
      answer: 'Only code inside the parent of internal/ may import packages beneath it, enforced by the compiler. You can reorganise internals without breaking outside users.',
    },
    {
      prompt: 'Where should an interface be declared in Go, and why?',
      answer: 'In the package that uses it, not the one that implements it. Implementation is implicit, so the implementer stays decoupled and tests can pass small fakes.',
    },
    {
      prompt: 'What does an import cycle error tell you?',
      answer: 'Two packages depend on each other, so either they are really one module, a shared concept needs its own package, or an interface is needed to reverse one arrow.',
    },
    {
      prompt: 'What are the three commands in the minimum quality gate?',
      answer: 'gofmt -l (formatting), go vet (suspicious code) and go test -race ./... (tests with the race detector).',
    },
  ],
  exercises: [
    {
      title: 'Break a cycle with an interface',
      prompt:
        'Create two packages, `orders` and `payments`. `orders.Service.Checkout` must charge the buyer and `payments` must be able to look up an order total. Write it so there is **no import cycle**: declare a `Charger` interface in `orders`, implement it in `payments`, and write a test for `Checkout` that uses a fake `Charger` returning an error. Confirm `go build ./...` and `go test ./...` pass.',
      hints: [
        'Only one direction may import: let `payments` import `orders` (for the total) and keep `orders` free of any `payments` import.',
        'The interface in `orders` needs only the method `Checkout` calls.',
        'A fake is a struct with a `Charge` method; give it a field for the error it should return.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'orders/service.go',
          code: `package orders

import (
	"context"
	"fmt"
)

// Charger is what orders needs from payments. orders does not import payments.
type Charger interface {
	Charge(ctx context.Context, orderID string, cents int64) error
}

type Service struct{ Charger Charger }

func (s Service) Checkout(ctx context.Context, orderID string, cents int64) error {
	if err := s.Charger.Charge(ctx, orderID, cents); err != nil {
		return fmt.Errorf("checkout %s: %w", orderID, err)
	}
	return nil
}`,
        },
        {
          lang: 'go',
          file: 'orders/service_test.go',
          code: `package orders

import (
	"context"
	"errors"
	"testing"
)

type fakeCharger struct{ err error }

func (f fakeCharger) Charge(context.Context, string, int64) error { return f.err }

func TestCheckoutWrapsChargeError(t *testing.T) {
	declined := errors.New("card declined")
	err := Service{Charger: fakeCharger{err: declined}}.Checkout(context.Background(), "o1", 500)
	if !errors.Is(err, declined) {
		t.Fatalf("want the declined error to be wrapped, got %v", err)
	}
}`,
        },
      ],
      explanation:
        'orders compiles without knowing payments exists, so payments can import orders freely. The test uses a three-line fake, and %w keeps the original error reachable with errors.Is.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'Your own repository with go.mod, a cmd/market main, an internal/ tree, a make check target and an orders/payments pair that builds without an import cycle.',
    minutes: 45,
    steps: [
      'Run `go mod init market`, create `cmd/market/main.go` that prints "hello" and `internal/` with the empty module folders from the layout.',
      'Add the Makefile with `fmt`, `vet`, `test` and `check` targets and confirm `make check` passes.',
      'Create `orders` and `payments` packages, introduce a cycle on purpose, read the compiler error, then remove it with the `Charger` interface.',
      'Add a table-driven or fake-based test for `Checkout` and run it with `-race`.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which file records the exact hashes of your dependencies so builds are reproducible?',
      ['go.sum', 'go.mod', 'Makefile', 'vendor.json'],
      0,
      'go.mod lists versions; go.sum holds the cryptographic hashes that detect tampering or drift.',
    ),
    q(
      undefined,
      'Code in market/internal/config is imported from a different module called other/tool. What happens?',
      [
        'It compiles because the package name is exported',
        'The compiler rejects the import because of internal',
        'It compiles but gives a warning from go vet',
        'It works only if go.sum lists the other module',
      ],
      1,
      'internal/ restricts importers to the parent module tree. That is a compile-time rule, not a convention.',
    ),
    q(
      undefined,
      'orders needs to charge a card and payments needs order totals. What is the cleanest design?',
      [
        'Make both packages import a shared models package of structs',
        'Merge orders and payments into one large package for now',
        'Have each package import the other and use init functions',
        'Declare a small Charger interface in orders and implement it in payments',
      ],
      3,
      'The interface lives with the user, breaks the cycle, and gives tests an easy fake.',
    ),
    q(
      'Spot the bug',
      'This code in package orders does not compile after payments was added. Why?',
      [
        'Charge is lower-case so it cannot be called from orders',
        'payments imports orders already, so this import is a cycle',
        'The Service struct must be declared inside package payments',
        'Context cannot be passed through a struct method call',
      ],
      1,
      'payments already imports orders for totals, so orders importing payments creates an import cycle. Reverse one arrow with an interface.',
      `package orders

import "market/internal/payments"

func (s Service) Checkout(id string, cents int64) error {
	return payments.Charge(id, cents)
}`,
    ),
    q(
      undefined,
      'Why does the lesson say to keep main small?',
      [
        'Go limits the length of the main function body',
        'Code in main cannot be covered by any test',
        'Packages are easy to test but main is hard to test',
        'The linker only optimises code that lives in main',
      ],
      2,
      'Logic in importable packages can be tested directly. main should only read config, wire the parts and start.',
    ),
    q(
      undefined,
      'What does go test -race add over plain go test?',
      [
        'It runs each test twice in a row to find flaky ones',
        'It runs tests on every CPU architecture Go supports',
        'It skips tests that take longer than the default timeout',
        'It reports unsynchronised access to shared memory as it happens',
      ],
      3,
      'The race detector instruments memory access and flags data races when they occur at run time.',
    ),
  ],
};
