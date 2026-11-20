import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const pgxQueries: LessonSource = {
  id: 'mk-pgx-queries',
  title: 'Talking to PostgreSQL from Go: pgx, parameters, ownership in the query and N+1',
  level: 'Intermediate',
  summary:
    'Write the catalog store with pgx: a connection pool, parameterised queries that cannot be injected, scanning rows into structs, ownership enforced in the WHERE clause, mapping database errors to domain errors, and the N+1 query pattern and its fix.',
  objectives: [
    'Use pgxpool, QueryRow, Query and Exec with context, and always close rows',
    'Write parameterised queries and explain why string concatenation is an injection hole',
    'Map no-rows and unique-violation errors to domain errors instead of leaking driver errors',
    'Spot and fix an N+1 query with a JOIN, and decide when to use an ORM or code generator',
  ],
  sections: [
    {
      heading: 'Pool, context and the shape of a query',
      paragraphs: [
        'The Go database ecosystem has three levels. `database/sql` is the standard interface, `pgx` is the best PostgreSQL driver and has its own richer API, and tools like `sqlc` or `sqlx` sit on top. We use **pgx directly**, through `pgxpool.Pool`, because it is explicit: you see every query, and there is little hidden behaviour to learn. A **pool** keeps a handful of open connections and lends them out, because opening a connection (TCP, TLS, authentication) is far slower than running a query. You create one pool at startup, share it everywhere, and close it on shutdown. Never open a connection per request.',
        'Every call takes a `context.Context` as its first argument. This is not decoration. If the HTTP client disconnects or the request deadline passes, the context is cancelled and pgx tells PostgreSQL to stop the query and releases the connection. Without it, an abandoned request keeps running a slow query and holding a connection, and a burst of such requests drains the pool. Always pass `r.Context()` (or a derived one) down, never `context.Background()`, inside a request.',
        'There are three basic calls. `QueryRow` runs a query that returns at most one row, and the row is scanned with `.Scan(...)`. `Query` returns many rows as an iterator; you must `defer rows.Close()` (an unclosed result set holds its connection) and check `rows.Err()` after the loop, because an error mid-stream shows up there and not in `Next`. `Exec` runs a statement with no rows back and returns a command tag whose `RowsAffected()` tells you if anything matched.',
      ],
    },
    {
      heading: 'Parameters, never string building',
      paragraphs: [
        'The most expensive mistake in database code is building SQL by gluing strings. If a handler does `"SELECT ... WHERE email = \'" + email + "\'"`, a user who types `\' OR \'1\'=\'1` has rewritten your query. This is **SQL injection**, it has been the top web vulnerability for two decades, and it is entirely avoidable. Use placeholders: `WHERE email = $1`, and pass the value as an argument. The driver sends the statement and the values **separately**, so a value can never be parsed as SQL, whatever characters it contains.',
        'The one place this does not work is a part of the query that is not a value: a column name for sorting, or a table name. Placeholders cannot stand in for identifiers. If you must choose an `ORDER BY` column from user input, map the user\'s word to a fixed string through a **whitelist** (`map[string]string{"price": "price_cents", "new": "created_at"}`) and refuse anything else. The catalog store builds its SQL from constants and numbered placeholders only, and the single concatenation you see, the shared `columns` constant, is a compile-time string that no user ever touches.',
        'Scanning deserves a note. `Scan` copies column values into pointers in order, so the column list and the pointer list must match exactly. Declaring the column list once (`const columns = ...`) and using it in every query keeps them in step. A nullable column such as `password_hash` scans into a `*string` (nil when null), not into a `string`, which would fail the first time a provider account is read.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/catalog/catalog.go',
          code: `const columns = \`id, seller_id, name, description, price_cents, currency, stock, created_at\`

func scan(row pgx.Row) (Product, error) {
	var p Product
	err := row.Scan(&p.ID, &p.SellerID, &p.Name, &p.Description, &p.PriceCents, &p.Currency, &p.Stock, &p.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Product{}, ErrNotFound
	}
	return p, err
}

// Update changes a product only if sellerID owns it. "Not yours" and "does not exist" are the same answer.
func (s Store) Update(ctx context.Context, id, sellerID string, in Input) (Product, error) {
	return scan(s.Pool.QueryRow(ctx,
		\`UPDATE products SET name = $3, description = $4, price_cents = $5, stock = $6, updated_at = now()
		 WHERE id = $1 AND seller_id = $2 RETURNING \` + columns,
		id, sellerID, in.Name, in.Description, in.PriceCents, in.Stock))
}`,
        },
      ],
      walkthrough: {
        title: 'One update, from the handler to the row',
        steps: [
          'The handler reads the seller id from the verified token claims and the new values from the validated body, then calls `Store.Update(ctx, id, sellerID, in)` with the request context.',
          '`QueryRow` borrows a connection from the pool and sends the statement text and the five values separately, so nothing in the body can alter the SQL.',
          'PostgreSQL finds a row matching **both** `id` and `seller_id`. For another seller\'s product no row matches, so zero rows are updated.',
          '`RETURNING` sends the updated row back in the same round trip, so there is no second `SELECT` that could see different data.',
          '`scan` copies the columns into a `Product`. `pgx.ErrNoRows` (the not-yours or missing case) becomes the domain error `ErrNotFound`, which the handler turns into a 404.',
        ],
      },
    },
    {
      heading: 'Translate errors at the boundary',
      paragraphs: [
        'The `catalog` and `identity` packages expose **their own errors**: `catalog.ErrNotFound`, `identity.ErrEmailTaken`. They do not leak `pgx.ErrNoRows` or a `*pgconn.PgError` up to the HTTP layer. The reason is the module boundary from phase 0: the handler should not need to know the module uses PostgreSQL, and in phase 9 the same errors will cross a network boundary. The translation happens in one place, inside the store.',
        'A **unique violation** is the best example. When two people register the same email at the same moment, both pass an application-level "is it taken?" check and one insert then fails. The right fix is not a better check; it is to **let the database decide** and translate the result: `INSERT`, and if the error is a `*pgconn.PgError` with code `23505`, return `ErrEmailTaken`. This is race-free by construction, because the unique index is the single arbiter.',
        'Use `errors.Is` and `errors.As` to inspect errors, wrap with `fmt.Errorf("...: %w", err)` when you add context, and log the **original** error server-side while returning a generic message to the client. A client should see "internal error", and your logs should see the full driver message and the request id.',
      ],
    },
    {
      heading: 'The N+1 problem, and when to reach for a tool',
      paragraphs: [
        'Suppose the product list should also show each seller\'s email. The obvious code loads the page of 20 products, then loops and calls `SELECT email FROM users WHERE id = $1` for each. That is **1 query for the list plus N for the sellers**: the N+1 problem. Each query is fast, so it passes every test on a laptop, but each also costs a network round trip, and 20 round trips at 1 ms is 20 ms before the first byte; at 100 rows and a busier database it is a visible slowdown that grows linearly with page size.',
        'The fix is to ask for the data in one statement with a **JOIN**: `SELECT p.*, u.email FROM products p JOIN users u ON u.id = p.seller_id ORDER BY ... LIMIT $1`. If a join is awkward (data lives in two modules, remember that no module reads another\'s tables), collect the ids and fetch them in a **single batched query** with `WHERE id = ANY($1)`, then merge in memory. Either way the number of queries stops depending on the number of rows. Count queries in a test (a wrapper around the pool that increments a counter) so a regression fails the build.',
        'Should you use an ORM or a generator? Hand-written pgx is verbose but obvious and fast. **sqlc** reads your SQL files and generates type-safe Go functions, removing the scan boilerplate while keeping real SQL, and is an excellent next step once you have more than a dozen queries. A full ORM such as GORM hides queries, which is exactly how N+1 sneaks in. This course keeps SQL visible so you learn what the database is doing; the choice of tool matters less than being able to read the query and its plan.',
      ],
      callout: {
        tone: 'tip',
        title: 'Log slow queries, do not guess',
        body: 'Set `log_min_duration_statement = 200ms` in PostgreSQL (and later add query timing to your traces). A list of the slowest real queries beats intuition every time, and it is where the next lesson\'s EXPLAIN work starts.',
      },
    },
  ],
  takeaways: [
    'Share one pgxpool.Pool, pass the request context to every call, always close rows and check rows.Err().',
    'Send values as parameters ($1, $2) so they can never become SQL; whitelist anything that is an identifier, such as a sort column.',
    'Put ownership in the WHERE clause and use RETURNING to avoid a second query.',
    'Translate pgx.ErrNoRows and unique-violation 23505 into domain errors inside the store, so no driver type crosses the module boundary.',
    'Avoid N+1 with a JOIN or one batched ANY($1) query, count queries in tests, and prefer visible SQL (optionally with sqlc) over a hiding ORM.',
  ],
  recall: [
    {
      prompt: 'Why must every database call receive the request context?',
      answer: 'When the client leaves or the deadline passes, the context cancels the query and frees the connection. Otherwise abandoned requests keep slow queries running and drain the pool.',
    },
    {
      prompt: 'Why can a placeholder like $1 not be injected, and what cannot be a placeholder?',
      answer: 'The statement and values travel separately, so a value is never parsed as SQL. Identifiers such as column or table names cannot be placeholders; use a whitelist for them.',
    },
    {
      prompt: 'How do you handle two people registering the same email at the same moment?',
      answer: 'Rely on the UNIQUE index: insert, and translate the 23505 violation into ErrEmailTaken. A prior "is it taken" check is racy; the index is the single arbiter.',
    },
    {
      prompt: 'What is the N+1 problem and how many queries does the fixed version run?',
      answer: 'One query for a list plus one per row for related data. The fix uses a JOIN or one batched ANY($1) query, so the count no longer depends on the number of rows.',
    },
  ],
  exercises: [
    {
      title: 'Fix an N+1 and prove it with a query counter',
      prompt:
        'Write `ListWithSellers(ctx, limit)` on the catalog store that returns each product with its seller\'s email in **one query** using a JOIN. Then write a test that wraps the pool\'s tracer so every query increments a counter, lists 20 products from 5 sellers, and asserts exactly 1 query ran. Also write the naive N+1 version and show it runs 21.',
      hints: [
        'pgx lets you pass a `QueryTracer` through `pgxpool.Config.ConnConfig.Tracer`; its `TraceQueryStart` method is called once per query.',
        'The join is `FROM products p JOIN users u ON u.id = p.seller_id`; select `u.email` alongside the product columns.',
        'Use an atomic counter, because the pool may run queries on several goroutines.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/catalog/sellers_test.go',
          code: `type counter struct{ n atomic.Int64 }

func (c *counter) TraceQueryStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryStartData) context.Context {
	c.n.Add(1)
	return ctx
}
func (c *counter) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

// ListWithSellers is one round trip, however many products come back.
func (s Store) ListWithSellers(ctx context.Context, limit int) ([]ProductWithSeller, error) {
	rows, err := s.Pool.Query(ctx,
		\`SELECT p.id, p.name, p.price_cents, u.email
		   FROM products p JOIN users u ON u.id = p.seller_id
		  ORDER BY p.created_at DESC, p.id DESC LIMIT $1\`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []ProductWithSeller
	for rows.Next() {
		var r ProductWithSeller
		if err := rows.Scan(&r.ID, &r.Name, &r.PriceCents, &r.SellerEmail); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// In the test: build the pool with cfg.ConnConfig.Tracer = c, reset c.n after seeding,
// call ListWithSellers(ctx, 20), then require c.n.Load() == 1.`,
        },
      ],
      explanation:
        'A tracer sees every statement the pool sends, so the assertion measures round trips rather than guessing. The same counter in CI turns an accidental N+1 into a failing test the day someone adds a loop.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A catalog store in your marketplace written with pgx: create, get, owner-checked update and delete, and a keyset list, all parameterised, with domain errors and a test that proves a second seller cannot change the first seller\'s product.',
    minutes: 90,
    steps: [
      'Create the pool with `pgxpool.New`, ping it, and write the `columns` constant and the `scan` helper.',
      'Implement `Create`, `Get`, `Update` and `Delete` with the ownership predicate and `RETURNING`, mapping `pgx.ErrNoRows` to `ErrNotFound`.',
      'Write the tests: a two-seller ownership test, and one that bypasses validation to prove the CHECK constraints reject bad rows.',
      'Add `ListWithSellers` as a JOIN, plus a counting tracer that asserts a single query, and write the naive N+1 version beside it to see 21.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A handler builds "WHERE email = \'" + email + "\'" and a user submits \' OR \'1\'=\'1. What happens?',
      [
        'The driver escapes the quote and returns no rows at all',
        'The query matches every row, because the input became SQL',
        'PostgreSQL rejects the statement because of the extra quotes',
        'The pool closes the connection to protect the server data',
      ],
      1,
      'String concatenation lets the value rewrite the query. Placeholders keep values out of the SQL text.',
    ),
    q(
      undefined,
      'A page lists 50 products and runs one extra query for each seller. How many queries is that?',
      ['51', '50', '1', '2'],
      0,
      'One list query plus one per product: the N+1 pattern. A JOIN or a batched ANY($1) brings it to 1 or 2.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this loop over query results?',
      [
        'Scan is called with pointers instead of plain values here',
        'The rows are never closed and rows.Err is never checked',
        'The query should use Exec because it returns many rows',
        'The context is passed as the very first argument to Query',
      ],
      1,
      'An unclosed result set keeps its connection busy, and a mid-stream error appears only in rows.Err().',
      `rows, _ := pool.Query(ctx, "SELECT id, name FROM products")
for rows.Next() {
	var id, name string
	rows.Scan(&id, &name)
	names = append(names, name)
}
return names, nil`,
    ),
    q(
      undefined,
      'A sort column comes from a query string (?sort=price). How should the SQL be built?',
      [
        'Pass the column name as $1 so the driver escapes it for us',
        'Concatenate it into ORDER BY because identifiers are not values',
        'Map the word through a whitelist to a fixed column name only',
        'Reject all sorting because user input can never be trusted',
      ],
      2,
      'Placeholders cannot hold identifiers. A whitelist maps allowed words to constant column names and refuses the rest.',
    ),
    q(
      undefined,
      'Two users register the same email simultaneously. Which design is correct?',
      [
        'Insert and translate the unique-violation 23505 into ErrEmailTaken',
        'Check first with a SELECT and insert only if no row is found',
        'Hold a global mutex in Go around the whole register function',
        'Retry the insert until the database stops returning errors',
      ],
      0,
      'Check-then-insert is racy, and a mutex does not help with several instances. The unique index decides, and the code translates its answer.',
    ),
    q(
      undefined,
      'Why does the store return catalog.ErrNotFound rather than pgx.ErrNoRows?',
      [
        'pgx.ErrNoRows cannot be compared with errors.Is at all',
        'The HTTP layer must not depend on which database is used',
        'Go forbids returning errors defined by another module',
        'ErrNoRows is only returned by Exec and never by QueryRow',
      ],
      1,
      'Domain errors keep driver details inside the module so the boundary stays clean and can later cross a network.',
    ),
  ],
};
