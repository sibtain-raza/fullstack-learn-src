import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const searchEngines: LessonSource = {
  id: 'search-engines',
  title: 'Full-text search with Elasticsearch',
  level: 'Intermediate',
  summary:
    'Why `LIKE` cannot do search, how an inverted index and an analyzer make word lookups fast and forgiving, how results are ranked, and how to keep a search index in step with the database that owns the real data, including the ordering problem that makes naive syncing wrong.',
  objectives: [
    'Explain how an inverted index and an analyzer turn text into fast, relevant lookups',
    'Write a query that combines full-text matching with exact filters',
    'Keep an index consistent with the database using events, versions and idempotent updates',
  ],
  sections: [
    {
      heading: 'Why not LIKE?',
      paragraphs: [
        'A customer types "wireless headphones" into a search box. You could answer with `WHERE name LIKE \'%wireless%\' AND name LIKE \'%headphones%\'`, and for a small table it even works. It breaks down in four ways. A pattern with a leading wildcard cannot use a normal B-tree index, so the database **scans every row**, which gets slower as the table grows. It matches **substrings, not words**: "phone" finds "headphones" and "microphone", and "headphone" (singular) does not find "headphones". It has no notion of **relevance**, so results come back in arbitrary order and a product that mentions the words once in a long description ranks equal to one named exactly that. And it tolerates **no variation**: a typo, a different case, a plural, or a word in another order simply fails.',
        'Search engines (**Elasticsearch**, OpenSearch, Solr, or the full-text features of PostgreSQL) are built for exactly this. They solve it with a different data structure, and understanding it explains almost everything about how they behave.',
      ],
    },
    {
      heading: 'The inverted index and the analyzer',
      paragraphs: [
        'A normal index maps a row to its words (document to terms). An **inverted index** reverses it: for every distinct **term**, it stores the list of documents that contain it, together with how often. To find documents about "headphones" the engine looks up one entry in a sorted dictionary and reads a ready-made list, without touching the other millions of documents. A query for several words reads several lists and intersects them, which is fast because the lists are sorted.',
        'The words in that dictionary are not the raw text. Before indexing, every field passes through an **analyzer**, a small pipeline of steps. A **tokenizer** splits text into words. **Filters** then normalise each one: lower-casing ("Wireless" becomes "wireless"), removing **stop words** that carry no meaning ("the", "a", "of"), and **stemming**, which reduces a word to a root so that "headphones", "headphone" and "headphoning" share an entry. The **same analyzer must be applied to the query text**, so that what the user typed is reduced to the same terms that were indexed. This is why the search engine finds "Running shoes" when someone types "run shoe".',
        'Each result also gets a **relevance score**. The classic idea is **TF-IDF**: a document scores higher the more often the query term appears in it (**term frequency**), and a term counts for more when it is rare across all documents (**inverse document frequency**), because a match on "wireless" tells you more than a match on "product". Elasticsearch uses a refinement called **BM25**, which also normalises for document length. You can **boost** a field, so that a match in the `name` counts for more than one in the `description`.',
      ],
      walkthrough: {
        title: 'Indexing three products and answering "wireless headphones"',
        steps: [
          'Three documents: 1 "Wireless Headphones, noise cancelling", 2 "Wired headphone cable", 3 "Wireless mouse". The analyzer lower-cases, splits into words, and stems plurals, giving: doc 1 = [wireless, headphone, noise, cancelling], doc 2 = [wired, headphone, cable], doc 3 = [wireless, mouse].',
          'The **inverted index** is built from those terms: `wireless -> [1, 3]`, `headphone -> [1, 2]`, `noise -> [1]`, `cancelling -> [1]`, `wired -> [2]`, `cable -> [2]`, `mouse -> [3]`.',
          'The user searches for "wireless headphones". The **same analyzer** turns the query into the terms `wireless` and `headphone`. The plural is stemmed, so it matches the indexed form.',
          'The engine reads two lists: `wireless -> [1, 3]` and `headphone -> [1, 2]`. With **AND** semantics (all terms must match), it intersects them and gets `[1]`.',
          'With **OR** semantics, the candidates are 1, 2 and 3. Document 1 matches both terms and scores highest; 2 and 3 match one each and score lower. Ranking puts the best answer first.',
          'None of this scanned a document: it read two short lists from a dictionary. That is why the same query is fast over ten million products.',
        ],
      },
    },
    {
      heading: 'Queries: text plus filters',
      paragraphs: [
        'A real product search combines two kinds of condition, and they are handled differently. **Full-text** conditions ("matches the words wireless headphones") are analysed, scored, and fuzzy. **Exact** conditions ("category is audio", "price is under 100", "in stock") are yes-or-no and affect the **filter**, not the score. In Elasticsearch you express both in a `bool` query: `must` clauses are scored and must match, and `filter` clauses are unscored and must match (and are cached, so they are cheap). Putting category and price in `filter`, not `must`, keeps the ranking about text relevance and makes the query faster.',
        'Field **types** matter in the mapping. A `text` field is analysed for full-text search. A `keyword` field is stored as-is for exact matching, sorting and aggregations (categories, ids, status). Searching a `keyword` for a phrase fails, and filtering on a `text` field matches partial words: choose the type by how you will query it. Often a field is both: a `name` that is `text` for search and has a `name.raw` keyword sub-field for sorting.',
        '**Aggregations** compute summaries across the matching documents (count per category, price ranges), which is how "faceted search" sidebars are built, in one query alongside the results. And results are paginated with `from` and `size` for small pages or `search_after` for deep ones, for the same reason that keyset pagination beat OFFSET earlier.',
      ],
      code: [
        {
          lang: 'json',
          file: 'POST /products/_search',
          code: `{
  "query": {
    "bool": {
      "must":   [ { "match": { "name": { "query": "wireless headphones", "operator": "and" } } } ],
      "filter": [
        { "term":  { "category": "audio" } },
        { "range": { "priceCents": { "lte": 10000 } } },
        { "term":  { "inStock": true } }
      ]
    }
  },
  "sort": [ "_score", { "priceCents": "asc" } ],
  "size": 20,
  "aggs": { "by_category": { "terms": { "field": "category" } } }
}`,
        },
      ],
    },
    {
      heading: 'The index is derived data',
      paragraphs: [
        'The most important design rule: **the search index is not your database.** It is a **read model**, a copy of your data, reshaped for searching. The database remains the **source of truth**, with its transactions, constraints and history. A search engine offers none of those guarantees. It is eventually consistent (a document becomes searchable about a second after it is written) and is not designed to be the only home of anything. If the index is lost or wrong, you must be able to **rebuild it from the database**, and your design should include a command that does so.',
        'You keep it in sync by **publishing changes** from the system that owns the data. The outbox pattern from the earlier lessons applies directly: when a product changes, the same transaction records a `ProductChanged` event in the outbox, a relay publishes it, and an indexer consumes it and updates the index. This gives a reliable, asynchronous pipeline, and it gives you a place to replay from.',
        'That pipeline has two properties that the indexer must handle, and both are the lessons of the messaging track again. Events are delivered **at least once**, so the same update can arrive twice: updating a document is naturally **idempotent** when it **replaces** the document with a full copy, and applying it twice does no harm. Events can also arrive **out of order** (a retry after a failure, two partitions, a replay), and here the replace is dangerous: a late-arriving **old** version would overwrite a newer one, and the index would show stale data until the next change.',
        'The fix is a **version**. Every change carries a monotonically increasing version number (the row\'s version column, or the event sequence for that entity). The indexer applies an update **only if its version is higher** than the one already indexed, and ignores the rest. Elasticsearch supports this directly with **external versioning**: you supply the version, and it rejects an index request whose version is not greater than the stored one. Deletes need the same care: a late-arriving old update must not **resurrect** a deleted document, so keep a **tombstone** with the delete\'s version for a while, or use the same version check against it.',
      ],
    },
  ],
  takeaways: [
    '`LIKE \'%x%\'` scans every row, matches substrings not words, has no ranking and no tolerance for variation.',
    'An inverted index maps each term to the documents that contain it, so a lookup reads short sorted lists.',
    'An analyzer (tokenize, lower-case, drop stop words, stem) runs at index time and again on the query text.',
    'Relevance scoring (TF-IDF, BM25) ranks by term frequency, rarity and field boosts.',
    'Use `must` for scored text conditions and `filter` for exact conditions; `keyword` for exact fields, `text` for search.',
    'The index is derived data, rebuilt from the database; sync it with events, and apply an update only if its version is newer.',
  ],
  exercises: [
    {
      title: 'Walk the index',
      prompt:
        'Three documents are indexed with an analyzer that lower-cases, splits on non-letters, removes the stop words "the" and "a", and stems by removing a trailing "s": 1 "The Running Shoes", 2 "A running shoe sale", 3 "Hiking shoes for the trail".\n\n(a) Write the inverted index (term to document ids). (b) Which documents match the query "running shoe" with AND semantics? (c) And with OR semantics, ranked best first? (d) A product is renamed in two quick updates, version 5 ("Trail Shoes") then version 6 ("Trail Boots"), but the indexer receives version 6 first, then 5. What should the index show, and what rule gives that?',
      hints: [
        'Apply the analyzer to every document and to the query before looking anything up.',
        'Stemming turns "shoes" into "shoe" and "running" stays "running".',
        'For (d), which version is newer, and what happens to the late version 5?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) Analysed documents:  1 = [running, shoe]   2 = [running, shoe, sale]   3 = [hiking, shoe, for, trail]
    Inverted index:  running -> [1, 2]   shoe -> [1, 2, 3]   sale -> [2]
                     hiking -> [3]   for -> [3]   trail -> [3]
(b) Query terms [running, shoe]; AND = intersect [1,2] with [1,2,3] = documents 1 and 2.
(c) OR: candidates 1, 2, 3. Documents 1 and 2 match both terms, document 3 only "shoe".
    Ranked: 1 and 2 first (2 has an extra term, so BM25 would rank 1, the shorter one, slightly higher), then 3.
(d) "Trail Boots" (version 6). An update is applied only if its version is greater than the stored one,
    so the late version 5 is ignored.`,
        },
      ],
      explanation:
        'The analyzer is applied identically on both sides, and the lists are intersected or unioned. The version rule is what keeps an asynchronous, possibly reordered pipeline from showing stale data.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A small search engine: an analyzer, an inverted index with AND and ranked OR search combined with exact filters, and an indexer that ignores stale updates and cannot resurrect deleted documents.',
    minutes: 55,
    steps: [
      'Run `./lab search-engines`. Start with `Analyzer.analyze(text)`: lower-case, split on anything that is not a letter or digit, drop the stop words in `STOP_WORDS`, and stem by removing a single trailing "s" from words longer than 3 letters that do not end in "ss" (so "wireless" is untouched).',
      '`SearchIndex.index(doc)` builds the inverted index; `search(query)` analyses the query with the same analyzer and returns document ids: all terms must match (AND), best score first, where the score is the sum of the query terms\' frequencies in the document, and ties are broken by id.',
      'Add `search(query, filters)`: also require every `field = value` filter to match exactly. Filters never affect the score, as with a `filter` clause.',
      'Re-indexing a document with the same id replaces it completely: its old terms must disappear from the index.',
      '`SearchIndexer.apply(change)`: apply an update or a delete only when its version is greater than the stored version for that id. A delete leaves a tombstone, so an older update arriving later does not bring the document back.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The analyzer lower-cases and stems plurals. A document titled "Wireless Headphones" is indexed. Which query still finds it?',
      ['"wireless headphone"', '"phones"', '"wire"', '"headphon"'],
      0,
      'Both the document and the query are reduced to the same terms (`wireless`, `headphone`) by the same analyzer, so the singular matches. A substring such as "phones" is not a term, because search matches whole analysed terms.',
    ),
    q(
      'Which is better',
      'A product search needs the words "wireless headphones" matched with relevance, and results restricted to category `audio` and price under 100. Where does the category condition belong?',
      [
        'In a `must` text match',
        'In a `filter` clause',
        'In the analyzer settings',
        'In the sort order',
      ],
      1,
      'Exact conditions go in `filter`: they are yes-or-no, are cached, and do not change the score, so ranking stays about text relevance. Use a `keyword` field for the category.',
    ),
    q(
      'Spot the bug',
      'After a burst of edits, the search index sometimes shows an old product name that never corrects itself. What is wrong with this indexer?',
      [
        'It indexes each update twice',
        'It ignores the version of updates',
        'It uses the wrong analyzer type',
        'It deletes documents too early',
      ],
      1,
      'Events can arrive out of order. Overwriting unconditionally lets a late old version replace a newer one. Apply an update only when its version is greater than the stored version.',
      `public void onProductChanged(ProductChanged event) {
    index.put(event.productId(), event.document());     // last writer wins, whatever its version
}`,
    ),
    q(
      undefined,
      'Why must the search index be rebuildable from the database?',
      [
        'Indexes are always deleted nightly',
        'It is derived data, not the source',
        'Databases cannot store text at all',
        'Elasticsearch has no persistence',
      ],
      1,
      'The index is a read model, eventually consistent and without the database\'s guarantees. If it is lost or wrong, you must be able to regenerate it from the source of truth.',
    ),
    q(
      undefined,
      'Why is `WHERE name LIKE \'%phone%\'` a poor search implementation?',
      [
        'It scans every row and ranks nothing',
        'LIKE only works on numeric columns',
        'It always returns exactly one row',
        'It stems every word incorrectly',
      ],
      0,
      'A leading wildcard forces a full table scan, it matches substrings instead of words, and it knows nothing about ranking or word variants.',
    ),
  ],
  recall: [
    {
      prompt: 'Explain the inverted index and the analyzer, and why the query is analysed too.',
      answer:
        'An inverted index maps each term to the documents (and counts) that contain it, so a search reads a few short sorted lists instead of scanning documents. An analyzer tokenizes, lower-cases, removes stop words and stems, producing the terms that are indexed. The query goes through the same analyzer so that its terms match the indexed ones.',
    },
    {
      prompt: 'How do `must` and `filter` differ in a bool query, and `text` and `keyword` in a mapping?',
      answer:
        '`must` clauses are scored and required, used for full-text relevance; `filter` clauses are required but unscored and cached, used for exact conditions such as category, price and stock. A `text` field is analysed for full-text search; a `keyword` field is stored whole for exact matching, sorting and aggregations.',
    },
    {
      prompt: 'How do you keep a search index consistent with the database, including out-of-order events and deletes?',
      answer:
        'Treat the index as a rebuildable read model. Publish changes from the owner (via the outbox) and have an indexer consume them. Apply a change only if its version is greater than the stored one (external versioning), so a late old update is ignored, and keep a tombstone for deletes so an old update cannot resurrect a deleted document.',
    },
  ],
};
