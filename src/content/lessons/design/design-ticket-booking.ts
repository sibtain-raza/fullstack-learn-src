import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designTicketBooking: LessonSource = {
  id: 'design-ticket-booking',
  title: 'Worked design: a ticket booking system (BookMyShow, trains, flights)',
  level: 'Advanced',
  summary:
    'The most reported design problem in Indian product interviews, end to end: scope and numbers, the catalogue and seat-map read path, the booking write path with holds, payment and idempotent confirmation, surviving a blockbuster release with a waiting room, and the third-party inventory twist.',
  objectives: [
    'Separate the read-heavy browse path from the write-critical booking path',
    'Design seat holds, payment and confirmation so no seat is sold twice',
    'Absorb a release-day spike with caching, a waiting room and rate limits',
    'Handle inventory owned by a third party and the failure cases around payment',
  ],
  designFirst:
    'Before reading on, sketch your own answer in ten minutes. A cinema-booking product shows movies for a city, lets a user pick seats for a show and pay, and must never sell a seat twice. List the entities, the three or four main APIs, what happens between "select seat" and "ticket issued", and what you would do when 200,000 people try to book the same new release at noon. Compare with the design below.',
  sections: [
    {
      heading: 'Step 1: scope and numbers',
      paragraphs: [
        '**Functional requirements.** Browse movies and shows by city and date. View the seat map of a show with live availability. Select seats and **hold** them while paying. Pay, and receive a confirmed ticket by email and in the app. Cancel with a refund under a policy. Admin and theatre systems add shows and prices. Out of scope for the first pass: recommendations, reviews, food ordering. State your assumptions aloud: one seat sells to one person, seats are reserved (not general admission), and payment goes through a third-party gateway.',
        '**Non-functional requirements.** Correctness first: **no double booking**, ever, and no taking payment for a seat that is gone. Browsing must be fast and highly available, and it is allowed to be slightly stale. Booking can be slower and must be strongly consistent for one show. Traffic is **very spiky**: ordinary evenings are calm, and the release of a big film or an IPL match brings a burst. Numbers help decide architecture. Say 10 million daily active users, 100 browse requests for every booking, and 500,000 shows a day across 5,000 screens. Browse is then around 100 million reads a day (about 1,200 per second average, 10 times that at peak), while bookings are about 1 million a day (about 12 per second average). A hit film can send 100,000 users to one show\'s 250 seats, so the hard problem is **contention on a small number of rows**, not total volume.',
        'That ratio decides the shape. The **read path** (catalogue, show lists, seat maps) is cacheable and horizontally scalable. The **write path** (hold, pay, confirm) touches few rows but demands correctness, so it goes to a transactional database with the contention techniques from the previous lesson. Treating them as two paths with different consistency requirements is the central design idea.',
      ],
    },
    {
      heading: 'Step 2: high-level design',
      paragraphs: [
        '**Entities.** `City`, `Theatre`, `Screen` (with a seat layout), `Movie`, `Show` (a movie on a screen at a time, with pricing), `ShowSeat` (one row per seat per show, with a state), `Booking` (user, show, seats, status, amount), and `Payment`. The layout of a screen is static data; the **per-show seat state** is the hot data. `ShowSeat(show_id, seat_id, state, holder, hold_expires_at, booking_id)` with a primary key on `(show_id, seat_id)` and the states `AVAILABLE`, `HELD`, `BOOKED`.',
        '**APIs.** `GET /cities/{id}/movies`, `GET /movies/{id}/shows?city=&date=`, `GET /shows/{id}/seats` (seat map with availability), `POST /shows/{id}/holds` (body: seat ids; returns a hold id and expiry), `POST /bookings` (hold id, payment method; returns a pending booking and a payment session), `POST /payments/callback` (from the gateway), `GET /bookings/{id}`, `DELETE /bookings/{id}`. Every state-changing call takes an **idempotency key**, because mobile networks retry.',
        '**Components.** A CDN and API gateway in front. A **catalogue service** reading from a replicated database (or a search index for movie search), with heavy caching since movies and showtimes change rarely. A **seat service** owning `ShowSeat` and exposing the seat map and holds. A **booking service** orchestrating hold, payment and confirmation, and a **payment service** wrapping the gateway. A **notification service** sends tickets, as in the notification-system lesson. Cache and queue sit between them: Redis for seat-map snapshots and rate limits, Kafka or SQS for events such as `BookingConfirmed`.',
        '**The seat map is a read-mostly view of write-critical data.** Serving every seat-map request from the transactional database would crush it on release day. Instead, cache the seat map per show in Redis with a **very short TTL** (one to three seconds) or update it on each state change, and accept that a user may see a seat as available that was just taken. That is fine, because the **hold is the authority**: when the user selects a seat, the conditional update either succeeds or says "just taken, pick another". Show a clear message and refresh the map. The cache makes browsing cheap, and correctness lives only on the write.',
        '**The booking flow.** The user selects seats and the client calls the hold endpoint. The seat service runs, in one transaction, a conditional update for every requested seat (all or none): `UPDATE show_seat SET state = \'HELD\', holder = ?, hold_expires_at = now() + 5 min WHERE show_id = ? AND seat_id = ? AND (state = \'AVAILABLE\' OR (state = \'HELD\' AND hold_expires_at < now()))`, checking that the number of affected rows equals the number of seats, and rolling back otherwise. The user then pays within the hold window. The payment callback triggers the confirm step, which converts `HELD` to `BOOKED` only if the same holder still has an unexpired hold. If the hold expired while the payment was in flight, the system must **refund** (or rebook if the seats are still free), so confirmation is designed with that branch, not just the happy path.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'booking.sql',
          code: `CREATE TABLE show_seat (
  show_id         bigint  NOT NULL,
  seat_id         int     NOT NULL,
  state           text    NOT NULL DEFAULT 'AVAILABLE',   -- AVAILABLE | HELD | BOOKED
  holder          bigint,
  hold_expires_at timestamptz,
  booking_id      bigint,
  PRIMARY KEY (show_id, seat_id)
);

-- Hold N seats atomically (run inside one transaction; compare rows affected with N, roll back if fewer)
UPDATE show_seat
SET    state = 'HELD', holder = :user, hold_expires_at = now() + interval '5 minutes'
WHERE  show_id = :show AND seat_id = ANY(:seats)
  AND (state = 'AVAILABLE' OR (state = 'HELD' AND hold_expires_at < now()));

-- Confirm after payment: only the same holder, only while the hold is still valid
UPDATE show_seat
SET    state = 'BOOKED', booking_id = :booking, hold_expires_at = NULL
WHERE  show_id = :show AND seat_id = ANY(:seats)
  AND  state = 'HELD' AND holder = :user AND hold_expires_at > now();

-- Idempotent payment callbacks: the gateway's payment id may arrive twice
CREATE TABLE payment_event (payment_id text PRIMARY KEY, booking_id bigint NOT NULL, status text NOT NULL);
INSERT INTO payment_event VALUES (:pid, :booking, 'SUCCESS') ON CONFLICT (payment_id) DO NOTHING;`,
        },
      ],
    },
    {
      heading: 'Step 3: the hard parts',
      paragraphs: [
        '**Release-day spikes.** When a blockbuster opens, 200,000 users hit the same show within seconds. Layers of defence: the CDN and cache absorb browse traffic; **rate limiting** per user and per IP stops scripts and bots from holding every seat; and a **virtual waiting room** admits users at a controlled rate. In a waiting room, users arriving beyond capacity get a queue position and a token, and are let through to the seat-selection page in batches that the database can handle (tickets for IPL matches and concerts use this). It protects the write path by **shedding load deliberately**, which is better than letting the database fall over. Also limit seats per booking (say, six) and hold time, so one account cannot lock a theatre.',
        '**Hot rows.** A single show has at most a few hundred seats, so contention is bounded: the conditional updates serialise on row locks for milliseconds. The danger is not row contention but **connection exhaustion** and slow queries when thousands of requests arrive together. Keep transactions short (no calls to the payment gateway inside a database transaction), use a bounded connection pool, and partition by `show_id` so one show\'s load lands on one shard and never blocks another show. If one show is far hotter than the rest, route its seat operations through a **per-show queue or a single-writer service**, which removes lock contention entirely at the price of an asynchronous answer.',
        '**Third-party inventory.** Often the seats belong to a cinema chain\'s or railway\'s own system and you cannot lock their rows. Then your hold is a call to **their hold API** (block seats for N minutes), and you store their hold reference with an expiry slightly shorter than theirs. Their API may be slow or fail, so wrap it with timeouts, retries only for idempotent calls, and a circuit breaker (the resilience lesson). The dangerous state is "we took the money but their confirm failed", so the booking has an explicit state machine (`PENDING_HOLD`, `HELD`, `PAYMENT_PENDING`, `CONFIRMING`, `CONFIRMED`, `FAILED_REFUND_DUE`) and a **reconciliation job** that finds bookings stuck in intermediate states and either completes them or refunds. Reconcile daily with the partner\'s records as well.',
        '**Payment failure cases.** The payment gateway can succeed after your page timed out, call back twice, call back late after the hold expired, or never call back at all. Handle each. Make the callback **idempotent** with the payment id as a unique key. If the callback arrives after hold expiry, check whether the seats are still free: if yes, confirm; if no, refund automatically. If no callback arrives, a job **polls the gateway** for the status of every payment still pending after a few minutes. Never assume a timeout means failure: an unknown payment status is a state that must be resolved by querying, not guessed. Cancellation is the same machinery in reverse: release seats, issue a refund, and make it idempotent.',
      ],
      walkthrough: {
        title: 'Booking two seats on a hot show, from tap to ticket',
        steps: [
          'At noon the film opens. The user is admitted from the **waiting room** and loads the seat map. It comes from a Redis snapshot a second old, served through the CDN-backed API. Seats B4 and B5 look free.',
          'The user selects B4 and B5 and taps "Proceed". The client calls `POST /shows/812/holds` with an idempotency key. The seat service runs one transaction with the conditional update for both seats. It affects 2 rows, equal to the requested count, so the transaction commits and a hold is returned with a 5-minute expiry.',
          'Another user selected B5 a moment earlier. For them, the update affected 1 of 2 rows, so the transaction **rolled back** and returned "seat B5 just taken". Their client refreshes the map and they choose again. No seat was oversold, and no lock was held while anyone waited.',
          'The user pays. The booking service creates a `PAYMENT_PENDING` booking and calls the gateway, returning a payment session. The call to the gateway happens **outside** any database transaction.',
          'The gateway calls back with success. The handler inserts the payment id with `ON CONFLICT DO NOTHING` (a duplicate callback does nothing), then runs the confirm update: `HELD` to `BOOKED` where holder matches and the hold has not expired. 2 rows affected, so the booking becomes `CONFIRMED`.',
          'A `BookingConfirmed` event goes to the queue. The notification service sends the ticket by email and push. The seat-map cache is refreshed for the show. A reconciliation job later checks that no booking remains in `CONFIRMING` for more than ten minutes, and refunds any that do.',
        ],
      },
    },
    {
      heading: 'Step 4: scale, failure and what to measure',
      paragraphs: [
        '**Scaling.** The read path scales by caching and read replicas, with the catalogue cached for minutes and seat maps for seconds. The write path shards by `show_id` (or by city), because a booking touches one show, so there are no cross-shard transactions. Add shards as shows grow, and move hot shows to dedicated capacity. Cache the catalogue at the CDN. Move slow work (emails, analytics, partner sync) behind queues so it never lengthens the booking path.',
        '**Failure modes.** If Redis fails, seat maps fall back to the database with a rate limit, and nothing is lost, because holds live in the database. If the payment gateway is down, show a clear error before holding seats if possible, and expire holds normally. If a database shard fails, shows on it are unavailable, so run replicas with automatic failover and accept a short write outage rather than risk split-brain double booking. If a partner API is down, mark those shows as temporarily unbookable instead of taking payments you cannot fulfil.',
        '**What to measure.** Seat-hold success rate and conflict rate per show, time from hold to confirmation, the number of bookings in intermediate states and their age, payment callback latency and reconciliation corrections (a rising count signals trouble), cache hit rate for seat maps, p99 latency of the hold call, waiting-room queue length, and the double-booking count, which must be zero and should be checked by a periodic audit query (`GROUP BY show_id, seat_id HAVING count(*) > 1` on confirmed bookings). Alert on the age of stuck bookings and on a non-zero audit.',
        'Close the answer by naming what you simplified (one region, one payment gateway, fixed pricing) and the likely next questions: dynamic pricing, group bookings, seat recommendation, multi-region, and how the design changes for **general admission** (a counter per ticket type with the atomic decrement from the contention lesson, instead of per-seat rows).',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'HelloInterview has a worked [Ticketmaster breakdown](https://www.hellointerview.com/learn/system-design/problem-breakdowns/ticketmaster) with the same hold, queue and contention reasoning, and Alex Xu\'s *System Design Interview* volume 2 has a hotel-reservation chapter with the same double-booking problem. The previous lesson on contention covers the SQL mechanisms in depth, the resilience lesson covers circuit breakers for partner APIs, and the notification lesson covers ticket delivery. Check the links; they are cited from memory.',
      ],
    },
  ],
  takeaways: [
    'Split the system into a cacheable read path (catalogue, seat map) and a strongly consistent write path (hold, pay, confirm).',
    'The hold is the authority: the seat map may be stale, and a conditional update decides who gets the seat.',
    'Hold all requested seats in one transaction, compare rows affected with the count, and keep transactions short and free of network calls.',
    'Handle payment in states, with idempotent callbacks, polling for unknown status, and refund when a hold expired before confirmation.',
    'Absorb release-day spikes with caching, rate limits and a virtual waiting room; shard by show.',
    'For third-party inventory, call their hold API with timeouts and a state machine, and reconcile stuck bookings.',
  ],
  recall: [
    {
      prompt: 'Why is a slightly stale seat map acceptable?',
      answer: 'Because correctness does not depend on it. The hold is a conditional update that either succeeds or reports the seat taken, so the map only needs to be cheap and roughly right.',
    },
    {
      prompt: 'How do you hold several seats atomically?',
      answer: 'Run one transaction with a conditional update across all seats, check that the affected row count equals the number requested, and roll back otherwise. All seats are held or none.',
    },
    {
      prompt: 'What happens if the payment callback arrives after the hold expired?',
      answer: 'Check whether the seats are still free: if so, confirm the booking; if not, refund automatically. The state machine and a reconciliation job make this safe.',
    },
    {
      prompt: 'What is a virtual waiting room and why use one?',
      answer: 'A queue that admits users to the booking page at a controlled rate. It sheds load deliberately so the write path is not overwhelmed during a release spike.',
    },
    {
      prompt: 'Why is a payment timeout not a failure?',
      answer: 'The charge may have succeeded. Unknown status must be resolved by polling the gateway or waiting for the callback, never assumed.',
    },
  ],
  exercises: [
    {
      title: 'Extend the design',
      prompt:
        'Answer each in a few sentences with a small schema or diagram. (1) A concert has general admission with 20,000 tickets in three tiers: how does the model change? (2) Users complain that the app shows a seat as free but it is taken: what do you change, and what do you refuse to change? (3) A partner cinema chain owns its seats and its hold API sometimes takes 8 seconds: what do you do? (4) Cancellations must refund and release seats even if the payment gateway is down: how?',
      hints: [
        'General admission has no per-seat identity, so it needs a counter per tier and the atomic decrement.',
        'Staleness is acceptable if the hold gives a clear error and the UI refreshes; consider shortening the cache TTL.',
        'A slow dependency needs a timeout, a state machine and a way to resolve unknown outcomes.',
        'Cancellation can be a saga: record intent, release seats, queue the refund for retry.',
      ],
      solution: [
        {
          lang: 'markdown',
          file: 'extensions.md',
          code: `1. General admission: table tier_stock(event_id, tier, available). Reserve with
   UPDATE tier_stock SET available = available - :n WHERE event_id = :e AND tier = :t AND available >= :n  (rows affected = 1 wins).
   A reservation row with an expiry returns unpaid quantity to stock. No per-seat rows; shard hot events by tier.

2. Staleness: shorten the seat-map TTL, push updates for the show over SSE or WebSocket so open maps refresh, and show a clear
   "just taken" message with an automatic refresh when a hold fails. Do NOT move the map to a strongly consistent read for
   everyone: the hold already guarantees correctness, and that would put the whole browse load on the transactional database.

3. Slow partner hold API: set a 3 second timeout and a circuit breaker; mark the booking PENDING_HOLD and ask the client to wait on a
   status endpoint; resolve unknown outcomes by calling the partner's status API (idempotent) from a reconciliation job; if the
   hold cannot be confirmed within the window, release and tell the user. Never take payment before the partner hold is confirmed.

4. Cancellation with the gateway down: transaction 1 marks the booking CANCELLING and releases the seats (they are ours to
   release); an outbox event queues the refund; a worker retries the refund with backoff and an idempotency key until the gateway
   accepts it; the booking becomes REFUNDED. The user sees "refund initiated" immediately.`,
        },
      ],
      explanation:
        'General admission replaces per-seat rows with an atomic counter. Staleness is handled in the view, since the hold already protects correctness. A slow partner is handled with timeouts, states and reconciliation, never by charging before the hold is confirmed. Cancellation is a saga with an outbox and an idempotent, retried refund.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'A Postgres-backed hold, pay and confirm flow for one show where 200 concurrent clients fight for 20 seats and exactly 20 bookings succeed, with idempotent payment callbacks and a reconciliation job.',
    minutes: 75,
    steps: [
      'Create the `show_seat`, `booking` and `payment_event` tables and seed one show with 20 seats. Write the all-or-nothing hold with the rows-affected check and a test that 200 threads each try to hold 2 random seats. Assert no seat has two holders.',
      'Add confirm and the callback handler with `ON CONFLICT DO NOTHING`. Send each callback twice and assert that only one booking results.',
      'Set a one-second hold, let it expire, and show that another user can take the seats. Then deliver a late payment callback and implement the refund-or-rebook branch.',
      'Write the reconciliation job that finds bookings stuck in `CONFIRMING` or `PAYMENT_PENDING` for more than a minute and resolves them against a fake payment gateway status endpoint.',
      'Add a token-bucket rate limit per user on the hold endpoint and the audit query that must always return zero rows.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Two users book the same seat during a rush. What is the flaw in this flow?',
      [
        'The availability check and the booking write are separate steps',
        'The seat map is cached for two seconds before it is shown',
        'The booking id is generated by the database instead of the client',
        'The payment callback is sent to a different server than the hold',
      ],
      0,
      'Reading availability and then writing leaves a window in which another request books the seat. The check must be inside the write, as a conditional update that reports rows affected.',
      `boolean free = seatRepo.isAvailable(showId, seatId);\nif (free) {\n  bookingRepo.create(showId, seatId, userId);\n}`,
    ),
    q(
      undefined,
      'The seat map is served from a cache that can be two seconds stale. Why is this safe?',
      [
        'The hold is a conditional update, so a stale view cannot cause a double booking',
        'Two seconds is shorter than any possible network delay between users',
        'Stale data is corrected when the user submits the payment form',
        'The cache is cleared automatically whenever any user taps on a seat',
      ],
      0,
      'Correctness is enforced by the conditional update at hold time. The cache only makes browsing cheap, and a failed hold gives a clear message and a refresh.',
    ),
    q(
      'Which is better',
      'A film release sends 200,000 users to one show within seconds. What protects the booking path best?',
      [
        'A virtual waiting room that admits users at a rate the database can serve',
        'A larger application server fleet so every request can reach the database',
        'A longer cache TTL on the booking API so that fewer requests arrive',
        'Disabling seat holds so that each booking is a single fast write',
      ],
      0,
      'The write path has a hard limit, so deliberately shedding load before it protects correctness and availability. More servers only move the overload to the database.',
    ),
    q(
      'Predict the output',
      'The user requested 3 seats, but only 2 rows were updated. What should the seat service do?',
      [
        'Roll back the transaction and report that some seats were just taken',
        'Commit the 2 held seats and ask the user to pick one more later',
        'Retry the update until all 3 rows have been changed successfully',
        'Hold the 2 seats and silently choose a third seat for the user',
      ],
      0,
      'A multi-seat hold must be all or nothing. Comparing the affected row count with the number requested and rolling back avoids leaving a user with a partial, unwanted hold.',
      `int rows = jdbc.update(HOLD_SQL, user, showId, seatIds);   // seatIds.size() == 3\nif (rows != seatIds.size()) {\n  // ?\n}`,
    ),
    q(
      undefined,
      'The gateway call to charge the card times out. What is the correct handling?',
      [
        'Treat the payment as unknown and resolve it by polling or waiting for the callback',
        'Treat it as failed, release the seats and let the user try again',
        'Treat it as succeeded, confirm the booking and fix any problem later',
        'Charge the card a second time to make sure that the payment goes through',
      ],
      0,
      'A timeout does not tell you whether the charge happened. Unknown status is a state that is resolved by querying the gateway, with an idempotency key, never by guessing.',
    ),
    q(
      undefined,
      'The payment callback arrives after the hold expired. What should happen?',
      [
        'Confirm if the seats are still free, otherwise refund automatically',
        'Always confirm the booking, even if another user holds the seats',
        'Always reject the callback and keep the money until a support request',
        'Ignore the callback and let the gateway retry it until the end of day',
      ],
      0,
      'The system must decide using the current state: rebook if possible, otherwise refund. Leaving the money uncollected or the user unticketed are both failures.',
    ),
  ],
};
