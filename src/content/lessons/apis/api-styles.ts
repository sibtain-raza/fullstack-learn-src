import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const apiStyles: LessonSource = {
  id: 'api-styles',
  title: 'REST, gRPC, GraphQL, SOAP and OpenAPI',
  level: 'Intermediate',
  summary:
    'Four ways to expose a service, what each is genuinely good at, and how a written contract keeps client and server from drifting apart. Includes the GraphQL version of the N+1 problem and the batching technique that fixes it.',
  objectives: [
    'Choose between REST, gRPC, GraphQL and SOAP for a given need and defend the choice',
    'Explain how GraphQL resolvers cause N+1 queries and how a batching loader removes them',
    'Describe what an OpenAPI document contains and how to keep it in step with the code',
  ],
  sections: [
    {
      heading: 'An API is a contract',
      paragraphs: [
        'Every service you build is used by someone else\'s code: a browser, a mobile app, another team\'s service. What they can rely on is the **contract**: which operations exist, what each accepts and returns, and how each fails. The implementation behind it can change daily. The contract cannot, without breaking the callers you may never meet.',
        'That is why the choice of API style is mostly a choice about the contract: how it is described, how strictly it is checked, who controls the shape of the data, and how it can evolve. Four styles cover nearly everything you will meet, and each has a case where it is clearly the right tool.',
      ],
    },
    {
      heading: 'Four styles, four sweet spots',
      paragraphs: [
        '**REST over JSON** models resources as URLs and uses HTTP methods and status codes, as in the Spring MVC lesson. It is the default for public and browser-facing APIs because everything understands it: you can call it with `curl`, cache it with ordinary HTTP caches, and debug it by reading the traffic. Its weakness is that the **server** fixes the shape of each response. A mobile screen that needs three fields of an order gets all thirty (**over-fetching**), and a screen that needs an order, its customer and its shipments makes three requests (**under-fetching**).',
        '**gRPC** is a binary protocol: you describe services and messages in a `.proto` file, and generators produce typed client and server code in many languages. Messages are compact and parsing is fast, calls run over HTTP/2 so many share one connection, and streaming in either direction is built in. The cost is that browsers cannot call it directly and you cannot read the traffic with `curl`. It is the strong choice for **service-to-service** calls inside your own system, where typed clients and efficiency matter and you control both ends.',
        '**GraphQL** gives the **client** control of the response. There is one endpoint and a typed schema; the client sends a query naming exactly the fields it wants, across related objects, and gets exactly that in one request. That cures over- and under-fetching for varied clients such as several apps with different screens. The costs move to the server: any query shape can arrive, so you must limit depth and cost, caching by URL no longer works because everything is a POST to one address, and, as the next section shows, naive resolvers produce N+1 queries.',
        '**SOAP** is XML with a strict contract (a WSDL file), standardised extensions for security and transactions, and heavy tooling. You will rarely choose it for new work, and you will often meet it when integrating with banks, insurers, government systems and older enterprise software. Know that it exists, that its contract is machine-readable and strict, and that a Spring service can call or expose it when you must.',
        'A summary you can use in a design discussion: **REST for public and browser APIs; gRPC between your own services; GraphQL when many different clients need different slices of the same data; SOAP when an existing partner requires it.** Mixing is normal: a REST or GraphQL edge for clients, gRPC between services behind it.',
      ],
      code: [
        {
          lang: 'protobuf',
          file: 'orders.proto',
          code: `syntax = "proto3";

service OrderService {
  rpc GetOrder (GetOrderRequest) returns (Order);
  rpc WatchOrders (WatchRequest) returns (stream Order);   // server streaming
}

message GetOrderRequest { int64 id = 1; }
message Order {
  int64  id = 1;
  string status = 2;
  int64  total_cents = 3;
}`,
        },
        {
          lang: 'graphql',
          file: 'a GraphQL query and its schema',
          code: `# Schema
type Post   { id: ID!  title: String!  author: Author! }
type Author { id: ID!  name: String! }
type Query  { posts(first: Int = 10): [Post!]! }

# One request: only the fields this screen needs, across two types
query {
  posts(first: 20) {
    title
    author { name }
  }
}`,
        },
      ],
    },
    {
      heading: 'GraphQL and the N+1 problem',
      paragraphs: [
        'GraphQL executes a query by calling a **resolver** for each field: a function that knows how to get that field\'s value. The `posts` resolver returns a list. For each post, the `author` resolver runs separately, and by default each one issues its own query. This is exactly the N+1 problem from the fetching lesson, relocated into the API layer: one query for 20 posts, then 20 for their authors.',
        'The fix is **batching**. Instead of fetching an author the moment a resolver asks, a **loader** collects the ids requested during one execution step and then fetches them all in a single query (`WHERE id IN (...)`). Each resolver receives a future for its own author, and every one of those futures is completed from the one batch result. The pattern is usually called a **DataLoader**. It also deduplicates: if ten posts share three authors, only three ids are fetched.',
      ],
      walkthrough: {
        title: 'Loading 20 posts and their authors with a batching loader',
        steps: [
          'The `posts` resolver runs one query and returns 20 posts. The engine now needs `author` for each, and calls the `author` resolver 20 times in quick succession.',
          'Each `author` resolver calls `authorLoader.load(post.authorId)`. This does **not** query yet. It records the id, and returns a future that is not complete.',
          'The engine finishes calling resolvers for this level of the query. No more `load` calls are coming in this round, so it triggers **dispatch**.',
          'The loader takes the distinct ids it collected (say 3, since the posts have only 3 distinct authors) and calls the batch function once: `SELECT * FROM authors WHERE id IN (7, 12, 31)`.',
          'It matches the three results back to the keys and completes every waiting future. Posts that share an author receive the same object.',
          'Total: **2 queries** whatever the number of posts, instead of 1 + 20. The cost of asking for the author field no longer depends on how many posts there are.',
        ],
      },
      code: [
        {
          lang: 'java',
          file: 'BatchLoader usage',
          code: `BatchLoader<Long, Author> authors = new BatchLoader<>(ids -> authorRepository.findAllById(ids));

CompletableFuture<Author> a = authors.load(7L);    // recorded, not fetched
CompletableFuture<Author> b = authors.load(12L);
CompletableFuture<Author> c = authors.load(7L);    // same key again: same future, no extra id

authors.dispatch();                                // ONE call: findAllById([7, 12])
a.get().name();                                    // now complete`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Flexible queries need limits',
        body: 'GraphQL lets a client write `posts { author { posts { author { posts ... } } } }` to any depth. Without a maximum depth, a cost limit per query and pagination on every list, one request can ask for the whole database. Spring for GraphQL provides these hooks; use them from the start.',
      },
    },
    {
      heading: 'OpenAPI: the contract in a file',
      paragraphs: [
        'For REST, the contract is described with **OpenAPI** (formerly Swagger): a YAML or JSON document that lists every path and method, its parameters and request body, the response bodies for each status code, the reusable schemas, and the security schemes. It is a document a machine can read, and that is what makes it valuable.',
        'From one OpenAPI file you can render interactive documentation, generate typed client libraries in any language, generate server stubs, validate requests and responses, and run **contract tests** that fail when the implementation stops matching. Frontend and backend teams can agree on the document first and work in parallel, with a mock server generated from it.',
        'The standing problem is **drift**: a hand-written document that nobody updates describes an API that no longer exists. There are two honest ways to prevent it. **Contract first**: the document is the source, the server interfaces are generated from it, and the build fails when the code deviates. **Code first**: annotations and types in the controllers are the source, and the document is generated at build time or served from the running application. Libraries such as springdoc do this in Spring Boot with almost no configuration, and a CI step can diff the generated document against the previous release to flag a breaking change. Pick one direction and automate it. A document maintained by hand in parallel with the code always drifts.',
        'Evolution is the other half of a contract. **Adding** an optional field to a response, or a new endpoint, is safe: well-written clients ignore what they do not know. **Removing or renaming** a field, changing its type, or making an optional request field required breaks callers. When a break is unavoidable, version the API (`/v2/orders`, or a version header), keep the old version running while clients migrate, and announce a retirement date. The simplest rule: **be liberal in what you accept, and never take away what you have published.**',
      ],
      code: [
        {
          lang: 'yaml',
          file: 'openapi.yaml (excerpt)',
          code: `openapi: 3.0.3
info: { title: Task API, version: 1.0.0 }
paths:
  /tasks/{id}:
    get:
      operationId: getTask
      parameters:
        - { name: id, in: path, required: true, schema: { type: integer, format: int64 } }
      responses:
        "200":
          description: The task
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Task" }
        "404":
          description: No such task
          content:
            application/problem+json:
              schema: { $ref: "#/components/schemas/Problem" }
components:
  schemas:
    Task:
      type: object
      required: [id, title]
      properties:
        id:    { type: integer, format: int64 }
        title: { type: string, maxLength: 200 }
        done:  { type: boolean }`,
        },
      ],
    },
  ],
  takeaways: [
    'An API is a contract: the style chosen decides who controls the response shape and how strictly it is checked.',
    'REST for public and browser APIs; gRPC between your own services; GraphQL for varied clients; SOAP when a partner requires it.',
    'GraphQL resolvers run per field, so related objects cause N+1 queries unless a batching loader collects the ids.',
    'A batching loader collects ids, deduplicates, fetches once with `IN`, and completes every waiting future.',
    'OpenAPI is the machine-readable REST contract: generate it from code, or generate code from it, never maintain it separately.',
    'Adding optional fields is safe; removing or renaming them is a breaking change that needs a new version.',
  ],
  exercises: [
    {
      title: 'Pick the style, and spot the breaking change',
      prompt:
        'Part 1: choose REST, gRPC, GraphQL or SOAP for each, with one sentence.\n(a) A public API for third-party developers to integrate with your shop. (b) Calls between your order service and inventory service, both written by your team, thousands per second. (c) A web app, an iOS app and a smart-TV app, each showing different fields of the same catalogue. (d) A bank that exposes its payment gateway with a WSDL.\n\nPart 2: the API currently returns `{"id":1,"name":"Asha","phone":"123"}`. Which of these changes is **safe** for existing clients, and which breaks them? (i) Add `"email"`. (ii) Rename `phone` to `phoneNumber`. (iii) Change `id` from number to string. (iv) Remove `phone`. (v) Add a new optional query parameter `?include=orders`.',
      hints: [
        'Who controls both ends of the call in (b), and does a browser need to call it?',
        'Think about what a client written last year does when it receives a field it has never heard of.',
        'A client that reads `phone` is broken by anything that changes the name, type or presence of `phone`.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `Part 1
(a) REST     Universal, cacheable, easy for outsiders to try with curl; documented with OpenAPI.
(b) gRPC     Typed, compact, fast, both ends controlled by you, no browser involved.
(c) GraphQL  Each client asks for exactly the fields its screen needs.
(d) SOAP     The partner's contract is a WSDL; you adapt to it.

Part 2
(i)   Safe.   Clients ignore fields they do not know.
(ii)  Breaks. Clients still read "phone", which is now missing.
(iii) Breaks. A client parsing id as a number fails on a string.
(iv)  Breaks. Same as (ii).
(v)   Safe.   An optional addition changes nothing for callers who do not use it.`,
        },
      ],
      explanation:
        'Additive, optional changes are compatible; anything that changes or removes something already published is not. That is the whole rule of API evolution.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A batching loader collects and deduplicates keys, fetches them in one call, and turns a GraphQL-style resolver from 1 + N queries into 2.',
    minutes: 40,
    steps: [
      'Run `./lab api-styles`. `BatchLoader<K, V>` is the heart of a DataLoader. You are given the batch function type; you write `load` and `dispatch`.',
      '`load(key)` returns a future and records the key; asking for the same key again returns the same future. Nothing is fetched yet.',
      '`dispatch()` calls the batch function **once** with the distinct keys, in first-requested order, and completes each key\'s future from the result. A key missing from the result completes with `null`. If the batch function throws, every waiting future fails with that exception.',
      'After a dispatch, new loads start a fresh batch (but keep returning the cached value for keys already loaded).',
      '`PostResolvers.postsWithAuthors` uses your loader. The test counts backend calls: 20 posts with 3 distinct authors must cost 2 calls in total.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Your order service calls the inventory service thousands of times a second. Both are written by your team and run in the same cluster. Which style fits best?',
      ['SOAP with a WSDL', 'gRPC with protobuf', 'GraphQL over POST', 'REST with XML bodies'],
      1,
      'gRPC gives typed generated clients, compact binary messages and efficient HTTP/2 connections, which suits internal calls where you control both ends and no browser is involved.',
    ),
    q(
      'Predict the output',
      'A GraphQL query returns 50 posts and their authors, and the `author` resolver calls `authorRepository.findById(post.authorId())` directly. How many queries run?',
      ['1', '2', '50', '51'],
      3,
      'One query loads the 50 posts, then each of the 50 `author` resolvers runs its own query: 1 + 50 = 51. A batching loader reduces it to 2.',
      `@SchemaMapping(typeName = "Post", field = "author")
Author author(Post post) {
    return authorRepository.findById(post.authorId()).orElseThrow();
}`,
    ),
    q(
      'Spot the bug',
      'The `BatchLoader` fires its batch function from inside `load`. What is wrong with it?',
      [
        'It never returns a future',
        'It cannot deduplicate or batch',
        'It uses the wrong generic type',
        'It dispatches with no delay',
      ],
      1,
      'Fetching inside `load` means every key triggers its own backend call at once, so there is no batch to deduplicate and nothing is saved. The loader must only record keys in `load` and fetch them together in `dispatch`.',
      `public CompletableFuture<V> load(K key) {
    return CompletableFuture.supplyAsync(() -> batchFunction.apply(List.of(key)).get(key));
}`,
    ),
    q(
      undefined,
      'Which change to a published REST response is backward compatible for existing clients?',
      [
        'Renaming `phone` to `phoneNumber`',
        'Adding a new optional `email` field',
        'Changing `id` from number to string',
        'Removing the unused `fax` field',
      ],
      1,
      'Clients ignore fields they do not know, so adding an optional field is safe. Renaming, retyping or removing a field breaks any client that reads it.',
    ),
    q(
      undefined,
      'What is the best way to stop an OpenAPI document from drifting away from the implementation?',
      [
        'Review the file once a year',
        'Generate one from the other',
        'Keep copies in two repositories',
        'Write both by hand carefully',
      ],
      1,
      'A hand-maintained document always drifts. Generate the document from the code (code first), or generate the server interfaces from the document (contract first), and let the build catch differences.',
    ),
  ],
  recall: [
    {
      prompt: 'State when you would choose each of REST, gRPC, GraphQL and SOAP.',
      answer:
        'REST: public and browser-facing APIs, cacheable and easy to debug. gRPC: service-to-service calls you control, where typed clients, compact messages and streaming matter. GraphQL: several different clients that need different slices of the same data in one request. SOAP: when an existing partner or system requires its WSDL contract.',
    },
    {
      prompt: 'Explain how a GraphQL resolver causes N+1 queries and how a batching loader fixes it.',
      answer:
        'The list resolver runs one query; the field resolver for each element then runs its own query, giving 1 + N. A loader records the keys that resolvers request during one step, deduplicates them, calls the backend once with all of them (`WHERE id IN (...)`), and completes each waiting future from that single result: 2 queries however many elements.',
    },
    {
      prompt: 'What does an OpenAPI document describe, and which API changes are breaking?',
      answer:
        'Paths and methods, parameters, request and response schemas per status code, and security schemes: used for documentation, generated clients and servers, validation and contract tests. Adding optional fields or endpoints is safe. Removing or renaming fields, changing types, or making an optional request field required breaks callers and needs a new API version.',
    },
  ],
};
