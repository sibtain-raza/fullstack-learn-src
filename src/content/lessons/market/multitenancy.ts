import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const multitenancy: LessonSource = {
  id: 'mk-multitenancy',
  title: 'Many sellers, one system: tenant isolation with PostgreSQL row-level security',
  level: 'Advanced',
  summary:
    'Make it structurally impossible for one seller to see another seller\'s private data: compare isolation models, enforce it in the database with row-level security keyed on a transaction-local setting, and test the failure modes (a forgotten filter, a pooled connection that remembers the wrong tenant, a superuser that ignores policies).',
  objectives: [
    'Compare tenant isolation models: a column, separate schemas, separate databases, and what each costs',
    'Enable row-level security with USING and WITH CHECK policies and a transaction-local tenant setting',
    'Show that isolation fails closed when the tenant is not set and survives a forgotten WHERE clause',
    'Avoid the pooled-connection leak and the superuser bypass, and run the application as an ordinary role',
  ],
  sections: [
    {
      heading: 'What multi-tenant means here, and the isolation models',
      paragraphs: [
        'A **tenant** is a customer whose data must be kept apart from every other customer\'s while they all share one running system. In the marketplace the tenants are **sellers**: each has private records (earnings, payouts, customer lists, settings) that no other seller may see, even though thousands of sellers use the same servers and the same database. Public data such as the product catalog is shared by design; the **private** data is what needs isolation, and a leak between tenants is among the most damaging bugs a business can have, because it is a breach of trust affecting many customers at once.',
        'There are three common models. **A shared table with a tenant column**: every private table has a `seller_id`, and every query says `WHERE seller_id = $1`. It is the cheapest to run (one schema, one migration, easy cross-tenant reporting) and the easiest to get wrong, because isolation depends on **every query of every developer, forever**, including the one written at 5 pm on a Friday. **A schema per tenant**: the same tables repeated in a separate PostgreSQL schema for each seller, selected with `search_path`. Stronger separation, but migrations must run once per tenant, and thousands of schemas strain the catalog. **A database per tenant**: the strongest isolation, per-tenant backup and restore, and noisy-neighbour control, at the highest operational cost, so it suits a small number of large customers (an enterprise product), not a marketplace with many small sellers.',
        'For a marketplace, the shared tables with a tenant column are the realistic choice, which makes the weakness of that model the problem to solve. The solution is to stop relying on every developer to remember the filter and let the **database enforce** it. PostgreSQL has a feature for exactly this: **row-level security** (RLS).',
      ],
    },
    {
      heading: 'Row-level security: policies the database enforces',
      paragraphs: [
        'With RLS you attach a **policy** to a table that decides which rows a session may see (`USING`) and which rows it may write (`WITH CHECK`). The policy is a SQL expression, and it is applied **to every statement**, whatever the query says. The marketplace ledger table, `seller_ledger`, has one: `seller_id = nullif(current_setting(\'app.seller_id\', true), \'\')::uuid`. The setting `app.seller_id` is a custom variable the application sets for the current transaction. A query like `SELECT * FROM seller_ledger` with **no WHERE clause at all** therefore returns only the current seller\'s rows. The code that lists a ledger has no seller filter in it; the policy supplies it.',
        'We tested the behaviours that matter. **Isolation**: seller A inserts two lines and seller B one; each lists their own with no WHERE clause, A sees 2 and B sees 1. **Fail closed**: a query on a connection where nobody set a tenant returns **0 rows**, not everything. The reason is in the policy: with the setting absent `current_setting(..., true)` returns NULL, the comparison `seller_id = NULL` is not true, and no row matches. A forgotten setting hides data instead of exposing it, which is the right way for a security mechanism to fail. **Writes**: seller B runs `UPDATE seller_ledger SET amount_cents = 0` and a `DELETE` with no WHERE clause: **0 rows** change, because A\'s rows are invisible to B. And B trying to `INSERT` a row naming A as the owner is refused with `new row violates row-level security policy for table "seller_ledger"` (SQLSTATE 42501), thanks to `WITH CHECK`.',
        'Two statements in the migration make it solid. `ENABLE ROW LEVEL SECURITY` turns policies on; `FORCE ROW LEVEL SECURITY` applies them even to the table\'s **owner**, which would otherwise be exempt. Remember that RLS never applies to **superusers** or to roles with `BYPASSRLS`. The test creates the data as the superuser and shows the superuser sees all rows, which is exactly why the **application must not connect as a superuser or as the table owner**. It connects as an ordinary role (`market_app`, `NOSUPERUSER NOBYPASSRLS`) granted only the privileges it needs.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'internal/db/migrations/015_seller_ledger.sql',
          code: `ALTER TABLE seller_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE seller_ledger FORCE ROW LEVEL SECURITY;

-- With no tenant set, current_setting(..., true) is NULL, the comparison is NULL, and no row matches: fail closed.
CREATE POLICY seller_isolation ON seller_ledger
    USING      (seller_id = nullif(current_setting('app.seller_id', true), '')::uuid)
    WITH CHECK (seller_id = nullif(current_setting('app.seller_id', true), '')::uuid);

CREATE ROLE market_app LOGIN PASSWORD '...' NOSUPERUSER NOBYPASSRLS;
GRANT SELECT, INSERT, UPDATE, DELETE ON seller_ledger TO market_app;`,
        },
      ],
      walkthrough: {
        title: 'A request for seller B\'s ledger',
        steps: [
          'The request is authenticated and the verified seller id (B) is known from the token. The handler calls `tenant.List(ctx, pool, B)`.',
          '`tenant.Do` begins a transaction and runs `SELECT set_config(\'app.seller_id\', $1, true)` with B\'s id as a bound parameter. The final `true` makes the setting local to this transaction.',
          'Inside the transaction the code runs `SELECT id, kind, amount_cents FROM seller_ledger ORDER BY id`. There is no WHERE clause; PostgreSQL adds the policy predicate `seller_id = B` to the plan itself.',
          'Only B\'s rows come back. If a developer had written `SELECT * FROM seller_ledger WHERE seller_id = $1` with A\'s id, the policy would still limit it to B and return nothing.',
          'The transaction commits, and the setting disappears with it, so the pooled connection carries no memory of B into the next request.',
        ],
      },
    },
    {
      heading: 'The traps: pooled connections, session settings and operations',
      paragraphs: [
        'The most dangerous mistake is **where the setting lives**. Connection pools reuse one database connection for many requests. If you set the tenant with a **session-level** `SET app.seller_id = \'A\'` (or `set_config(..., false)`), the value stays on the connection after the request ends, and the next request that borrows it, for a different seller who forgot to set theirs, **inherits seller A\'s identity**. Our test uses a pool with a **single connection** to make this deterministic: after a request that used the safe transaction-local setting, the next query saw 0 rows; after a request that used the session-level setting, the next query saw **1 row it never asked for**, the other seller\'s data. The fix is to use `set_config(..., true)` inside a transaction, as `tenant.Do` does, so the setting is cleared at commit or rollback.',
        'Other practical points. **Pass the tenant as a bound parameter** to `set_config`, never by building SQL text, so a hostile value cannot inject. **Reject an empty tenant** in code (`ErrNoTenant`) so a missing id fails loudly rather than relying only on the fail-closed policy. **Keep the tenant id out of the request body**: it comes from the verified token (the gateway headers), exactly like the ownership rule in the authorization lesson. RLS is the **second line of defence**, not a licence to skip the first: keep the explicit `WHERE` clauses and ownership checks, because RLS then catches the day one is forgotten.',
        'Costs and limits. Policies are evaluated for every statement, so keep them **simple** and **index the tenant column** (`(seller_id, created_at DESC)`), because the planner adds the predicate and a missing index turns every ledger read into a full scan. Cross-tenant work (platform reports, support tooling, migrations) needs a deliberate path: a separate role with `BYPASSRLS` used only by those jobs, never by request handlers, and audited. Test every table you protect with the same tests: isolation, fail closed, write refusal, and a pool-reuse check, and run them **as the application role**, because a test that connects as a superuser proves nothing, as the last test shows. Finally, **log** the tenant id on every request so a suspected leak can be traced, and watch for queries that run without one.',
      ],
      callout: {
        tone: 'warn',
        title: 'Test as the role you run as',
        body: 'The most common RLS failure is a perfectly good policy that never applies because the application connects as the table owner or a superuser. Your tests, your migrations and your application should each connect as the role they will really use, and one test should assert that the application role is neither a superuser nor able to bypass RLS.',
      },
    },
  ],
  takeaways: [
    'Tenant isolation models range from a tenant column to a database per tenant; a marketplace with many small sellers uses shared tables, so the filter must not depend on every developer.',
    'Row-level security attaches a USING and WITH CHECK policy to a table and applies it to every statement, so a query with no WHERE clause still sees only its tenant\'s rows.',
    'With the tenant unset, the policy matches nothing: it fails closed, and writes naming another tenant are refused (SQLSTATE 42501).',
    'Set the tenant with set_config(..., true) inside a transaction so it never leaks to the next request on a pooled connection; a session-level setting leaked another seller\'s row in our test.',
    'The application must connect as an ordinary role, since superusers and BYPASSRLS roles ignore policies; index the tenant column, give cross-tenant jobs their own audited role, and test as the real role.',
  ],
  recall: [
    {
      prompt: 'Why is the shared-table-with-a-tenant-column model risky without row-level security?',
      answer: 'Isolation depends on every query of every developer including the tenant filter, so one forgotten WHERE clause leaks data between customers.',
    },
    {
      prompt: 'What does it mean that row-level security fails closed?',
      answer: 'If the tenant setting is missing, the policy compares to NULL and matches no rows, so a forgotten setting hides data instead of exposing it.',
    },
    {
      prompt: 'Why use set_config(..., true) in a transaction rather than a session-level SET?',
      answer: 'A session setting stays on the pooled connection and the next request inherits it. A transaction-local setting is cleared at commit or rollback.',
    },
    {
      prompt: 'Why must the application not connect as a superuser or the table owner?',
      answer: 'Superusers and BYPASSRLS roles ignore policies entirely, and without FORCE the owner is exempt too, so the policy would never apply.',
    },
  ],
  exercises: [
    {
      title: 'Protect the payouts table and prove it',
      prompt:
        'Add a `seller_payouts (id, seller_id, amount_cents, status)` table with RLS exactly like the ledger, and a `tenant.PendingPayouts(ctx, pool, sellerID)` that lists only that seller\'s payouts with no WHERE clause on the seller. Write tests, **as the `market_app` role**: each seller sees only their own payouts; a query with no tenant sees nothing; another seller\'s UPDATE changes 0 rows; and add a test that asserts `market_app` is neither a superuser nor `BYPASSRLS` by querying `pg_roles`.',
      hints: [
        'Copy the policy: `USING (seller_id = nullif(current_setting(\'app.seller_id\', true), \'\')::uuid)` and the same `WITH CHECK`.',
        'Grant the app role SELECT, INSERT, UPDATE and DELETE on the table and USAGE on its sequence.',
        'The role check is `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = \'market_app\'`; both must be false.',
      ],
      solution: [
        {
          lang: 'sql',
          file: 'internal/db/migrations/016_seller_payouts.sql',
          code: `-- +goose Up
CREATE TABLE seller_payouts (
    id           bigserial PRIMARY KEY,
    seller_id    uuid   NOT NULL REFERENCES users (id),
    amount_cents bigint NOT NULL CHECK (amount_cents > 0),
    status       text   NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid'))
);
CREATE INDEX seller_payouts_seller_idx ON seller_payouts (seller_id);

ALTER TABLE seller_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE seller_payouts FORCE ROW LEVEL SECURITY;
CREATE POLICY seller_isolation ON seller_payouts
    USING      (seller_id = nullif(current_setting('app.seller_id', true), '')::uuid)
    WITH CHECK (seller_id = nullif(current_setting('app.seller_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON seller_payouts TO market_app;
GRANT USAGE ON SEQUENCE seller_payouts_id_seq TO market_app;

-- +goose Down
DROP POLICY seller_isolation ON seller_payouts;
DROP TABLE seller_payouts;`,
        },
      ],
      explanation:
        'Every protected table repeats the same pattern: tenant column, index, ENABLE and FORCE, a USING and WITH CHECK policy, and grants to the ordinary role. The role-attribute test guards against the silent failure of connecting as a role that bypasses policies.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A private seller_ledger table in your marketplace protected by row-level security, an application role that cannot bypass it, and tests (run as that role) for isolation without a WHERE clause, failing closed, refused cross-tenant writes, no leak on a single-connection pool, and the superuser bypass.',
    minutes: 120,
    steps: [
      'Write migration 015: the table, the index, ENABLE and FORCE row level security, the policy with USING and WITH CHECK, the `market_app` role (NOSUPERUSER, NOBYPASSRLS) and its grants, fencing the DO block for goose.',
      'Write `tenant.Do` using `set_config(\'app.seller_id\', $1, true)` in a transaction, with `Add` and `List` that contain no seller filter in the SELECT.',
      'Write the five tests as `market_app`: isolation, an unset tenant sees zero rows, another seller\'s update and delete change zero rows and a cross-tenant insert is refused, a one-connection pool does not leak the transaction-local tenant but does leak a session-level one, and the superuser sees every row.',
      'Add the payouts table from the exercise and a test that `market_app` is not a superuser and does not bypass RLS.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A handler runs SELECT * FROM seller_ledger with no WHERE clause inside a tenant transaction for seller B. What does it return?',
      [
        'Only seller B\'s rows, because the policy adds the filter',
        'Every seller\'s rows, because there is no WHERE clause',
        'No rows at all, because a WHERE clause is required here',
        'An error saying that the query is missing a seller filter',
      ],
      0,
      'The policy predicate is added to every statement by PostgreSQL, so the query returns only the current tenant\'s rows.',
    ),
    q(
      undefined,
      'A query runs on a connection where nobody set app.seller_id. How many rows does it see?',
      ['None', 'All of them', 'Only the first one', 'Only rows from today'],
      0,
      'current_setting(..., true) is NULL, the comparison is not true for any row, so nothing matches: row-level security fails closed.',
    ),
    q(
      undefined,
      'Why is SET app.seller_id = \'A\' at session level dangerous with a connection pool?',
      [
        'The value stays on the connection and the next request inherits it',
        'PostgreSQL refuses to run policies when the setting is session-level',
        'It makes the connection slower for every one of the later queries',
        'It deletes the policy from the table until the connection closes',
      ],
      0,
      'A pooled connection is reused. The leftover setting makes the next request act as seller A, as our one-connection test showed.',
    ),
    q(
      'Spot the bug',
      'Why does this setup give no tenant isolation at all?',
      [
        'The application connects as the superuser, which ignores policies',
        'The policy uses current_setting instead of a literal seller id',
        'The table has an index on the seller_id column of its rows',
        'The role has been granted SELECT and INSERT on the table',
      ],
      0,
      'Superusers and BYPASSRLS roles skip row-level security, so the policy never applies to the application.',
      `-- DATABASE_URL=postgres://postgres:secret@db/market   <- the application uses the superuser account
ALTER TABLE seller_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY seller_isolation ON seller_ledger
  USING (seller_id = nullif(current_setting('app.seller_id', true), '')::uuid);`,
    ),
    q(
      undefined,
      'Seller B tries to INSERT a ledger row whose seller_id is seller A\'s. What happens?',
      [
        'PostgreSQL refuses it because the row violates the WITH CHECK policy',
        'The row is inserted and then hidden from seller B by the policy',
        'The row is inserted under seller B\'s id and a warning is logged',
        'The insert succeeds because B owns the table through the policy',
      ],
      0,
      'WITH CHECK validates rows being written. The error is: new row violates row-level security policy for table "seller_ledger".',
    ),
    q(
      undefined,
      'Which model gives the strongest isolation but is usually too costly for many small sellers?',
      [
        'A separate database for each tenant',
        'A shared table with a tenant column',
        'A shared table with a row-level policy',
        'A shared schema with one view per seller',
      ],
      0,
      'Per-tenant databases isolate best (and allow per-tenant backup) but multiply operations by the number of tenants.',
    ),
  ],
};
