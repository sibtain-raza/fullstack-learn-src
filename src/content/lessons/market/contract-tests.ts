import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const contractTests: LessonSource = {
  id: 'mk-contract-tests',
  title: 'Contract tests: catching the breaking change that unit tests on both sides miss',
  level: 'Advanced',
  summary:
    'When services are built and deployed separately, each team can pass its own tests and still break the other. Write consumer-driven contracts that record only what a consumer uses, verify them against the real provider on every change, and follow the tolerant-reader rule that lets providers add fields freely.',
  objectives: [
    'Explain how two services can each pass their tests and still fail together, and where contract tests sit in the test pyramid',
    'Write a consumer contract that lists requests and the response shape actually used',
    'Verify a contract against the real router with provider state set up, and read the failure messages',
    'Apply the tolerant reader rule and classify a change as compatible or breaking',
  ],
  sections: [
    {
      heading: 'The gap between two green builds',
      paragraphs: [
        'The web front end team tests against a **mock** of the marketplace API: a hand-written fake that returns `{"price": 99}`. The API team tests the real handlers, which now return `{"price_cents": 9900}` because last week someone renamed the field and updated the **provider\'s** tests. Both builds are green. In production the product page shows `NaN`. Neither side\'s tests were wrong in isolation; they simply test **different ideas of the same interface**.',
        'Three kinds of test exist for this. A **unit** test checks one side against its own assumptions, and cannot see the other side. An **end-to-end** test runs the whole system together and does catch the problem, but it is slow, flaky, needs every service running, and fails with a vague "page broken" that takes an hour to trace. A **contract test** sits between them: it checks one precise question, "does the provider still do what this consumer relies on?", without running the consumer or anything else, in milliseconds, with a failure message that names the field.',
        'The idea is **consumer-driven**. The consumer writes down the requests it makes and the parts of the response it uses; this file is the contract. The provider\'s build **replays** it against its real handlers. The contract belongs to the **consumer** because only the consumer knows what it uses, and that is the precise advantage over a full schema: a provider can freely change anything **nobody uses**, and is warned the moment it touches something somebody does. Pact is the best-known tool; the marketplace builds a small version to show the mechanism.',
      ],
    },
    {
      heading: 'A contract is a list of interactions',
      paragraphs: [
        'Each **interaction** has a name, a request (method, path, body, headers) and the **expected response**: a status code and a **shape**. The shape lists only the fields the consumer uses, each with a type name, or a nested object. A product page needs `id`, `name`, `price_cents`, `currency` and `stock`; it does not list `seller_id` or `created_at` because it ignores them, so the provider may change those without asking. Include the **unhappy paths** the consumer handles too: the 404 for an unknown product and the 401 for a wrong password. A consumer that branches on a status code depends on that code.',
        '`contract.Verify(handler, interactions)` replays each interaction through `httptest` and returns a list of problems. It checks the status first, then the shape: every expected field must **exist**, with the right **type** (string, number, boolean, array, object) and nested objects are checked recursively. Extra fields in the real response are **ignored**. The messages are written for the person who just broke something: `load a product: field "price_cents" is missing`, or `field "price_cents" is a string, the consumer expects a number`, or `an unknown product: status 403, the consumer expects 404`.',
        'Some interactions need **provider state**: "a product with this id exists", "this user is signed in". The contract uses placeholders (`{{product}}`, `{{token}}`) and the provider\'s verification test fills them in after it has created the data in the real database. That is the same arrangement Pact calls a "provider state". The marketplace test creates a buyer, a seller and a product with the real stores, signs a token, substitutes the placeholders, and replays `contracts/web.json` against the real router. When it passes, you know the actual API, with the actual database, still satisfies the front end.',
      ],
      code: [
        {
          lang: 'json',
          file: 'contracts/web.json',
          code: `[
  {
    "name": "a product page",
    "request": {"method": "GET", "path": "/products/{{product}}"},
    "response": {"status": 200, "body": {"id": "string", "name": "string", "price_cents": "number", "currency": "string", "stock": "number"}}
  },
  {
    "name": "a missing product",
    "request": {"method": "GET", "path": "/products/00000000-0000-0000-0000-000000000000"},
    "response": {"status": 404, "body": {"error": "string"}}
  }
]`,
        },
      ],
      walkthrough: {
        title: 'A developer renames price_cents to price',
        steps: [
          'The developer renames the JSON field in the product handler and updates the handler\'s own tests, which now expect `price`. Every provider unit test is green.',
          'The provider\'s CI runs `TestTheWebContractStillHolds`. It creates a seller and a product in the test database, substitutes the product id into the contract and replays the interactions through the real router.',
          'For the "a product page" interaction the status is 200 as expected, but the body has no `price_cents`. `Verify` returns `a product page: field "price_cents" is missing`.',
          'The build fails with that message. The developer sees exactly which consumer expectation broke and which field, before anything is merged.',
          'Now the team decides on purpose: keep `price_cents` and add `price` beside it (compatible, both clients work), or version the API and coordinate with the front end. Without the contract, production would have made that decision for them.',
        ],
      },
    },
    {
      heading: 'The tolerant reader, and what counts as breaking',
      paragraphs: [
        'The contract encodes **Postel\'s law** in its useful form: be **conservative in what you send and liberal in what you accept**. A consumer that reads only the fields it needs, and ignores everything else, is a **tolerant reader**, and such a consumer lets the provider evolve without a coordinated release. Our test adds a `badge` field and a whole nested `seller` object to the response and the contract still passes, because nothing the consumer uses has changed. A consumer that rejects unknown fields (strict JSON decoding on a response, a generated type that fails on extras) turns every addition into a breaking change, and you should avoid it **for responses you do not control**. (We were strict on **requests**, in the REST lesson, because there the server is the reader and rejecting a typo is the safer choice.)',
        'So what **breaks** a consumer? **Removing or renaming** a field it uses. **Changing a type** (a number becomes a string, a field becomes an object). **Changing a status code** it branches on, or the meaning of a value (an empty string used to mean "none"). **Tightening validation** so a request that used to succeed now fails. **Making an optional request field required.** **Changing the shape of an error body.** What is **compatible**: adding a field to a response, adding an optional request field, adding a new endpoint, and accepting more than before.',
        'Contract tests do not replace other tests, and they have limits. They check **shape**, not behaviour: a field can keep its name and type while its meaning changes (cents becoming dollars), which only a semantic check or a human reviewer catches. They are only as good as the contract: an out-of-date contract that no consumer maintains verifies nothing, so generate it from the consumer\'s own test code where you can, and have a rule that the consumer team owns and reviews changes to it. And for the gRPC service, the protobuf file plus `buf breaking` is the contract, with tooling doing the same job at the schema level.',
        'The practical workflow: the consumer team adds or changes an interaction in the contract file in the **provider\'s repository** (or a shared one) by pull request; the provider\'s CI replays it; a failure blocks the provider\'s merge; a deliberate breaking change is announced, versioned (a new path or a new field alongside the old) and the old interaction is removed only after the consumers have moved. That is the expand-and-contract discipline from the database lesson, applied to an API.',
      ],
      callout: {
        tone: 'tip',
        title: 'Keep contracts small and about meaning',
        body: 'One interaction per thing the consumer actually does, listing only the fields it reads. A contract that mirrors the entire schema turns every harmless change into a failure, teams start ignoring red builds, and the safety net is gone.',
      },
    },
  ],
  takeaways: [
    'Two services can each pass their own tests and still break together; a contract test checks exactly "does the provider still do what this consumer uses?" in milliseconds.',
    'The consumer writes the contract (requests and the response shape it uses, including error cases) and the provider replays it against its real handlers.',
    'Use provider state (placeholders filled after creating real data) so the contract runs against the real router and database.',
    'Be a tolerant reader: ignore extra fields, so adding fields is compatible while removing, renaming, retyping or changing a status code is breaking.',
    'Contracts check shape not meaning, so keep them current, small and owned by the consumer, and pair them with versioning and expand-and-contract for deliberate breaks.',
  ],
  recall: [
    {
      prompt: 'Why are consumer contracts better than a full schema for catching breaking changes?',
      answer: 'They list only what the consumer actually uses, so the provider may freely change everything unused and is warned the moment it touches something relied on.',
    },
    {
      prompt: 'What is provider state in a contract test?',
      answer: 'The data the interaction assumes exists (a product, a signed-in user), set up in the real provider before replaying and substituted into the contract via placeholders.',
    },
    {
      prompt: 'Which of these is a breaking change: adding a response field, renaming a response field, or tightening request validation?',
      answer: 'Renaming a response field and tightening request validation are breaking; adding a response field is compatible for a tolerant reader.',
    },
    {
      prompt: 'What can a contract test not catch?',
      answer: 'A change of meaning behind the same name and type (cents becoming dollars), and anything the contract does not list; it checks shape, not behaviour.',
    },
  ],
  exercises: [
    {
      title: 'Catch a changed meaning with a value check',
      prompt:
        'A shape check cannot see `price_cents` silently becoming dollars. Extend the contract format with optional **exact values** for fields whose meaning matters: `"expect": {"price_cents": 9900}`. Verify that field equals the value, and report `field "price_cents" is 99 (a number), the consumer expects 9900`. Write tests: the right value passes, a value that became dollars fails with that message, and a field with no `expect` entry is still only type-checked. In the provider test, create the product with price 9,900 so the interaction can state the exact expected value.',
      hints: [
        'Add `Expect map[string]any` to `ExpectedResponse`, compare with `reflect.DeepEqual` after JSON decoding (numbers decode to float64).',
        'Do the value check after the type check, using the same dotted field paths for nested fields.',
        'In the contract file, put the id and values in the provider state placeholders or fixed test data so they are predictable.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/contract/expect.go',
          code: `// checkValues compares fields whose exact value matters to the consumer, not just their type.
func checkValues(name string, expect map[string]any, got map[string]any) []string {
	var out []string
	keys := make([]string, 0, len(expect))
	for k := range expect {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		v, ok := got[k]
		if !ok {
			continue // the type check has already reported a missing field
		}
		if !reflect.DeepEqual(v, expect[k]) {
			out = append(out, fmt.Sprintf("%s: field %q is %v (a %s), the consumer expects %v", name, k, v, typeName(v), expect[k]))
		}
	}
	return out
}`,
        },
      ],
      explanation:
        'Types protect structure; exact values protect meaning where meaning matters. Use them sparingly, only for fields whose interpretation the consumer depends on, such as units, currencies and status strings.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A contract package and a web.json contract in your marketplace, verified against the real router and database with provider state, with tests showing that a rename, a type change and a status change each fail with a message naming the problem, while an added field passes.',
    minutes: 100,
    steps: [
      'Write `contract.Load` and `contract.Verify` with the shape checker (status, then fields with types, nested objects, extras ignored).',
      'Write four unit tests against a fake provider: unchanged passes, an extra field passes, a rename fails, a type change fails, and a status change fails; read each failure message.',
      'Write `contracts/web.json` for sign-in, wrong password, the signed-in user, a product page, a missing product and the first page of products.',
      'Write the provider test that creates a buyer, a seller and a product with the real stores, fills `{{token}}` and `{{product}}`, and replays the contract against the real router; then rename a JSON field in a handler and watch it fail.',
    ],
  },
  quiz: [
    q(
      undefined,
      'The provider team renames a response field and updates its own tests. The front end team\'s mock still has the old name. What catches the break before production?',
      [
        'A contract test replayed against the real provider',
        'The provider\'s unit tests after the field was renamed',
        'The front end\'s unit tests that use the old mock data',
        'The compiler, because both sides are written in Go',
      ],
      0,
      'Each side\'s unit tests agree with themselves. Only a check that replays the consumer\'s expectations against the real provider notices the disagreement.',
    ),
    q(
      undefined,
      'A provider adds a new field "badge" to a response. A tolerant-reader consumer\'s contract does not list it. What is the result?',
      [
        'The contract still passes, because extra fields are ignored',
        'The contract fails, because the shape no longer matches exactly',
        'The contract fails, because every field must be listed first',
        'The contract is rewritten automatically to include the badge',
      ],
      0,
      'Contracts list only what the consumer uses. Extra fields are compatible, which lets providers evolve freely.',
    ),
    q(
      undefined,
      'Which change is breaking for a consumer that reads the "stock" field as a number?',
      [
        'Changing stock from a number to a string',
        'Adding a "reserved" field next to the stock field',
        'Adding a new endpoint for the seller dashboard',
        'Accepting a longer product name in the request body',
      ],
      0,
      'A type change breaks code that does arithmetic on the field. Additions and relaxations are compatible.',
    ),
    q(
      'Spot the bug',
      'What is the weakness of this contract?',
      [
        'It lists every field the provider returns, so harmless changes fail it',
        'It includes the 404 case that the consumer handles in its code',
        'It uses placeholders that are filled with data from the provider',
        'It checks the status code before it checks any of the fields',
      ],
      0,
      'A contract that mirrors the whole schema fails on changes nobody depends on, and teams learn to ignore red builds. List only what the consumer reads.',
      `{"name": "a product page",
 "request": {"method": "GET", "path": "/products/{{product}}"},
 "response": {"status": 200, "body": {
   "id": "string", "seller_id": "string", "name": "string", "description": "string",
   "price_cents": "number", "currency": "string", "stock": "number",
   "created_at": "string", "updated_at": "string", "version": "number"}}}`,
    ),
    q(
      undefined,
      'price_cents silently starts meaning dollars instead of cents but stays a number. What does a shape-only contract do?',
      [
        'Passes, since the name and the type have not changed at all',
        'Fails, because the number is now far smaller than before',
        'Fails, because the units are part of a field\'s declared type',
        'Passes only if the consumer owns the contract file itself',
      ],
      0,
      'Shape checks cannot see a change of meaning. Exact-value checks on key fields, review and versioning cover that gap.',
    ),
    q(
      undefined,
      'Why does the contract belong to the consumer rather than the provider?',
      [
        'Only the consumer knows which fields and codes it actually uses',
        'The provider is not able to run any tests against its handlers',
        'Contracts are only valid when written in the consumer\'s language',
        'The consumer is always the larger and more important service',
      ],
      0,
      'The consumer\'s usage defines what the provider must not break. A provider-written schema cannot know what is used.',
    ),
  ],
};
