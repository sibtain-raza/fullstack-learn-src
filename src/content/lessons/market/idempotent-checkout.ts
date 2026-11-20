import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const idempotentCheckout: LessonSource = {
  id: 'mk-idempotent-checkout',
  title: 'Idempotent checkout: idempotency keys, replays and safe retries',
  level: 'Advanced',
  summary:
    'Make "pay" safe to retry: why networks force clients to retry, how an Idempotency-Key header and a table with a primary key turn a duplicate request into a replay of the first answer, and the edge cases (same key with a different body, simultaneous requests, crashes) that decide whether it is really safe.',
  objectives: [
    'Explain why timeouts make retries unavoidable and what idempotency means for an operation',
    'Implement the Idempotency-Key protocol with an atomic claim, a stored response and a request fingerprint',
    'Handle a reused key, simultaneous duplicates, abandoned claims and server errors correctly',
    'Store the response as exact bytes and understand why jsonb would break the replay',
  ],
  sections: [
    {
      heading: 'Retries are not optional',
      paragraphs: [
        'A buyer taps "Place order". The request reaches your server, the order is created, and the response is lost on the way back because their phone switched from Wi-Fi to mobile data. The app sees a **timeout**. It cannot tell the difference between "the server never got it" and "the server did it but I never heard". The honest options are to retry (risking a second order) or to give up (risking none). Real clients retry, and so do proxies, load balancers, job queues and your own HTTP client libraries, often automatically. **Every request that can fail with an unknown outcome will be sent twice eventually**.',
        'An operation is **idempotent** if doing it twice has the same effect as doing it once. Some methods are idempotent by nature: `PUT /products/7` with the same body leaves the same state, and `DELETE` of something already gone is still "gone". `POST /checkout` is not: each call creates another order and takes stock again. For money, a duplicate is the worst kind of bug, because it is hard to see, expensive, and directly harms a customer.',
        'The established solution is an **idempotency key**. The client generates a unique value (a UUID) **once per intended action** and sends it in an `Idempotency-Key` header, including on every retry of the same action. The server remembers, per key, what it did and what it answered. A repeat with the same key does no new work and returns the **stored answer**. Payment providers such as Stripe popularised the pattern, and you will implement the same contract on your own API.',
      ],
    },
    {
      heading: 'The protocol, with a table as the arbiter',
      paragraphs: [
        'The table is `idempotency_keys (user_id, key, request_hash, status_code, response, created_at)` with a **primary key on `(user_id, key)`**. Scoping by user means one buyer cannot collide with, or replay, another\'s key. The handler follows four steps. **Claim**: `INSERT ... ON CONFLICT DO NOTHING`. If it inserted a row, this request owns the key and proceeds. If not, a row already exists. **Compare**: load it; if the stored `request_hash` differs from this request\'s hash, the client reused a key for a different request, which is a bug on their side, so answer **422**. **Replay**: if the stored row has a `status_code`, the first request finished; send back the saved status and body, with a header `Idempotent-Replayed: true`. **Wait**: if the row exists but has no status yet, the first request is still running; answer **409** with `Retry-After: 1`.',
        'The **primary key is what makes the claim atomic**. It is tempting to "SELECT, and if none, INSERT", but that is the same check-then-act race as the oversell bug: two simultaneous first requests both find nothing and both proceed. A single `INSERT` that either succeeds or conflicts lets the database choose exactly one winner. We tested it by firing **10 simultaneous requests with the same key**: the result was **1 created, 9 replayed, and 0 told to retry**, with stock reduced exactly once.',
        'The **request hash** is a SHA-256 of the user, the route and the body. It guards against a subtle mistake: a client library that reuses a key for a genuinely different order would otherwise get the **first order\'s response** back and think its new order succeeded. The 422 turns that silent corruption into a loud error. Include only what defines the request; do not hash volatile headers such as timestamps.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/orders/idempotency.go',
          code: `func (s Store) BeginKey(ctx context.Context, userID, key, hash string) (*Saved, error) {
	tag, err := s.Pool.Exec(ctx,
		\`INSERT INTO idempotency_keys (user_id, key, request_hash) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING\`,
		userID, key, hash)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 1 {
		return nil, nil // we own the key
	}

	var storedHash string
	var status *int
	var body []byte
	err = s.Pool.QueryRow(ctx,
		\`SELECT request_hash, status_code, response FROM idempotency_keys WHERE user_id = $1 AND key = $2\`,
		userID, key).Scan(&storedHash, &status, &body)
	// ...handle ErrNoRows by retrying the claim...
	if storedHash != hash {
		return nil, ErrKeyReused
	}
	if status == nil {
		// ...take over an abandoned claim older than 60 seconds, otherwise:
		return nil, ErrInProgress
	}
	return &Saved{Status: *status, Body: body}, nil
}`,
        },
      ],
      walkthrough: {
        title: 'Three requests with one key',
        steps: [
          'Request 1 arrives with `Idempotency-Key: k1`. `INSERT ... ON CONFLICT DO NOTHING` adds the row, so `BeginKey` returns "you own it". The handler runs `Checkout`, which creates the order and takes stock.',
          'The handler stores the response: `FinishKey` sets `status_code = 201` and `response` to the exact JSON bytes it sent. The client never receives it (timeout).',
          'Request 2 arrives with the same key and body. The insert conflicts, the row is found with a matching hash and a stored status, so the handler writes **status 201 and the saved bytes** with `Idempotent-Replayed: true`. No second order, no second stock change.',
          'Request 3 arrives with the same key but a different body. The hash differs, so it is rejected with **422**: this key already belongs to a different request.',
          'If request 1 had crashed before `FinishKey`, the row would have no status. A retry within 60 seconds gets 409 "still running"; after 60 seconds the claim is considered abandoned and the retry takes it over.',
        ],
      },
    },
    {
      heading: 'Edge cases that decide whether it is really safe',
      paragraphs: [
        '**What to save.** Save the response for any outcome that is a **real answer about the request**: a 201 created, a 409 out of stock, a 422 empty cart. Replaying those is correct, and the out-of-stock test confirms the refusal is replayed too. Do **not** save a **5xx**: a server error says nothing about whether the work happened, so the handler **deletes the claim** (`ReleaseKey`) and lets the client retry for real. Saving a 500 would make a one-second glitch permanent for that key.',
        '**Save exact bytes.** The first version of the table used a `jsonb` column for the response, and the replay test failed: the replayed body was **not byte-identical** to the first. PostgreSQL `jsonb` parses and re-serialises JSON, reordering keys and changing whitespace and number formatting. A client or an audit comparing responses sees a difference. The fix is `bytea`, which stores precisely the bytes you sent. When "the same answer" is the whole point, store the answer, not a parsed version of it.',
        '**Atomicity with the work.** Our implementation claims the key, does the work in its own transaction, and then records the response in a separate statement. A crash between the two leaves a claim with no response, which is why abandoned claims can be taken over. Stronger designs write the key and the business change in **one transaction**, so either both or neither exist; that is possible when the work is entirely in one database, and it removes the abandoned-claim state. For work that calls an external service (a card charge), the key must also be sent **downstream** to the provider so that the provider deduplicates too, which the payments phase covers.',
        '**Housekeeping.** Keys must expire, or the table grows forever. Keep them for 24 to 48 hours (longer than any sane client retry window) and delete older rows in a periodic job. Cap the key length, require the header on unsafe endpoints (we return 400 without one), and never let a key from one user affect another, which the `(user_id, key)` primary key guarantees.',
      ],
      callout: {
        tone: 'tip',
        title: 'Idempotent receivers, not just idempotent senders',
        body: 'Idempotency keys protect an API against its clients. The same idea protects your own message consumers: when a Kafka consumer processes an event twice (at-least-once delivery), a unique processed-events table or a natural idempotent update stops the second run from doing damage. Phase 6 uses exactly that.',
      },
    },
  ],
  takeaways: [
    'Unknown outcomes force retries, so any operation that moves money or stock must tolerate being sent twice.',
    'An Idempotency-Key per intended action, scoped to the user, lets the server replay a stored response instead of repeating the work.',
    'Claim the key with an atomic INSERT ... ON CONFLICT on a primary key; a SELECT-then-INSERT is the same race as the oversell bug.',
    'Fingerprint the request: the same key with a different body is a client bug and returns 422; a key still in progress returns 409 with Retry-After.',
    'Save real answers (including 409 and 422) as exact bytes in bytea, release the claim on a 5xx, expire old keys, and pass the key to external providers.',
  ],
  recall: [
    {
      prompt: 'Why can a client not safely avoid retrying a timed-out checkout?',
      answer: 'A timeout hides whether the server did the work. Giving up risks a lost order and retrying risks a duplicate, and clients, proxies and libraries retry automatically anyway.',
    },
    {
      prompt: 'How does the protocol decide between do-the-work, replay, 409 and 422?',
      answer: 'It claims the key atomically. If it inserted the row, it does the work. If the row exists with a different hash it is 422; with a stored status it replays; with no status yet it is 409.',
    },
    {
      prompt: 'Why store the response as bytea rather than jsonb?',
      answer: 'jsonb re-serialises JSON and can reorder keys and change formatting, so a replay would not be byte-identical to the first response. bytea keeps the exact bytes.',
    },
    {
      prompt: 'Should a 500 response be saved under the key?',
      answer: 'No. A server error does not say whether the work happened, so the claim is released and the client can retry for real.',
    },
  ],
  exercises: [
    {
      title: 'Expire old keys and prove it',
      prompt:
        'Write `PurgeKeys(ctx, olderThan time.Duration) (int64, error)` that deletes finished keys older than the given age but **never** deletes a key whose request is still running (null status) and younger than 60 seconds. Test with rows inserted at different ages, using `UPDATE idempotency_keys SET created_at = ...` to backdate them, and assert which survive.',
      hints: [
        'Delete where `created_at < now() - $1::interval` and the row is finished or abandoned (`status_code IS NOT NULL OR created_at < now() - interval \'60 seconds\'`).',
        'Pass the duration as text such as `\'48 hours\'` or use `make_interval(secs => $1)`.',
        'Backdate rows directly in the test rather than sleeping.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/orders/purge.go',
          code: `// PurgeKeys removes finished keys older than the retention period. A key that is still running keeps its
// claim until it is old enough to count as abandoned.
func (s Store) PurgeKeys(ctx context.Context, olderThan time.Duration) (int64, error) {
	tag, err := s.Pool.Exec(ctx,
		\`DELETE FROM idempotency_keys
		  WHERE created_at < now() - make_interval(secs => $1)
		    AND (status_code IS NOT NULL OR created_at < now() - interval '60 seconds')\`,
		olderThan.Seconds())
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}`,
        },
      ],
      explanation:
        'Retention must be longer than any client retry window, and a still-running claim must be protected from deletion, or a retry could slip through and repeat the work. Backdating rows in the test keeps it fast and deterministic.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A POST /checkout in your marketplace that requires an Idempotency-Key, replays the first response byte for byte, returns 422 for a reused key with a different body and 409 for one still running, and creates exactly one order for ten simultaneous requests.',
    minutes: 100,
    steps: [
      'Write migration `007_idempotency.sql` with the primary key on `(user_id, key)` and a `bytea` response column, and the `BeginKey`, `FinishKey` and `ReleaseKey` methods.',
      'Wire the handler: require the header (400), hash the request, replay a saved answer, and release the key on a 5xx.',
      'Write the tests: a retry replays identical bytes with the replay header, a reused key with another body is 422, an out-of-stock answer is replayed, and 10 simultaneous requests create one order and take stock once.',
      'Change the column to `jsonb`, run the replay test, read the diff in the failure message, and change it back.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A client times out on POST /checkout and sends the same request again with the same Idempotency-Key. The first request had succeeded. What should the server do?',
      [
        'Create a second order because the first response was lost',
        'Return the stored response from the first request unchanged',
        'Return 500 so the client knows something went wrong earlier',
        'Delete the first order and create a new one in its place',
      ],
      1,
      'The key proves it is the same action. The server replays the saved answer and does no new work.',
    ),
    q(
      undefined,
      'Which implementation of "claim the key" is correct under concurrent requests?',
      [
        'SELECT for the key, then INSERT it if nothing was found',
        'INSERT ... ON CONFLICT DO NOTHING and check the rows affected',
        'Keep the keys in a Go map guarded by a sync.Mutex lock',
        'Use the current time in milliseconds as the unique key value',
      ],
      1,
      'A single INSERT lets the primary key choose exactly one winner. SELECT-then-INSERT is a check-then-act race, and a map does not work across instances.',
    ),
    q(
      undefined,
      'The same Idempotency-Key arrives with a different request body. What is the right response?',
      [
        '200 with the stored response from the earlier request',
        '201 with a brand new order made from the new body',
        '422, because the key was already used for another request',
        '404, because the key does not exist for this request body',
      ],
      2,
      'Replaying the first response would make the client believe the new request succeeded. The request fingerprint turns that mistake into an error.',
    ),
    q(
      'Spot the bug',
      'Why does the replayed body differ from the first response in this implementation?',
      [
        'The handler writes the status code after the body bytes',
        'A jsonb column re-serialises JSON and changes key order',
        'The request hash includes the time of the request itself',
        'The header Idempotent-Replayed changes the response body',
      ],
      1,
      'jsonb parses and rewrites JSON (reordering keys and spacing). To replay exactly, store the bytes in a bytea column.',
      `-- migration
CREATE TABLE idempotency_keys (
  user_id uuid NOT NULL, key text NOT NULL, request_hash text NOT NULL,
  status_code int, response jsonb,
  PRIMARY KEY (user_id, key));

// handler
s.FinishKey(ctx, user, key, 201, bodyBytes) // later replayed from the jsonb column`,
    ),
    q(
      undefined,
      'The checkout handler hit a database outage and returned 500. What should happen to the idempotency claim?',
      [
        'It is saved with status 500 so retries get the same error',
        'It stays in progress forever so nobody can retry the call',
        'It is released so the client can retry the request for real',
        'It is converted to a 409 so the client waits an hour',
      ],
      2,
      'A server error does not say whether the work happened. Releasing the claim lets a retry run properly.',
    ),
    q(
      undefined,
      'Why is the idempotency key scoped by user in the primary key?',
      [
        'So one buyer can never collide with or replay another\'s key',
        'Because uuid columns cannot be the only part of a primary key',
        'To let the database compress the rows that share a user id',
        'So keys can be deleted automatically when a user signs out',
      ],
      0,
      'Without the scope, a guessed or colliding key from one account could return another account\'s response.',
    ),
  ],
};
