import type { GoExplanation } from './goExplain';

/** Phases 7 and 8: Realtime and files, Scale and resilience. Plain English, for readers who know basic coding but little Go. */
export const realtimeScaleExplanations: GoExplanation[] = [
  {
    key: '1ct6g9y',
    starts: 'rc := http.NewResponseController(w)',
    points: [
      {
        snippet: `rc := http.NewResponseController(w)`,
        why: `A ResponseController gives access to things a plain ResponseWriter hides, such as sending data now (Flush) and changing the write deadline. A server-sent events stream is a response that stays open and writes a little at a time.`,
        guide: 'http',
      },
      {
        snippet: `_ = rc.SetWriteDeadline(time.Time{})`,
        why: `The server has a write timeout that would cut off a long response. A stream is meant to be long, so we remove the limit for this one route. time.Time{} is the zero time, which means "no deadline". The underscore ignores the result, as it is only a request.`,
        guide: 'time',
      },
      {
        snippet: `w.Header().Set("Content-Type", "text/event-stream")`,
        why: `This content type tells the browser it is a stream of events and to keep the connection open. Headers must be set before the first byte of the body is written, so they come first.`,
        guide: 'http',
      },
      {
        snippet: `sub := t.Subscribe(orderID) // subscribe BEFORE reading history so nothing falls in the gap`,
        why: `We start listening first and read the history second. If we did it the other way round, an event that arrived between the two steps would be missed. Order matters whenever two things happen at once.`,
        guide: 'goroutines',
      },
      {
        snippet: `defer sub.Cancel()`,
        why: `When the handler ends, for any reason, we stop listening. Without this the server keeps feeding a connection nobody reads, which leaks memory.`,
        guide: 'defer',
      },
      {
        snippet: `case <-r.Context().Done():
		return // the browser went away`,
        why: `The request context is cancelled when the browser disconnects. The loop watches for that and ends, so the handler does not keep running for a user who has left.`,
        guide: 'context',
      },
      {
        snippet: `case m, ok := <-sub.C:
		if !ok {`,
        why: `Receiving from a channel gives the value and an ok flag. ok is false when the channel was closed. We close the channel of a subscriber that is too slow, and the browser then reconnects and catches up.`,
        guide: 'channels',
      },
      {
        snippet: `fmt.Fprintf(w, "id: %d\\nevent: %s\\ndata: %s\\n\\n", m.ID, m.Kind, m.Data)`,
        why: `Fprintf writes formatted text to any writer, here the response. The blank line at the end marks the end of one event. The id lets a reconnecting browser say where it stopped.`,
        guide: 'strings',
      },
    ],
  },
  {
    key: '1ttf14q',
    starts: '// streamLimiter allows at most max concurrent streams per user.',
    points: [
      {
        snippet: `type streamLimiter struct {
	mu  sync.Mutex
	n   map[string]int
	max int
}`,
        why: `A map from user to the number of open streams, and a mutex that guards it, because many requests use it at the same moment. Each user can have only a few streams open, so one person cannot use up the server.`,
        guide: 'sync',
      },
      {
        snippet: `func newStreamLimiter(max int) *streamLimiter { return &streamLimiter{n: map[string]int{}, max: max} }`,
        why: `A constructor function: it creates the map first (a nil map would crash on write) and returns a pointer, so everyone shares the same limiter. Go has no constructors built in, so a function named new... is the habit.`,
        guide: 'nil',
      },
      {
        snippet: `if l.n[user] >= l.max {
		return false
	}
	l.n[user]++
	return true`,
        why: `Reading a missing key gives the zero value, 0, so a new user starts at zero without any setup. The check and the increment happen while holding the lock, so two requests cannot both slip in under the limit.`,
        guide: 'slices-maps',
      },
      {
        snippet: `if l.n[user]--; l.n[user] <= 0 {
		delete(l.n, user)
	}`,
        why: `An if statement can start with a short statement: first decrease the count, then test it. When it reaches zero we delete the key, so the map does not grow for ever with users who have left.`,
        guide: 'slices-maps',
      },
      {
        snippet: `w.Header().Set("Retry-After", "5"); WriteError(w, 429, "too many open streams"); return`,
        why: `429 means too many requests. The Retry-After header tells a well-behaved client how many seconds to wait. This check comes before any header is written, so we can still choose the status.`,
        guide: 'http',
      },
    ],
  },
  {
    key: '15bi2ex',
    starts: '// The key is chosen by the SERVER, never by the client: no path tricks, no overwriting another seller\'s file.',
    points: [
      {
        snippet: `key := fmt.Sprintf("products/%s/%s.%s", productID, uuid.NewString(), ext)`,
        why: `The server decides where the file is stored. A client-supplied name could contain things like ../ to reach other files, or reuse another seller's name. A random uuid in the path makes every file name unique.`,
        guide: 'strings',
      },
      {
        snippet: `req, err := s.Presign.PresignPutObject(ctx, &s3.PutObjectInput{`,
        why: `A presigned URL is a temporary address that lets the browser upload straight to storage, without the file passing through our server. The signature inside it limits what the browser may do. The & passes a pointer to the settings struct.`,
        guide: 'pointers',
      },
      {
        snippet: `ContentType: aws.String(contentType), ContentLength: aws.Int64(size),`,
        why: `The AWS library uses pointers for optional fields. aws.String and aws.Int64 build those pointers in one step. Putting the type and size into the signature means a request with a different type or size is refused by storage.`,
        guide: 'pointers',
      },
      {
        snippet: `}, s3.WithPresignExpires(s.TTL))`,
        why: `A functional option: an extra argument that changes one setting. The link stops working after a short time, so a leaked URL is only useful for a few minutes.`,
        guide: 'functions',
      },
      {
        snippet: `return Upload{}, err`,
        why: `On an error we return an empty Upload (its zero value) and the error. The caller must check the error first and never use the empty value.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'ay81dv',
    starts: '// matchesType checks the first bytes of a file against the content type it was declared as.',
    points: [
      {
        snippet: `func matchesType(contentType string, head []byte) bool {`,
        why: `The client says "this is a PNG", but anyone can lie. We check the first bytes of the actual file, which are fixed for each format. head is only the beginning of the file, so we never load the whole thing.`,
        guide: 'slices-maps',
      },
      {
        snippet: `switch contentType {
	case "image/png":`,
        why: `A switch on a string picks the matching case and runs only that one, with no fall-through. It is tidier than a chain of if and else statements when you compare one value with several options.`,
        guide: 'functions',
      },
      {
        snippet: `bytes.HasPrefix(head, []byte{0x89, 'P', 'N', 'G'})`,
        why: `Every PNG file begins with these four bytes. A byte literal can be a number in hex (0x89) or a letter in single quotes, which Go treats as its number. HasPrefix checks the start of a byte slice.`,
        guide: 'strings',
      },
      {
        snippet: `return len(head) >= 12 && string(head[0:4]) == "RIFF" && string(head[8:12]) == "WEBP"`,
        why: `head[0:4] takes bytes 0 to 3 as a slice. We check the length first, because slicing past the end crashes the program. The && stops at the first false, so the slicing only happens when the length is enough.`,
        guide: 'slices-maps',
      },
      {
        snippet: `return false`,
        why: `Anything we do not recognise is refused. Unknown types default to "no", which is the safe choice for upload checks.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'ftm80g',
    starts: '// claim takes up to n ready jobs and leases them. FOR UPDATE SKIP LOCKED lets several workers claim at',
    points: [
      {
        snippet: `UPDATE jobs SET locked_until = now() + make_interval(secs => $2), attempts = attempts + 1`,
        why: `Claiming a job means giving it a lease: it is locked for a number of seconds. If the worker dies, the lease runs out and the job becomes available again. Counting attempts lets us stop a job that keeps failing.`,
      },
      {
        snippet: `FOR UPDATE SKIP LOCKED`,
        why: `Many workers can ask for work at the same moment. This skips rows another worker has already locked, so two workers never take the same job, and nobody waits. It turns a database table into a safe work queue.`,
      },
      {
        snippet: `WHERE status = 'queued' AND run_at <= now() AND (locked_until IS NULL OR locked_until < now())`,
        why: `A job is ready when it is queued, its start time has come, and nobody holds a live lease. The last condition is what recovers jobs of workers that crashed.`,
      },
      {
        snippet: `RETURNING id, kind, payload, attempts, max_attempts\`, n, w.Lease.Seconds())`,
        why: `RETURNING sends back the claimed rows in the same step, so no other worker can slip in between claiming and reading. Seconds gives the lease as a number, because the database does not know Go durations.`,
        guide: 'time',
      },
    ],
  },
  {
    key: '16uzo1w',
    starts: '// Requeue gives a dead job a fresh start. It reports whether the job was dead.',
    points: [
      {
        snippet: `WHERE id = $1 AND status = 'dead'`,
        why: `The change only applies to a job that is really dead. Asking to requeue a job that is running changes nothing, so an operator clicking twice cannot cause harm.`,
      },
      {
        snippet: `return tag.RowsAffected() == 1, err`,
        why: `One return line gives two answers: a yes or no from the comparison, and the error. A caller reads "did it change one row" and also checks the error. Comparing the count to 1 turns the number into a bool.`,
        guide: 'functions',
      },
      {
        snippet: `func Heartbeat(ctx context.Context, pool *pgxpool.Pool, id int64, extend time.Duration) (bool, error) {`,
        why: `A long job renews its lease from time to time, so it does not look dead. extend is a Duration, a length of time with a unit, not a bare number.`,
        guide: 'time',
      },
      {
        snippet: `WHERE id = $1 AND status = 'queued' AND locked_until > now()`,
        why: `We can only extend a lease that has not expired. If it has, another worker may already own the job. Extending would hide the problem, so we do nothing and report false. The worker should then stop.`,
      },
    ],
  },
  {
    key: 'antz5a',
    starts: '// Allow takes a token if one is available. If not, it reports how long until one will be.',
    points: [
      {
        snippet: `func (b *Bucket) Allow() (ok bool, retryAfter time.Duration) {`,
        why: `A token bucket: tokens drip in at a steady rate, a request takes one, and an empty bucket means "wait". Named results document the two answers: allowed or not, and how long to wait.`,
        guide: 'functions',
      },
      {
        snippet: `b.mu.Lock()
	defer b.mu.Unlock()`,
        why: `Many requests call Allow at once, and they all change the same bucket. The mutex lets one at a time through, and defer makes sure it is released on every return.`,
        guide: 'sync',
      },
      {
        snippet: `if b.last.IsZero() {
		b.tokens, b.last = b.Burst, now // a new bucket starts full
	}`,
        why: `A time.Time that was never set is the zero time, and IsZero detects it. That makes the zero value of a Bucket useful, so it needs no setup call. Two variables are assigned in one line.`,
        guide: 'variables',
      },
      {
        snippet: `b.tokens = math.Min(b.Burst, b.tokens+now.Sub(b.last).Seconds()*b.Rate)`,
        why: `Add the tokens earned since the last call (elapsed seconds times the rate), but never go above the burst size. Working out the refill when asked means no background timer is needed.`,
        guide: 'time',
      },
      {
        snippet: `return false, time.Duration((1 - b.tokens) / b.Rate * float64(time.Second))`,
        why: `When there is no token, we compute how long until one arrives. The maths is in floating point, so we convert back to a Duration. The caller can put this in a Retry-After header.`,
        guide: 'time',
      },
    ],
  },
  {
    key: 'jznze0',
    starts: '// AccountLimit limits login attempts per email address, whichever machine they come from.',
    points: [
      {
        snippet: `body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<16))`,
        why: `We need the email from the body, so we read it. MaxBytesReader caps the size, so a huge body cannot use up memory. 1<<16 is a bit shift that means 65536, a quick way to write 64 KB.`,
        guide: 'http',
      },
      {
        snippet: `r.Body = io.NopCloser(bytes.NewReader(body)) // the handler still needs to read it`,
        why: `A request body can only be read once. After reading it here, we put an identical copy back, so the real login handler still finds it. NopCloser adds a Close method that does nothing, which the body type needs.`,
        guide: 'interfaces',
      },
      {
        snippet: `var in struct{ Email string }`,
        why: `An anonymous struct: a type with no name, used only here. It is a quick way to pull one field out of JSON without writing a separate type.`,
        guide: 'structs',
      },
      {
        snippet: `key := "acct:" + strings.ToLower(strings.TrimSpace(in.Email))`,
        why: `We clean the email, trimming spaces and lowering the case, so "Ana@x.com " and "ana@x.com" count as the same account. The prefix keeps these keys apart from other kinds of limit keys.`,
        guide: 'strings',
      },
      {
        snippet: `if ok, wait := l.Allow(key); !ok {`,
        why: `Counted before any account lookup, so an unknown account is limited exactly like a real one. This stops an attacker from telling which emails exist by watching who gets blocked. The if starts with a short statement, and ok and wait exist only inside it.`,
        guide: 'variables',
      },
      {
        snippet: `w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))`,
        why: `Retry-After must be a whole number of seconds. Ceil rounds up, int converts the float, and Itoa turns the number into text. Each step is a separate conversion because Go does not convert types silently.`,
        guide: 'strings',
      },
    ],
  },
  {
    key: '1fmibox',
    starts: 'func (b *Breaker) before() error {',
    points: [
      {
        snippet: `switch b.st {
	case open:`,
        why: `A circuit breaker is like a fuse. It has three states: closed (normal), open (the dependency is failing, stop calling it) and half-open (let one test call through). A switch picks the code for the current state.`,
        guide: 'constants',
      },
      {
        snippet: `return ErrOpen // fail fast: do not touch the dependency`,
        why: `While open, we refuse immediately without calling the broken service. That keeps the failure from spreading, and gives the other side time to recover. A fast failure is much cheaper than waiting for a timeout.`,
        guide: 'errors',
      },
      {
        snippet: `b.st, b.probing = halfOpen, false
		fallthrough`,
        why: `After the cooldown we move to half-open. fallthrough is unusual in Go: it makes the next case run too, instead of stopping. Normally a Go switch case ends by itself. Here the same code should continue into half-open handling.`,
        guide: 'variables',
      },
      {
        snippet: `if b.probing {
			return ErrOpen // one probe at a time; everyone else waits for its verdict
		}
		b.probing = true`,
        why: `In half-open state only one request is allowed to test the service. The others are refused, so a recovering service is not flooded. The first caller sets probing to true, and its result decides whether the breaker closes or opens again.`,
        guide: 'sync',
      },
      {
        snippet: `b.mu.Lock()
	defer b.mu.Unlock()`,
        why: `Many requests call this at once and all read and change the state. The lock makes the decision one at a time, so exactly one request becomes the probe.`,
        guide: 'sync',
      },
    ],
  },
  {
    key: '189pnjl',
    starts: '// window remembers the outcomes of the last len(results) calls.',
    points: [
      {
        snippet: `results []bool // true means the call failed`,
        why: `A fixed-size list of the last results, true for a failure. It is a ring buffer: when full, the newest result overwrites the oldest. It uses a constant amount of memory however many calls happen.`,
        guide: 'slices-maps',
      },
      {
        snippet: `func newWindow(n int) *window { return &window{results: make([]bool, n)} }`,
        why: `make creates the list of n slots, all false. The function returns a pointer, so callers share one window, and its fields are filled by name.`,
        guide: 'pointers',
      },
      {
        snippet: `w.next = (w.next + 1) % len(w.results)`,
        why: `The remainder operator wraps the position back to 0 after the last slot. That is how the ring buffer goes round and round, overwriting the oldest result.`,
        guide: 'slices-maps',
      },
      {
        snippet: `if w.filled < minCalls {
		return false
	}`,
        why: `With only two calls, one failure is 50 percent, which proves nothing. We refuse to judge before enough calls have been seen, so a breaker does not trip on a tiny sample.`,
        guide: 'errors',
      },
      {
        snippet: `return float64(failures)/float64(w.filled) >= rate`,
        why: `Both numbers are converted to floats before dividing. Dividing two ints in Go throws away the decimals, so 3 divided by 4 would give 0 and the rate would always look like zero. This is a very common mistake.`,
        guide: 'variables',
      },
    ],
  },
  {
    key: '1w1nimo',
    starts: 'func Build(ctx context.Context, s Sources, sellerID string, deadline time.Duration) (Overview, error) {',
    points: [
      {
        snippet: `ctx, cancel := context.WithTimeout(ctx, deadline)
	defer cancel()`,
        why: `The whole dashboard gets a time limit. When it runs out, every call that uses ctx stops. defer cancel releases the timer on every path. A slow part cannot hold up the page for ever.`,
        guide: 'context',
      },
      {
        snippet: `g, ctx := errgroup.WithContext(ctx)`,
        why: `An errgroup runs several functions at the same time and collects the first error. It gives back a new context that is cancelled when any one fails, so the other calls stop early. We reuse the name ctx on purpose, so later code uses this one.`,
        guide: 'goroutines',
      },
      {
        snippet: `g.Go(func() (err error) { o.RevenueCents, err = s.Revenue(ctx, sellerID); return })`,
        why: `g.Go starts the function in its own goroutine. It has a named result err, so the bare return at the end sends back whatever err holds. The four lookups run at the same time, so the page takes as long as the slowest, not the sum of all four.`,
        guide: 'goroutines',
      },
      {
        snippet: `// Each goroutine writes a DIFFERENT field of o, so no two goroutines touch the same memory: no data race.`,
        why: `Goroutines are safe together as long as they do not write the same variable. Each one writes its own field of o, so no lock is needed. If two wrote the same field, the race detector would report it.`,
        guide: 'sync',
      },
      {
        snippet: `if err := g.Wait(); err != nil {
		return Overview{}, err
	}`,
        why: `Wait blocks until every goroutine has finished and returns the first error. Without it the function would return before the data was ready. On failure we return an empty Overview, never a half-filled one.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'ixznk3',
    starts: '// CheckAll checks every id with at most limit calls at once and reports ALL outcomes: the first failure',
    points: [
      {
        snippet: `func CheckAll[P any](ctx context.Context, ids []string, limit int, check func(ctx context.Context, id string) (P, error)) (map[string]P, map[string]error) {`,
        why: `[P any] makes this a generic function: P stands for whatever type the check function returns, so one function works for prices, stock, anything. Go infers P from the check function you pass.`,
        guide: 'generics',
      },
      {
        snippet: `type outcome struct {
		val P
		err error
	}`,
        why: `A small type declared inside the function to hold one result: either a value or an error. It can use P because it lives inside the generic function.`,
        guide: 'structs',
      },
      {
        snippet: `results := make([]outcome, len(ids)) // each goroutine writes only its own element: no lock needed`,
        why: `The slice has one slot per id, created before any goroutine starts. Each goroutine writes only its own slot, so no two touch the same memory and no mutex is needed.`,
        guide: 'goroutines',
      },
      {
        snippet: `g.SetLimit(limit)`,
        why: `Without a limit, a thousand ids would start a thousand goroutines at once and overload whatever they call. SetLimit makes g.Go wait when that many are already running.`,
        guide: 'goroutines',
      },
      {
        snippet: `for i, id := range ids {
		g.Go(func() error {`,
        why: `Since Go 1.22 each loop turn has its own i and id, so the goroutine started in this turn sees its own values. In older Go versions you had to copy them first, and forgetting caused every goroutine to use the last value.`,
        guide: 'closures',
      },
      {
        snippet: `return nil // never fail the group: we want every outcome`,
        why: `Normally an errgroup stops everything when one function fails. Here we want every result, so each function always returns nil and keeps its error in its own slot instead.`,
        guide: 'errors',
      },
      {
        snippet: `ok, failed := map[string]P{}, map[string]error{}`,
        why: `Two maps are made at once. They are filled after Wait, by one goroutine only, because maps are not safe for several goroutines writing at the same time.`,
        guide: 'slices-maps',
      },
    ],
  },
  {
    key: '1503v4x',
    starts: 'func (r *Router) choose(userID string) string {',
    points: [
      {
        snippet: `if r.Lag == nil || r.Lag() > r.MaxLag {`,
        why: `Lag is a function stored in a field. A function can be nil, so we check before calling it. If we do not know how far behind the replica is, or it is too far behind, we use the primary, because a replica could show old data.`,
        guide: 'functions',
      },
      {
        snippet: `if t, ok := r.wrote[userID]; ok && r.now().Sub(t) < r.StickFor {`,
        why: `Looking up the map with two variables tells us if this user wrote recently. A user who just changed something must see their own change, so for a short time we send their reads to the primary. This is called read-your-writes.`,
        guide: 'slices-maps',
      },
      {
        snippet: `return "replica"`,
        why: `Everyone else reads from a replica, which takes load off the primary. The answer is just a name, so the router stays easy to test without any database.`,
        guide: 'strings',
      },
    ],
  },
  {
    key: '1568p2p',
    starts: '// AddWeighted places vnodes*weight points for the node, so a bigger machine owns proportionally more keys.',
    points: [
      {
        snippet: `for i := 0; i < r.vnodes*weight; i++ {
		p := hash(fmt.Sprintf("%s#%d", node, i))`,
        why: `A consistent hash ring puts many points on a circle for each node. A key belongs to the next point. A node with a bigger weight gets more points, so it owns more keys. Sprintf builds a distinct name for each point, such as "db1#7".`,
        guide: 'strings',
      },
      {
        snippet: `r.owner[p] = node
		r.points = append(r.points, p)`,
        why: `One map remembers which node owns each point, and a slice keeps all the points to be sorted. Appending needs the result stored back into the variable.`,
        guide: 'slices-maps',
      },
      {
        snippet: `sort.Slice(r.points, func(i, j int) bool { return r.points[i] < r.points[j] })`,
        why: `sort.Slice sorts any slice using a small function that says whether item i comes before item j. Keeping the points sorted lets a lookup find the next point quickly.`,
        guide: 'closures',
      },
      {
        snippet: `func Plan(old, new *Ring, keys []string) map[string][]string {`,
        why: `Plan lists which keys must move when the ring changes. Note that the name new is a built-in function in Go. It is legal to use it as a variable name, but it hides the built-in, which is confusing. A different name like next would be better.`,
        guide: 'variables',
      },
      {
        snippet: `if from, to := old.Node(k), new.Node(k); from != to {
			moves[to] = append(moves[to], k)`,
        why: `Two values are worked out in the if statement, then compared. Only keys whose owner changes need to move. Appending to moves[to] works even for a new key, because a missing map entry is a nil slice and append handles nil.`,
        guide: 'slices-maps',
      },
    ],
  },
  {
    key: 'a1c92x',
    starts: '// Percentile returns the p-th percentile of an ASCENDING slice, by the nearest-rank method.',
    points: [
      {
        snippet: `if len(sorted) == 0 {
		return 0
	}`,
        why: `An empty list has no percentile, and indexing it would crash. We return zero first. Always check for empty input before you index into a slice.`,
        guide: 'slices-maps',
      },
      {
        snippet: `rank := int(p/100*float64(len(sorted)) + 0.999999)`,
        why: `The 99th percentile of 1000 timings is the 990th value. We turn the length into a float to do the maths, add almost one to round up, and convert back to int, which cuts off the decimals. The result is always a real measured value.`,
        guide: 'variables',
      },
      {
        snippet: `if rank < 1 {
		rank = 1
	}
	if rank > len(sorted) {
		rank = len(sorted)
	}`,
        why: `Clamping keeps the rank inside the list, whatever p is. Without it, a p of 0 or above 100 would index outside the slice and crash.`,
        guide: 'slices-maps',
      },
      {
        snippet: `return sorted[rank-1]`,
        why: `Ranks start at 1 but slice positions start at 0, so we subtract one. The result is a time.Duration, a real unit of time, so printing it shows milliseconds.`,
        guide: 'time',
      },
    ],
  },
  {
    key: '1hrnb6p',
    starts: '// RunOpen sends requests at a fixed rate whatever the server does, and measures each one from the time it',
    points: [
      {
        snippet: `for n := 0; ; n++ {`,
        why: `A for loop with an empty condition runs until something returns. Each turn sends request number n at its planned time. The loop ends through the returns inside it, when the test duration is over.`,
        guide: 'functions',
      },
      {
        snippet: `intended := start.Add(time.Duration(float64(n) / rate * float64(time.Second)))`,
        why: `We work out when request n should be sent: n divided by the rate, in seconds. Every conversion is explicit, because Go does not mix ints, floats and Durations on its own. We later measure from this planned time, not from when we actually sent it.`,
        guide: 'time',
      },
      {
        snippet: `select {
			case <-time.After(wait):
			case <-ctx.Done():`,
        why: `We wait until the planned moment, but stop at once if the run is over. select waits for whichever happens first. time.Until gives how long to wait, and is negative if we are already late.`,
        guide: 'channels',
      },
      {
        snippet: `wg.Add(1)
		go func() {
			defer wg.Done()`,
        why: `Each request runs in its own goroutine, so a slow answer does not delay the next request. The WaitGroup counts them: Add before the goroutine starts, Done when it ends, and Wait at the end for all of them.`,
        guide: 'goroutines',
      },
      {
        snippet: `d := time.Since(intended) // from when it should have started`,
        why: `This is the key idea. If the server is slow and we are late, the late start is counted in the result too. Measuring from the moment we actually sent would hide the delay. This avoids a trap called coordinated omission, which makes slow servers look fast.`,
        guide: 'time',
      },
      {
        snippet: `mu.Lock()
			lat = append(lat, d)`,
        why: `Many goroutines add their timing to the same slice, so the mutex protects it. Appending to a shared slice from several goroutines without a lock is a data race.`,
        guide: 'sync',
      },
      {
        snippet: `_, _ = io.Copy(io.Discard, res.Body)
				res.Body.Close()`,
        why: `We read and throw away the body, then close it. An unread or unclosed body keeps the connection from being reused, and the load generator itself would become the bottleneck.`,
        guide: 'http',
      },
    ],
  },
];
