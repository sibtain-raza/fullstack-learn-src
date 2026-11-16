import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designQaPlatform: LessonSource = {
  id: 'design-qa-platform',
  title: 'Worked design: a Q&A platform (Stack Overflow, Quora)',
  level: 'Intermediate',
  summary:
    'A read-heavy content site where the schema and the counters are the interview: questions, answers, votes and tags, a vote model that prevents duplicates and keeps counts fast, reputation, search and tag browsing, caching for viral questions, and moderation. A good drill in data modelling and denormalisation.',
  objectives: [
    'Design the schema for questions, answers, comments, votes and tags with the right keys and indexes',
    'Implement votes so a user counts once and the score is cheap to read',
    'Serve a read-heavy workload with caching, search and pagination',
    'Handle reputation, accepted answers, moderation and a viral question',
  ],
  designFirst:
    'Before reading on, sketch your own answer. Users post questions, others answer, anyone can upvote or downvote, the asker can accept one answer, and everything is searchable and browsable by tag. List the tables, how a vote is recorded so that one user cannot vote twice on the same post, how the score shown on a list of 20 questions is read cheaply, and what you do when one question is shared on social media and receives a million views in an hour.',
  sections: [
    {
      heading: 'Step 1: scope and numbers',
      paragraphs: [
        '**Functional requirements.** Register and log in. **Post a question** with a title, a body and up to five tags. **Answer** a question and **comment** on questions and answers. **Vote** up or down on questions and answers. The asker can **accept** one answer. Users earn **reputation** from votes and accepted answers, and privileges depend on it. **Search** by keyword, **browse by tag**, and list questions by newest, most voted or unanswered. Moderation: flag, close, delete. Out of scope for the first pass: notifications, badges, chat, and a recommendation feed.',
        '**Non-functional requirements.** The product is **read-heavy**: a question is written once and read thousands of times, often arriving from a search engine. Reads must be fast and highly available, and slightly stale counts are fine. Writes need integrity (no duplicate votes, correct reputation) but are modest in volume. **SEO** matters, so question pages should be server-rendered with stable URLs. Numbers: 50 million monthly users, 10 million questions in total, 1 million new questions and 2 million answers a month (under 2 writes a second on average), 100 million page views a day (about 1,200 reads a second, 10 times that at peak). At about 5 KB per post the text of all content is tens of gigabytes, small by modern standards, so the storage is easy and the work is in the **read path, search and counters**. That scale fits a relational database with caching and a search index, and it argues against over-engineering with a distributed store.',
      ],
    },
    {
      heading: 'Step 2: schema, votes and counters',
      paragraphs: [
        '**Core tables.** `user(id, name, reputation, created_at)`; `question(id, author_id, title, body, score, answer_count, view_count, accepted_answer_id, status, created_at, last_activity_at)`; `answer(id, question_id, author_id, body, score, created_at)`; `comment(id, parent_type, parent_id, author_id, body, created_at)`; `tag(id, name UNIQUE)` and the join table `question_tag(question_id, tag_id)` with indexes in **both directions** (find a question\'s tags, and find questions by tag, which is the hot one: `(tag_id, created_at DESC)`). Questions and answers can be modelled as one `post` table with a type, which simplifies votes, comments and search at the price of a sparser table; either choice is defensible if you say why. Use **keyset pagination** (`WHERE created_at < :cursor ORDER BY created_at DESC LIMIT 20`) for lists, as in the API evolution lesson, because offsets get slow on deep pages.',
        '**Votes.** A vote is a fact: user U voted +1 on post P. Store it in `vote(user_id, post_id, value, created_at)` with a **composite primary key `(user_id, post_id)`**. That one constraint is the whole duplicate-prevention design: a second vote by the same user on the same post violates the key, so you handle "change or remove my vote" explicitly as an update or delete of that row, in one transaction with the score change. Never rely on the application to check "has this user voted" before inserting, which is a check-then-act race.',
        '**The score.** Computing `SELECT sum(value) FROM vote WHERE post_id = ?` for each of 20 questions on a list page is too slow at scale. The standard answer is **denormalisation**: keep a `score` column on the post, updated in the **same transaction** as the vote row: `UPDATE post SET score = score + :delta WHERE id = ?`, where delta is the difference between the new and the old vote (+1, -1, +2 for a flip from down to up). The vote row is the source of truth and the counter is a derived cache that is always updated with it. A periodic **reconciliation** job recomputes scores from the votes table and fixes drift. For a post that receives thousands of votes a second, the single row becomes hot, so batch updates (aggregate in memory or a queue and apply every second) or shard the counter, and accept that the displayed score may lag a few seconds.',
        '**Reputation.** Reputation is a function of events: +10 when your answer is upvoted, +15 when it is accepted, -2 when downvoted, with daily caps. Compute it **asynchronously** from a stream of vote and accept events (a consumer updating `user.reputation`, with an event log for audit), instead of inside the vote transaction, so that voting stays fast and the reputation rules can change. Privileges (edit, vote, moderate) read the cached reputation. Because the events are the truth, reputation can be recalculated if the rules change or a bug is found.',
        '**Accepted answer.** The asker accepts one answer: `UPDATE question SET accepted_answer_id = :a WHERE id = :q AND author_id = :user`, checked so that only the asker can do it, and the answer must belong to the question. Changing the choice is the same update, with reputation events for the old and new answers.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'qa.sql',
          code: `CREATE TABLE post (
  id           bigserial PRIMARY KEY,
  type         text   NOT NULL,                  -- QUESTION | ANSWER
  parent_id    bigint REFERENCES post(id),       -- an answer points at its question
  author_id    bigint NOT NULL,
  title        text,                             -- questions only
  body         text   NOT NULL,
  score        integer NOT NULL DEFAULT 0,       -- denormalised: sum of votes, kept in step with the vote table
  answer_count integer NOT NULL DEFAULT 0,
  view_count   bigint  NOT NULL DEFAULT 0,       -- updated asynchronously, never per request
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX post_answers_idx ON post (parent_id, score DESC);          -- an answer list, best first

CREATE TABLE vote (
  user_id  bigint NOT NULL,
  post_id  bigint NOT NULL REFERENCES post(id),
  value    smallint NOT NULL CHECK (value IN (-1, 1)),
  PRIMARY KEY (user_id, post_id)                                          -- one vote per user per post, enforced
);

CREATE TABLE question_tag (question_id bigint, tag_id int, created_at timestamptz,
  PRIMARY KEY (question_id, tag_id));
CREATE INDEX tag_questions_idx ON question_tag (tag_id, created_at DESC);  -- browse by tag with keyset pagination

-- Cast or change a vote atomically: the vote row and the counter move together
WITH old AS (SELECT value FROM vote WHERE user_id = :u AND post_id = :p FOR UPDATE),
     up  AS (INSERT INTO vote (user_id, post_id, value) VALUES (:u, :p, :v)
             ON CONFLICT (user_id, post_id) DO UPDATE SET value = EXCLUDED.value RETURNING value)
UPDATE post SET score = score + (:v - COALESCE((SELECT value FROM old), 0)) WHERE id = :p;`,
        },
      ],
    },
    {
      heading: 'Step 3: reads, search, caching and the viral question',
      paragraphs: [
        '**The read path.** A question page needs the question, its answers (sorted by accepted then score), comments, and tags. That is a handful of indexed queries on small rows, and it is the same for every anonymous visitor, so it is **highly cacheable**. Render the page on the server (for SEO and fast first paint) and cache the **rendered result or the data** in Redis and at a **CDN**, with a TTL of a minute or so, or an explicit purge when the question changes. A cached page can show a score that is a few seconds old, which is acceptable. Logged-in details (my vote, edit buttons) are fetched separately by the client, or merged in after the cached page, so the shared part stays cacheable.',
        '**The viral question.** One question gets a million views in an hour after a social-media post. At that rate a database read per view fails, but a cache hit costs almost nothing: the CDN serves the page, and the origin sees one request per TTL per edge location. The vulnerability is the **cache stampede** when the entry expires and thousands of requests miss at once: use request coalescing (one request regenerates while the rest wait or are served stale, `stale-while-revalidate`), and a lock or single-flight on the cache key, as in the cache patterns lesson. The **view counter** must not be a database write per view: count in Redis (`INCR`) or in a log, and flush the totals to the database every few seconds or minutes, accepting that the number lags and can lose a few counts in a crash.',
        '**Search.** Database `LIKE` queries do not scale or rank. Index questions and answers in **Elasticsearch or OpenSearch** (or Postgres full-text search for a smaller system), with fields for title, body, tags and score, and rank by text relevance blended with votes and recency. Keep the index in sync from the database with **CDC** or a queue (as in the distributed-locks lesson), accepting seconds of delay. Support tag filters and the usual lists ("newest", "unanswered", "most voted") through the database indexes, since they are simple range scans, and keep search for free-text queries. Autocomplete for tags is a small cached prefix lookup.',
        '**Moderation and abuse.** Posting and voting are the attack surface. **Rate limit** posting and voting per user and per IP, and gate voting and commenting on reputation. **Detect vote fraud** (voting rings, sock puppets) from patterns in the vote table: many votes between the same pairs of users, new accounts voting in bursts, and reverse the votes found. **Flags** feed a moderation queue, closing and deletion are soft (a `status` field and audit log) so that actions are reversible, and edits keep a **revision history**. Sanitise user HTML and markdown strictly, since the body is rendered to other users (the XSS lessons apply), and make URLs `rel="nofollow"` to discourage spam.',
        '**Scale and failure.** Because the working set is small, a primary database with several read replicas, a Redis cache and a CDN carries a very large site. Shard later by `question_id` if writes grow. If search is down, fall back to a simple tag browse and show a notice. If the cache is down, the database absorbs reads with rate limits, so protect it with a bulkhead. If a replica lags, a user may not see their own just-posted answer, so read-your-writes: route the author\'s next page view to the primary, or show the post from the response. Measure cache hit rate, p99 page latency, vote conflict and fraud rates, search latency and index lag, and counter drift found by reconciliation.',
      ],
      walkthrough: {
        title: 'A question goes viral while users are voting on it',
        steps: [
          'A question is shared on social media and traffic climbs from 5 to 20,000 requests a second. The CDN serves the server-rendered page with a 60-second TTL, so the origin sees roughly one request per edge location per minute instead of 20,000 per second.',
          'At the TTL boundary, 200 edge requests miss the cache simultaneously. The origin uses **single-flight** on the cache key: one request rebuilds the page from the database and Redis, while the others receive the stale copy (`stale-while-revalidate`), so the database sees one query batch, not 200.',
          'Meanwhile a user clicks upvote. The request runs the vote statement: `INSERT ... ON CONFLICT DO UPDATE` on `(user_id, post_id)` and, in the same statement, the `score` change of +1. If the same user clicks again, the old value equals the new one and the delta is 0, so a double click cannot add two points.',
          'The question has thousands of votes per minute, so updating one `score` row on every click would make it hot. The service applies the **batched counter**: votes are written to the `vote` table individually (they are the truth) and the score increments are aggregated for a second and applied once. The score on the page may lag by a second or two.',
          'The view counter is incremented in Redis for every cached or uncached page view and flushed to the database every ten seconds in one update. The page displays the Redis count, a slightly stale number that no one minds.',
          'Overnight, a reconciliation job recomputes `score` from the `vote` table for posts with recent activity and corrects any drift, and a fraud query flags pairs of users who have voted on each other\'s posts dozens of times for review.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Stack Overflow publishes its architecture openly: Nick Craver\'s [Stack Overflow: The Architecture](https://nickcraver.com/blog/2016/02/17/stack-overflow-the-architecture-2016-edition/) describes a small number of servers, SQL Server, Redis and Elasticsearch carrying an enormous read load, which makes a useful counterweight to over-engineered answers. The earlier lessons on cache patterns, CDC and search engines cover the pieces used here, and HelloInterview\'s data modelling article is a good primer on schema design for interviews. Links are cited from memory, so check them.',
      ],
    },
  ],
  takeaways: [
    'A read-heavy content site is a small-data problem: relational schema, strong indexes, caching and a CDN go a very long way.',
    'Enforce one vote per user per post with a composite primary key, and update the post\'s score in the same transaction as the vote.',
    'Denormalised counters are caches of the source of truth; reconcile them periodically and batch updates on hot rows.',
    'Cache rendered pages at the CDN and in Redis; prevent stampedes with single-flight and stale-while-revalidate.',
    'Count views outside the transactional path (Redis, then periodic flush), and compute reputation asynchronously from events.',
    'Use a search index fed by CDC for free text, database indexes for lists and tags, and sanitise and rate-limit user content.',
  ],
  recall: [
    {
      prompt: 'How do you prevent a user from voting twice on the same post?',
      answer: 'A composite primary key on `(user_id, post_id)` in the vote table. A second insert conflicts, so changing a vote is an explicit update of that row, with the score delta applied in the same transaction.',
    },
    {
      prompt: 'Why keep a score column on the post, and what is the risk?',
      answer: 'Summing votes per post for every list view is too slow. A denormalised counter is cheap to read but can drift, so update it in the same transaction as the vote and reconcile it periodically from the votes table.',
    },
    {
      prompt: 'How do you handle a viral question?',
      answer: 'Serve the rendered page from CDN and cache, use single-flight and stale-while-revalidate to avoid stampedes, count views in Redis and flush in batches, and batch counter updates on the hot post.',
    },
    {
      prompt: 'Why compute reputation asynchronously?',
      answer: 'It keeps voting fast, allows rules to change, and an event log makes reputation auditable and recomputable. Privileges read a cached value.',
    },
    {
      prompt: 'Where does free-text search live and how is it kept current?',
      answer: 'In Elasticsearch or OpenSearch (or Postgres full-text for small sites), fed from the database by CDC or a queue, eventually consistent by seconds.',
    },
  ],
  exercises: [
    {
      title: 'Handle edge cases in votes, tags and lists',
      prompt:
        'Answer each with SQL or a short design. (1) A user changes an upvote to a downvote: show the statements and the score change. (2) "Questions tagged java and spring, newest first, page 5000": why is offset pagination a problem and what do you use? (3) Scores on the list page drift from the votes table: how do you find and fix it, and how do you reduce drift? (4) A vote-ring of 50 accounts upvotes each other: what data do you query and what do you do?',
      hints: [
        'A flip from +1 to -1 changes the score by -2.',
        'Keyset pagination uses the last row\'s sort key, and a two-tag filter needs an intersection or a join on the tag index.',
        'Reconciliation compares the stored score with a sum over the vote table.',
        'Fraud shows up as dense mutual voting between a small set of users.',
      ],
      solution: [
        {
          lang: 'sql',
          file: 'answers.sql',
          code: `-- (1) Flip +1 to -1: the vote row and the score change by -2 in one transaction
BEGIN;
UPDATE vote SET value = -1 WHERE user_id = :u AND post_id = :p AND value = 1;     -- 1 row: it really was an upvote
UPDATE post SET score = score - 2 WHERE id = :p;
COMMIT;

-- (2) Keyset pagination for "java AND spring", newest first (page 5000 costs the same as page 1)
SELECT q.id, q.title, q.created_at FROM post q
JOIN question_tag t1 ON t1.question_id = q.id AND t1.tag_id = :java
JOIN question_tag t2 ON t2.question_id = q.id AND t2.tag_id = :spring
WHERE (q.created_at, q.id) < (:last_created_at, :last_id)
ORDER BY q.created_at DESC, q.id DESC LIMIT 20;
-- OFFSET 100000 would read and discard 100,000 rows each time

-- (3) Find drift, then repair; reduce it by always updating in the same transaction and by batching hot rows
SELECT p.id, p.score, COALESCE(v.s, 0) AS actual
FROM post p LEFT JOIN (SELECT post_id, sum(value) s FROM vote GROUP BY post_id) v ON v.post_id = p.id
WHERE p.score <> COALESCE(v.s, 0);
UPDATE post p SET score = COALESCE((SELECT sum(value) FROM vote WHERE post_id = p.id), 0) WHERE p.id = ANY(:drifted_ids);

-- (4) Vote ring: pairs of users who voted for each other many times in the last 7 days
SELECT a.user_id AS voter, b.user_id AS target_author, count(*) AS n
FROM vote a JOIN post p ON p.id = a.post_id AND p.author_id <> a.user_id
JOIN vote b ON b.user_id = p.author_id
JOIN post p2 ON p2.id = b.post_id AND p2.author_id = a.user_id
GROUP BY a.user_id, b.user_id HAVING count(*) >= 20;
-- flag the accounts, reverse the votes and reputation (as events), rate limit and review manually`,
        },
      ],
      explanation:
        'A flipped vote changes the score by two, applied in one transaction with the vote row. Keyset pagination reads only the next 20 rows at any depth, and a join on two tag index rows gives the intersection. Drift is found by comparing the counter with a sum over the source of truth and repaired from it, and vote rings appear as dense mutual voting that is reversed through events and reviewed by people.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'A Postgres Q&A schema with an atomic vote that cannot duplicate under concurrency, a reconciliation query for the score, keyset-paginated tag browsing, and a cached question page with single-flight under load.',
    minutes: 70,
    steps: [
      'Create the tables with the composite primary key on votes. Seed 100,000 questions and 1,000,000 votes. Write the atomic vote statement and a test where 50 threads cast and flip votes for the same user and post; assert one row and the right score.',
      'Add tag browsing with keyset pagination and compare `EXPLAIN` and timing for page 1 and page 5000 against an `OFFSET` version.',
      'Introduce drift deliberately (update a score by hand), write the reconciliation query and repair, and assert zero drift afterwards.',
      'Add a Redis cache for the rendered question data with a 30-second TTL and single-flight on a miss. Load test one hot question with 200 concurrent requests and count database queries with and without single-flight.',
      'Add a Redis view counter flushed to the database every few seconds and verify that the counts add up after a burst.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'A user clicks upvote very quickly in two browser tabs and the post gains +2 from one user. What is the defect?',
      [
        'The vote table has no uniqueness on user and post, so both inserts succeed',
        'The score column is an integer instead of a bigint in the database',
        'The vote is sent over HTTPS, which delays the first request in the pair',
        'The post table has no index on the author id column used for lookups',
      ],
      0,
      'Without a composite primary key (user_id, post_id), nothing stops two rows for the same user and post. The key makes the second insert a conflict and a flip an explicit update.',
      `CREATE TABLE vote (\n  id bigserial PRIMARY KEY,\n  user_id bigint,\n  post_id bigint,\n  value smallint\n);`,
    ),
    q(
      undefined,
      'Why is the score stored on the post row in addition to the vote table?',
      [
        'Reading it is a single column lookup, while summing votes per post is slow',
        'The vote table cannot store a signed value for downvotes in the database',
        'Search engines require a score column on the same row as the post body',
        'A counter makes votes unique so the primary key can be removed from votes',
      ],
      0,
      'A denormalised counter makes list pages cheap. The vote rows remain the source of truth, and the counter is updated in the same transaction and reconciled periodically.',
    ),
    q(
      'Which is better',
      'A question receives a million views in an hour. Where should the view count be incremented?',
      [
        'In Redis on each view, flushed to the database in periodic batches',
        'In the database row with an UPDATE statement on every single view',
        'In a file on each web server, merged by hand at the end of the day',
        'Nowhere, since the view count is not a useful number for the site',
      ],
      0,
      'A database write per view would overload the row. Counting in Redis and flushing in batches keeps writes low, at the cost of a slightly stale and best-effort count.',
    ),
    q(
      'Predict the output',
      'A user\'s existing vote is +1 and they change it to -1. By how much should the post score change?',
      [
        '-2: remove the +1 and add the -1',
        '-1: add the new vote value to the score',
        '0: a vote can never be changed after it is cast',
        '+1: the old vote is counted again, in addition to the new one',
      ],
      0,
      'The delta is the new value minus the old value: -1 - (+1) = -2. Applying only the new value would leave the old upvote counted.',
      `// old = vote.value (+1), new = -1\nint delta = newValue - oldValue;\njdbc.update("UPDATE post SET score = score + ? WHERE id = ?", delta, postId);`,
    ),
    q(
      undefined,
      'A cached question page expires and 300 requests miss at the same instant. What prevents a stampede on the database?',
      [
        'Single-flight on the cache key, with stale content served meanwhile',
        'A longer database connection timeout for each of the waiting requests',
        'A second cache that stores the same page under a different key',
        'Disabling the cache for pages that have had more than 1,000 views',
      ],
      0,
      'Only one request should rebuild the entry while others wait or get the stale copy. Without it, every miss queries the database at once, as in the cache stampede problem.',
    ),
    q(
      undefined,
      'Browsing questions by tag at page 5000 is slow with `OFFSET 100000`. What is the best fix?',
      [
        'Keyset pagination using the last seen created_at and id values',
        'A larger page size so that fewer pages are needed to reach the end',
        'A cache that stores every page of every tag for the next few hours',
        'Removing the ORDER BY clause so that the database can skip sorting',
      ],
      0,
      'Offsets make the database read and discard all skipped rows. A keyset condition on an indexed sort key jumps straight to the next page at any depth.',
    ),
  ],
};
