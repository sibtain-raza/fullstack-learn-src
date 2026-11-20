import type { GoExplanation } from './goExplain';

/** Phases 3 and 4: Search and caching, Cart and orders. Plain English, for readers who know basic coding but little Go. */
export const searchOrdersExplanations: GoExplanation[] = [
  {
    key: '1qmg7wy',
    starts: 'func (s Store) Search(ctx context.Context, query string, limit int) ([]Hit, error) {',
    points: [
      {
        snippet: `websearch_to_tsquery('english', $1) q`,
        why: `PostgreSQL turns what the user typed into a search query. This function is forgiving: it understands quotes and a minus sign, and it never fails on odd input like a stray bracket. The user text arrives as the $1 placeholder, so it can never be treated as SQL.`,
        guide: 'strings',
      },
      {
        snippet: `WHERE search @@ q`,
        why: `The @@ sign means "this document matches this query". The search column was prepared in advance for fast text matching, so the database does not read every product to answer.`,
      },
      {
        snippet: `ts_rank_cd(search, q) AS rank`,
        why: `This gives each match a score, so better matches come first. AS rank names the score so the next line can sort by it.`,
      },
      {
        snippet: `ORDER BY rank DESC, created_at DESC, id DESC`,
        why: `Sorting by score alone can put two equal results in a different order each time. Adding the date and then the id makes the order always the same, which matters when you page through results.`,
      },
      {
        snippet: `rows, err := s.Pool.Query(ctx,`,
        why: `Query returns several rows and an error. The code that follows must check the error and close the rows. The ctx argument lets the query stop if the request is cancelled.`,
        guide: 'context',
      },
    ],
  },
  {
    key: '12tn5py',
    starts: '// SearchIn is Search narrowed to one category. An empty category means all of them.',
    points: [
      {
        snippet: `($3 = '' OR category = $3)`,
        why: `One query serves both cases. When the category is empty the first part is true and every category matches. When it is filled in, only that category matches. This avoids building the SQL text by hand for each case, which is how injection bugs start.`,
      },
      {
        snippet: `LIMIT $2\`, query, limit, category)`,
        why: `The numbers $1, $2, $3 are positions in the list of values after the SQL text, not the order they appear in the query. So $2 is limit and $3 is category here. Keep them in step with the arguments.`,
        guide: 'functions',
      },
      {
        snippet: `defer rows.Close()`,
        why: `Open rows keep a database connection busy. defer closes them when the function ends, on every path. Forgetting this slowly uses up the connection pool.`,
        guide: 'defer',
      },
      {
        snippet: `var out []Hit
for rows.Next() {`,
        why: `A slice starts empty (nil) and append grows it. rows.Next moves to the next row and returns false at the end, so the loop reads every result row.`,
        guide: 'slices-maps',
      },
      {
        snippet: `if err := rows.Scan(&h.ID, &h.SellerID, ...); err != nil {`,
        why: `Scan copies the columns of a row into variables, so it needs the address of each one (the & sign). The order must match the columns in the SELECT. The if line runs the call and checks the error together.`,
        guide: 'pointers',
      },
      {
        snippet: `return out, rows.Err()`,
        why: `The loop can stop early because of a problem, not only because rows ran out. rows.Err reports that, so a half-read result is never mistaken for a full one.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '1jr2l8j',
    starts: 'package outbox',
    points: [
      {
        snippet: `tx, err := pool.Begin(ctx)`,
        why: `A transaction groups several statements so they succeed or fail together. Here claiming the rows and marking them done happen together, so a crash in the middle cannot lose or repeat work.`,
        guide: 'errors',
      },
      {
        snippet: `defer tx.Rollback(ctx)`,
        why: `If the function returns early because of an error, this undoes everything. After a successful Commit the rollback does nothing, so it is safe to leave in place. It is the standard Go pattern for transactions.`,
        guide: 'defer',
      },
      {
        snippet: `FOR UPDATE SKIP LOCKED`,
        why: `Several relay processes can run at the same time. This tells the database to lock the rows we take and to skip rows another process already locked. Each message is handled by only one relay, with no waiting and no double sending.`,
      },
      {
        snippet: `type item struct {
	id  int64
	agg string
}`,
        why: `A struct type can be defined inside a function when only that function needs it. It keeps a small helper type next to the only code that uses it.`,
        guide: 'structs',
      },
      {
        snippet: `rows.Close()
	if err := rows.Err(); err != nil {`,
        why: `We read all the rows into a list first and close them before running other statements. One connection can only do one thing at a time, so the next UPDATE would fail while the rows were still open.`,
        guide: 'slices-maps',
      },
      {
        snippet: `index func(aggregateID string) error`,
        why: `The relay receives the indexing work as a function. In production it updates the search index and in a test it can be a fake that fails on purpose. This is how Go code is made easy to test without extra tools.`,
        guide: 'functions',
      },
      {
        snippet: `if index(it.agg) == nil {
	done = append(done, it.id)
}`,
        why: `Only the messages that were handled successfully are marked as done. A failed one stays pending and is tried again on the next run, so nothing is lost.`,
        guide: 'errors',
      },
      {
        snippet: `return len(done), tx.Commit(ctx)`,
        why: `A function can return the result of a call directly. Commit runs before the function returns, so the marks become permanent and the count of finished messages goes back to the caller.`,
        guide: 'functions',
      },
    ],
  },
  {
    key: '18o63lj',
    starts: 'type Cached struct {',
    points: [
      {
        snippet: `Catalog               // the real store; every method not overridden passes straight through`,
        why: `A field with only a type and no name is embedded. Cached gets all the methods of the real catalog for free, and only overrides the ones it wants to change, such as Get. It is composition, not inheritance.`,
        guide: 'embedding',
      },
      {
        snippet: `loads  singleflight.Group`,
        why: `singleflight makes sure that when many requests ask for the same thing at once, only one does the work and the others share its answer. The empty Group value is ready to use, because Go makes zero values useful.`,
        guide: 'variables',
      },
      {
        snippet: `raw, err := c.RDB.Get(ctx, key(id)).Result()
switch {`,
        why: `A switch with no value is a neat way to write a chain of if conditions. Each case is a yes or no test, and the first true one runs. Here the cases are hit, miss and failure.`,
        guide: 'errors',
      },
      {
        snippet: `case errors.Is(err, redis.Nil): // miss`,
        why: `redis.Nil is the special error that means "the key is not there". It is not a failure, only a cache miss. errors.Is checks for it, even if the error was wrapped.`,
        guide: 'errors',
      },
      {
        snippet: `default: // Redis is down or slow: fail open and read the database`,
        why: `If Redis breaks, we do not fail the request. We log a warning and read from the database instead. The cache is a speed-up and must never be able to take the site down.`,
        guide: 'errors',
      },
      {
        snippet: `if json.Unmarshal([]byte(raw), &p) == nil {`,
        why: `Unmarshal turns the stored text back into a Product, filling the variable whose address (&p) we pass. If the text is damaged it returns an error, and we fall through to the database instead of returning garbage.`,
        guide: 'json',
      },
    ],
  },
  {
    key: '16ogubp',
    starts: '// listKey builds a cache key that changes whenever the category\'s version changes.',
    points: [
      {
        snippet: `v, err := c.RDB.Get(ctx, "catver:"+category).Int64()`,
        why: `Each category has a version number stored in Redis. The cache key for its lists includes that number, so changing the number makes every old key unreachable at once.`,
        guide: 'strings',
      },
      {
        snippet: `if err != nil { // redis.Nil (never bumped) or an outage: version 0
	v = 0
}`,
        why: `If the version was never set, or Redis is down, we use version 0. The code keeps working with a safe default instead of failing, which is the fail-open habit again.`,
        guide: 'errors',
      },
      {
        snippet: `return fmt.Sprintf("list:%s:%d", category, v)`,
        why: `Sprintf builds text from a pattern: %s takes a string and %d takes a number. The key looks like list:shoes:3, so version 4 creates a different key and the old lists are never read again.`,
        guide: 'strings',
      },
      {
        snippet: `if err := c.RDB.Incr(ctx, "catver:"+category).Err(); err != nil {`,
        why: `Incr adds one to the version as a single step inside Redis. Bumping the version is how we invalidate every cached list of the category at once, without finding and deleting each one. The old entries simply expire later.`,
      },
      {
        snippet: `c.Stats.Errors.Add(1)`,
        why: `Stats holds atomic counters, which several goroutines can add to at the same time without a mutex. We count failures so a dashboard can show them.`,
        guide: 'sync',
      },
    ],
  },
  {
    key: '1ydntju',
    starts: '// Many goroutines missing the same key share ONE database load.',
    points: [
      {
        snippet: `v, err, _ := c.loads.Do(key(id), func() (any, error) {`,
        why: `Do runs the function once for each key at a time. If a hundred requests miss the cache for the same product together, ninety-nine wait and share the one result. This stops a cache stampede from crushing the database. The third return value says whether the answer was shared, and we ignore it.`,
        guide: 'goroutines',
      },
      {
        snippet: `func() (any, error) {`,
        why: `A function written inline and passed as an argument. It returns any, which means "a value of any type", and an error. Because Do must work for every kind of result, it uses any, and we convert the value back afterwards.`,
        guide: 'closures',
      },
      {
        snippet: `c.set(ctx, id, notFound, c.NegTTL)`,
        why: `When a product does not exist we remember that too, for a short time. Otherwise a request for a missing product would hit the database every single time. This is called negative caching.`,
      },
      {
        snippet: `b, _ := json.Marshal(p)`,
        why: `Marshal turns a Go value into JSON text. It returns an error, but a plain struct like this cannot fail to convert, so the error is deliberately ignored here.`,
        guide: 'json',
      },
      {
        snippet: `c.Stats.Loads.Add(1)`,
        why: `This counts how many real database loads happened. In the load test, thousands of requests produced only a handful of loads, which proves the sharing works.`,
        guide: 'sync',
      },
    ],
  },
  {
    key: '152lxie',
    starts: 'type entry struct {',
    points: [
      {
        snippet: `Soft int64           \`json:"soft"\` // unix ms after which a background refresh is due`,
        why: `Each cached entry carries a soft expiry time. After it, we still serve the old value at once and quietly refresh it in the background. People get a fast answer and the data does not stay old for long. The tag sets the JSON name.`,
        guide: 'json',
      },
      {
        snippet: `go c.loads.Do("refresh:"+key(id), func() (any, error) {`,
        why: `The word go starts this in a new goroutine, so the caller does not wait. Using singleflight again means only one refresh runs for a product, however many readers noticed it was stale.`,
        guide: 'goroutines',
      },
      {
        snippet: `ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()`,
        why: `The refresh uses a fresh context, not the request's. The request may finish and cancel its context long before the refresh is done. The 2 second timeout stops a stuck refresh from running for ever, and defer cancel cleans up the timer.`,
        guide: 'context',
      },
      {
        snippet: `time.Now().Add(c.TTL).UnixMilli()`,
        why: `Add moves a time forward by a duration, and UnixMilli turns it into a plain number of milliseconds that is easy to store and compare. Dates in JSON are safest as simple numbers.`,
        guide: 'time',
      },
      {
        snippet: `c.RDB.Set(ctx, key(id), b, 2*c.TTL)`,
        why: `The hard expiry in Redis is twice the soft one. So there is always a period where an old value can still be served while the new one is being fetched.`,
        guide: 'time',
      },
    ],
  },
  {
    key: 'o42ngu',
    starts: 'c := db.Collection(name)',
    points: [
      {
        snippet: `Keys: bson.D{{Key: "product_id", Value: 1}, {Key: "user_id", Value: 1}}`,
        why: `bson.D is an ordered list of key and value pairs. Order matters for an index, which is why a list is used instead of a map, because Go maps have no order. The index covers product and user together.`,
        guide: 'slices-maps',
      },
      {
        snippet: `Options: options.Index().SetUnique(true)`,
        why: `A unique index means the database refuses a second review by the same user for the same product. The rule lives in the database, so no code path can break it by mistake.`,
      },
      {
        snippet: `{Keys: bson.D{{Key: "product_id", Value: 1}, {Key: "at", Value: -1}}},`,
        why: `A second index on the product and the time, newest first (-1). It serves the common question "latest reviews of this product" without scanning the whole collection.`,
      },
      {
        snippet: `cur, err := s.C.Aggregate(ctx, mongo.Pipeline{`,
        why: `An aggregation pipeline is a list of steps the database runs for you: group, filter, sort. Doing the maths inside the database sends only the small result over the network, not every review.`,
      },
      {
        snippet: `bson.M{"_id": "$product_id", "avg": bson.M{"$avg": "$stars"}, "n": bson.M{"$sum": 1}}`,
        why: `bson.M is a map, used where order does not matter. This step groups reviews by product, then computes the average stars and the count for each.`,
        guide: 'slices-maps',
      },
    ],
  },
  {
    key: '1focxnm',
    starts: '// A set that merges by union: both sides\' additions survive, in any order, however often they are merged.',
    points: [
      {
        snippet: `r.sets[key][item] = struct{}{}`,
        why: `A map whose values are empty structs is how Go writes a set. struct{} takes no memory, because we only care that the item is there. A map inside a map is a set for each key.`,
        guide: 'slices-maps',
      },
      {
        snippet: `if r.sets == nil {
		r.sets = map[string]map[string]struct{}{}
	}`,
        why: `Writing to a nil map crashes the program, so each level is created before it is used. Reading a nil map is fine, but writing is not. This is one of the most common Go crashes for beginners.`,
        guide: 'nil',
      },
      {
        snippet: `for it := range s {
				union[k][it] = struct{}{}`,
        why: `Ranging over a map with one variable gives its keys. We add every item from every replica to one combined set, so nothing added on either side is lost. Union does not depend on order and can be repeated safely.`,
        guide: 'slices-maps',
      },
      {
        snippet: `r.sets = map[string]map[string]struct{}{}`,
        why: `After merging, each replica gets its own fresh copy of the result. Sharing one map between replicas would let a change in one appear in the other by accident, because maps are shared when assigned.`,
        guide: 'slices-maps',
      },
    ],
  },
  {
    key: '158doba',
    starts: 'func (s Store) Cancel(ctx context.Context, orderID, buyerID string) error {',
    points: [
      {
        snippet: `return s.inTx(ctx, pgx.TxOptions{}, func(tx pgx.Tx) error {`,
        why: `inTx is a helper that starts a transaction, runs the function we give it, and commits if it returns nil or rolls back if it returns an error. We pass the work as a function, so the transaction code is written once.`,
        guide: 'closures',
      },
      {
        snippet: `WHERE id = $1 AND buyer_id = $2 AND status = 'pending'`,
        why: `One statement both checks and changes. It only matches an order that belongs to this buyer and is still pending. If two cancel requests arrive together, the database lets only one of them change the row. This is called compare-and-swap.`,
      },
      {
        snippet: `if tag.RowsAffected() == 0 {
	return ErrConflict // not yours, not found, or no longer pending
}`,
        why: `The result tells us how many rows changed. Zero means this caller did not win: the order is not theirs, does not exist, or was already cancelled. One error covers all three, so nothing about other buyers is revealed.`,
        guide: 'errors',
      },
      {
        snippet: `// Only reached by the single caller that won the compare-and-swap above.`,
        why: `This is the safety idea of the whole function. Stock is put back only by the one request that actually cancelled the order, so a double click cannot give the stock back twice.`,
      },
      {
        snippet: `UPDATE products p SET stock = p.stock + i.qty, updated_at = now()
			   FROM order_items i`,
        why: `One statement restores the stock for every item of the order by joining the two tables. It is faster than a loop in Go, and it stays inside the same transaction, so the status change and the stock change succeed or fail together.`,
      },
    ],
  },
  {
    key: 'opx0op',
    starts: '// naiveCheckout is the bug this phase is about: read the stock, decide in Go, write the result back.',
    points: [
      {
        snippet: `var stock int
	if err := tx.QueryRow(ctx, \`SELECT stock FROM products WHERE id = $1\`, productID).Scan(&stock); err != nil {`,
        why: `This reads the stock into a Go variable. From this moment the number can be out of date, because other requests are changing it at the same time. Scan needs the address of the variable, so it writes into it.`,
        guide: 'pointers',
      },
      {
        snippet: `if stock < 1 {
		return ErrOutOfStock
	}`,
        why: `The decision is made in Go, using a number that was read earlier. Two buyers can both see stock of 1 and both pass this check. That is the bug this code exists to demonstrate.`,
        guide: 'errors',
      },
      {
        snippet: `time.Sleep(5 * time.Millisecond) // the window: network and load make it real in production`,
        why: `The sleep widens the gap between reading and writing, so the test fails every time. In production the same gap exists, caused by network delays and busy servers, so the bug appears only now and then, which is worse.`,
        guide: 'time',
      },
      {
        snippet: `UPDATE products SET stock = $2 WHERE id = $1\`, productID, stock-1)`,
        why: `It writes the old number minus one. If another buyer already changed the stock, this overwrites their change and stock goes wrong, or the item is sold twice. The fix is to let the database check and subtract in one step.`,
      },
      {
        snippet: `defer tx.Rollback(ctx)`,
        why: `Cleans up if we return early with an error. After Commit it does nothing. Even a transaction does not fix this bug by itself, because the reads and writes are separate steps.`,
        guide: 'defer',
      },
    ],
  },
  {
    key: 'f6z60r',
    starts: '// Reserve takes qty units if, and only if, that many are available right now.',
    points: [
      {
        snippet: `UPDATE products SET stock = stock - $2, updated_at = now()
		  WHERE id = $1 AND stock >= $2`,
        why: `This is the fix. The check (stock >= $2) and the subtraction happen in one statement, so the database does them as one step. Two buyers cannot both take the last item, because the second statement finds the condition false.`,
      },
      {
        snippet: `tag, err := s.Pool.Exec(ctx,`,
        why: `Exec runs a statement that returns no rows. It gives back a tag with the number of rows changed, and an error. We use the tag as the answer to "did it work".`,
        guide: 'functions',
      },
      {
        snippet: `if tag.RowsAffected() == 0 {
		return ErrOutOfStock
	}`,
        why: `If no row changed, the condition was false, so there was not enough stock. We return a named error that the caller can recognise with errors.Is, and nothing in the database was changed.`,
        guide: 'errors',
      },
      {
        snippet: `return nil`,
        why: `In Go, nil for an error means success. It is the last line, reached only when every earlier check passed.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'cxc8r1',
    starts: '// retrySerialization re-runs fn when PostgreSQL aborts a transaction to keep it correct',
    points: [
      {
        snippet: `func retrySerialization(ctx context.Context, fn func() error) error {`,
        why: `It receives the work as a function and runs it again when needed. The caller wraps a whole transaction in fn, so a retry starts clean. Retrying is only safe because the aborted transaction was fully rolled back.`,
        guide: 'functions',
      },
      {
        snippet: `if err = fn(); err == nil || !isRetryable(err) {
			return err
		}`,
        why: `The if line runs fn and stores the error in the outer variable, then tests it. We stop when it worked, or when the error is not one that a retry can fix. Only the two special database errors are retried.`,
        guide: 'errors',
      },
      {
        snippet: `select {
		case <-time.After(time.Duration(attempt+1) * 10 * time.Millisecond):
		case <-ctx.Done():
			return ctx.Err()
		}`,
        why: `select waits for whichever happens first: the pause ends, or the request is cancelled. The pause grows each attempt (10, 20, 30 ms), which is called backoff, so retries do not pile up. If the caller gives up, we stop at once.`,
        guide: 'channels',
      },
      {
        snippet: `time.Duration(attempt+1) * 10 * time.Millisecond`,
        why: `attempt is an ordinary int, but time.Millisecond is a Duration, and Go will not multiply the two types without a conversion. time.Duration(attempt+1) does the conversion on purpose.`,
        guide: 'time',
      },
      {
        snippet: `var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && (pgErr.Code == "40001" || pgErr.Code == "40P01")`,
        why: `errors.As looks inside the error for a database error and fills in pgErr. Code 40001 means the database refused a change to keep the result correct, and 40P01 means a deadlock. Both are safe to retry.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '6weaga',
    starts: 'var ErrConflict = errors.New("catalog: the product changed since you read it")',
    points: [
      {
        snippet: `var ErrConflict = errors.New("catalog: the product changed since you read it")`,
        why: `A package-level error value that callers can test with errors.Is. Naming the error lets the web layer answer with a precise status, such as 409, instead of a vague failure.`,
        guide: 'errors',
      },
      {
        snippet: `WHERE id = $1 AND seller_id = $2 AND version = $3`,
        why: `This is optimistic concurrency. The update only works if the product is still at the version the caller saw. If someone else saved first, the version moved on, no row matches, and the caller learns their data was old instead of overwriting the other change.`,
      },
      {
        snippet: `version = version + 1`,
        why: `Every successful save raises the version. The next person who read the old version will now be refused, because their number no longer matches.`,
      },
      {
        snippet: `if !errors.Is(err, ErrNotFound) {
		return p, err
	}`,
        why: `If the result was anything other than "no rows", we are done, whether it was a success or a real error. Only the "nothing matched" case needs the extra question below.`,
        guide: 'errors',
      },
      {
        snippet: `var exists bool
	_ = s.Pool.QueryRow(ctx, \`SELECT true FROM products WHERE id = $1 AND seller_id = $2\`, id, sellerID).Scan(&exists)`,
        why: `Zero rows matched, but that has two causes: the product is missing or the version is old. This second query tells them apart. If the row exists, the version must be the problem, so we return a conflict. The underscore deliberately ignores the error, because "no row" simply leaves exists as false.`,
        guide: 'variables',
      },
    ],
  },
  {
    key: 'xze0l8',
    starts: 'func (s Store) BeginKey(ctx context.Context, userID, key, hash string) (*Saved, error) {',
    points: [
      {
        snippet: `ON CONFLICT DO NOTHING`,
        why: `Claiming the key is one atomic statement. If two identical requests arrive together, the database lets exactly one insert succeed and the other does nothing. No check-then-insert race is possible.`,
      },
      {
        snippet: `if tag.RowsAffected() == 1 {
		return nil, nil // we own the key
	}`,
        why: `One row inserted means we are the first, so we should do the work. Returning nil and nil here means "no saved answer, no error, carry on". The caller reads a nil Saved as "you own this key".`,
        guide: 'nil',
      },
      {
        snippet: `var status *int`,
        why: `A pointer to an int is a way to hold a number that may be missing. A request that is still running has no status yet, which the database stores as NULL, and the pointer is nil in that case. A plain int could not tell zero from missing.`,
        guide: 'pointers',
      },
      {
        snippet: `if storedHash != hash {
		return nil, ErrKeyReused
	}`,
        why: `The hash is a fingerprint of the request body. The same key with a different body is a client mistake, perhaps a different cart. We refuse it instead of returning the first answer for the wrong request.`,
        guide: 'errors',
      },
      {
        snippet: `return nil, ErrInProgress`,
        why: `The first request is still running, so there is no answer to replay yet. The caller tells the client to wait and retry. Without this the second request could start the same work again.`,
        guide: 'errors',
      },
      {
        snippet: `return &Saved{Status: *status, Body: body}, nil`,
        why: `The first request already finished, so we hand back its exact answer. *status follows the pointer to get the number. & makes a pointer to the new Saved value. The client sees the same result, and nothing is charged twice.`,
        guide: 'pointers',
      },
    ],
  },
  {
    key: '1fksbls',
    starts: '// PurgeKeys removes finished keys older than the retention period. A key that is still running keeps its',
    points: [
      {
        snippet: `WHERE created_at < now() - make_interval(secs => $1)`,
        why: `make_interval builds a length of time from a number of seconds. The old keys are deleted by comparing against the database clock. Keeping the maths in SQL avoids differences between the clocks of the app and the database.`,
      },
      {
        snippet: `AND (status_code IS NOT NULL OR created_at < now() - interval '60 seconds')`,
        why: `Only finished keys, or ones so old they were clearly abandoned, are removed. A request still in progress keeps its claim, so deleting it could let a duplicate start the work again.`,
      },
      {
        snippet: `olderThan.Seconds())`,
        why: `A time.Duration has a Seconds method that returns a float. We pass a number to the database, not a Go duration, because the database does not know Go types.`,
        guide: 'time',
      },
      {
        snippet: `return tag.RowsAffected(), nil`,
        why: `RowsAffected is the number of deleted rows, as an int64. Returning it lets a scheduled job log how many keys it cleaned up, which is useful for noticing problems.`,
        guide: 'functions',
      },
    ],
  },
];
