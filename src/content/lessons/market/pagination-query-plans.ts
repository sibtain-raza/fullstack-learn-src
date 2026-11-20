import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const paginationQueryPlans: LessonSource = {
  id: 'mk-pagination-query-plans',
  title: 'Pagination and query plans: keyset cursors and reading EXPLAIN ANALYZE',
  level: 'Intermediate',
  summary:
    'Make the product list fast at any depth: why OFFSET pagination slows down as you page, how a keyset cursor and a matching composite index fix it, and how to read an EXPLAIN ANALYZE plan to prove which index helps and which does nothing.',
  objectives: [
    'Explain why OFFSET pagination gets slower with depth and can skip or repeat rows',
    'Implement keyset pagination with an opaque cursor and a (created_at, id) tiebreak',
    'Read the main nodes of an EXPLAIN ANALYZE plan: Seq Scan, Index Scan, Bitmap, Sort and Limit',
    'Decide when an index helps, when it is ignored, and what it costs on every write',
  ],
  sections: [
    {
      heading: 'Why OFFSET gets slower the deeper you go',
      paragraphs: [
        'The first pagination most people write is `ORDER BY created_at DESC LIMIT 20 OFFSET 400`. It reads naturally ("skip 400, take 20") and works well on page one. The trouble is how the database executes it: it has no way to jump to row 401. It must **produce the first 400 rows in order and throw them away**, then return the next 20. Page 2 discards 20 rows, page 4,000 discards 80,000, so the cost grows linearly with how deep the user goes, and the people who go deep (crawlers, export scripts) are the ones who hurt you most.',
        'There is a correctness problem too. Between the request for page 1 and the request for page 2, new products arrive at the top of a newest-first list. Every existing row shifts down by one, so the **last row of page 1 appears again as the first row of page 2**. Deletions cause the opposite: a row slips through unseen. Offset pagination describes a position in a list that keeps changing, and a position is not an identity.',
        'The fix is **keyset pagination** (also called cursor or seek pagination). Instead of "skip N rows", the client says "give me the rows **after this one**". The server remembers the sort key of the last row it sent and the next query starts from there with an ordinary `WHERE`. A new product at the top does not affect it, because the cursor points to a specific row, not a number.',
      ],
    },
    {
      heading: 'A cursor needs a tiebreaker',
      paragraphs: [
        'A keyset cursor is built from the sort columns. Sorting by `created_at` alone is not enough, because two products can share the same timestamp; "after this timestamp" would then skip or repeat the others. Add the unique `id` as a **tiebreaker**: sort by `(created_at DESC, id DESC)` and compare the pair. PostgreSQL supports row comparison, `WHERE (created_at, id) < ($1, $2)`, which means "earlier timestamp, or the same timestamp with a smaller id". Because the pair is unique, the order is total and no row is ever skipped or repeated.',
        'To keep the interface honest the cursor is **opaque**: the server base64-encodes `created_at|id` and the client treats it as an unreadable string to send back. The client never builds one or interprets it, so you can change the internals (add a column, sign the cursor) without breaking anyone. A garbage cursor returns 400, and the page size is clamped (`limit` 1 to 100) so nobody can ask for a million rows at once.',
        'To know whether another page exists without a second `COUNT` query, ask the database for **one more row than the limit**. If 21 rows come back for a limit of 20, there is a next page: return the first 20 and make the cursor from the 20th. If fewer come back, `next` is empty and the client stops. A `COUNT(*)` over a large table is itself slow, so avoid offering "page 7 of 4,312" and offer "next" instead.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/catalog/catalog.go',
          code: `// List returns up to limit products newest first, starting after the cursor (nil for the first page).
// Keyset pagination: the cost of a page does not grow with how deep it is.
func (s Store) List(ctx context.Context, after *Cursor, limit int) ([]Product, error) {
	var rows pgx.Rows
	var err error
	if after == nil {
		rows, err = s.Pool.Query(ctx, \`SELECT \`+columns+\` FROM products ORDER BY created_at DESC, id DESC LIMIT $1\`, limit)
	} else {
		rows, err = s.Pool.Query(ctx,
			\`SELECT \`+columns+\` FROM products
			 WHERE (created_at, id) < ($1, $2)
			 ORDER BY created_at DESC, id DESC LIMIT $3\`, after.CreatedAt, after.ID, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	// ...scan each row into a Product...
}`,
        },
      ],
    },
    {
      heading: 'Reading a plan: proof instead of guessing',
      paragraphs: [
        'A SQL query says **what** you want; the planner chooses **how**. `EXPLAIN ANALYZE` runs the query and prints the chosen plan with real row counts and timings, and it is the only reliable way to know whether an index is used. The measurements below come from 100,000 products on PostgreSQL 16 (your times will differ, the shape will not). First, the newest 20 with **no** index on `created_at`:',
      ],
      code: [
        {
          lang: 'text',
          file: 'plan-1-no-index.txt',
          code: `Limit (actual rows=20)
  ->  Gather Merge
        ->  Sort  (Sort Key: created_at DESC, id DESC, Sort Method: top-N heapsort)
              ->  Parallel Seq Scan on products (actual rows=50000 loops=2)
Execution Time: 16.430 ms`,
        },
        {
          lang: 'text',
          file: 'plan-2-with-index.txt',
          code: `-- CREATE INDEX products_created_idx ON products (created_at DESC, id DESC);
Limit (actual rows=20)
  ->  Index Only Scan using products_created_idx on products (actual rows=20)
Execution Time: 0.089 ms`,
        },
      ],
      walkthrough: {
        title: 'Reading the first plan from the inside out',
        steps: [
          'Plans are trees read from the **innermost, most-indented** node outward. The deepest node here is `Parallel Seq Scan`: it read **every row** of the table (50,000 per worker, two workers) to find the newest ones.',
          'The `Sort` above it orders those rows. Because we only want 20, PostgreSQL uses a `top-N heapsort` that keeps just 20 in memory, which is why the sort itself is cheap. The cost is reading 100,000 rows to feed it.',
          '`Gather Merge` combines the sorted output of the parallel workers, and `Limit` stops after 20 rows.',
          'Now compare the second plan: a single `Index Only Scan` that walks the index in the required order and **stops after 20 entries**. There is no sort, because the index is already sorted. The time drops from about 16 ms to about 0.09 ms, roughly 180 times faster, and the gap widens as the table grows.',
          'The key idea: an index that matches the `ORDER BY` lets the database read already-sorted entries and stop early, instead of reading everything and sorting.',
        ],
      },
    },
    {
      heading: 'Keyset versus OFFSET at depth, and an index that does nothing',
      paragraphs: [
        'Now the payoff. With the index in place, ask for the page that starts at row 80,000. The OFFSET version still walks the index and discards rows: its plan shows `Index Only Scan ... (actual rows=80020)`, **80,020 entries read to return 20**, and about 14 ms. The keyset version, with the cursor taken from the same row, shows `Index Cond: (ROW(created_at, id) < ROW(...))` and `actual rows=20`, finishing in about 0.07 ms. Same page, same data, **roughly 200 times** less work, and it stays flat however deep the cursor points, because the index seeks directly to the position.',
        'An index is not magic, and plans show when it does nothing. We also looked up products by `seller_id`. Without an index the plan is a `Seq Scan` that reads the whole table and discards 99,535 rows to return 465 (about 6.6 ms). After `CREATE INDEX ON products (seller_id)` it becomes a `Bitmap Heap Scan` using the index and takes about 0.64 ms. But in an earlier experiment where **every** product belonged to one seller, the planner chose a sequential scan **even with the index present**, because the index would have returned every row anyway and reading the table directly is cheaper. Planners choose by estimated selectivity; an index helps when it narrows the result to a small fraction.',
        'Indexes are not free. Every `INSERT`, `UPDATE` of an indexed column and `DELETE` must also update every index on the table, so each index you add makes writes slower and uses disk and memory. Add indexes for queries you actually run, confirm with a plan, and remove the ones nobody uses (`pg_stat_user_indexes` shows how often each is scanned). A composite index serves queries that use its **leftmost** columns, so `(created_at, id)` helps ordering by `created_at` but is no use for looking up by `id` alone.',
      ],
      callout: {
        tone: 'tip',
        title: 'EXPLAIN ANALYZE really runs the statement',
        body: 'For a SELECT that is harmless, but for UPDATE or DELETE it changes your data. Wrap those in a transaction you roll back: `BEGIN; EXPLAIN ANALYZE UPDATE ...; ROLLBACK;`. Also run it on realistic data volumes; a plan on 50 rows tells you nothing about 5 million.',
      },
    },
  ],
  takeaways: [
    'OFFSET reads and discards every skipped row, so cost grows with depth, and rows shift between pages when the data changes.',
    'Keyset pagination uses WHERE (created_at, id) < cursor with a unique tiebreaker and an index in the same order, so every page costs about the same.',
    'Make the cursor opaque, clamp the limit, and fetch limit+1 rows to learn whether a next page exists without a COUNT.',
    'Read EXPLAIN ANALYZE from the innermost node outward: a Seq Scan reads everything; an index in ORDER BY order avoids the sort and stops early.',
    'An index helps only when it narrows the result, costs every write, and should be proven by a plan and pruned when unused.',
  ],
  recall: [
    {
      prompt: 'Why does OFFSET 80000 take much longer than OFFSET 0?',
      answer: 'The database cannot jump to the row. It produces the first 80,000 rows in order and discards them, so the work grows with the offset.',
    },
    {
      prompt: 'Why does a keyset cursor need the id as well as created_at?',
      answer: 'Two rows can share a timestamp. The unique id breaks ties, making the order total so no row is skipped or repeated across pages.',
    },
    {
      prompt: 'How do you know there is a next page without running COUNT(*)?',
      answer: 'Request limit+1 rows. If the extra row comes back, a next page exists: return only limit rows and build the cursor from the last one returned.',
    },
    {
      prompt: 'When will the planner ignore an index that exists?',
      answer: 'When the predicate matches most of the table, because reading the table sequentially is cheaper than the index lookups. Indexes pay off when they select a small fraction of rows.',
    },
  ],
  exercises: [
    {
      title: 'Prove an index with a plan, then drop it',
      prompt:
        'Seed 100,000 products across 200 sellers in a scratch database. Run `EXPLAIN (ANALYZE, BUFFERS)` for `SELECT id FROM products WHERE seller_id = $1` **before and after** `CREATE INDEX products_seller_idx ON products (seller_id)`. Record the node type, rows removed by filter and execution time for each. Then write a Go test that fails if `List` ever ran an OFFSET: assert the SQL text sent by the store contains no `OFFSET`.',
      hints: [
        'Use `generate_series(1, 100000)` and spread sellers with `abs(hashtext(id::text)) % 200` so each seller owns about 500 rows.',
        'Run `ANALYZE` after loading so the planner has fresh statistics, or its estimates will be wrong.',
        'For the Go test use the tracer from the previous lesson: `TraceQueryStart` receives the SQL text, so you can record it and check for the substring.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/catalog/nooffset_test.go',
          code: `type sqlRecorder struct {
	mu  sync.Mutex
	sql []string
}

func (r *sqlRecorder) TraceQueryStart(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryStartData) context.Context {
	r.mu.Lock()
	r.sql = append(r.sql, d.SQL)
	r.mu.Unlock()
	return ctx
}
func (r *sqlRecorder) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func TestListNeverUsesOffset(t *testing.T) {
	// ...open a pool with cfg.ConnConfig.Tracer = rec, as in the N+1 test...
	s := Store{Pool: pool}
	_, _ = s.List(ctx, nil, 10)
	_, _ = s.List(ctx, &Cursor{CreatedAt: time.Now(), ID: "00000000-0000-0000-0000-000000000000"}, 10)

	for _, stmt := range rec.sql {
		if strings.Contains(strings.ToUpper(stmt), "OFFSET") {
			t.Fatalf("pagination used OFFSET: %s", stmt)
		}
	}
}`,
        },
      ],
      explanation:
        'A plan is the proof for one query on one dataset; a recorded-SQL test is the guard that keeps the next change from reintroducing OFFSET. Use both: measure first, then pin the behaviour.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A keyset-paginated product list in your marketplace with an opaque cursor, a clamped limit and a next marker, plus before-and-after EXPLAIN ANALYZE output for the sort and the seller lookup saved in a PLANS.md.',
    minutes: 90,
    steps: [
      'Implement `List` with the `(created_at, id)` keyset predicate, add the composite index in a migration, and expose `?limit=` and `?after=` with a 400 for bad values.',
      'Write the test that walks 25 products in pages of 10 and proves each row appears exactly once in three pages.',
      'Seed 100,000 rows in a scratch database, run EXPLAIN ANALYZE for the newest 20 with and without the index, and for OFFSET 80000 against the keyset query; paste the plans into `PLANS.md` with the timings.',
      'Run the seller lookup with and without an index, then make every row belong to one seller and note what the planner does.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why can two consecutive OFFSET pages show the same product twice?',
      [
        'The index returns rows in a random order between two calls',
        'LIMIT may return fewer rows than were asked for each time',
        'New rows at the top shift the older rows down by one place',
        'PostgreSQL caches the earlier page and merges it with the next',
      ],
      2,
      'OFFSET is a position. When rows are inserted ahead of it, everything moves, so the last row of page 1 becomes the first of page 2.',
    ),
    q(
      undefined,
      'Which predicate implements the keyset step for ORDER BY created_at DESC, id DESC?',
      [
        'WHERE created_at < $1 OR id < $2',
        'WHERE created_at < $1 AND id < $2',
        'WHERE (created_at, id) < ($1, $2)',
        'WHERE created_at <= $1 LIMIT $2 OFFSET 1',
      ],
      2,
      'Row comparison means earlier timestamp, or the same timestamp and a smaller id. The OR and AND forms skip or repeat rows.',
    ),
    q(
      'Predict the output',
      'A table has 100,000 rows and an index on (created_at DESC, id DESC). The query below runs. Which plan best describes it?',
      [
        'A Seq Scan reading every row followed by a full sort',
        'An Index Only Scan that reads about 80,020 entries first',
        'A Bitmap Heap Scan that reads the whole table twice',
        'An Index Only Scan that seeks and reads about 20 entries',
      ],
      3,
      'The keyset predicate lets the index seek to the cursor and read just the next 20 entries, in order, with no sort.',
      `SELECT id FROM products
WHERE (created_at, id) < ('2026-11-19 16:29:45+00', '0fb9519a-6b6a-4d17-ae75-5c18626dcc3d')
ORDER BY created_at DESC, id DESC
LIMIT 20;`,
    ),
    q(
      undefined,
      'Every product belongs to the same seller and there is an index on seller_id. A query for that seller uses a Seq Scan. Why?',
      [
        'The planner decided the index would return every row anyway',
        'The index is corrupt and PostgreSQL silently ignored it now',
        'Indexes are never used for equality conditions on uuid columns',
        'EXPLAIN always shows a Seq Scan on tables with under a million rows',
      ],
      0,
      'When the predicate matches most of the table, reading it sequentially is cheaper than many index lookups.',
    ),
    q(
      undefined,
      'How should the API tell a client whether another page exists?',
      [
        'Run SELECT COUNT(*) on the table for every page request',
        'Ask for limit+1 rows and check whether the extra one arrives',
        'Always return a next cursor and let the client find out later',
        'Return the total page count computed once when the server starts',
      ],
      1,
      'One extra row answers the question at almost no cost. COUNT(*) over a big table is slow and would be repeated on every request.',
    ),
    q(
      undefined,
      'What is the main cost of adding many indexes to the products table?',
      [
        'Reads become slower because there are more indexes to choose',
        'Every insert, update and delete must maintain each index too',
        'The planner refuses to use any index after the fifth one',
        'Migrations cannot add columns once a table has several indexes',
      ],
      1,
      'Indexes speed up reads at the expense of writes, disk and memory, so each one should justify itself with a plan.',
    ),
  ],
};
