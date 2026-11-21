import type { GoExplanation } from './goExplain';
import { identityExplanations } from './goExplainIdentity';
import { catalogExplanations } from './goExplainCatalog';
import { searchOrdersExplanations } from './goExplainSearchOrders';
import { paymentsExplanations } from './goExplainPayments';
import { eventsExplanations } from './goExplainEvents';
import { realtimeScaleExplanations } from './goExplainRealtimeScale';
import { servicesObserveExplanations } from './goExplainServicesObserve';
import { shipExplanations } from './goExplainShip';

/**
 * Written by hand, phase by phase. Run `node scripts/go-blocks.mjs` to list the blocks that still need one.
 * Plain English, for someone who knows basic coding but has little Go. A key is the content key of the code block.
 */
const kickoff: GoExplanation[] = [
  {
    key: 'u5rttl',
    starts: 'package order',
    points: [
      {
        snippet: `type Status string`,
        why: `A status is really just text, but giving it its own type means the compiler will not let you pass a random string where a Status is expected. It catches typos like "payed" at build time.`,
        guide: 'constants',
      },
      {
        snippet: `const (
	Pending   Status = "pending"
	Paid      Status = "paid"
)`,
        why: `Go has no enum keyword. A group of named constants of one type does the same job. Every place in the code now says Paid instead of repeating the text "paid".`,
        guide: 'constants',
      },
      {
        snippet: `var allowed = map[Status][]Status{
	Pending: {Paid, Cancelled},
}`,
        why: `A map is a lookup table. Here the key is a status and the value is the list of statuses it may move to. The rules of the order live in one visible place instead of being spread through if statements.`,
        guide: 'slices-maps',
      },
      {
        snippet: `func Move(from, to Status) (Status, error) {`,
        why: `The function returns two things: the new status and an error. This is the normal Go way to say "this can fail". The caller must look at the error before using the result.`,
        guide: 'functions',
      },
      {
        snippet: `return from, fmt.Errorf("illegal order move %s -> %s", from, to)`,
        why: `When the move is not allowed we return an error that says exactly what was tried. We return the old status unchanged, so a mistake never changes the order.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'y0lno2',
    starts: 'package order',
    points: [
      {
        snippet: `func TestMove(t *testing.T) {`,
        why: `A test is a function whose name starts with Test and which takes a pointer to testing.T. The go test command finds it and runs it. No extra library is needed.`,
        guide: 'testing',
      },
      {
        snippet: `cases := []struct {
	from, to Status
	ok       bool
}{`,
        why: `This is a table-driven test. All the cases are written as a list of small structs, and one loop checks them all. Adding a new rule means adding one line to the table, not writing a new test.`,
        guide: 'testing',
      },
      {
        snippet: `t.Run(string(c.from)+"->"+string(c.to), func(t *testing.T) {`,
        why: `t.Run makes each case its own named sub-test. When one fails, the output tells you which move failed instead of just saying the big test failed.`,
        guide: 'testing',
      },
      {
        snippet: `if (err == nil) != c.ok {`,
        why: `A short way to say "an error should appear exactly when we expected the move to be illegal". It compares two true or false values: did we get no error, and did we expect success.`,
        guide: 'errors',
      },
      {
        snippet: `t.Fatalf("Move(%s,%s) error = %v, want ok=%v", c.from, c.to, err, c.ok)`,
        why: `Fatalf stops this sub-test and prints a message. A good message shows the input, what happened and what was expected, so you can fix the bug without adding print statements.`,
        guide: 'testing',
      },
    ],
  },
  {
    key: '1nc4apn',
    starts: 'type Shipment struct {',
    points: [
      {
        snippet: `status   Status  // unexported: only the methods below can change it`,
        why: `A field that starts with a lowercase letter is private to its package. Nothing outside the shipping package can set the status directly, so nobody can skip a step. The only way to change it is through the methods, which check the rules.`,
        guide: 'packages',
      },
      {
        snippet: `func (s *Shipment) move(from []Status, to Status, kind string) error {`,
        why: `This is a method on Shipment. The pointer receiver (*Shipment) means the method changes the real shipment, not a copy. If it used a plain Shipment, the new status would be lost when the method ended.`,
        guide: 'structs',
      },
      {
        snippet: `for _, f := range from {
	if s.status == f {`,
        why: `A for range loop goes through the list of allowed starting statuses. The underscore ignores the position number, which we do not need. If the current status is in the list, the move is allowed.`,
        guide: 'slices-maps',
      },
      {
        snippet: `return fmt.Errorf("%w: %s -> %s", ErrIllegal, s.status, to)`,
        why: `%w wraps the shared error ErrIllegal inside a more detailed message. The caller can still check errors.Is(err, ErrIllegal) to react, and a person reading the log sees the exact move that failed.`,
        guide: 'errors',
      },
      {
        snippet: `func (s *Shipment) Ship() error { return s.move([]Status{Packed}, Shipped, "shipment.shipped") }`,
        why: `Each public step is one short line that names its single legal starting status. All the checking lives in move, so a new step cannot forget the check.`,
        guide: 'functions',
      },
    ],
  },
  {
    key: '112dar1',
    starts: 'func (s *Shipment) ChangeAddress(a Address) error {',
    points: [
      {
        snippet: `if s.status != Created && s.status != Packed {
	return fmt.Errorf(...)
}`,
        why: `This is called a guard clause: check the bad case first and return early. The rest of the function can then assume the shipment is still in a state where the address may change. It keeps the code flat and easy to read.`,
        guide: 'errors',
      },
      {
        snippet: `s.WeightG > 20000 && !s.Freight && a.City != s.Address.City`,
        why: `A business rule written as code: a heavy packed parcel that is not booked as freight cannot be sent to another city. Because the rule is inside the method, no handler or script can accidentally bypass it.`,
        guide: 'structs',
      },
      {
        snippet: `s.Address = a`,
        why: `Notice this line comes only after every check passed. An error always leaves the object exactly as it was, so a refused change cannot half-apply.`,
        guide: 'pointers',
      },
      {
        snippet: `s.record("shipment.address_changed")`,
        why: `The shipment writes down what happened as a named event. It does not send it anywhere itself. Another part of the program publishes the events after the shipment has been saved.`,
        guide: 'structs',
      },
    ],
  },
  {
    key: '35znis',
    starts: 'const maxAttempts = 3',
    points: [
      {
        snippet: `move func(*Shipment) error`,
        why: `The step to apply (Ship, Cancel, Pack) is passed in as a value. Functions are values in Go, so one retry loop can serve every step instead of being copied for each.`,
        guide: 'functions',
      },
      {
        snippet: `for attempt := 0; attempt < maxAttempts; attempt++ {`,
        why: `A plain counted loop that tries at most three times. Without a limit, two requests that keep colliding could loop forever.`,
        guide: 'functions',
      },
      {
        snippet: `s, err := r.Get(ctx, id)`,
        why: `Every attempt starts by reading the shipment again. That fresh read is the whole point: the rule is checked against what is in the database now, not against an old copy.`,
        guide: 'errors',
      },
      {
        snippet: `if err := move(s); err != nil {
			return err
		}`,
        why: `If the fresh copy forbids the step, the error (such as ErrIllegal) is returned at once. Retrying would give the same answer, so there is no point looping.`,
        guide: 'errors',
      },
      {
        snippet: `if !errors.Is(err, ErrConflict) {
			return err
		}`,
        why: `errors.Is checks whether the error is, or wraps, ErrConflict. Anything other than a conflict, including success (nil), leaves the loop. Only a conflict goes round again.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '1cvb1h3',
    starts: 'var shipErr, cancelErr error',
    points: [
      {
        snippet: `var wg sync.WaitGroup
wg.Add(2)`,
        why: `A WaitGroup is a counter. We say two goroutines will run, and wg.Wait() blocks until both have reported done. Without it the test would read the result before the work finished.`,
        guide: 'sync',
      },
      {
        snippet: `go func() { defer wg.Done(); shipErr = Update(`,
        why: `The go keyword runs the function in its own goroutine, so Ship and Cancel really do start at the same time. defer wg.Done() makes sure the counter goes down even if the function returns early.`,
        guide: 'goroutines',
      },
      {
        snippet: `(*Shipment).Ship`,
        why: `This is a method expression: the Ship method turned into a plain function that takes the shipment as its argument. That is exactly the shape Update expects for move.`,
        guide: 'functions',
      },
      {
        snippet: `switch got.Status() {`,
        why: `Either outcome is allowed, because which request wins is a matter of timing. What is never allowed is a mixed result, so each case checks that the loser got ErrIllegal.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '8t5xr8',
    starts: 'package orders',
    points: [
      {
        snippet: `type Charger interface {
	Charge(ctx context.Context, orderID string, cents int64) error
}`,
        why: `An interface lists only the methods the orders package needs from payments. Any type that has a Charge method with this shape fits automatically, with no "implements" word. The orders package never imports the payments package, so the two stay independent.`,
        guide: 'interfaces',
      },
      {
        snippet: `type Service struct{ Charger Charger }`,
        why: `The service receives its payment dependency as a field. This is called dependency injection. In production the field holds the real payments client, and in a test it holds a fake.`,
        guide: 'structs',
      },
      {
        snippet: `func (s Service) Checkout(ctx context.Context, orderID string, cents int64) error {`,
        why: `ctx is the first parameter by Go convention. It carries a deadline and a cancel signal, so if the customer closes the page the charge call can stop too. cents is a whole number, because money is never stored as a decimal.`,
        guide: 'context',
      },
      {
        snippet: `return fmt.Errorf("checkout %s: %w", orderID, err)`,
        why: `We add context ("checkout o1") and keep the original error inside with %w. The log now says where it failed, and the caller can still ask whether the cause was a declined card.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '5ekv82',
    starts: 'package orders',
    points: [
      {
        snippet: `type fakeCharger struct{ err error }

func (f fakeCharger) Charge(context.Context, string, int64) error { return f.err }`,
        why: `A fake is a tiny stand-in for the real payments service. It has the Charge method, so it fits the Charger interface, and it returns whatever error the test gives it. The test needs no network and no real card.`,
        guide: 'interfaces',
      },
      {
        snippet: `declined := errors.New("card declined")`,
        why: `errors.New makes a fresh error value. Because the test keeps this exact value, it can later check that the same error came back out of the service.`,
        guide: 'errors',
      },
      {
        snippet: `if !errors.Is(err, declined) {`,
        why: `errors.Is looks inside wrapped errors. The service wrapped the error with extra text, so comparing with == would say they are different. errors.Is still finds the original inside.`,
        guide: 'errors',
      },
      {
        snippet: `context.Background()`,
        why: `A test has no incoming request, so it uses an empty root context. In real code you pass down the request context instead.`,
        guide: 'context',
      },
    ],
  },
  {
    key: '1x8257p',
    starts: 'trace := &httptrace.ClientTrace{',
    points: [
      {
        snippet: `trace := &httptrace.ClientTrace{`,
        why: `Go lets you hand a set of small functions to the HTTP client, and it calls each one at a step of the request: name lookup, connect, handshake. Each function can be written right here, without a name, because functions are values.`,
        guide: 'closures',
      },
      {
        snippet: `locked(func() { dnsStart = time.Now() })`,
        why: `The HTTP client calls these functions from its own goroutines, so two of them can run at the same moment. The locked helper takes a mutex first, so they never write the shared variables at the same time. Without it the race detector reports a data race.`,
        guide: 'sync',
      },
      {
        snippet: `t.DNS = time.Since(dnsStart)`,
        why: `time.Since gives the time that passed since a moment. It returns a Duration, which is a proper length of time, not a bare number, so printing it shows units like 1.2ms.`,
        guide: 'time',
      },
      {
        snippet: `_, _ = io.Copy(io.Discard, resp.Body)`,
        why: `The response body must be read to the end, or the connection cannot go back to the pool for reuse. io.Discard throws the bytes away. The two underscores mean we ignore the byte count and the error on purpose.`,
        guide: 'functions',
      },
    ],
  },
  {
    key: '11ifocv',
    starts: 'func TestANewClientPerCallNeverReusesAConnection(t *testing.T) {',
    points: [
      {
        snippet: `count := func(clientFor func() *http.Client) (reused int, total time.Duration) {`,
        why: `A function stored in a variable and passed another function as its argument. It lets the same counting code run twice, once with a shared client and once with a new client each time.`,
        guide: 'closures',
      },
      {
        snippet: `(reused int, total time.Duration)`,
        why: `Named return values. They document what each returned number means. A bare return would send them back, but here we return them explicitly.`,
        guide: 'functions',
      },
      {
        snippet: `tr := shared.Transport.(*http.Transport)`,
        why: `Transport is an interface, so we do not know its real type from the code alone. This type assertion says "I know it is an *http.Transport", so we can call Clone on it. It would panic if we were wrong.`,
        guide: 'type-switch',
      },
      {
        snippet: `return &http.Client{Transport: tr.Clone()}`,
        why: `A new Transport has an empty connection pool, so nothing can be reused. This is exactly the mistake the test shows: making a new client for every call.`,
        guide: 'pointers',
      },
      {
        snippet: `t.Logf("shared: %d of 10 reused in %v; ...", r1, d1, ...)`,
        why: `Logf prints only when the test fails or when you run go test -v. We use it to record the real numbers, so the lesson can quote measured results.`,
        guide: 'testing',
      },
    ],
  },
  {
    key: 'zpf3c7',
    starts: 'func NewRouter(log *slog.Logger) http.Handler {',
    points: [
      {
        snippet: `func NewRouter(log *slog.Logger) http.Handler {`,
        why: `It returns an http.Handler, the one interface every Go web server understands. The caller does not need to know the router is chi. slog is the standard logger that writes structured logs, key and value pairs a tool can search.`,
        guide: 'http',
      },
      {
        snippet: `r.Use(requestID, accessLog(log), recoverer(log))`,
        why: `Use adds middleware that wraps every route. A request goes through them in this order: give it an id, log it, and catch a crash. Putting this in one line means no handler can forget it.`,
        guide: 'http',
      },
      {
        snippet: `func requestID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {`,
        why: `This is the shape of all Go middleware: a function that takes a handler and returns a new handler. The inner function is a closure, so it can still use next, which comes from outside.`,
        guide: 'closures',
      },
      {
        snippet: `id := r.Header.Get("X-Request-ID")
if id == "" {`,
        why: `If a caller already sent an id we keep it, so one id follows a request across services. Get returns an empty string when the header is missing, so we make a new id only then.`,
        guide: 'http',
      },
      {
        snippet: `b := make([]byte, 8)
_, _ = rand.Read(b)`,
        why: `make creates a slice of 8 bytes, and rand.Read fills it with random bytes. The hex.EncodeToString line turns them into 16 readable characters. The underscores ignore values that cannot realistically fail here.`,
        guide: 'slices-maps',
      },
      {
        snippet: `next.ServeHTTP(w, r.WithContext(withRequestID(r.Context(), id)))`,
        why: `We pass the request on to the next handler, with the id stored in its context. Later code, such as logging, can read the id from the context. WithContext makes a copy of the request, because the original is not changed.`,
        guide: 'context',
      },
    ],
  },
  {
    key: '1rqeeiq',
    starts: 'package httpapi',
    points: [
      {
        snippet: `func timeout(d time.Duration) func(http.Handler) http.Handler {`,
        why: `A function that returns a middleware. We call timeout(2*time.Second) once to get a middleware set to that time. Returning a function is the Go way to give middleware a setting.`,
        guide: 'closures',
      },
      {
        snippet: `ctx, cancel := context.WithTimeout(r.Context(), d)`,
        why: `This makes a new context that cancels itself after d. It is built from the request context, so it also cancels if the client disconnects first. It returns the context and a function to cancel it early.`,
        guide: 'context',
      },
      {
        snippet: `defer cancel()`,
        why: `defer runs cancel when the function ends, on every path. Skipping this leaks a timer until the timeout fires. Go vet warns if you forget it.`,
        guide: 'defer',
      },
      {
        snippet: `next.ServeHTTP(w, r.WithContext(ctx))`,
        why: `The next handler now sees the context with the deadline. A deadline is only a signal: the handler must watch ctx.Done() or pass ctx to the database, or it keeps working after the time is up.`,
        guide: 'context',
      },
    ],
  },
  {
    key: 'r8pppe',
    starts: 'package httpapi',
    points: [
      {
        snippet: `slow := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {`,
        why: `http.HandlerFunc turns an ordinary function into an http.Handler. It is how a test builds a small fake handler in a few lines.`,
        guide: 'http',
      },
      {
        snippet: `select {
case <-r.Context().Done():
	w.WriteHeader(http.StatusServiceUnavailable)
case <-time.After(time.Second):
	w.WriteHeader(http.StatusOK)
}`,
        why: `select waits for whichever of several things happens first. Here it is either the context being cancelled (the timeout) or one second passing (the slow work finishing). The fake handler is slow on purpose, so the timeout must win.`,
        guide: 'channels',
      },
      {
        snippet: `rec := httptest.NewRecorder()`,
        why: `A recorder is a fake ResponseWriter that remembers the status and body. The test can call the handler directly and look at what it would have sent, with no real server and no network.`,
        guide: 'http',
      },
      {
        snippet: `timeout(20*time.Millisecond)(slow).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))`,
        why: `Read it from the left: build the middleware with 20 ms, wrap the slow handler with it, then send one fake request. The 20 ms timeout fires long before the one second, so the status must be 503.`,
        guide: 'closures',
      },
    ],
  },
  {
    key: '13ovvc5',
    starts: 'func TestAHookCanRefuseALargeFile(t *testing.T) {',
    points: [
      {
        snippet: `r := newRepo(t)`,
        why: `A helper that makes a throw-away Git repository in a temporary folder. Tests that use real tools like Git can run safely because the folder is deleted afterwards, and they never touch your own repositories.`,
        guide: 'testing',
      },
      {
        snippet: `r.write(".git/hooks/pre-commit", hook)`,
        why: `Git runs the file named pre-commit before every commit. The test writes a small script there that checks the staged files. If the script exits with an error, Git cancels the commit.`,
        guide: 'testing',
      },
      {
        snippet: `strings.Repeat("x", 200*1024)`,
        why: `strings.Repeat builds a string by repeating a piece. Here it makes a 200 KB file of the letter x, a quick way to create a file that is bigger than the 100 KB limit.`,
        guide: 'strings',
      },
      {
        snippet: `out, err := r.try("commit", "-q", "-m", "too big")
if err == nil || !strings.Contains(out, "refusing big.bin") {`,
        why: `We expect the commit to fail, so the test passes only when err is NOT nil, and the output mentions the file. Checking both the failure and the message makes sure it failed for the right reason.`,
        guide: 'errors',
      },
      {
        snippet: `if n := r.git("rev-list", "--count", "HEAD"); n != "1" {`,
        why: `A short if statement can run a command first and test the result in the same line. The variable n exists only inside the if. After the refused commit the repository must still have exactly one commit.`,
        guide: 'variables',
      },
    ],
  },
  {
    key: 'p0zflq',
    starts: 'func Load(lookup func(string) (string, bool)) (Config, error) {',
    points: [
      {
        snippet: `func Load(lookup func(string) (string, bool)) (Config, error) {`,
        why: `Load does not call os.Getenv itself. It receives a function that looks values up. In production we pass the real environment, and in tests we pass a plain map. That makes configuration very easy to test.`,
        guide: 'config',
      },
      {
        snippet: `get := func(key, fallback string) string {
	if v, ok := lookup(key); ok && v != "" {
		return v
	}
	return fallback
}`,
        why: `A small helper written inside the function. It returns the environment value, or a default when the value is missing or empty. The two-value form (v, ok) tells a missing key apart from an empty one.`,
        guide: 'closures',
      },
      {
        snippet: `if cfg.Env != "dev" && cfg.Env != "prod" {
	return Config{}, fmt.Errorf("MARKET_ENV must be dev or prod, got %q", cfg.Env)
}`,
        why: `Check the value right at start-up and fail with a clear message. A typo like "porduction" stops the program immediately, instead of silently running with the wrong settings. %q puts quotes around the value, so a stray space is visible.`,
        guide: 'config',
      },
      {
        snippet: `timeout, err := time.ParseDuration(get("MARKET_SHUTDOWN_TIMEOUT", "10s"))`,
        why: `Environment variables are text. ParseDuration turns "10s" into a real Duration, and returns an error for nonsense like "ten". Always convert and check, never assume.`,
        guide: 'time',
      },
      {
        snippet: `return Config{}, fmt.Errorf(...)`,
        why: `On failure we return an empty Config{} (the zero value) next to the error. Callers must check the error and never use the empty value.`,
        guide: 'variables',
      },
    ],
  },
  {
    key: '6w1es1',
    starts: 'package config',
    points: [
      {
        snippet: `cases := []struct {
	name string
	env  map[string]string
	ok   bool
}{`,
        why: `Another table-driven test. Each row gives a name, a fake environment as a map, and whether loading should succeed. Three rows cover the rule that production needs a database URL while development does not.`,
        guide: 'testing',
      },
      {
        snippet: `{"prod without url", map[string]string{"MARKET_ENV": "prod"}, false},`,
        why: `This row is the important one: production with no database address must fail. A missing setting in production should stop the program at start-up, not show up later as a confusing error.`,
        guide: 'config',
      },
      {
        snippet: `_, err := Load(lookupFrom(c.env))`,
        why: `lookupFrom turns the test map into a lookup function, the same shape as the real environment. The blank underscore ignores the config, because this test only cares about the error.`,
        guide: 'functions',
      },
      {
        snippet: `if (err == nil) != c.ok {`,
        why: `Compares "did it succeed" with "should it succeed". When they differ the test fails. It is a compact way to test both the good and the bad cases with one line.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'bui2r0',
    starts: 'package httpapi',
    points: [
      {
        snippet: `started := make(chan struct{})`,
        why: `A channel used only as a signal. struct{} takes no memory, because we send no data, only the fact that something happened. The handler closes it when a request has started, so the test knows when to begin shutting down.`,
        guide: 'channels',
      },
      {
        snippet: `done := make(chan int, 1)
go func() {
	res, err := http.Get(srv.URL)`,
        why: `go starts a goroutine, so the request runs at the same time as the rest of the test. The result comes back through the done channel. The buffer of 1 lets the goroutine finish even if nobody is receiving yet, so it never gets stuck.`,
        guide: 'goroutines',
      },
      {
        snippet: `<-started`,
        why: `The test waits here until the handler says the request is in progress. Without this wait the shutdown might run before the request even started, and the test would prove nothing.`,
        guide: 'channels',
      },
      {
        snippet: `ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
defer cancel()`,
        why: `Shutdown needs a deadline. If requests have not finished after 2 seconds, it gives up instead of waiting for ever. defer cancel makes sure the timer is cleaned up.`,
        guide: 'context',
      },
      {
        snippet: `srv.Config.Shutdown(ctx)`,
        why: `Graceful shutdown stops accepting new connections, but lets requests that are already running finish. This is what keeps a deploy from cutting off customers in the middle of a payment.`,
        guide: 'http',
      },
      {
        snippet: `if code := <-done; code != http.StatusOK {`,
        why: `We receive the status code from the channel. The slow request must still have received a 200, which proves it was not cut off by the shutdown.`,
        guide: 'channels',
      },
    ],
  },
];

export const goExplanationList: GoExplanation[] = [...kickoff, ...identityExplanations, ...catalogExplanations, ...searchOrdersExplanations, ...paymentsExplanations, ...eventsExplanations, ...realtimeScaleExplanations, ...servicesObserveExplanations, ...shipExplanations];
