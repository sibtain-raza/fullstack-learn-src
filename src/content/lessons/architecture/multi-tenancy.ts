import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const multiTenancy: LessonSource = {
  id: 'multi-tenancy',
  title: 'Multi-tenancy: serving many customers from one system',
  level: 'Advanced',
  summary:
    'How SaaS products isolate customers (tenants): the three database models (shared tables, schema per tenant, database per tenant), carrying the tenant through a request in Spring, making a cross-tenant leak structurally hard with Postgres row-level security, and the noisy-neighbour, migration and compliance problems that come with scale.',
  objectives: [
    'Choose between shared tables, a schema per tenant and a database per tenant for a given product',
    'Resolve the tenant from a request and carry it safely through code and threads',
    'Enforce isolation at the database with a tenant column and row-level security',
    'Explain noisy neighbours, per-tenant limits, schema migrations and data residency',
  ],
  sections: [
    {
      heading: 'What multi-tenancy is, and why one bug is a breach',
      paragraphs: [
        'A **tenant** is a customer organisation that uses your product: a company with its own users, data and settings. **Multi-tenancy** means one running system serves many tenants, so that costs are shared and every customer gets updates at once. It is the basis of most B2B SaaS. The alternative, **single-tenant**, deploys a separate stack per customer: stronger isolation and easy customisation, but each tenant adds operations cost, so it is usually reserved for large or regulated customers who pay for it.',
        'The defining risk is **isolation**. In a multi-tenant system, a single missing `WHERE tenant_id = ?` shows one company\'s invoices to another. That is not an ordinary bug, it is a data breach with contractual and legal consequences, and it is the most feared failure in the field. So the central design question is not "how do we store tenant data", but "**how do we make a cross-tenant read structurally hard to write**", so that safety does not depend on every developer remembering a filter in every query.',
        'There is a second question, equally important: **fairness**. Tenants share CPU, connections and disk, so one tenant running a huge export can slow every other. This is the **noisy neighbour** problem, and the answer is limits and, for the biggest tenants, dedicated capacity. A good multi-tenant design handles both isolation of data and isolation of performance.',
      ],
    },
    {
      heading: 'Three ways to store tenant data',
      paragraphs: [
        '**Shared tables with a tenant column** (the "pool" model) puts every tenant in the same tables, and each row carries a `tenant_id`. It is the cheapest to run and scale to thousands of tenants, schema changes happen once, and cross-tenant reporting for your own team is easy. Its weaknesses are the ones above: isolation depends on every query filtering correctly, a large tenant can dominate indexes and I/O, and restoring one tenant from a backup is painful, since their rows are mixed with everyone else\'s. Every table gets a `tenant_id`, and every **unique constraint and index** must include it (`UNIQUE (tenant_id, email)`, not `UNIQUE (email)`), otherwise two tenants cannot both have a user with the same email.',
        '**A schema per tenant** (one Postgres database, one schema per customer) gives each tenant its own set of tables inside a shared database. Isolation is stronger, since queries run against the tenant\'s own schema, per-tenant backup and restore is simpler, and per-tenant customisation is possible. The cost is operational: thousands of schemas make migrations slow (you must apply each change to every schema), and catalog and connection overhead grow. It suits tens to a few hundred tenants.',
        '**A database per tenant** (the "silo" model) gives each tenant a dedicated database, or even a dedicated instance. Isolation is the strongest, you can place a tenant in a specific region for data residency, tune or scale it alone, and a noisy neighbour cannot happen at the database. It is also the most expensive and the hardest to operate: connection management, migrations and monitoring all multiply by the number of tenants. It fits few, large, high-value or regulated tenants.',
        'Real products are usually **hybrid**: most customers in a shared pool, with large or regulated ones promoted to their own schema or database, and the application resolving each tenant to the right place through a **tenant catalogue** table. Choose the starting model from the product: thousands of small self-serve customers point to shared tables, while a handful of banks point to a database each. And keep the tenant identifier in the code from day one, because adding multi-tenancy to a system that assumes one customer is a painful rewrite.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'shared-tables.sql',
          code: `-- Shared tables: tenant_id on every row, and in every unique constraint and index
CREATE TABLE tenants (
  id   uuid PRIMARY KEY,
  name text NOT NULL,
  plan text NOT NULL DEFAULT 'free'
);

CREATE TABLE users (
  id        uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  email     text NOT NULL,
  UNIQUE (tenant_id, email)                  -- unique PER TENANT, not globally
);
CREATE INDEX users_tenant_idx ON users (tenant_id, created_at);   -- tenant first: every query filters on it

-- Make a missing filter impossible to exploit: row-level security (Postgres)
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;           -- applies to the table owner too
CREATE POLICY tenant_isolation ON users
  USING (tenant_id = current_setting('app.tenant_id')::uuid);

-- The application sets the tenant on each connection/transaction:
--   SET LOCAL app.tenant_id = '2f6d...';
-- Now "SELECT * FROM users" returns only that tenant's rows, even if the code forgot WHERE tenant_id.`,
        },
      ],
    },
    {
      heading: 'Carrying the tenant through a request',
      paragraphs: [
        'First, **resolve the tenant** at the edge of each request, from something the client cannot forge. Good sources are a claim in the **verified JWT** (a `tenant_id` claim that the identity provider put there), or the **subdomain** (`acme.app.com`) checked against the user\'s membership. A `X-Tenant-Id` header or a request parameter sent by the client must never be trusted on its own, because a user could change it to read another tenant: always verify that the authenticated user actually belongs to the tenant they ask for. Put this in one **filter or interceptor**, run early, that rejects the request when no valid tenant can be resolved.',
        'Then **carry it** with the request. In a thread-per-request server the usual mechanism is a `ThreadLocal` (or Java\'s `ScopedValue`) that holds a `TenantContext` set by the filter and **cleared in a `finally`** block. Clearing matters: servers reuse threads, so a tenant left on a thread would leak into the next request, which is a cross-tenant bug of the worst kind. The same discipline applies to **async work**: `@Async` methods, executors and scheduled jobs run on other threads that do not inherit your `ThreadLocal`, so the tenant must be passed explicitly (capture it and set it in a task decorator) or the job runs with no tenant or the wrong one. With virtual threads, `ScopedValue` is the safer model. Events and queue messages need the tenant in their **payload or headers**, and the consumer must set the context before touching data.',
        'Finally, **apply it at the data layer so developers cannot forget.** With the shared-table model, there are three layers of defence. Hibernate\'s `@TenantId` annotation (6.x) adds the tenant column to inserts and filters every query automatically, and a `CurrentTenantIdentifierResolver` bean supplies the value. Spring Data repositories then need no tenant parameter. Under that, **Postgres row-level security** enforces the same rule inside the database, using a session setting such as `app.tenant_id` set with `SET LOCAL` at the start of each transaction, so even a hand-written native query is filtered. And in tests, add a **cross-tenant test**: create data for tenants A and B, authenticate as A, and assert that every endpoint returns nothing from B and that fetching B\'s id directly returns 404, not 403 (which would confirm it exists). For the schema- and database-per-tenant models, a routing `DataSource` picks the connection or `search_path` from the same context.',
      ],
      code: [
        {
          lang: 'java',
          file: 'TenantFilter.java',
          code: `public final class TenantContext {
  private static final ThreadLocal<UUID> CURRENT = new ThreadLocal<>();
  public static void set(UUID tenantId) { CURRENT.set(tenantId); }
  public static UUID require() {
    UUID id = CURRENT.get();
    if (id == null) throw new IllegalStateException("No tenant in context");   // fail closed, never default
    return id;
  }
  public static void clear() { CURRENT.remove(); }
}

@Component
class TenantFilter extends OncePerRequestFilter {
  @Override
  protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
      throws IOException, ServletException {
    Authentication auth = SecurityContextHolder.getContext().getAuthentication();
    UUID tenantId = tenantFromVerifiedToken(auth);          // a claim the identity provider signed
    if (tenantId == null) { res.sendError(HttpServletResponse.SC_FORBIDDEN, "No tenant"); return; }
    TenantContext.set(tenantId);
    try {
      chain.doFilter(req, res);
    } finally {
      TenantContext.clear();                                // threads are reused: never leave a tenant behind
    }
  }
}

// Hibernate: every insert gets the tenant and every query is filtered automatically
@Entity
class Invoice {
  @Id UUID id;
  @TenantId String tenantId;          // set and filtered by Hibernate from the resolver below
  BigDecimal amount;
}

@Component
class TenantResolver implements CurrentTenantIdentifierResolver<String> {
  public String resolveCurrentTenantIdentifier() { return TenantContext.require().toString(); }
  public boolean validateExistingCurrentSessions() { return true; }
}

// Async work does not inherit the ThreadLocal: pass the tenant explicitly
class TenantAwareExecutor implements Executor {
  private final Executor delegate;
  TenantAwareExecutor(Executor delegate) { this.delegate = delegate; }
  public void execute(Runnable task) {
    UUID tenant = TenantContext.require();                  // captured on the submitting thread
    delegate.execute(() -> {
      TenantContext.set(tenant);
      try { task.run(); } finally { TenantContext.clear(); }
    });
  }
}`,
        },
      ],
      walkthrough: {
        title: 'Following a request from tenant "acme" through the system',
        steps: [
          'The browser calls `GET /invoices` with a bearer token. The security filter verifies the signature and expiry, so the claims (including `tenant_id = acme`) can be trusted.',
          'The `TenantFilter` reads `tenant_id` from the **verified** token, not from a header the client could change, and stores it in `TenantContext`. If it is missing it answers 403 immediately.',
          'The controller calls `InvoiceRepository.findAll()`. Hibernate\'s `@TenantId` support asks the resolver for the current tenant and adds `WHERE tenant_id = acme` to the SQL. The developer wrote no filter.',
          'Before the first statement of the transaction, the connection runs `SET LOCAL app.tenant_id = \'acme\'`. If someone later writes a native query that forgets the filter, **row-level security** still returns only acme\'s rows.',
          'The service also submits a background export. The `TenantAwareExecutor` captures "acme" on the request thread and sets it on the worker thread before the task runs, then clears it afterwards. Without that, the worker would have no tenant, or one left over from a different request.',
          'The response is sent and the `finally` block clears the `ThreadLocal`. The next request on this thread starts with no tenant, so a failure to resolve one fails closed. A test authenticates as tenant "globex", asks for acme\'s invoice id, and expects 404.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Never trust a tenant id that the client sends',
        body: 'Take the tenant from a verified token or a checked subdomain, and verify membership. A tenant id in a header or query parameter is just a request to read someone else\'s data until proven otherwise.',
      },
    },
    {
      heading: 'Noisy neighbours, migrations and compliance',
      paragraphs: [
        'Shared resources need **per-tenant limits**. Apply rate limits keyed by tenant (a token bucket per tenant id, as in the building-for-scale lesson), cap concurrent requests and background jobs per tenant, and put tenant ids in your **metrics and logs** so you can see who is consuming capacity. Offer **plans** with different quotas, and move a tenant that outgrows the pool to dedicated capacity. Queues are a classic trap: one tenant enqueuing a million jobs can starve everyone else, so use **per-tenant queues** or fair scheduling instead of a single shared FIFO.',
        '**Schema migrations** behave differently per model. With shared tables you migrate once, but a table with billions of rows from all tenants makes some changes dangerous, so follow the expand-and-contract rules of the migrations lesson. With schema- or database-per-tenant, a migration is a **loop over every tenant**: run it in batches, record per-tenant status, make it idempotent so a rerun is safe, and accept that for a while tenants are at different versions, so the application must work with both. Tools such as Flyway and Liquibase can be driven per schema or database.',
        '**Compliance and operations** complete the picture. **Data residency** (GDPR, or national rules) can require that a tenant\'s data stays in a region, which pushes towards a database or stack per region, with the tenant catalogue pointing to the right one. **Deleting a tenant** (offboarding, the right to erasure) must remove their rows from tables, search indexes, caches, object storage and backups, which is trivial for a database per tenant and a long checklist for shared tables, so plan the deletion path early. **Per-tenant encryption keys** let you make a tenant\'s data unreadable by deleting their key, and some enterprise customers will ask for them. Finally, **test isolation continuously**: the cross-tenant test belongs in CI, and a periodic job that scans for rows with a missing or mismatching tenant is cheap insurance.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'AWS\'s [SaaS Lens](https://docs.aws.amazon.com/wellarchitected/latest/saas-lens/saas-lens.html) and the [SaaS tenant isolation strategies whitepaper](https://docs.aws.amazon.com/whitepapers/latest/saas-architecture-fundamentals/tenant-isolation.html) describe the pool, bridge and silo models. The PostgreSQL manual covers [row security policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html), and the Hibernate documentation covers [multitenancy](https://docs.jboss.org/hibernate/orm/6.4/userguide/html_single/Hibernate_User_Guide.html#multitenacy) including `@TenantId`. For the concept, Microsoft\'s [multitenant architecture guidance](https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/overview) is a solid, vendor-neutral read.',
      ],
    },
  ],
  takeaways: [
    'Multi-tenancy shares one system among customers; the defining risk is data leaking across tenants, so make leaks structurally hard.',
    'Shared tables are cheapest, a schema per tenant isolates more, a database per tenant isolates most; real products are often hybrid.',
    'Put `tenant_id` in every table, every unique constraint and every index, tenant first.',
    'Resolve the tenant from a verified token or subdomain, never a client header, carry it in a context, and clear it in `finally`.',
    'Async work does not inherit ThreadLocals: pass the tenant explicitly and put it in event and message payloads.',
    'Enforce isolation twice (Hibernate `@TenantId` and Postgres row-level security) and add a cross-tenant test to CI.',
  ],
  recall: [
    {
      prompt: 'Compare the three tenant data models in one line each.',
      answer: 'Shared tables: cheapest, easiest to scale, weakest isolation. Schema per tenant: stronger isolation, migrations loop over schemas. Database per tenant: strongest isolation and residency control, highest cost and operations load.',
    },
    {
      prompt: 'Why must a unique constraint on email include the tenant id?',
      answer: 'Otherwise two tenants cannot both have a user with the same email. Uniqueness should be per tenant: `UNIQUE (tenant_id, email)`.',
    },
    {
      prompt: 'Where should the tenant id come from, and where must it never come from?',
      answer: 'From a verified token claim or a checked subdomain with a membership check. Never trust a header or parameter the client can set.',
    },
    {
      prompt: 'Why clear the tenant ThreadLocal in a finally block, and why do async tasks need care?',
      answer: 'Servers reuse threads, so a leftover tenant leaks into the next request. Async executors run on other threads that do not inherit the ThreadLocal, so the tenant must be captured and set explicitly.',
    },
    {
      prompt: 'What is a noisy neighbour, and how do you contain it?',
      answer: 'One tenant using a disproportionate share of shared resources and slowing the others. Contain it with per-tenant rate limits, quotas, per-tenant queues and dedicated capacity for the largest tenants.',
    },
  ],
  exercises: [
    {
      title: 'Make a shared-table app tenant-safe',
      prompt:
        'A Spring Boot app stores `projects(id, name)` in one table for all customers, and the controller does `repo.findAll()` and `repo.findById(id)` with no tenant handling. (1) Change the schema so that project names are unique per tenant and queries by tenant are fast. (2) Add row-level security and say what must happen at the start of each transaction. (3) Write the filter that resolves the tenant from a verified JWT claim and clears it afterwards. (4) Write the cross-tenant test that proves tenant B cannot read tenant A\'s project, including by id.',
      hints: [
        'Add tenant_id, put it first in the index, and include it in the unique constraint.',
        'Row-level security needs a policy that compares tenant_id to a session setting, plus FORCE so the table owner is not exempt.',
        'The filter must run after authentication, read the claim from the verified principal, and clear in finally.',
        'For the id lookup, assert 404 so that the response does not reveal that the project exists.',
      ],
      solution: [
        {
          lang: 'sql',
          file: 'projects.sql',
          code: `ALTER TABLE projects ADD COLUMN tenant_id uuid NOT NULL;
ALTER TABLE projects ADD CONSTRAINT projects_name_per_tenant UNIQUE (tenant_id, name);
CREATE INDEX projects_tenant_idx ON projects (tenant_id, id);

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON projects
  USING (tenant_id = current_setting('app.tenant_id')::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);   -- also blocks inserting into another tenant

-- At the start of every transaction, from the application:
--   SET LOCAL app.tenant_id = '<tenant uuid from TenantContext>';`,
        },
        {
          lang: 'java',
          file: 'ProjectIsolationTest.java',
          code: `@SpringBootTest @AutoConfigureMockMvc
class ProjectIsolationTest {
  @Autowired MockMvc mvc;
  @Autowired ProjectService projects;

  @Test void tenantBCannotSeeTenantAProjects() throws Exception {
    UUID a = UUID.randomUUID(), b = UUID.randomUUID();
    UUID projectOfA = TenantContext.runAs(a, () -> projects.create("Secret launch").id());

    // list: B sees nothing
    mvc.perform(get("/projects").with(jwt().jwt(j -> j.claim("tenant_id", b.toString()))))
       .andExpect(status().isOk())
       .andExpect(jsonPath("$").isEmpty());

    // direct id: 404, not 403, so existence is not revealed
    mvc.perform(get("/projects/" + projectOfA).with(jwt().jwt(j -> j.claim("tenant_id", b.toString()))))
       .andExpect(status().isNotFound());
  }
}`,
        },
      ],
      explanation:
        'The unique constraint and the index both lead with tenant_id. Row-level security with FORCE and WITH CHECK protects reads and writes inside the database even if a query forgets its filter, as long as the app sets app.tenant_id at the start of each transaction. The test checks both the list and the id lookup, and expects 404 so the response does not confirm that the project exists.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'A Spring Boot and Postgres service where tenant isolation is enforced by Hibernate and by row-level security, with a cross-tenant test and a tenant-aware executor.',
    minutes: 60,
    steps: [
      'Create a `projects` table without any tenant handling, and a controller that lists and reads projects. Insert rows for two tenants and show with curl that either can read the other\'s data.',
      'Add `tenant_id`, the per-tenant unique constraint and the index, and enable row-level security with the policy from the lesson. Connect as a non-owner role and confirm that a query without `SET LOCAL` returns nothing.',
      'Add the `TenantFilter`, `TenantContext` and `@TenantId`, so that repository calls need no tenant argument, and make the connection run `SET LOCAL app.tenant_id` at the start of each transaction.',
      'Write the cross-tenant tests for the list and the id lookup. Then submit an `@Async` job and confirm it fails without the `TenantAwareExecutor` and passes with it.',
      'Add a per-tenant rate limit (a token bucket keyed by tenant id) and show one tenant being throttled while the other is not.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Two companies both want a user with the email `admin@example.com`, and the second signup fails. What is the likely cause?',
      [
        'The unique constraint is on email alone, not on tenant and email',
        'The tenant id column is missing its NOT NULL constraint here',
        'The email column should use a case-insensitive type to compare',
        'The index on the users table should be a hash index instead',
      ],
      0,
      'Uniqueness must be per tenant. `UNIQUE (email)` makes emails unique across all customers, so the second company cannot reuse the address. Use `UNIQUE (tenant_id, email)`.',
      `CREATE TABLE users (\n  id uuid PRIMARY KEY,\n  tenant_id uuid NOT NULL,\n  email text NOT NULL UNIQUE\n);`,
    ),
    q(
      undefined,
      'Which source is the safest for the tenant id of an API request?',
      [
        'A claim in a verified JWT, checked against the user\'s membership',
        'An X-Tenant-Id header sent by the client with each request',
        'A tenant query parameter added by the front-end application',
        'A cookie named tenant that the browser stores for each session',
      ],
      0,
      'Anything the client can set can be changed to read another tenant. A claim in a token that the identity provider signed, plus a membership check, cannot be forged.',
    ),
    q(
      'Spot the bug',
      'After a deploy, some users occasionally see another company\'s data. What is the most likely cause in this filter?',
      [
        'The ThreadLocal is never cleared, so a reused thread keeps the old tenant',
        'The filter runs after the controller, so the tenant is set too late',
        'The tenant is stored in a static final field instead of a ThreadLocal',
        'The filter calls chain.doFilter before it reads the tenant claim',
      ],
      0,
      'Servers reuse threads. Without a `finally` that clears the context, a request with no resolved tenant can inherit the previous request\'s tenant, which leaks data across tenants.',
      `void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain) throws IOException, ServletException {\n  TenantContext.set(tenantFromToken(req));\n  chain.doFilter(req, res);\n}`,
    ),
    q(
      'Which is better',
      'A startup expects 5,000 small self-serve customers and wants the lowest cost per tenant. Which model fits best?',
      [
        'Shared tables with a tenant_id column and row-level security',
        'A separate database instance for every customer account',
        'A separate schema for each customer in one big database',
        'A separate deployment of the whole stack for each customer',
      ],
      0,
      'Thousands of small tenants make per-tenant schemas or databases too expensive to migrate and operate. Shared tables with strict isolation controls are cheapest, and large customers can be promoted later.',
    ),
    q(
      undefined,
      'An `@Async` report job runs for tenant A but fails with "No tenant in context". Why?',
      [
        'The worker thread does not inherit the ThreadLocal from the request thread',
        'Async methods are not allowed to read data from any database table',
        'The tenant id was removed from the token before the job was submitted',
        'Spring clears every ThreadLocal when the controller method returns',
      ],
      0,
      'A ThreadLocal belongs to one thread. An executor runs the task on another thread, so the tenant must be captured at submission and set explicitly (a tenant-aware executor or task decorator).',
    ),
    q(
      undefined,
      'Tenant B requests the id of a project that belongs to tenant A. Which response is best?',
      [
        '404 Not Found, which does not confirm that the project exists',
        '403 Forbidden, which tells B that the project exists elsewhere',
        '200 OK with an empty body so that the client does not retry it',
        '500 Internal Server Error because the lookup was not permitted',
      ],
      0,
      'A 403 confirms the resource exists in another tenant, which leaks information. Treat other tenants\' resources as nonexistent and return 404.',
    ),
  ],
};
