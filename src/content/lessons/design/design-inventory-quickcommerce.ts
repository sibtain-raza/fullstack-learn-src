import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designInventoryQuickCommerce: LessonSource = {
  id: 'design-inventory-quickcommerce',
  title: 'Worked design: inventory for quick commerce (Instamart, Zepto, Blinkit)',
  level: 'Advanced',
  summary:
    'A design built around one invariant: never promise stock that is not on a shelf. Per-store inventory, serviceability by location, reserving stock at checkout, keeping the numbers honest against the warehouse system and the pickers, and the trade-offs between overselling and losing sales.',
  objectives: [
    'Model inventory per dark store and SKU, and find the stores that can serve a location',
    'Reserve and release stock atomically without overselling under load',
    'Keep the availability number consistent with the warehouse system and physical reality',
    'Choose an oversell policy and design reconciliation and out-of-stock handling',
  ],
  designFirst:
    'Before reading on, sketch your own answer. A grocery app promises 10-minute delivery from small "dark stores" near the customer. Each store holds a few thousand products. Users see only what the nearest store has. List the entities, how the app decides what a user can see, what happens at "add to cart" and at "place order", and what happens when the warehouse system and the app disagree about stock. Then compare with the design below.',
  sections: [
    {
      heading: 'Step 1: scope and numbers',
      paragraphs: [
        '**Functional requirements.** The user enters a location and sees the catalogue available from stores that can deliver there. They add products to a cart, and place an order, which must **reserve** the stock. A picker in the store gets the order, picks items and hands over to a delivery partner. Inventory is updated by purchases, by restocking deliveries, by returns, and by adjustments (damaged, expired, miscounted). Out-of-stock items must be hidden or marked, and substitutions or refunds handled when an item cannot be picked. Out of scope: delivery-partner assignment (a dispatch problem) and pricing and promotions.',
        '**Non-functional requirements.** The key requirement is **accuracy of availability**: the app must not promise what the shelf does not have, because a cancelled order after payment costs money and trust. Reads are enormous (every catalogue view shows availability) and writes are smaller but contended: popular items such as milk and eggs in one store are hot. Latency must be low, since the product promise is speed. Availability matters more than perfect consistency for **browsing**, and consistency matters more for **checkout**. Say 20 million daily users, 10 products viewed per session, and 2 million orders a day across 2,000 dark stores. That is about 200 million availability reads a day against a few million stock reservations, a ratio of nearly 100 to 1.',
        'The shape follows. Inventory is **partitioned naturally by store**: a dark store is an independent unit with its own shelf, so almost every operation touches one store\'s stock, and the data shards cleanly by `store_id`. That removes cross-shard transactions for the core flow, and it means that the hot spots are specific products in specific stores, which the contention techniques handle.',
      ],
    },
    {
      heading: 'Step 2: high-level design',
      paragraphs: [
        '**Entities.** `Store` (id, location, delivery radius or polygon, open hours), `Product` (SKU, name, attributes, mostly static and shared), `StoreInventory(store_id, sku, on_hand, reserved, updated_at)`, `Reservation(order_id, store_id, sku, quantity, expires_at, status)`, `Order`, and `InventoryEvent` (an append-only log of every change with a reason). **Available to sell** is `on_hand - reserved` (minus a **safety buffer** for hot items, discussed below). Keeping `on_hand` and `reserved` separately, and logging every movement, is what lets you reconcile later.',
        '**Serviceability.** Given the user\'s location, which stores can deliver in time? Store the delivery area of each store and index the stores spatially: a **geohash or H3 cell** per store area, or a spatial index in PostGIS. The lookup is "stores whose area covers this point and that are open", usually returning one or two. Cache the result per cell, since store areas change rarely. Then the catalogue shown is the products with available stock in those stores. For the common case of one nearest store, the catalogue and availability come from that store\'s inventory, which can be held in a **Redis cache** (a hash per store, SKU to available count) updated on every change, with the database as the source of truth.',
        '**Reservation flow.** Add-to-cart does **not** reserve stock: holding stock for every cart would starve other buyers, since most carts are abandoned. The cart only **checks** availability and warns. **Reservation happens at checkout**, when the user commits: for each cart line, run the atomic conditional update `UPDATE store_inventory SET reserved = reserved + :q WHERE store_id = ? AND sku = ? AND on_hand - reserved >= :q`, all lines in one transaction (all-or-nothing, as in the booking lesson), and create reservation rows with a short expiry (about 10 minutes, covering payment). On payment success, the reservation is **committed** (marked consumed, with `on_hand` decremented when the item is picked). On failure or expiry, the reservation is **released**, a conditional decrement of `reserved` guarded by the reservation status so a repeat does nothing.',
        '**Picking and the physical truth.** After the order is paid, a picker walks the store with a handheld device. Items may be missing, damaged, or expired, even though the system said they were present. The picker marks an item **not found**, which triggers three actions: the order line is substituted or refunded, the item\'s `on_hand` is adjusted down (and logged as a discrepancy), and the product may be hidden in that store until a recount. Treat the software number as a **claim to be verified by the shelf**, and design every step to survive being wrong.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'inventory.sql',
          code: `CREATE TABLE store_inventory (
  store_id   int     NOT NULL,
  sku        text    NOT NULL,
  on_hand    int     NOT NULL CHECK (on_hand >= 0),
  reserved   int     NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  buffer     int     NOT NULL DEFAULT 0,               -- safety stock for hot or error-prone items
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, sku),
  CHECK (reserved <= on_hand)                           -- the database refuses an impossible state
);

-- Reserve at checkout: atomic, no read-then-write. Run every line of the cart in one transaction.
UPDATE store_inventory
SET    reserved = reserved + :qty, updated_at = now()
WHERE  store_id = :store AND sku = :sku
  AND  on_hand - reserved - buffer >= :qty;             -- rows affected 0 means: not enough stock

INSERT INTO reservation (order_id, store_id, sku, qty, expires_at, status)
VALUES (:order, :store, :sku, :qty, now() + interval '10 minutes', 'ACTIVE');

-- Release (payment failed or expired). Guarded by status, so running it twice releases once.
WITH r AS (
  UPDATE reservation SET status = 'RELEASED'
  WHERE order_id = :order AND status = 'ACTIVE' RETURNING store_id, sku, qty
)
UPDATE store_inventory i SET reserved = i.reserved - r.qty
FROM r WHERE i.store_id = r.store_id AND i.sku = r.sku;

-- Every movement is logged, with a reason, so numbers can be reconciled and audited
CREATE TABLE inventory_event (
  id bigserial PRIMARY KEY, store_id int, sku text, delta int, reason text,   -- SALE, RESTOCK, DAMAGED, COUNT, RETURN
  ref text, created_at timestamptz DEFAULT now()
);`,
        },
      ],
    },
    {
      heading: 'Step 3: the hard parts',
      paragraphs: [
        '**Consistency with other systems.** Stock is rarely owned by this service alone. A **warehouse management system** (WMS) handles inbound shipments, putaway and counts; an ERP holds purchasing; sellers or brand systems may update stock. The question reported in Swiggy Instamart interviews is exactly this: how do you keep inventory consistent across systems? The pragmatic answer is **one writer per fact, events for the rest**. The store inventory service is the single authority for **reservations and sales** in the app; the WMS is the authority for **physical receipts and counts**. Each publishes events (`StockReceived`, `StockCounted`, `OrderPicked`), and the other side applies them idempotently, keyed by an event id, so a duplicate or replayed event changes nothing. Between events there is **eventual consistency**, so the design assumes drift and corrects it.',
        '**Reconciliation.** Drift is certain (a miscount, a missed event, theft, expiry), so build correction in. A **periodic cycle count** (a worker counts a few SKUs per store per day) produces `StockCounted` events that overwrite `on_hand` with a logged `COUNT` adjustment. A **reconciliation job** compares the app\'s `on_hand` with the WMS and flags differences above a threshold. Picker "not found" reports adjust stock immediately and raise an alert if one SKU is repeatedly missing. Because every change is in `inventory_event`, you can replay the log to explain any number, and fix systematic causes. Do not try to make drift impossible; make it **visible and cheap to correct**.',
        '**Hot items and the oversell policy.** On a rainy evening, milk in one store can receive thousands of reservation attempts in a minute against 40 units. The conditional update serialises them on a row lock, which works but can queue. If one row becomes a bottleneck, split the counter (as in the contention lesson), serialise by `(store, sku)` through a partitioned queue, or batch reservations. Separately, choose an **oversell policy**, a business decision with a technical form. **Strict** (never promise more than `on_hand - reserved`) is safe but loses sales when the count is wrong in the pessimistic direction. **Buffered** (hide the last N units) protects against errors in the optimistic direction, which are costly because a cancelled order after payment hurts more than a lost sale. Many quick-commerce systems keep a **per-SKU buffer** learned from how often pickers fail to find it. The choice belongs to the interviewer\'s requirement: say you will start strict with a buffer for hot or error-prone items and tune it from the "not found" rate.',
        '**Cache consistency.** The Redis availability count is a **derived view**, updated by the same code that changes the database (after commit, or via CDC on the inventory table, as in the previous locks-and-CDC lesson). It can lag, so the catalogue may show an item that was just reserved. That is acceptable for browsing because the **reservation at checkout is the authority**, and the UI handles "item just sold out" at checkout with a clear message and a suggested substitute. To limit the damage, hide an item from the catalogue when available stock drops below a threshold, and refresh counts for hot SKUs more often. Reserve on the primary database, never from the cache.',
        '**Failures and idempotency.** Checkout can be retried by the client, so the reservation call carries an **idempotency key** (the order id) and a repeat returns the existing reservations. A crashed order service leaves active reservations, which expire by themselves, and a sweeper returns the stock. An order cancelled after payment releases or restocks according to whether the item was already picked. The state machine for a reservation (`ACTIVE`, `COMMITTED`, `RELEASED`, `EXPIRED`) with guarded transitions makes every one of these safe to repeat.',
      ],
      walkthrough: {
        title: 'Placing an order for milk when only 2 packets remain in the store',
        steps: [
          'The user\'s location maps to a geohash cell, and the serviceability cache returns store 118. The catalogue is built from store 118\'s inventory in Redis, where milk shows 2 available. The user adds 2 packets to the cart. Nothing is reserved yet.',
          'Meanwhile another user adds milk and checks out first. Their transaction runs the conditional update for 1 packet: `on_hand - reserved - buffer >= 1` is true (on_hand 4, reserved 1, buffer 1, so 2 are free), reserved becomes 2, and now only 1 is free.',
          'Our user taps "Place order" for 2 packets. The checkout transaction runs the conditional update for 2 packets, which affects **0 rows**, because only 1 is free. The whole cart transaction rolls back (all or nothing).',
          'The API answers: "Milk: only 1 left." The user changes the quantity to 1 and retries with the same idempotency key family. The update now affects 1 row, a reservation row is created with a 10-minute expiry, and the order proceeds to payment.',
          'Payment succeeds, so the reservation is marked `COMMITTED`. A picker receives the order, but the milk on the shelf is expired and was not removed. The picker marks it "not found".',
          'That event reduces `on_hand` by 1 with reason `NOT_FOUND`, the order line is refunded or substituted, and an alert notes the repeated misses for milk in store 118. The buffer for that SKU is raised, and a cycle count is scheduled. The log of events explains every change.',
        ],
      },
    },
    {
      heading: 'Step 4: scale, failure and what to measure',
      paragraphs: [
        '**Scaling.** Shard inventory by `store_id`, so each store\'s operations stay on one shard and cross-shard transactions never occur. Cache per-store availability in Redis, with consistent hashing by store. Serve the catalogue (names, images, prices) from a separate read-optimised store and a CDN, because it changes slowly and is huge compared with stock counts. Move non-critical work (analytics, demand forecasting, restock suggestions) behind events from the inventory log. Peak load follows local time (evening, rain, match nights), so autoscale per region and pre-scale before known events.',
        '**Failure modes.** If the cache fails, serve availability from the database with a rate limit, since reservations never depended on the cache. If a store loses connectivity, its picker devices work offline against the last known list and sync later, so conflicts are reconciled by the event log. If the WMS feed stops, availability drifts silently, so **alert on feed freshness**, not only on errors. If the inventory service is down, checkout must fail clearly, never silently skipping the reservation.',
        '**What to measure.** Oversell or "cancelled after payment" rate (the headline metric), picker not-found rate per SKU and store, reconciliation drift (the difference between app and counted stock), reservation conflict rate on hot SKUs, time from event to cache update, expired-reservation volume (a rising count means payments are failing), p99 of the reserve call, and feed freshness from the WMS. Tune the buffers from the not-found rate and the lost-sale rate together, as it is a trade-off between the two errors.',
        'Round off with scope: you simplified delivery assignment, multi-warehouse sourcing and promotions. Likely follow-ups: substitutions logic, forecasting and auto-restock, an item that exists in two stores for one user, and flash discounts that cause a stock spike, which brings back the waiting-room and rate-limiting ideas from the ticket-booking design.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Swiggy\'s engineering blog has posts on its logistics and Instamart platforms, and Zepto and Blinkit publish occasional posts on dark-store operations; search their engineering blogs for current articles. The previous lessons on contention patterns and on distributed locks and CDC cover the reservation SQL and the event-driven sync, the building-for-scale lesson covers load shedding, and the Kafka delivery lesson covers idempotent consumers. Alex Xu\'s *System Design Interview* volume 2 has a related hotel-reservation design. Check links before relying on them.',
      ],
    },
  ],
  takeaways: [
    'Inventory shards naturally by store; the hard problems are hot SKUs in one store and keeping the number honest.',
    'Reserve at checkout, not at add-to-cart; the cart only warns, and the reservation is a conditional update with an expiry.',
    'Keep `on_hand`, `reserved` and an append-only movement log, with a CHECK constraint that forbids impossible states.',
    'Use one writer per fact and idempotent events between systems; assume drift and build counting and reconciliation in.',
    'Treat the software count as a claim verified by the shelf; picker "not found" events feed adjustments and buffers.',
    'Choose an explicit oversell policy (strict, or buffered per SKU) and tune it from the not-found and lost-sale rates.',
  ],
  recall: [
    {
      prompt: 'Why not reserve stock when the user adds to cart?',
      answer: 'Most carts are abandoned, so reserving at add-to-cart would lock stock away from real buyers. Reserve at checkout, when the user commits, with a short expiry for payment.',
    },
    {
      prompt: 'How do you reserve several cart lines without overselling?',
      answer: 'One transaction of conditional updates (`WHERE on_hand - reserved >= qty`), checking rows affected for each line and rolling back if any fails, plus reservation rows with expiry.',
    },
    {
      prompt: 'How do you keep stock consistent across the app and the warehouse system?',
      answer: 'One authority per fact (reservations in the app, receipts and counts in the WMS), idempotent events between them, periodic cycle counts and reconciliation jobs, and an event log to explain any number.',
    },
    {
      prompt: 'What is a safety buffer and why use it?',
      answer: 'Hidden stock for hot or error-prone SKUs. It reduces the chance of promising an item that the picker cannot find, trading a few lost sales for fewer costly post-payment cancellations.',
    },
    {
      prompt: 'Why can the Redis availability count be stale, and why is that acceptable?',
      answer: 'It is a derived view that lags the database. Browsing can tolerate it because the reservation at checkout on the primary database is the authority and returns a clear sold-out message.',
    },
  ],
  exercises: [
    {
      title: 'Handle expiry and a hot SKU',
      prompt:
        'A store has 40 units of milk and 5,000 reservation attempts arrive in one minute. (1) Show the SQL and explain why the numbers stay correct. (2) The row becomes a bottleneck: propose two ways to scale it and the cost of each. (3) Reservations that are never paid must return to stock: write the sweeper and say why it is safe to run twice. (4) A picker reports "not found" for 3 of 40 units: what updates happen, and what do you do about the next customers?',
      hints: [
        'The conditional update can only succeed 40 times, and each failure is an answer of sold out.',
        'A split counter and a per-key queue both remove row contention, at different costs.',
        'The sweeper must change status first and release stock only for rows it changed.',
        'Not found is both an adjustment and a signal for the buffer and a recount.',
      ],
      solution: [
        {
          lang: 'sql',
          file: 'hot-sku.sql',
          code: `-- (1) Reserve: succeeds for at most 40 callers in total; every other caller sees 0 rows affected
UPDATE store_inventory SET reserved = reserved + 1
WHERE store_id = 118 AND sku = 'MILK-1L' AND on_hand - reserved - buffer >= 1;

-- (2) Scaling the hot row:
--   a) Split into shards of stock: inventory_shard(store, sku, shard, available); pick a random shard and try the others if empty.
--      Cost: the last few units can be stranded in a shard, so fall back to a slower scan before saying sold out.
--   b) Serialise by key: publish reserve requests to a topic partitioned by (store, sku); one consumer applies them in order.
--      Cost: an asynchronous answer and one partition handles one hot key.

-- (3) Sweeper: status change comes first, and only rows it changed are released. A second run finds nothing to change.
WITH expired AS (
  UPDATE reservation SET status = 'EXPIRED'
  WHERE status = 'ACTIVE' AND expires_at < now()
  RETURNING store_id, sku, qty
)
UPDATE store_inventory i SET reserved = i.reserved - e.q
FROM (SELECT store_id, sku, sum(qty) AS q FROM expired GROUP BY store_id, sku) e
WHERE i.store_id = e.store_id AND i.sku = e.sku;

-- (4) Picker not found: adjust, log, and raise the buffer
UPDATE store_inventory SET on_hand = on_hand - 3, updated_at = now() WHERE store_id = 118 AND sku = 'MILK-1L';
INSERT INTO inventory_event (store_id, sku, delta, reason, ref) VALUES (118, 'MILK-1L', -3, 'NOT_FOUND', 'pick-9921');
UPDATE store_inventory SET buffer = buffer + 2 WHERE store_id = 118 AND sku = 'MILK-1L';   -- until the next cycle count`,
        },
      ],
      explanation:
        'The conditional update lets the database admit exactly as many reservations as there is free stock. A split counter and a per-key queue both remove row contention but cost stranded units or asynchronous answers. The sweeper is safe to repeat because it releases stock only for rows whose status it actually changed. Not-found events adjust stock, are logged for audit, and raise the buffer until a recount.',
    },
  ],
  lab: {
    module: 'data',
    goal: 'A Postgres inventory service where 5,000 concurrent reservations against 40 units yield exactly 40 successes, expired reservations return to stock exactly once, and a picker adjustment keeps the books consistent.',
    minutes: 70,
    steps: [
      'Create `store_inventory`, `reservation` and `inventory_event` with the CHECK constraints from the lesson, seed 40 units, and write the naive read-then-write reserve. Run 500 threads and watch it oversell.',
      'Replace it with the conditional update inside a cart transaction (two SKUs, all or nothing) and rerun. Assert exactly 40 successes and that `reserved <= on_hand` always.',
      'Implement the sweeper and run it twice concurrently with 10 expired reservations. Assert that the stock is restored once.',
      'Implement `StockCounted` and `NOT_FOUND` events as idempotent consumers keyed by event id, replay the same event three times, and assert a single effect.',
      'Add a reconciliation query that compares `on_hand` with the sum of the event log deltas per SKU and returns any mismatch.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'When should stock be reserved for a quick-commerce order?',
      [
        'At checkout, when the user commits, with a short expiry for payment',
        'At add-to-cart, so that nobody else can ever take the item',
        'After the picker has already collected every item in the store',
        'Never: availability is checked only on the catalogue page view',
      ],
      0,
      'Most carts are abandoned, so reserving at add-to-cart would starve real buyers. Reserving at checkout with an expiry protects stock without hoarding it.',
    ),
    q(
      'Spot the bug',
      'Under load the app confirms 55 orders for 50 units. What is the defect?',
      [
        'The check of the available stock and the update are separate steps',
        'The reservation table has an index on the order id as well',
        'The CHECK constraint on reserved is stricter than it needs to be',
        'The cache TTL is configured with a value that is far too long',
      ],
      0,
      'Reading availability and then writing leaves a window in which several requests pass the check. The condition must be inside the update so the database admits only as many as there is stock.',
      `int free = jdbc.queryForObject("SELECT on_hand - reserved FROM store_inventory WHERE store_id=? AND sku=?", Integer.class, store, sku);\nif (free >= qty) {\n  jdbc.update("UPDATE store_inventory SET reserved = reserved + ? WHERE store_id=? AND sku=?", qty, store, sku);\n}`,
    ),
    q(
      undefined,
      'The warehouse system and the app disagree about stock. What is the most robust way to manage this?',
      [
        'One authority per fact, idempotent events, and periodic counts with reconciliation',
        'Make the app overwrite the warehouse numbers every second with its own',
        'Block all sales whenever the two numbers differ by even a single unit',
        'Let each system keep its number and show customers whichever is higher',
      ],
      0,
      'Drift between systems is certain. Clear ownership, idempotent event exchange and cheap correction through counts keep the numbers close, without freezing sales.',
    ),
    q(
      'Predict the output',
      'on_hand is 4, reserved is 2 and buffer is 1. A checkout asks for 2 units. What happens?',
      [
        '0 rows affected: only 1 unit is free after the buffer, so the cart fails',
        '1 row affected: 2 units are free because the buffer is ignored',
        '1 row affected: the order is accepted and a unit is backordered',
        'An error is raised because the buffer cannot exceed reserved stock',
      ],
      0,
      'Free stock is on_hand - reserved - buffer = 4 - 2 - 1 = 1, which is less than 2, so the condition is false and the transaction rolls back.',
      `UPDATE store_inventory SET reserved = reserved + 2\nWHERE store_id = 118 AND sku = 'MILK-1L'\n  AND on_hand - reserved - buffer >= 2;`,
    ),
    q(
      undefined,
      'A picker cannot find an item the system says is in stock. What should the system do?',
      [
        'Adjust on_hand with a logged reason, refund or substitute, and watch the SKU',
        'Ignore the report, since the software count is always the truth of record',
        'Delete the product from the catalogue for every store in the country',
        'Cancel the whole order and block the customer from reordering today',
      ],
      0,
      'The shelf is the physical truth. The adjustment is logged for audit, the order is fixed locally, and repeated misses raise the buffer or trigger a recount.',
    ),
    q(
      undefined,
      'The cart page shows milk as available, but checkout says it just sold out. Which statement is correct?',
      [
        'The cache lags, and the reservation on the primary database is the authority',
        'The cache must be strongly consistent, so this is a defect in the design',
        'The checkout should read the cache again and trust it over the database',
        'The database count is wrong, because the cache holds the real stock',
      ],
      0,
      'The cache is a derived view for cheap browsing and can lag. Correctness comes from the conditional update at checkout, which should return a clear sold-out message.',
    ),
  ],
};
