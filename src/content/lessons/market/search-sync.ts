import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const searchSync: LessonSource = {
  id: 'mk-search-sync',
  title: 'Keeping a search engine in step with the database: dual writes, the outbox and reindexing',
  level: 'Advanced',
  summary:
    'What changes when the search index lives outside PostgreSQL: why writing to both systems is unsafe, how a change feed or outbox makes the copy converge, how to reindex without downtime with an alias, and how to test that the two stay consistent.',
  objectives: [
    'Explain the dual-write problem and the failure cases it creates',
    'Describe three ways to feed a search index: polling, an outbox, and change data capture',
    'Design an idempotent indexer using document versions, and a zero-downtime reindex with an alias',
    'Choose a consistency promise for search ("eventually, within seconds") and say it in the API contract',
  ],
  sections: [
    {
      heading: 'The dual-write trap',
      paragraphs: [
        'In the last lesson the search index was a generated column, so it could never disagree with the row. Add a dedicated search engine (OpenSearch, Elasticsearch, Meilisearch, Typesense) and the index becomes a **second copy of the data in a separate system**. The tempting way to fill it is to write to both from the handler: save the product to PostgreSQL, then call the search engine to index it. This is called a **dual write**, and it is wrong in a way that is easy to miss, because every test with both systems up passes.',
        'Consider the failure cases. If the database write succeeds and the search call then fails (a timeout, the engine restarting, a deploy), the product exists but is **invisible to search**, and nothing will ever repair it. If you reverse the order, the product is searchable but does not exist, and a buyer clicks a result that returns 404. If both calls succeed but two requests change the same product at the same time, they can reach the two systems **in different orders**, leaving the search engine holding the older price forever. You cannot wrap the two systems in one transaction, because they do not share one.',
        'The general principle, which comes back in the payments phase, is that **you cannot atomically update two independent systems**, so you pick one as the **source of truth** and make everything else a **derived view** that is brought up to date by a reliable, repeatable process. The database is the truth. The search index is a projection of it that may lag by a moment, and that can always be rebuilt from scratch.',
      ],
    },
    {
      heading: 'Three ways to feed a derived index',
      paragraphs: [
        '**Polling.** Add an `updated_at` column (we already have one) and a small worker that asks every few seconds: "give me products changed since the last timestamp I processed", then indexes them. It is simple and robust, and the lag is the polling interval. Two cautions. Timestamps can tie or arrive out of commit order, so track the position carefully (a `(updated_at, id)` pair, like the pagination cursor) and re-read a small overlap. And polling **cannot see deletes** unless you use a soft-delete flag or a tombstone table.',
        '**The outbox pattern.** In the same database transaction that changes the product, insert a row into an `outbox` table describing the change: `("product", id, "upsert", version)`. Because it is one transaction, the change and the record of the change commit or roll back **together**; there is no window where one exists without the other. A relay process reads unprocessed outbox rows, sends them to the search engine (or a message broker), and marks them done. This is the standard, dependable answer, and phase 5 builds the same table to publish payment events, so the work is reused.',
        '**Change data capture (CDC).** Tools such as Debezium read PostgreSQL\'s write-ahead log, the file the database already uses for durability, and turn every committed row change into an event, with no application code and no extra table. It captures deletes and changes made by any writer, including scripts. The price is another system to run, secure and monitor. Choose it when many tables must flow to several consumers; choose the outbox for a handful of well-understood events.',
      ],
      walkthrough: {
        title: 'A price change reaching the search index through an outbox',
        steps: [
          'A seller changes a price. In **one transaction** the handler runs `UPDATE products ...` and `INSERT INTO outbox (aggregate, id, kind) VALUES (\'product\', $1, \'upsert\')`, then commits. Either both rows exist or neither does.',
          'The relay polls `SELECT ... FROM outbox WHERE processed_at IS NULL ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED`. The `SKIP LOCKED` lets several relays run without taking each other\'s rows.',
          'For each row the relay **re-reads the current product** from PostgreSQL (not a copy of the old values) and sends it to the search engine with the row\'s `updated_at` as the document **version**.',
          'The engine accepts the write only if the version is newer than what it holds (`version_type=external`), so a delayed or repeated message can never overwrite fresher data.',
          'The relay marks the outbox row `processed_at = now()`. If it crashes before this, the row is processed again, which is safe because the indexing is idempotent.',
        ],
      },
      code: [
        {
          lang: 'sql',
          file: 'outbox.sql',
          code: `CREATE TABLE outbox (
    id           bigserial PRIMARY KEY,
    aggregate    text        NOT NULL,          -- 'product'
    aggregate_id uuid        NOT NULL,
    kind         text        NOT NULL,          -- 'upsert' or 'delete'
    created_at   timestamptz NOT NULL DEFAULT now(),
    processed_at timestamptz
);
CREATE INDEX outbox_pending_idx ON outbox (id) WHERE processed_at IS NULL;`,
        },
      ],
    },
    {
      heading: 'Idempotent indexing, reindexing and what you promise',
      paragraphs: [
        'Delivery from an outbox is **at least once**: a crash can cause a row to be sent twice, and rows for one product can be processed out of order across workers. The indexer must therefore be **idempotent**. Use the product\'s id as the document id, so a repeat replaces the same document, and an **external version** (the row\'s `updated_at` or a counter), so an older update is rejected. For a delete, write a **tombstone** with a version too, otherwise a late "upsert" can resurrect a deleted product.',
        'Sooner or later you must **rebuild the index**: you changed the analyzer, added a field, or found drift. Doing it in place breaks search during the rebuild. The standard technique is an **alias**. The application always queries the alias `products`. You create a new index `products_v2` with the new settings, fill it from the database in the background (a bulk read of every row, while the relay also writes to both), check the counts, then **atomically switch the alias** to `products_v2` in one call. If something looks wrong you switch back, and you delete the old index only when you are sure. Because the database is the truth, a reindex is always possible, which is the best argument for treating the index as derived.',
        'Finally, **say what you promise**. Search is **eventually consistent**: after a seller edits a product, search may show the old data for a second or a few seconds. Put that in the API contract and the user interface ("changes can take a few seconds to appear in search") and make the **product page itself read from the database**, so a seller who has just saved always sees their change. Add monitoring for **lag** (the age of the oldest unprocessed outbox row) and for **drift** (a periodic job that compares counts, or samples random ids, between the database and the index). An index you do not monitor will quietly rot.',
      ],
      callout: {
        tone: 'tip',
        title: 'If you do not need a second system, do not add one',
        body: 'Everything in this lesson is the cost of having a derived copy. If PostgreSQL full-text search meets your needs, the generated column gives you perfect consistency for free. Add the engine and its sync only when a measured requirement (typo tolerance, facets, ranking quality) demands it.',
      },
    },
  ],
  takeaways: [
    'A dual write to the database and a search engine cannot be atomic; failures leave products missing from search, ghost results, or stale data forever.',
    'Make the database the source of truth and the index a derived, rebuildable projection.',
    'Feed it by polling, the transactional outbox, or CDC; the outbox commits the change and its record together and is the default choice.',
    'Make indexing idempotent: document id equals row id, an external version rejects stale writes, and deletes are versioned tombstones.',
    'Reindex through an alias switch, promise eventual consistency in the contract, read product pages from the database, and monitor lag and drift.',
  ],
  recall: [
    {
      prompt: 'Why is writing to PostgreSQL and then to the search engine from a handler unsafe?',
      answer: 'The two writes are not atomic. A failure between them leaves missing or ghost documents, and concurrent writes can arrive in different orders, leaving stale data with nothing to repair it.',
    },
    {
      prompt: 'What does the outbox pattern guarantee that dual writes do not?',
      answer: 'The data change and the record of the change commit in one transaction, so neither can exist without the other, and a relay can deliver the record reliably afterwards.',
    },
    {
      prompt: 'How does an external version make the indexer idempotent?',
      answer: 'The engine accepts a write only if its version is newer than the stored one, so repeats and out-of-order deliveries cannot overwrite fresher data.',
    },
    {
      prompt: 'How do you reindex without downtime?',
      answer: 'Build a new index in the background, fill it from the database, verify it, then atomically switch the alias the application queries to the new index.',
    },
  ],
  exercises: [
    {
      title: 'Write the outbox relay with SKIP LOCKED',
      prompt:
        'Create an `outbox` migration and a function `RelayOnce(ctx, pool, index func(id string) error, batch int) (int, error)` that, in **one transaction**, selects up to `batch` pending rows with `FOR UPDATE SKIP LOCKED`, calls `index` for each, and marks them processed. If `index` fails for a row, that row must stay pending and the others must still be processed. Test with two relays running concurrently: every row is indexed exactly once.',
      hints: [
        'Select with `WHERE processed_at IS NULL ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED` inside `pool.Begin`.',
        'Collect the ids that succeeded and update them together: `UPDATE outbox SET processed_at = now() WHERE id = ANY($1)`.',
        'Use a mutex-protected map in the test as the fake index, and count calls per id; two relays must never both index the same row.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/outbox/relay.go',
          code: `package outbox

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
)

// RelayOnce processes one batch. Rows whose index call fails stay pending for the next run.
func RelayOnce(ctx context.Context, pool *pgxpool.Pool, index func(aggregateID string) error, batch int) (int, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)

	rows, err := tx.Query(ctx,
		\`SELECT id, aggregate_id::text FROM outbox
		  WHERE processed_at IS NULL
		  ORDER BY id LIMIT $1
		  FOR UPDATE SKIP LOCKED\`, batch)
	if err != nil {
		return 0, err
	}
	type item struct {
		id  int64
		agg string
	}
	var items []item
	for rows.Next() {
		var it item
		if err := rows.Scan(&it.id, &it.agg); err != nil {
			rows.Close()
			return 0, err
		}
		items = append(items, it)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}

	var done []int64
	for _, it := range items {
		if index(it.agg) == nil {
			done = append(done, it.id)
		}
	}
	if len(done) > 0 {
		if _, err := tx.Exec(ctx, \`UPDATE outbox SET processed_at = now() WHERE id = ANY($1)\`, done); err != nil {
			return 0, err
		}
	}
	return len(done), tx.Commit(ctx)
}`,
        },
      ],
      explanation:
        'SKIP LOCKED makes concurrent relays partition the pending rows between them instead of blocking or double-processing. Because the mark-done update commits with the lock release, a crash mid-batch leaves the rows pending, and the idempotent indexer makes the retry harmless.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'An outbox table and a relay in your marketplace that indexes changed products into a fake search index, safe to run from two workers at once, with a drift check that compares the database with the index.',
    minutes: 100,
    steps: [
      'Add the `outbox` migration and change `Create`, `Update` and `Delete` so each writes its outbox row in the **same transaction** as the product change.',
      'Write `RelayOnce` with `FOR UPDATE SKIP LOCKED`, and a fake index that stores each product with its version and rejects older versions.',
      'Write the concurrency test: two relays and 200 changes, every product indexed exactly once, and a test that a failing `index` call leaves only that row pending.',
      'Write a `Drift` function that compares product ids in PostgreSQL with the fake index and returns the missing and the extra ones; seed a deliberate gap and prove it is found.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A handler saves a product to PostgreSQL and then calls the search engine. The second call times out. What is the result?',
      [
        'The database write is rolled back automatically for us',
        'The product exists but is missing from search for good',
        'The search engine retries on its own until it succeeds',
        'Both systems agree because the handler returned an error',
      ],
      1,
      'The two writes are not in one transaction. The commit stands, and nothing repairs the missing index entry.',
    ),
    q(
      undefined,
      'What makes the transactional outbox safe against crashes between the change and the notification?',
      [
        'The relay runs inside the web server process at all times',
        'The change and its outbox row commit in one transaction',
        'The search engine confirms each write back to the database',
        'The outbox table is stored in memory so it is very fast',
      ],
      1,
      'Because both rows are in one transaction, either both exist or neither does. A relay can always find the pending record.',
    ),
    q(
      undefined,
      'Why do indexed documents carry an external version such as updated_at?',
      [
        'To let the engine sort search results by newest version first',
        'To reject an older update that arrives after a newer one',
        'To count how many times a product has been viewed so far',
        'To make the index smaller by compressing identical fields',
      ],
      1,
      'At-least-once delivery can reorder or repeat messages. The version lets the engine ignore stale writes.',
    ),
    q(
      'Spot the bug',
      'What can go wrong with this relay when two copies run at once?',
      [
        'It may index the same rows twice because rows are not locked',
        'It will deadlock because the query orders rows by id first',
        'It cannot see rows that were inserted after the query began',
        'It marks rows processed before the search engine is called',
      ],
      0,
      'Without FOR UPDATE SKIP LOCKED both relays read the same pending rows. The fix is to lock and skip locked rows inside the transaction.',
      `rows, _ := pool.Query(ctx, \`SELECT id, aggregate_id FROM outbox
   WHERE processed_at IS NULL ORDER BY id LIMIT 100\`)
for rows.Next() {
	var id int64
	var agg string
	rows.Scan(&id, &agg)
	index(agg)
	pool.Exec(ctx, \`UPDATE outbox SET processed_at = now() WHERE id = $1\`, id)
}`,
    ),
    q(
      undefined,
      'How do you rebuild a search index without making search unavailable?',
      [
        'Delete the index and recreate it while users wait for results',
        'Rebuild it in place one document at a time during off hours',
        'Fill a new index and atomically move the alias to point at it',
        'Stop all product writes until the rebuild has fully finished',
      ],
      2,
      'Queries go through an alias, so switching it is one atomic step and can be reversed if something is wrong.',
    ),
    q(
      undefined,
      'A seller edits a product and immediately opens its page. Which design avoids confusing them?',
      [
        'Read the product page from the database, accept lag in search',
        'Block the edit until the search index has been fully updated',
        'Read the product page from the search engine for speed only',
        'Delete the search cache each time any product page is opened',
      ],
      0,
      'Eventual consistency in search is acceptable when the authoritative page reads the source of truth directly.',
    ),
  ],
};
