import type { GoExplanation } from './goExplain';

/** Phase 11: Ship it. Plain English, for readers who know basic coding but little Go. */
export const shipExplanations: GoExplanation[] = [
  {
    key: 'z48l3u',
    starts: 'func TestOneDockerfileBuildsEveryService(t *testing.T) {',
    points: [
      {
        snippet: `df := read(t, "../../Dockerfile")`,
        why: `This test reads a configuration file as plain text and checks it, so a rule about the Dockerfile cannot be removed without a test failing. The path starts with ../../ because tests run inside their own package folder, two levels below the project root.`,
        guide: 'testing',
      },
      {
        snippet: `if !strings.Contains(df, "ARG SERVICE=") {`,
        why: `strings.Contains asks whether a piece of text appears inside another. The Dockerfile must take the service name as an argument, so that one file can build every service instead of keeping a separate file for each.`,
        guide: 'strings',
      },
      {
        snippet: `t.Error("the Dockerfile must take the service name as an argument so one file builds them all")`,
        why: `t.Error reports a failure and lets the test carry on, so one run can show every broken rule. t.Fatal would stop at the first. The message explains why the rule exists, not only that it failed.`,
        guide: 'testing',
      },
      {
        snippet: `for _, svc := range []string{"market", "payments", "gateway"} {`,
        why: `A list written right inside the loop, one entry per service. Adding a new service later means adding one word, and the test then checks it too.`,
        guide: 'slices-maps',
      },
      {
        snippet: `if _, err := os.Stat("../../cmd/" + svc + "/main.go"); err != nil {`,
        why: `os.Stat asks whether a file exists. We only care about the error, so the first result is ignored with an underscore. The if starts with a short statement, so err exists only inside this if.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'x1sl24',
    starts: 'func (h Handler) one(ctx context.Context, bucket, rawKey string) error {',
    points: [
      {
        snippet: `key, err := url.QueryUnescape(rawKey)`,
        why: `S3 sends file names URL-encoded, with a plus sign for a space, so "red shoe.png" arrives as "red+shoe.png". Using the raw name would look for a file that does not exist. QueryUnescape decodes it and returns an error for broken input.`,
        guide: 'strings',
      },
      {
        snippet: `if strings.HasPrefix(key, ThumbPrefix) {
		return nil
	}`,
        why: `The function saves thumbnails into the same bucket that triggers it. Without this check each thumbnail would trigger the function again, in an endless and expensive loop. Returning nil means "nothing to do, and that is fine".`,
        guide: 'errors',
      },
      {
        snippet: `if ok, err := h.Store.Exists(ctx, bucket, out); err != nil {
		return err
	} else if ok {
		return nil // notifications are delivered at least once: a duplicate must do no work
	}`,
        why: `An if, else if chain can share one short statement: ok and err are available in every branch. Notifications can arrive twice, so if the thumbnail already exists we stop. Doing the same work twice must be harmless. This property is called idempotency.`,
        guide: 'errors',
      },
      {
        snippet: `raw, err := h.Store.Get(ctx, bucket, key, MaxBytes) // bounded read: never trust the size of an upload`,
        why: `We pass a maximum size, so a huge upload cannot fill the function's memory. Never trust the size of something a stranger gave you. The handler talks to a Store interface, so tests use an in-memory version.`,
        guide: 'interfaces',
      },
      {
        snippet: `img, format, err := image.Decode(bytes.NewReader(raw))`,
        why: `Decode works out the image format from the bytes and returns the picture, the format name and an error. bytes.NewReader makes the byte slice readable like a file. The format tells us whether to save a JPEG or a PNG.`,
        guide: 'functions',
      },
      {
        snippet: `return fmt.Errorf("not a decodable image: %w", err)`,
        why: `A broken file is a real failure, so we return an error and the platform can retry or send the event to a dead-letter queue. %w keeps the original error inside for anyone who needs the detail.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'l2rgas',
    starts: 'type Store interface {',
    points: [
      {
        snippet: `type Store interface {
	Get(ctx context.Context, bucket, key string, maxBytes int64) ([]byte, error)`,
        why: `The function does not call AWS directly. It depends on this small interface, the four things it needs from storage. In production a real S3 client fits it, and in tests a map in memory does. That is why the logic can be tested with no AWS account at all.`,
        guide: 'interfaces',
      },
      {
        snippet: `Head(ctx context.Context, bucket, key string) (int64, error) // size only, no body`,
        why: `Head asks for information about a file without downloading it. Checking the size first turns an expensive failure, downloading 500 MB and then refusing it, into a cheap one.`,
        guide: 'functions',
      },
      {
        snippet: `size, err := h.Store.Head(ctx, bucket, key)`,
        why: `We ask for the size before anything else costs money. In Go the value and the error come back together, and we must look at the error before using the size.`,
        guide: 'errors',
      },
      {
        snippet: `return fmt.Errorf("object is %d bytes, over the %d byte limit", size, MaxBytes)`,
        why: `%d prints a whole number. A message with the real size and the limit tells you straight away what went wrong, without looking anything up.`,
        guide: 'strings',
      },
    ],
  },
  {
    key: '1pq7kfk',
    starts: 'func TestEveryJobHasATimeout(t *testing.T) {',
    points: [
      {
        snippet: `ci := read(t, "../../.github/workflows/ci.yml")`,
        why: `A workflow file is code that guards everything else, so it deserves a test. This reads it as plain text, so that the rule "every job has a time limit" is checked automatically on every change.`,
        guide: 'testing',
      },
      {
        snippet: `jobs := ci[strings.Index(ci, "\\njobs:"):]`,
        why: `strings.Index finds where the jobs section starts. ci[n:] is a slice of the string from position n to the end, so we keep only the part after that point. Slicing a string is cheap, it does not copy the text.`,
        guide: 'strings',
      },
      {
        snippet: `headers := regexp.MustCompile(\`(?m)^  ([a-z]+):\\s*$\`).FindAllStringSubmatchIndex(jobs, -1)`,
        why: `A regular expression finds every line that looks like a job name. The raw string in backticks avoids doubling every backslash. MustCompile panics if the pattern is wrong, which is fine for a fixed pattern, because we want to know at once. The result is the position of each match.`,
        guide: 'strings',
      },
      {
        snippet: `end := len(jobs)
		if i+1 < len(headers) {
			end = headers[i+1][0]
		}`,
        why: `Each job's text runs until the next job begins, or to the end of the file for the last one. We check that a next one exists before indexing it, because indexing past the end of a slice crashes.`,
        guide: 'slices-maps',
      },
      {
        snippet: `if !strings.Contains(jobs[h[0]:end], "timeout-minutes:") {`,
        why: `jobs[h[0]:end] is the text of just this one job. A job with no time limit defaults to six hours, so a stuck step could block your deploys all day. The test names the job that lacks one.`,
        guide: 'strings',
      },
    ],
  },
  {
    key: '1kfno9',
    starts: 'func TestTagsAndRegistryRetentionAreSane(t *testing.T) {',
    points: [
      {
        snippet: `if !strings.Contains(tf, "default_tags") || !strings.Contains(tf, "managed_by") {`,
        why: `Two checks joined with ||: the rule fails if either piece of text is missing. Tags on every resource let you split the bill and notice hand edits. The test reads the Terraform file as text, because we cannot run Terraform here.`,
        guide: 'testing',
      },
      {
        snippet: `m := regexp.MustCompile(\`countNumber\\s*=\\s*(\\d+)\`).FindStringSubmatch(tf)`,
        why: `A regular expression pulls the number out of the file. The part in brackets, (\\d+), captures the digits. FindStringSubmatch returns nil when there is no match, so we must check that before using the result.`,
        guide: 'nil',
      },
      {
        snippet: `if m == nil {
		t.Fatal("the registry has no lifecycle policy: images would accumulate for ever")
	}`,
        why: `Fatal stops the test straight away. It must stop here, because the next line uses m[1], and indexing a nil slice would crash the test instead of failing it clearly.`,
        guide: 'testing',
      },
      {
        snippet: `if n, _ := strconv.Atoi(m[1]); n < 1 || n > 50 {`,
        why: `Atoi turns the captured text into a number. The error is ignored on purpose, because the pattern guarantees only digits. The rule keeps between 1 and 50 images, so the registry cannot grow without limit and cost money.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '1d2ph6e',
    starts: '// On reports whether the feature is on for this user. An unknown flag is off.',
    points: [
      {
        snippet: `s.mu.RLock()
	f, ok := s.flags[name]
	s.mu.RUnlock()`,
        why: `An RWMutex lets many readers in at once. We hold the read lock only for the lookup, and release it straight away instead of using defer. Reading flags happens on every request, so holding the lock longer than needed would slow everything down.`,
        guide: 'sync',
      },
      {
        snippet: `if !ok || !f.Enabled {
		return false // unknown, or the kill switch is thrown
	}`,
        why: `A flag that does not exist is off, and a flag that is disabled is off for everybody. This makes a mistyped name or a missing setting fail safely, with the old behaviour. Enabled is the kill switch for an emergency.`,
        guide: 'variables',
      },
      {
        snippet: `if f.Deny[userID] {
		return false
	}
	if f.Allow[userID] {
		return true
	}`,
        why: `Deny and Allow are maps from user to bool. A missing user gives false, so there is nothing to set up. The order matters: deny is checked first, so a denied user stays denied even if also on the allow list.`,
        guide: 'slices-maps',
      },
      {
        snippet: `h := fnv.New32a()
	h.Write([]byte(flag))`,
        why: `A hash turns text into a number, always the same for the same text. The flag name and the user together decide the bucket, so a given user always gets the same answer, and different flags pick different people.`,
        guide: 'strings',
      },
      {
        snippet: `h.Write([]byte{0}) // separator, so ("ab","c") and ("a","bc") hash differently`,
        why: `Without a separator, flag "ab" with user "c" would hash the same as flag "a" with user "bc". A zero byte between them keeps the two parts apart. []byte{0} is a slice holding one byte.`,
        guide: 'slices-maps',
      },
      {
        snippet: `x ^= x >> 16 // mix the bits before taking a remainder`,
        why: `x >> 16 shifts the bits right and ^= mixes them back in. Simple hashes of similar text have similar low bits, which would make the buckets uneven. Mixing spreads them out so a 10 percent rollout really reaches about 10 percent.`,
        guide: 'variables',
      },
      {
        snippet: `return int(x % 100)`,
        why: `The remainder after dividing by 100 gives a bucket from 0 to 99. Comparing it with the percentage decides who gets the feature. Raising the percentage only adds users, because nobody's bucket ever changes.`,
        guide: 'variables',
      },
    ],
  },
  {
    key: '1mxacjb',
    starts: '// In Controller: MinRequests float64 // a stage is only judged once its cohort has this much traffic',
    points: [
      {
        snippet: `func (c *Controller) Step(cohort, baseline Signal) (string, error) {`,
        why: `Each call moves a gradual rollout one step: raise the percentage, wait, or abort. It returns a message saying what happened, and an error for real problems. The pointer receiver means the controller remembers its stage between calls.`,
        guide: 'structs',
      },
      {
        snippet: `cur, _ := c.Store.get(c.Flag)`,
        why: `We read the flag's current state. The second result, whether the flag exists, is ignored with an underscore because the controller created it earlier.`,
        guide: 'functions',
      },
      {
        snippet: `return "aborted earlier", fmt.Errorf("flags: rollout of %q was aborted; a person must decide what to do next", c.Flag)`,
        why: `After an abort the controller refuses to carry on by itself. Whether to fix the code, relax the limit or drop the change is a human decision. %q puts the flag name in quotes in the message.`,
        guide: 'errors',
      },
      {
        snippet: `if c.stage > 0 && cohort.Requests < c.MinRequests {
		return "waiting for traffic", nil // too few users to judge: do not advance, do not abort
	}`,
        why: `Judging a stage on 200 requests tells you almost nothing. We wait for enough traffic. Returning nil as the error is deliberate: waiting is a normal outcome, not a failure.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'qhai48',
    starts: 'func SecurityHeaders(next http.Handler) http.Handler {',
    points: [
      {
        snippet: `h := w.Header()`,
        why: `Header() returns the real map of response headers, not a copy. A map is a shared reference, so setting values on h changes what will be sent. We keep it in a short variable to avoid repeating w.Header() on every line.`,
        guide: 'slices-maps',
      },
      {
        snippet: `h.Set("X-Content-Type-Options", "nosniff")`,
        why: `Tells browsers to trust the declared content type and not to guess. Without it, a file that claims to be JSON but contains script-like text could be treated as a script.`,
        guide: 'http',
      },
      {
        snippet: `h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")`,
        why: `For an API this says: this response may load nothing, and may never be shown inside another site's frame. Single quotes inside a double-quoted Go string need no escaping.`,
        guide: 'strings',
      },
      {
        snippet: `h.Set("Strict-Transport-Security", "max-age=63072000; includeSubDomains")`,
        why: `Tells browsers to use only HTTPS for this site for the next two years. The number is in seconds. It stops an attacker on a café network from forcing a downgrade to plain HTTP.`,
        guide: 'http',
      },
      {
        snippet: `if r.Header.Get("Authorization") != "" {
			h.Set("Cache-Control", "no-store") // never let a shared cache keep one user's data`,
        why: `Get returns an empty string when a header is missing. A request that carries a login token returns one user's data, which must never be kept by a shared cache and shown to someone else.`,
        guide: 'http',
      },
      {
        snippet: `next.ServeHTTP(w, r)`,
        why: `After adding the headers, the request continues to the real handler. Headers are set first, because they must be written before the first byte of the body.`,
        guide: 'closures',
      },
    ],
  },
  {
    key: 'cq75fx',
    starts: 'func TestRegisterRefusesInternalTargets(t *testing.T) {',
    points: [
      {
        snippet: `dns := fakeDNS{
		"hooks.example.com": {"93.184.216.34"},`,
        why: `fakeDNS is a map from a host name to a list of addresses. The inner type is left out because Go can work it out, so each entry is just a name and a list. A fake means the test needs no real network lookups, and is fast and predictable.`,
        guide: 'slices-maps',
      },
      {
        snippet: `"mixed.example.com":  {"93.184.216.34", "10.0.0.9"},`,
        why: `One name that points to a public address and a private one. An attacker may try this to get past a check that only looks at the first answer. The rule is to refuse a name if any of its addresses is internal.`,
      },
      {
        snippet: `register := func(u string) error { return ValidateTarget(context.Background(), dns, u) }`,
        why: `A short function stored in a variable, so each check below is a single readable call. It remembers dns from the surrounding code. context.Background is an empty context, fine in a test.`,
        guide: 'closures',
      },
      {
        snippet: `for _, bad := range []string{`,
        why: `A list of bad addresses written inside the loop: an internal name, a mixed name, the cloud metadata address and a URL with a username and password. Each must be refused. Adding another attack is one more line.`,
        guide: 'slices-maps',
      },
      {
        snippet: `if register(bad) == nil {
			t.Errorf("%s must be refused", bad)
		}`,
        why: `For these inputs success means no error, which is the bug. Errorf prints which input was wrongly accepted and carries on, so one run reports all of them.`,
        guide: 'testing',
      },
    ],
  },
  {
    key: '1g1yh8n',
    starts: '// redisDo runs one Redis call through the breaker. A cache miss (redis.Nil) is a normal answer, not a failure.',
    points: [
      {
        snippet: `func (c *Cached) redisDo(fn func() error) error {`,
        why: `Every Redis call is wrapped in a function and passed here. This one place decides whether the circuit breaker is used. Passing the work as a function is how Go code adds retries, timeouts and breakers around any call.`,
        guide: 'functions',
      },
      {
        snippet: `if c.Breaker == nil {
		return fn()
	}`,
        why: `A nil breaker means "none is configured", and the call simply runs. It keeps old tests and setups working with no extra work.`,
        guide: 'nil',
      },
      {
        snippet: `return c.Breaker.Do(fn, func(err error) bool { return errors.Is(err, redis.Nil) })`,
        why: `The second function tells the breaker which errors are not really failures. A cache miss, redis.Nil, is a normal answer. Counting misses as failures would trip the breaker on a healthy cache.`,
        guide: 'errors',
      },
      {
        snippet: `case errors.Is(err, resilience.ErrOpen):
	c.Stats.Skipped.Add(1) // do not even try Redis`,
        why: `When the breaker is open we skip Redis entirely and read the database. The drill showed why: with Redis down, every request still tried it first and waited for it to fail, and throughput fell from 11,760 to 66 requests a second. Skipping the dead cache fixed that.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '1fp5qzl',
    starts: 'func TestProductReadsDoNotDependOnSearch(t *testing.T) {',
    points: [
      {
        snippet: `p, _ := s.Create(ctx, a, Input{Name: "Desk", PriceCents: 100, Stock: 1})`,
        why: `Setup that is not under test: the error is ignored with an underscore, because if creating fails the checks below fail anyway. Never do this in production code.`,
        guide: 'functions',
      },
      {
        snippet: `_, _ = s.Search(ctx, \`desk & | ( "\`, 10)`,
        why: `A broken search string written in backticks, so quotes and brackets need no escaping. We ignore both results on purpose, because only the side effect matters: a bad search must not break anything else. The function returns two values, so two underscores are needed.`,
        guide: 'strings',
      },
      {
        snippet: `got, err := s.Get(ctx, p.ID)
	if err != nil || got.Name != "Desk" {`,
        why: `After the bad search, reading a product by its id must still work. This is a requirement written as a test: a failure in search must not stop product pages from loading. The rule is checked automatically from now on.`,
        guide: 'testing',
      },
      {
        snippet: `t.Fatalf("a product page must not depend on search: %+v %v", got, err)`,
        why: `%+v prints a struct with its field names, which makes a failure much easier to read. The message states the rule that was broken, so the next person knows why the test exists.`,
        guide: 'testing',
      },
    ],
  },
];
