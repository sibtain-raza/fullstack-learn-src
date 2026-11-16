import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const apiEvolution: LessonSource = {
  id: 'api-evolution',
  title: 'Evolving an API: compatibility, versioning, deprecation and pagination contracts',
  level: 'Advanced',
  summary:
    'How to change a public API without breaking the clients you cannot update: what counts as a breaking change, tolerant readers, the main versioning strategies (URL, header, media type, none), a deprecation process with Sunset headers, and the pagination, ETag and bulk-operation contracts that are painful to change later.',
  objectives: [
    'Classify a change to a JSON API as breaking or backward compatible',
    'Compare URL, header and media-type versioning and choose one with reasons',
    'Run a deprecation from announcement to removal using Deprecation and Sunset headers and usage metrics',
    'Design pagination, conditional requests and an error contract that can evolve safely',
  ],
  sections: [
    {
      heading: 'Why an API is a promise you cannot easily take back',
      paragraphs: [
        'Inside one codebase you can rename a method and let the compiler fix every caller. An **API** is different: the callers are other teams, other companies and mobile apps that users have not updated in two years, and you cannot see or fix their code. Once an endpoint is public, its behaviour is a **contract**, and breaking it breaks software you do not control. That is why API design is mostly about **change**: how to add what you need without taking away what clients rely on.',
        'This matters most for three kinds of client. **Mobile apps** stay installed on old versions for years, so the server must keep supporting them. **Partner integrations** are built once by someone else and rarely revisited. And your **own front end**, deployed separately from the back end, is briefly on a different version from it during every release, which is the same problem in a small form. The rules in this lesson apply to all three.',
        'The best versioning strategy is to **need versions rarely**. Most changes can be made compatibly, and a new version is a heavy tool: two code paths to maintain, to test and to document, for as long as any client uses the old one. Treat a new version as the last resort, after you have tried to evolve the existing one.',
      ],
    },
    {
      heading: 'What breaks clients, and what does not',
      paragraphs: [
        'A change is **backward compatible** if every client written against the old behaviour still works. For JSON APIs the safe changes are: **adding a new optional field** to a response, **adding a new endpoint**, **adding an optional request parameter** with a default that preserves the old behaviour, **adding a new enum value** only if clients were told to tolerate unknown values, and **loosening** a validation rule. These are safe because well-behaved clients ignore what they do not know.',
        'The **breaking** changes are the ones that remove or alter what exists: **removing or renaming a field**, **changing a field\'s type** (a number to a string, an object to an array), **changing its meaning** (`price` from cents to dollars, which breaks silently and is the worst kind), **making an optional request field required**, **tightening validation** so previously valid input is rejected, **changing a status code or error shape** that clients branch on, **changing the default ordering or page size**, and **removing an enum value**. The silent semantic changes deserve special fear, because no schema diff will warn you and no client will crash: they will simply compute wrong numbers.',
        'Compatibility is a two-sided agreement, and the client\'s half has a name: the **tolerant reader** (Postel\'s law, "be liberal in what you accept"). Clients should **ignore unknown fields** and treat unknown enum values as a safe default instead of throwing. With Jackson, this is the `FAIL_ON_UNKNOWN_PROPERTIES = false` setting, and Spring Boot disables that failure by default. On the producer side, document the rule publicly ("we may add fields and enum values at any time") so that clients know to be tolerant. Without that statement, adding an enum value is breaking for any client with a strict switch.',
        'You can **check compatibility mechanically**. If you publish an OpenAPI description (see the API styles lesson), tools such as `oasdiff` or `openapi-diff` compare the old and new files in CI and fail the build on a breaking change, so that you find out before a client does. **Consumer-driven contract tests** (Pact, Spring Cloud Contract) go further: each client publishes the requests and response shapes it depends on, and the provider\'s build verifies that it still satisfies them. For event schemas on Kafka, a schema registry with compatibility modes plays the same role.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Compatible.java',
          code: `// v1 response, already in production
record UserV1(long id, String name, String email) {}

// COMPATIBLE: add an optional field. Old clients ignore it, new clients use it.
record UserV1b(long id, String name, String email, String avatarUrl) {}   // avatarUrl may be null

// BREAKING: rename a field. Old clients read "name" and find nothing.
record UserBad(long id, String fullName, String email) {}

// BREAKING (and silent): same field, different meaning. No compiler or schema diff will warn you.
//   v1: { "price": 1999 }    // cents
//   v2: { "price": 19.99 }   // dollars  <- every client now bills 100x less

// Making a rename compatible: expand, then contract
record UserExpand(long id,
                  String name,                  // old name kept
                  @JsonProperty("fullName") String fullName,   // new name added alongside
                  String email) {
  UserExpand(long id, String name, String email) { this(id, name, name, email); }
}
// 1. add fullName, keep name (both filled)   2. migrate clients, watch usage   3. remove name in a new version

// Tolerant reader on the client: unknown fields and enum values must not crash it
@JsonIgnoreProperties(ignoreUnknown = true)
record OrderDto(long id, @JsonSetter(nulls = Nulls.SKIP) String status) {}

enum Status { PENDING, PAID, SHIPPED, @JsonEnumDefaultValue UNKNOWN }   // needs READ_UNKNOWN_ENUM_VALUES_USING_DEFAULT_VALUE`,
        },
      ],
    },
    {
      heading: 'Versioning strategies, and when to use none',
      paragraphs: [
        '**URL versioning** puts the version in the path: `/v1/orders`, `/v2/orders`. It is the most common because it is obvious, visible in logs, easy to route at a gateway and to try in a browser, and cacheable. Its downside is that the URL, which should identify a **resource**, changes when only its representation changes, and it tends to version the whole API at once even when one endpoint changed. **Header versioning** keeps the URL stable and sends the version in a custom header (`X-API-Version: 2`) or a date, as Stripe does (`Stripe-Version: 2024-06-20`), where each account is pinned to the date it first used the API and upgrades deliberately. It is cleaner in theory but harder to test by hand, and caches must be told to vary by that header.',
        '**Media-type versioning** (content negotiation) puts it in the `Accept` header: `Accept: application/vnd.example.v2+json`. It is the purest REST reading, since one resource has several representations, but it is the least discoverable and the hardest to debug, and few public APIs use it. **Query-parameter versioning** (`?version=2`) is simple, but easy to omit and awkward for caching. And **no explicit version** is a real strategy: evolve the single API only through compatible changes (the previous section), and rely on additive growth, with a new URL for a genuinely new resource. GitHub, Stripe and Google all use a mix of these, which tells you there is no single right answer.',
        'The practical advice is to **pick one scheme, early, and apply it consistently**. For a public or partner API, `/v1/` in the path is a good default, because it is the least surprising for developers. Version **major** changes only: do not mint `v1.1`, because additive changes are not versions. Decide the granularity before you ship: if you version the whole API, a change to one endpoint forks everything; version per resource if your needs differ widely. And design the code so a new version is a **thin layer**: translate the old and the new request or response shapes at the edge (controllers and DTOs), and keep one domain model underneath, rather than copying services, or you will pay twice for every bug fix.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Versions.java',
          code: `// One domain model, versioning only at the edge
@RestController
class OrderController {
  private final OrderService orders;
  OrderController(OrderService orders) { this.orders = orders; }

  @GetMapping("/v1/orders/{id}")                    // URL versioning: obvious and gateway-friendly
  OrderV1 getV1(@PathVariable long id) { return OrderV1.from(orders.get(id)); }

  @GetMapping("/v2/orders/{id}")
  OrderV2 getV2(@PathVariable long id) { return OrderV2.from(orders.get(id)); }
}

record OrderV1(long id, String status, long totalCents) {
  static OrderV1 from(Order o) { return new OrderV1(o.id(), o.status().name(), o.total().cents()); }
}
record OrderV2(long id, String status, Money total, List<LineDto> lines) {      // richer shape, same domain object
  static OrderV2 from(Order o) { return new OrderV2(o.id(), o.status().name(), o.total(), LineDto.listOf(o)); }
}

// Header version, Stripe-style: the account is pinned to a date
@GetMapping(value = "/orders/{id}", headers = "X-API-Version=2")
OrderV2 getByHeader(@PathVariable long id) { return OrderV2.from(orders.get(id)); }`,
        },
      ],
    },
    {
      heading: 'Deprecating and removing, with evidence',
      paragraphs: [
        'Retiring something is a **process**, not a deletion. First, **announce**: document the deprecation, say what replaces it and give a date, and tell clients directly if you can identify them. Second, **signal in the response**: the `Deprecation` header (RFC 9745) says the resource is deprecated, the **`Sunset`** header (RFC 8594) gives the date it will stop working, and a `Link: <...>; rel="successor-version"` header points to the replacement. Third, **measure**: log a metric per endpoint, version and client (the API key or app id) so you know who still calls the old one, and you can contact them. Fourth, **brown out** if needed: a short, announced window in which the old endpoint returns errors, which flushes out forgotten callers while the damage is still small. Only then, **remove**, returning **410 Gone** (not 404) with a message pointing to the replacement.',
        'The most important number in the process is the **long tail**: the remaining traffic on the old version after months of notice. Mobile apps that never update, and integrations whose developers have left, will still be calling it. Decide your policy in advance (for example "12 months\' notice for partner APIs, and the minimum app version enforced for mobile") and be willing to enforce it, because an API that never retires anything accumulates versions until it cannot change at all. For mobile, add a **minimum supported version** check that returns an "upgrade required" response, so you can retire old server behaviour deliberately.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Deprecation.java',
          code: `@Component
class DeprecationFilter extends OncePerRequestFilter {
  private final MeterRegistry metrics;
  DeprecationFilter(MeterRegistry metrics) { this.metrics = metrics; }

  @Override
  protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
      throws IOException, ServletException {
    if (req.getRequestURI().startsWith("/v1/")) {
      res.setHeader("Deprecation", "true");
      res.setHeader("Sunset", "Wed, 30 Sep 2026 00:00:00 GMT");                 // when it stops working
      res.setHeader("Link", "</v2/orders>; rel=\\"successor-version\\"");        // where to go instead
      metrics.counter("api.deprecated.calls", "path", "v1", "client",
          Optional.ofNullable(req.getHeader("X-Client-Id")).orElse("unknown")).increment();   // who still uses it?
    }
    chain.doFilter(req, res);
  }
}

// After the sunset date: say it is gone for good, and point to the replacement
@GetMapping("/v1/orders/{id}")
ResponseEntity<ProblemDetail> goneV1(@PathVariable long id) {
  ProblemDetail p = ProblemDetail.forStatusAndDetail(HttpStatus.GONE, "v1 was retired on 2026-09-30. Use /v2/orders/" + id);
  return ResponseEntity.status(HttpStatus.GONE).body(p);                        // 410, not 404
}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'You cannot retire what you cannot measure',
        body: 'Tag every request with the client identity and API version in your metrics before you announce a deprecation. Without per-client usage, the sunset date is a guess and the removal is a surprise.',
      },
    },
    {
      heading: 'Contracts that are painful to change later',
      paragraphs: [
        '**Pagination** is the contract most often regretted. **Offset pagination** (`?page=3&size=20`) is simple, but it gets slower as the offset grows (the database still walks the skipped rows) and it is unstable: if rows are inserted while a client pages, items are skipped or shown twice. **Cursor (keyset) pagination** returns an opaque `next` token that encodes the last item\'s sort key, and the next page is `WHERE (created_at, id) < (:last_created, :last_id) ORDER BY created_at DESC, id DESC LIMIT 20`, which is fast at any depth and stable. Choose cursors for feeds and anything large, ship them from the start for public APIs, make the cursor **opaque** (base64 of a structure you can change) so clients cannot depend on its contents, always include a **tiebreaker column** such as the id in the sort, and cap the page size. Return the pagination data in a consistent envelope or in `Link` headers, and decide it now, because every client will code against it.',
        '**Conditional requests** save bandwidth and prevent lost updates. Return an **`ETag`** (a hash or version of the representation) on `GET`, and clients can send `If-None-Match`, getting **304 Not Modified** with no body when nothing changed. For writes, `If-Match` with the ETag makes an update fail with **412 Precondition Failed** if someone else changed the resource since the client read it, which is optimistic locking exposed over HTTP, as the isolation and locking lesson describes in the database.',
        'Other contracts worth deciding early: an **error format** that is stable and machine-readable (RFC 9457 `application/problem+json`, as the validation lesson shows) with a stable `code` that clients can switch on, since message text will change; **idempotency keys** for unsafe operations (`Idempotency-Key` on `POST /payments`, as in the idempotency lesson); **partial updates** with `PATCH` and the exact semantics for null versus absent fields; **bulk operations** that report per-item success or failure (a `207`-style envelope) instead of all-or-nothing surprises; **sorting and filtering** parameters named so that new ones can be added; and **rate-limit headers** (`RateLimit-Remaining`, `Retry-After`). Each of these is cheap to design carefully now and expensive to change after clients depend on it.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Cursor.java',
          code: `// Keyset pagination with an opaque cursor
record Cursor(Instant createdAt, long id) {
  String encode() {
    String raw = createdAt.toEpochMilli() + ":" + id;
    return Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(StandardCharsets.UTF_8));
  }
  static Cursor decode(String token) {
    String[] p = new String(Base64.getUrlDecoder().decode(token), StandardCharsets.UTF_8).split(":");
    return new Cursor(Instant.ofEpochMilli(Long.parseLong(p[0])), Long.parseLong(p[1]));
  }
}

record Page<T>(List<T> items, String next) {}

// SQL: stable, fast at any depth. The id is the tiebreaker for equal timestamps.
//   SELECT * FROM orders
//   WHERE (created_at, id) < (:createdAt, :id)
//   ORDER BY created_at DESC, id DESC
//   LIMIT :limit + 1                          -- fetch one extra to know if there is a next page

@GetMapping("/v2/orders")
Page<OrderV2> list(@RequestParam(required = false) String cursor, @RequestParam(defaultValue = "20") int limit) {
  int size = Math.min(Math.max(limit, 1), 100);                          // cap the page size
  List<Order> rows = orders.after(cursor == null ? null : Cursor.decode(cursor), size + 1);
  boolean more = rows.size() > size;
  List<Order> page = more ? rows.subList(0, size) : rows;
  String next = more ? new Cursor(page.get(size - 1).createdAt(), page.get(size - 1).id()).encode() : null;
  return new Page<>(page.stream().map(OrderV2::from).toList(), next);
}

// ETag and If-Match: update only what you last saw
@PutMapping("/v2/orders/{id}")
ResponseEntity<OrderV2> update(@PathVariable long id, @RequestHeader("If-Match") String etag, @RequestBody UpdateOrder body) {
  Order current = orders.get(id);
  if (!etagOf(current).equals(etag)) return ResponseEntity.status(HttpStatus.PRECONDITION_FAILED).build();   // 412
  return ResponseEntity.ok().eTag(etagOf(orders.update(id, body))).body(OrderV2.from(orders.get(id)));
}`,
        },
      ],
      walkthrough: {
        title: 'Retiring v1 of the orders API, step by step',
        steps: [
          '**Prepare measurement first.** Add a filter that counts calls to `/v1/` by client id and logs them. A week of data shows 14 clients: 9 internal, 3 partners and 2 unknown mobile app versions.',
          '**Ship v2** alongside v1, with the richer `OrderV2` shape and cursor pagination. Both controllers call the same `OrderService`, and only the DTO mapping differs, so a bug fix applies to both.',
          '**Announce** in the changelog and by email to the partners: v1 is deprecated, v2 replaces it, and the sunset date is six months away. Add `Deprecation`, `Sunset` and `Link: rel="successor-version"` headers to every v1 response.',
          '**Watch the metric.** Internal clients migrate in a month. Two partners move after a reminder. By the sunset date one partner and one old mobile version are still calling v1 at 3% of traffic.',
          '**Brown out** v1 for one hour on a weekday morning, announced in advance. The remaining partner notices, contacts you, and migrates within a week. For the mobile app, you raise the minimum supported version and show an upgrade prompt.',
          '**Remove.** v1 now returns **410 Gone** with a body pointing to v2. After a quiet month with near-zero traffic, you delete the v1 DTOs and controller. The domain code was never forked, so nothing else changes.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [Stripe API versioning post](https://stripe.com/blog/api-versioning) explains date-based, account-pinned versions and how they keep one code path. Google\'s [API Improvement Proposals](https://google.aip.dev/) (see AIP-180 on compatibility and AIP-158 on pagination) are the most thorough public design guide, and the [Microsoft REST API Guidelines](https://github.com/microsoft/api-guidelines) cover versioning and long-running operations. The relevant standards are [RFC 8594 (Sunset)](https://www.rfc-editor.org/rfc/rfc8594), [RFC 9745 (Deprecation)](https://www.rfc-editor.org/rfc/rfc9745) and [RFC 9457 (Problem Details)](https://www.rfc-editor.org/rfc/rfc9457). For Java, see the Spring documentation on API versioning and the Pact documentation for consumer-driven contracts.',
      ],
    },
  ],
  takeaways: [
    'An API is a contract with clients you cannot update; design for change and make new versions the last resort.',
    'Adding optional fields is safe; removing, renaming, retyping, tightening validation and changing meaning are breaking, and silent meaning changes are the worst.',
    'Clients must be tolerant readers (ignore unknown fields and enum values), and producers should say so in the documentation.',
    'Pick one versioning scheme early; `/v1/` in the path is a sound default, and version at the edge with one domain model beneath.',
    'Deprecate with evidence: headers (`Deprecation`, `Sunset`), per-client metrics, a brown-out, then 410 Gone.',
    'Decide pagination (opaque cursors), ETags, the error format and idempotency before clients depend on them.',
  ],
  recall: [
    {
      prompt: 'Name three backward-compatible and three breaking changes to a JSON response.',
      answer: 'Compatible: add an optional field, add an endpoint, add an optional request parameter. Breaking: remove or rename a field, change a field\'s type, change its meaning (cents to dollars).',
    },
    {
      prompt: 'What is a tolerant reader?',
      answer: 'A client that ignores unknown fields and treats unknown enum values safely instead of failing, so the server can add things without breaking it.',
    },
    {
      prompt: 'Compare URL versioning and header versioning in one line each.',
      answer: 'URL (`/v1/orders`): obvious, easy to route and cache, but changes the resource identifier. Header (`X-API-Version` or a date): stable URLs, harder to test by hand, and caches must vary on the header.',
    },
    {
      prompt: 'List the steps of a safe deprecation.',
      answer: 'Announce with a date, add Deprecation and Sunset headers, measure per-client usage, contact stragglers and brown out, then remove with 410 Gone.',
    },
    {
      prompt: 'Why prefer cursor pagination over offset pagination for large feeds?',
      answer: 'Offsets get slower with depth and skip or repeat items when rows are inserted. A cursor on an indexed sort key (with a tiebreaker) is fast at any depth and stable.',
    },
  ],
  exercises: [
    {
      title: 'Evolve an orders API safely',
      prompt:
        'The v1 response is `{ "id": 7, "customer": "Ana", "total": 1999 }` where total is in cents. The business needs: (1) a currency code; (2) the customer split into `firstName` and `lastName`; (3) `total` as a decimal string with the currency; (4) paging through all orders. Classify each as compatible or breaking, say what you ship in v1 now and what needs v2, write the v2 response record, and describe the headers you add to v1 and the metric you add before announcing it.',
      hints: [
        'Adding a field alongside the old one is compatible; changing the meaning or type of total is not.',
        'A split of customer into two fields can be done by adding fields now and keeping customer, then retiring customer in v2.',
        'A new representation of total belongs under a new name, not under the old one.',
        'Paging an endpoint that returned everything changes the default behaviour, so think about what the old callers expect.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'OrdersEvolution.java',
          code: `// v1, shipped now: only compatible additions. total keeps its meaning (cents).
record OrderV1(long id,
               String customer,                 // unchanged
               long total,                      // unchanged: cents
               String currency,                 // (1) new optional field: compatible
               String firstName,                // (2) new fields beside "customer": compatible
               String lastName) {}

// v2: the breaking cleanup, shipped under /v2/ with the same domain model beneath
record OrderV2(long id,
               String firstName,
               String lastName,
               MoneyDto total) {}               // (3) { "amount": "19.99", "currency": "EUR" }: a new shape needs a new version
record MoneyDto(String amount, String currency) {}

// (4) Paging: v1 keeps returning the full list (callers expect that) with a hard cap and a warning header;
//     v2 returns Page<OrderV2> with an opaque cursor and a maximum page size of 100.

// Headers on every /v1/ response, and the metric to add BEFORE announcing
//   Deprecation: true
//   Sunset: Wed, 30 Sep 2026 00:00:00 GMT
//   Link: </v2/orders>; rel="successor-version"
//   metrics.counter("api.deprecated.calls", "path", "v1", "client", clientId)`,
        },
      ],
      explanation:
        'Adding currency, firstName and lastName beside the old fields is compatible, so v1 gets them now and clients can start migrating. Changing the type and meaning of total, and removing customer, are breaking, so they wait for v2 where one clean shape is introduced. Changing v1 to paginate would alter the default behaviour for existing callers, so v1 keeps its behaviour with a cap, and v2 introduces cursors. The per-client metric is added first so that the deprecation can be measured.',
    },
  ],
  lab: {
    module: 'web',
    goal: 'A Spring Boot API with v1 and v2 controllers over one domain model, cursor pagination, ETag and If-Match handling, and deprecation headers with a per-client metric.',
    minutes: 55,
    steps: [
      'Create `OrderService` with in-memory orders, and a `/v1/orders/{id}` endpoint with the DTO from the exercise. Write a MockMvc test that pins the v1 JSON exactly, so that any accidental change fails.',
      'Add the compatible fields to v1 and confirm the pinned test still passes when it ignores unknown fields. Then add `/v2/orders` with the new shape over the same service.',
      'Add keyset pagination with an opaque cursor and a page-size cap. Insert rows between two page requests and show that no item is skipped or repeated, unlike offset paging.',
      'Add ETag on GET and `If-Match` on PUT, and tests for 304 and 412. Then add the deprecation filter and a Micrometer counter, and check the headers with curl.',
      'Optional: publish an OpenAPI file for v1 and add `oasdiff` in CI to fail when a field is removed.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'A release changes `price` from cents to dollars in the same field. No client crashes, yet invoices are wrong. Which statement describes the change?',
      [
        'A silent breaking change: the meaning changed and the type did not',
        'A compatible change, because the field name and type are unchanged',
        'A harmless change, because the JSON schema still validates fine',
        'A change that is only breaking for clients written in strict languages',
      ],
      0,
      'Changing what a field means is breaking even when its name and type stay the same, and it is the most dangerous kind because nothing fails loudly. Add a new field or a new version instead.',
      `// v1: { "price": 1999 }   // cents\n// v2: { "price": 19.99 }  // dollars`,
    ),
    q(
      undefined,
      'Which of these changes to a JSON response is backward compatible for clients that ignore unknown fields?',
      [
        'Adding an optional field called avatarUrl to the user object',
        'Renaming the field name to fullName in the user object',
        'Changing id from a number to a string in the user object',
        'Removing the email field because it is no longer displayed',
      ],
      0,
      'Adding an optional field is safe for tolerant readers. Renaming, retyping and removing all break clients that read the old shape.',
    ),
    q(
      'Which is better',
      'You are shipping a public partner API and want the least surprising versioning scheme. Which is the most common default?',
      [
        'A major version in the URL path, such as /v1/orders',
        'A new minor version in the URL for every additive change',
        'A version number hidden in a cookie set by the first call',
        'No versioning and no compatibility rules for any change',
      ],
      0,
      'A major version in the path is visible, easy to route and to test, and the most familiar to developers. Minor versions for additive changes are unnecessary, because additive changes are compatible.',
    ),
    q(
      'Predict the output',
      'The first page returned 3 items with `next = cursor(created=100, id=7)`. A new order with created=150 is inserted before the client asks for page 2. Which statement is true under keyset pagination?',
      [
        'Page 2 is unaffected: it continues after (100, 7) with no skip or repeat',
        'Page 2 repeats the last item of page 1 because the offset has moved',
        'Page 2 skips an order because the table grew since page 1 was read',
        'Page 2 fails with an error because the cursor no longer matches',
      ],
      0,
      'A keyset cursor says "continue after this sort key", so rows inserted at the newer end do not shift the position. With offsets, an insertion moves every later row and causes repeats or skips.',
      `// SELECT * FROM orders\n// WHERE (created_at, id) < (:createdAt, :id)\n// ORDER BY created_at DESC, id DESC LIMIT 3`,
    ),
    q(
      undefined,
      'After the sunset date, what should a retired endpoint return?',
      [
        '410 Gone, with a body that points to the replacement',
        '404 Not Found, as if the endpoint had never existed',
        '200 OK with an empty body so that old clients keep running',
        '500 Internal Server Error to make clients notice quickly',
      ],
      0,
      '410 Gone tells clients the resource existed and was deliberately removed, and a message pointing to the replacement helps them migrate. 404 is ambiguous and 500 is a server fault.',
    ),
    q(
      undefined,
      'A client updates an order with `If-Match: "v3"`, but another user has already saved version 4. What does a correct server return?',
      [
        '412 Precondition Failed, so the client re-reads before retrying',
        '200 OK, applying the update on top of version 4 silently',
        '409 Conflict with the new version of the order applied',
        '304 Not Modified because the resource has changed',
      ],
      0,
      '`If-Match` makes a write conditional on the version the client saw. When the version no longer matches, the server refuses with 412, which prevents a lost update.',
    ),
  ],
};
