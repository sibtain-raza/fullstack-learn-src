import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const searchIndex: LessonSource = {
  id: 'mk-search-index',
  title: 'Product search: inverted indexes, analyzers and PostgreSQL full-text search',
  level: 'Intermediate',
  summary:
    'Give buyers a search box that finds "running" when they type "run": how an inverted index works, what an analyzer does to text, how to build it in PostgreSQL with tsvector and a GIN index, how relevance ranking works, and what it costs.',
  objectives: [
    'Explain an inverted index, tokenisation, stemming and stop words',
    'Build a weighted tsvector as a generated column with a GIN index and query it with websearch_to_tsquery',
    'Rank results so that name matches outrank description matches, and explain the cost of ranking',
    'Decide when PostgreSQL full-text search is enough and when a dedicated search engine is justified',
  ],
  sections: [
    {
      heading: 'Why LIKE is not search',
      paragraphs: [
        'The first search box is usually `WHERE name ILIKE \'%desk%\'`. It works on ten rows and fails in four ways as the catalog grows. It is **slow**, because a pattern with a leading wildcard cannot use an ordinary index, so the database reads every row. It has no **language** sense: "running" will not match "run", "desks" will not match "desk", and "the" matches everywhere. It has no **relevance**: a product that merely mentions a desk in its description ranks equal to one called "Standing desk". And it is brittle against **user input**: a stray `%` or `_` in the query becomes a wildcard.',
        'Real search solves these with a different data structure. A normal index maps a row to its values. A **full-text index** is an **inverted index**: it maps each **term** (a normalised word) to the list of documents that contain it, much like the index at the back of a book maps "idempotency" to page numbers. To answer "desk" the engine looks up one entry and reads its list, instead of scanning every document. To answer "standing desk" it intersects two lists, which is fast because the lists are sorted.',
        'What goes into that index is decided by an **analyzer**: the pipeline that turns raw text into terms. It **tokenises** (splits on spaces and punctuation), **lower-cases**, drops **stop words** (very common words such as "the" and "for" that carry no meaning), and **stems** (reduces words to a root, so "running" and "runs" both collapse to "run"). The same analyzer must be applied to the query as to the documents, or "Running" would be looked up under a term that was never indexed.',
      ],
    },
    {
      heading: 'Full-text search in PostgreSQL',
      paragraphs: [
        'PostgreSQL has a complete full-text engine built in, and for a catalog of up to millions of rows it is often all you need. Two types do the work. A **`tsvector`** is a document after analysis: a sorted list of terms with their positions. A **`tsquery`** is a query after analysis. The operator `@@` asks "does this vector match this query?". You can see the analyzer working in one line of SQL: the document `Running shoes for the road: light and fast` becomes `\'fast\':8 \'light\':6 \'road\':5 \'run\':1 \'shoe\':2`. The stop words "for", "the" and "and" vanished and "running" became "run".',
        'The marketplace builds the vector as a **generated column**: `search tsvector GENERATED ALWAYS AS (setweight(to_tsvector(\'english\', name), \'A\') || setweight(to_tsvector(\'english\', description), \'B\')) STORED`. Because the database computes it, **no application code can forget to update it**, which is the failure mode that plagues hand-maintained search indexes. `setweight` labels terms from the name as weight A and those from the description as weight B, which the ranking function uses to prefer title matches. A **GIN** (Generalized Inverted Index) on the column makes lookups fast.',
        'For the query side, use `websearch_to_tsquery`. It parses what a person would type into a search box: plain words are AND-ed, `"quoted phrases"` match in order, `or` means either, and a leading `-` excludes a word, so `run "light and fast" -heavy` becomes `\'run\' & \'light\' <2> \'fast\' & !\'heavi\'`. Crucially it **never raises a syntax error** on odd input, unlike `to_tsquery`, where a stray `&` or quote throws an error you would have to catch. The test feeds it `desk & | ( "` and expects a normal (empty) result.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'internal/db/migrations/003_product_search.sql',
          code: `-- +goose Up
ALTER TABLE products ADD COLUMN search tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', name), 'A') ||
    setweight(to_tsvector('english', description), 'B')
) STORED;

CREATE INDEX products_search_idx ON products USING GIN (search);`,
        },
        {
          lang: 'go',
          file: 'internal/catalog/catalog.go',
          code: `func (s Store) Search(ctx context.Context, query string, limit int) ([]Hit, error) {
	rows, err := s.Pool.Query(ctx,
		\`SELECT \`+columns+\`, ts_rank_cd(search, q) AS rank
		   FROM products, websearch_to_tsquery('english', $1) q
		  WHERE search @@ q
		  ORDER BY rank DESC, created_at DESC, id DESC
		  LIMIT $2\`, query, limit)
	// ...scan each row into a Hit...
}`,
        },
      ],
      walkthrough: {
        title: 'From "running shoes" in the box to ranked results',
        steps: [
          'The handler trims the query and rejects an empty or over-long one with 400, then clamps `limit` to 50. Search results are a top-N list, not a deep pager.',
          '`websearch_to_tsquery(\'english\', ...)` runs the analyzer on the query: lower-case, stem "running" to "run", drop stop words, and AND the terms.',
          'The `WHERE search @@ q` condition uses the GIN index to fetch only documents containing the terms, without reading the others.',
          '`ts_rank_cd(search, q)` scores each match using term frequency and the A/B weights, so a product named "Running shoes" outranks one that only mentions running in its description.',
          'The result is sorted by rank, with `created_at` and `id` as tiebreakers so equal scores come back in a stable order, and the first `limit` rows are returned.',
        ],
      },
    },
    {
      heading: 'What it costs, measured',
      paragraphs: [
        'We measured on 100,000 generated products. Matching two words, **without** the GIN index, was a sequential scan that read every row and removed 90,000 of them: about **10.7 ms**. With the GIN index, a bitmap index scan found the 10,000 matching rows directly: about **6.2 ms**. The gain is modest here because 10,000 of 100,000 documents (10%) match, so many rows must be fetched whatever the index says. A rarer term is far faster, since the cost follows the number of matches.',
        'The surprising number is the **ranked** query. Adding `ORDER BY ts_rank_cd(...) LIMIT 10` took about **222 ms**, thirty times slower than matching alone. Ranking has to compute a score for **every matching row** before it can pick the top ten, and scoring is real work, because it reads each document\'s vector. The cost follows the number of **matches**, not the number of results you return. The practical remedies are to make queries more selective (require more terms, filter by category or seller first), to cap how many rows are ranked, or to move to an engine built for ranking at scale.',
        'So when is PostgreSQL full-text search enough? It is a good fit when the catalog is up to a few million rows, search is one feature among many, and you value that the index is **always consistent with the data** (it is the same transaction, no sync). A dedicated engine such as OpenSearch or Elasticsearch earns its operational weight when you need typo tolerance, "did you mean", faceted counts (brands, price ranges) over large result sets, synonyms managed by merchandisers, multi-language analysis, or ranking tuned with business signals. The next lesson covers what you take on when you add that second system.',
      ],
      callout: {
        tone: 'deep',
        title: 'BM25 in one paragraph',
        body: 'Dedicated engines rank with BM25: a term scores higher the more often it appears in a document (with diminishing returns), the rarer it is across all documents (so "espresso" counts for more than "the"), and shorter documents get a boost because a match is a larger share of them. PostgreSQL\'s ts_rank_cd is a simpler cover-density measure, which is one reason a search team may eventually outgrow it.',
      },
    },
  ],
  takeaways: [
    'An inverted index maps terms to documents, so a lookup reads a short list instead of scanning every row; LIKE with a leading wildcard cannot do that.',
    'An analyzer tokenises, lower-cases, removes stop words and stems; apply the same analyzer to documents and queries.',
    'Use a generated tsvector column with weights, a GIN index and websearch_to_tsquery, which accepts messy input without errors.',
    'Ranking costs a score per matching row, so it scales with matches, not with the page size; make queries selective.',
    'PostgreSQL full-text search is a strong default; add a search engine for typo tolerance, facets at scale and tuned relevance.',
  ],
  recall: [
    {
      prompt: 'What is an inverted index?',
      answer: 'A map from each normalised term to the list of documents containing it, so a query reads a short list per term instead of scanning all documents.',
    },
    {
      prompt: 'What does an analyzer do to "Running shoes for the road"?',
      answer: 'It splits it into tokens, lower-cases them, drops stop words like "for" and "the", and stems words so "running" becomes "run".',
    },
    {
      prompt: 'Why use a generated column for the tsvector?',
      answer: 'The database recomputes it whenever name or description changes, so application code can never forget to update the search document.',
    },
    {
      prompt: 'Why was the ranked query about 30 times slower than the plain match?',
      answer: 'Ranking computes a score for every matching row (10,000 of them) before picking the top ten, so its cost follows the number of matches, not the page size.',
    },
  ],
  exercises: [
    {
      title: 'Add a category filter that makes ranking cheap',
      prompt:
        'Add a `category text` column (migration `005`), include `category` as an optional filter on `Search`, and add a composite approach: filter by category **first** so fewer rows are ranked. Seed 100,000 rows across 10 categories, and use `EXPLAIN ANALYZE` to compare ranking the whole catalog with ranking one category. Write the numbers in `PLANS.md`.',
      hints: [
        'Add `AND ($3 = \'\' OR category = $3)` to the WHERE clause, and an index on `(category)` so the planner can narrow first.',
        'For the comparison use the same search words; only the category predicate changes between the two runs.',
        'Run ANALYZE after loading data so the planner estimates how selective the category is.',
      ],
      solution: [
        {
          lang: 'sql',
          file: 'internal/db/migrations/005_product_category.sql',
          code: `-- +goose Up
ALTER TABLE products ADD COLUMN category text NOT NULL DEFAULT '';
CREATE INDEX products_category_idx ON products (category);

-- +goose Down
DROP INDEX products_category_idx;
ALTER TABLE products DROP COLUMN category;`,
        },
        {
          lang: 'go',
          file: 'internal/catalog/search_category.go',
          code: `// SearchIn is Search narrowed to one category. An empty category means all of them.
func (s Store) SearchIn(ctx context.Context, query, category string, limit int) ([]Hit, error) {
	rows, err := s.Pool.Query(ctx,
		\`SELECT \`+columns+\`, ts_rank_cd(search, q) AS rank
		   FROM products, websearch_to_tsquery('english', $1) q
		  WHERE search @@ q AND ($3 = '' OR category = $3)
		  ORDER BY rank DESC, created_at DESC, id DESC
		  LIMIT $2\`, query, limit, category)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Hit
	for rows.Next() {
		var h Hit
		if err := rows.Scan(&h.ID, &h.SellerID, &h.Name, &h.Description, &h.PriceCents, &h.Currency, &h.Stock, &h.CreatedAt, &h.Rank); err != nil {
			return nil, err
		}
		out = append(out, h)
	}
	return out, rows.Err()
}`,
        },
      ],
      explanation:
        'Ranking cost follows the number of matches, so anything that shrinks the matching set before ranking, such as a category or seller filter, shrinks the cost by the same factor.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A working GET /products/search in your marketplace using a generated weighted tsvector, a GIN index and websearch_to_tsquery, with tests for ranking, stemming, phrases, exclusion and hostile input, and a PLANS.md with measured timings.',
    minutes: 90,
    steps: [
      'Write migration `003_product_search.sql` with the generated column and the GIN index, and implement `Store.Search`.',
      'Write the tests: name outranks description, "run" finds "Running shoes", `desk -chair` excludes, a quoted phrase works, and `desk & | ( "` returns no error.',
      'Expose `GET /products/search?q=&limit=` with a 400 for an empty or over-long query and for a limit above 50, and add it to `openapi.yaml`.',
      'Seed 100,000 products, record EXPLAIN ANALYZE for a match with and without the GIN index and for the ranked query, and note which part dominates.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why can WHERE name ILIKE \'%desk%\' not use an ordinary B-tree index?',
      [
        'The pattern starts with a wildcard so there is no sorted prefix',
        'ILIKE is not supported by any PostgreSQL index types at all',
        'B-tree indexes only work for numeric columns and timestamps',
        'The percent sign is reserved for index maintenance operations',
      ],
      0,
      'A B-tree is sorted by prefix. With a leading wildcard the matching values can be anywhere, so every row must be checked.',
    ),
    q(
      undefined,
      'The text "Running shoes for the road" is stored in a tsvector. Which terms does it contain?',
      [
        'running, shoes, for, the and road, exactly as typed',
        'run, shoe and road, with stop words removed and stemming',
        'only the first word, since a tsvector keeps one term each',
        'RUNNING, SHOES and ROAD, in capital letters like a header',
      ],
      1,
      'The analyzer lower-cases, drops the stop words "for" and "the", and stems running to run and shoes to shoe.',
    ),
    q(
      undefined,
      'A user types desk & | ( " into the search box. Which function keeps this from raising a syntax error?',
      [
        'to_tsquery, which parses the string as strict query syntax',
        'plainto_tsvector, which builds a document from the string',
        'websearch_to_tsquery, which accepts free-form user input',
        'ts_rank_cd, which scores the string against the vector',
      ],
      2,
      'websearch_to_tsquery is designed for search boxes and treats unmatched punctuation as noise. to_tsquery would throw.',
    ),
    q(
      'Predict the output',
      'A table has 10,000 products matching the query and the index exists. Which statement best describes the cost of this query?',
      [
        'It scores all 10,000 matches before returning the top ten',
        'It scores only ten rows because the LIMIT applies first of all',
        'It reads the GIN index once and never touches the table rows',
        'It runs in constant time however many products match the words',
      ],
      0,
      'The ORDER BY on a computed rank needs a score for every matching row before the best ten are known, so the LIMIT cannot help earlier.',
      `SELECT id, ts_rank_cd(search, q) AS rank
FROM products, websearch_to_tsquery('english', 'espresso grinder') q
WHERE search @@ q
ORDER BY rank DESC
LIMIT 10;`,
    ),
    q(
      undefined,
      'Why is the search column a GENERATED column rather than one the application updates?',
      [
        'Generated columns make the GIN index smaller and quicker to scan',
        'PostgreSQL refuses to index a tsvector that application code wrote',
        'The database keeps it in step so a forgotten update cannot happen',
        'It lets the column be changed without taking a lock on the table',
      ],
      2,
      'When the database computes the vector from name and description, every writer, not just your handler, keeps the index current.',
    ),
    q(
      undefined,
      'Which need most strongly justifies adding OpenSearch beside PostgreSQL?',
      [
        'Searching a catalog of two thousand products by name only',
        'Matching a product by its exact SKU entered by the buyer',
        'Typo tolerance and faceted counts over millions of results',
        'Keeping the search results consistent with the database',
      ],
      2,
      'Fuzzy matching and large-scale facets are what dedicated engines do well. The other needs are handled by PostgreSQL, and a second system makes consistency harder, not easier.',
    ),
  ],
};
