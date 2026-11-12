import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designPastebin: LessonSource = {
  id: 'design-pastebin',
  title: 'Worked design: Pastebin',
  level: 'Intermediate',
  summary:
    'Design a service that stores text snippets and serves them by link: separate metadata from content, put blobs in object storage, expire old pastes, count views without slowing reads, and deduplicate identical content.',
  objectives: [
    'Split a record into small queryable metadata and large blob content, and say why',
    'Estimate storage and bandwidth for a read-heavy content service',
    'Implement expiry, deduplication by content hash, and reference counting',
    'Take analytics off the read path with batched counters',
  ],
  designFirst:
    'Design a service like Pastebin. Users paste text and get a link; anyone with the link can read it; pastes can expire. Write your assumptions (pastes per day, average size, read-to-write ratio, retention), the API, where you will store the text and where the metadata, how expiry works, and the hardest scaling problem you expect. Then compare with the worked design below.',
  sections: [
    {
      heading: 'Step 1: scope and numbers',
      paragraphs: [
        '**Functional.** A user submits text and gets a unique URL. Anyone with the URL reads the text. A paste may have an **expiry** (10 minutes, a day, never). The service tracks **views** per paste. **Out of scope**: accounts, editing, search over paste content, syntax highlighting (a client concern). **Non-functional.** Reads must be fast and available; writes can be a little slower; pastes must not be lost before expiry; and the URL must not be guessable enough to enumerate private pastes.',
        '**Numbers.** Assume 1 million new pastes a day, an average of 10 KB (a few pages of text), and a **5:1 read-to-write ratio**, so 5 million reads a day. Writes: 1 M / 100,000 s is about **10 a second**. Reads: about **50 a second** on average, say 250 at peak. These are small numbers. **Storage**: 1 M × 10 KB = **10 GB a day**, 3.6 TB a year, and with three copies and a retention that mixes expiring and permanent pastes, tens of TB over a few years. The metadata (id, created, expiry, size, content location) is about 100 bytes, so 100 MB a day, only **36 GB a year**. The conclusion drives the design: **the metadata is tiny and the content is large**, and they belong in different stores.',
        '**API.** `POST /pastes {content, expiresIn?}` returns `201 {id, url}`. `GET /pastes/{id}` returns the text (404 if unknown or expired, **410 Gone** if known but expired is a nice touch). `GET /pastes/{id}/stats` returns the view count.',
      ],
    },
    {
      heading: 'Step 2: high-level design',
      paragraphs: [
        'A load balancer fronts stateless application servers. The servers talk to two stores. **Metadata** goes in a relational (or key-value) database: `pastes(id PK, created_at, expires_at, size_bytes, content_key, content_hash)`. **Content** goes in **object storage** (S3 style), under a key such as `pastes/{content_hash}`. Object storage is built for large, durable, cheap blobs, scales to petabytes, and replicates for you, which a database is poor at. A **cache** holds recently read content and metadata for hot pastes, and a **CDN** can serve popular pastes directly because the content is immutable.',
        'The write path: validate size (cap it, for example at 10 MB, and reject more), generate an id (the counter and base62 approach from the shortener, or random ids), write the blob to object storage, then insert the metadata row. **Order matters**: write the blob first, then the metadata. A crash between them leaves an orphaned blob (harmless, cleaned by a sweeper); the reverse order leaves metadata pointing at nothing, which is a visible error. The read path: look up metadata by id (cache, then database), check expiry, fetch the content (cache, then object storage), return it.',
        'Because pastes are **immutable**, caching is easy and safe: the content for a given hash never changes, so it can be cached forever and by anyone. This is why the CDN fits well, and why putting the **content hash** in the storage key gives you deduplication for free, covered below.',
      ],
    },
    {
      heading: 'Step 3: the hard parts',
      paragraphs: [
        '**Expiry.** Never trust a "delete at expiry" timer to be on time. Do both: **check `expires_at` on every read** (so an expired paste is never served, even if still stored) and run a **background sweeper** that deletes expired rows and their blobs in batches, off the request path. Index `expires_at` so the sweeper can find work without scanning the table. Keep the sweep gentle: delete a few thousand at a time with a pause so it does not compete with live traffic.',
        '**Deduplication.** Many pastes are identical (a common config, a popular snippet). Hash the content (SHA-256) and use the hash as the blob key: if a blob with that key already exists, **do not upload again**, just point the new metadata row at it. Saves storage and write bandwidth. The catch is **deletion**: the blob is shared, so deleting one paste must not remove content that others still use. Keep a **reference count** per blob (increment on create, decrement on delete or expiry) and delete the blob only when the count reaches zero. Update the count atomically with the metadata change, or the count drifts.',
        '**View counting.** Updating a counter row on every read turns a read-only path into a write path: 250 reads a second would be 250 row updates a second against the same hot rows, and a celebrity paste would be a lock contention hot spot. Instead, **count in memory and flush in batches**: each app server keeps `Map<pasteId, count>` and flushes the totals to the database every few seconds (the write-behind pattern from the caching lesson). Reads stay fast, writes coalesce into a few updates, and the cost is that a crash loses up to a few seconds of counts, which is acceptable for a statistic. For exact counts, publish view events to a log (Kafka) and aggregate downstream.',
        '**Abuse.** Public paste sites attract spam, malware and leaked secrets. Rate-limit creation per IP, cap sizes, scan or flag content asynchronously, and support takedown by deleting the metadata row (reads then 404 immediately), with the blob removed once its reference count reaches zero.',
      ],
      walkthrough: {
        title: 'Two identical pastes, one deleted',
        steps: [
          'Alice pastes a 12 KB log. The server hashes it (`h1`), finds **no blob** named `h1`, uploads it, sets the blob\'s reference count to 1 and inserts metadata `{id: aB3, content_hash: h1, expires_at: +1 day}`.',
          'Bob pastes **exactly the same log** a minute later. The hash is `h1`. The blob exists, so **nothing is uploaded**; the reference count becomes 2 and metadata `{id: xY9, content_hash: h1, expires_at: never}` is inserted.',
          'Reads for either id fetch metadata, then the blob `h1`. Both return the same text; storage holds it once.',
          'Alice\'s paste expires. The sweeper removes her metadata row and **decrements** the count to 1. The blob stays, because Bob still needs it.',
          'Bob deletes his paste. The count drops to 0, so the blob is **deleted** from object storage.',
          'If the sweeper crashed after deleting the metadata but before decrementing, the count would be too high and the blob would leak. Doing the metadata delete and the count update in one transaction, or reconciling counts periodically, prevents that.',
        ],
      },
    },
    {
      heading: 'Step 4: scale and failure',
      paragraphs: [
        'At this size one database holds the metadata with a replica for reads and a standby. The reads that dominate are served by the cache and CDN. If volume grew a hundredfold, shard the metadata by hash of the id, and rely on object storage, which already scales horizontally. The single point of failure to remove first is the metadata database (add a replica with automatic failover); object storage is replicated by the provider.',
        'On failure: if the cache is cold or down, the database and object storage absorb the reads, so size them for that case or protect them with single-flight on misses. If object storage is briefly unavailable, return a clear 503 for content while metadata and stats still work. If the id generator is unavailable, servers keep using their allocated blocks.',
        'What to measure: read latency percentiles, cache and CDN hit rates, storage growth per day, the sweeper\'s backlog (rows past expiry still stored), the **dedup ratio** (blobs referenced more than once) and the error rate on uploads. A growing sweeper backlog is the early warning that expiry has fallen behind.',
      ],
      callout: {
        tone: 'tip',
        title: 'Metadata and content, separate on purpose',
        body: 'Small, queryable, mutable data goes in a database. Large, immutable, rarely scanned data goes in object storage, addressed by hash. Splitting them makes each store do what it is good at, and makes deduplication and CDN caching almost free.',
      },
    },
  ],
  takeaways: [
    'Metadata (about 100 bytes) and content (about 10 KB) differ by orders of magnitude, so they live in different stores.',
    'Write the blob first, then the metadata; a crash then leaves a harmless orphan instead of a dangling pointer.',
    'Check expiry on every read and sweep expired data in the background.',
    'Hash-addressed immutable content gives deduplication and safe forever-caching.',
    'Shared blobs need reference counts, updated atomically with metadata changes.',
    'Count views in memory and flush in batches so the read path never writes.',
  ],
  exercises: [
    {
      title: 'Add private pastes and a size limit',
      prompt:
        'Product wants (1) private pastes readable only with a secret key in the URL, (2) a hard limit of 10 MB per paste, and (3) a "burn after reading" option that deletes the paste after its first view. For each, say what changes in the data, the write path and the read path, and what could go wrong (race conditions in particular). Then run the lab to build the service.',
      hints: [
        'Two people open a burn-after-reading link at the same moment. What must be true?',
        'Where is the cheapest place to enforce a size limit?',
        'A secret key must have enough randomness to be unguessable.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Private:  generate a long random token (128 bits, not a counter) as the id, or add a random secret and store only its
          hash; the read compares. Public ids stay short and sequential-looking, private ids are unguessable.
Size:     reject at the edge (Content-Length check, and a streaming limit) before reading the body into memory
          and before touching storage; also validate again server-side.
Burn:     the "claim" must be atomic: UPDATE pastes SET burned = true WHERE id = ? AND burned = false, and serve the
          content only if exactly one row was updated. Two simultaneous readers then cannot both succeed.
          Caching must be disabled for these (no CDN, Cache-Control: no-store).`,
        },
      ],
      explanation:
        'Burn-after-reading is the interesting one: it is a read that must behave like a write, so it needs an atomic claim, and anything that caches it breaks the guarantee.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A paste service with metadata and content stored separately, content deduplicated by SHA-256 with reference counting, expiry checked on read and swept in the background, and a batched view counter.',
    minutes: 55,
    steps: [
      'Run `./lab design-pastebin`. `PasteService` uses an in-memory `BlobStore` (content keyed by hash) and keeps metadata itself. The clock and id supplier are injected so the tests are exact.',
      '`create(content, ttl)` hashes the content with SHA-256 (hex), stores the blob only if its hash is new, increments the blob\'s reference count, stores metadata and returns the id from the supplier. Content over `maxBytes` (UTF-8) throws `IllegalArgumentException`. A null ttl means never expires.',
      '`read(id)` returns the content, or empty if the id is unknown or the paste has expired (expired when now is not before expiry). `delete(id)` removes the metadata and decrements the blob count, removing the blob at zero.',
      '`sweepExpired()` deletes every expired paste the same way and returns how many it removed. `ViewCounter` counts in memory (`record(id)`) and `flush()` returns and clears the totals.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A paste is about 10 KB of text with 100 bytes of metadata. Where should each live?',
      [
        'Both in one database row',
        'Metadata in a database, text in object storage',
        'Both in the application cache',
        'Text in the database, metadata on disk',
      ],
      1,
      'Metadata is small and queried; content is large and immutable. A database suits the first and object storage the second, and the split lets each scale on its own.',
    ),
    q(
      'Spot the bug',
      'Alice and Bob paste identical text, sharing one blob. Alice\'s paste expires and the sweeper deletes the blob. Bob\'s link now returns an error. What is missing?',
      [
        'A reference count on the blob',
        'A longer cache lifetime',
        'A faster expiry sweeper',
        'A bigger object store',
      ],
      0,
      'A deduplicated blob is shared, so it may only be deleted when no metadata still references it. A reference count, updated atomically, tracks that.',
      `void expire(Paste p) {
    metadata.delete(p.id());
    blobs.delete(p.contentHash());      // other pastes may still use this blob
}`,
    ),
    q(
      'Predict the output',
      'Metadata is written first, then the blob upload fails and the request errors. What does a reader see for that id?',
      [
        'The text, from the cache',
        'A pointer to a missing blob',
        'A clean 404 response',
        'An empty paste with no error',
      ],
      1,
      'The metadata row exists but its content is absent, so reads fail in a confusing way. Writing the blob first means a failure leaves only an orphaned blob, which a sweeper removes.',
    ),
    q(
      undefined,
      'Why count views in memory and flush in batches instead of updating a row per read?',
      [
        'Row updates cannot store numbers',
        'It keeps the read path free of writes',
        'Batches make counts exact always',
        'Databases always forbid concurrent updates',
      ],
      1,
      'A per-read update turns every read into a write and creates hot-row contention. Batching coalesces thousands of increments into a few updates at the cost of a few seconds of possible loss.',
    ),
    q(
      undefined,
      'How should expiry be enforced reliably?',
      [
        'Only with a database timer',
        'Check on read and sweep later',
        'Only when the cache evicts',
        'By deleting at upload time',
      ],
      1,
      'Checking expires_at on every read guarantees an expired paste is never served, and a background sweeper reclaims storage without being on the critical path.',
    ),
  ],
  recall: [
    {
      prompt: 'Give the key numbers for a paste service and the design they imply.',
      answer:
        '1 M pastes a day at 10 KB is 10 GB a day (3.6 TB a year) of content but only about 100 MB a day of metadata, with about 10 writes and 50 reads a second. So the data is mostly large blobs and the traffic is small: object storage for content, a small database for metadata, cache and CDN for hot reads.',
    },
    {
      prompt: 'How do deduplication and deletion work together?',
      answer:
        'Hash the content (SHA-256) and use the hash as the blob key; if it exists, skip the upload and just add a metadata row. Because blobs are shared, keep a reference count updated atomically with metadata changes, and delete the blob only when the count reaches zero. Reconcile counts periodically to prevent leaks.',
    },
    {
      prompt: 'How do you handle expiry and view counting without hurting reads?',
      answer:
        'Expiry: check expires_at on every read so expired data is never served, plus an indexed background sweeper that deletes expired rows and blobs in small batches. Views: count in memory per server and flush batched totals periodically (write-behind), or emit events to a log and aggregate downstream; accept losing a few seconds of counts.',
    },
  ],
};
