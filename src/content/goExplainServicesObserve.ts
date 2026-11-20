import type { GoExplanation } from './goExplain';

/** Phases 9 and 10: Splitting into services, Observability. Plain English, for readers who know basic coding but little Go. */
export const servicesObserveExplanations: GoExplanation[] = [
  {
    key: 'cz3oxm',
    starts: 'func (g *Gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {',
    points: [
      {
        snippet: `func (g *Gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {`,
        why: `A type with a ServeHTTP method with this exact shape is an http.Handler, so the gateway can be used anywhere Go expects a web handler. No "implements" is written: having the method is enough.`,
        guide: 'interfaces',
      },
      {
        snippet: `rt := g.route(r.URL.Path)
	if rt == nil {`,
        why: `route returns a pointer, and nil means "no route matches". Checking for nil before using the pointer avoids a crash, and gives the client a clean 404 instead.`,
        guide: 'nil',
      },
      {
        snippet: `r.Header.Del(headerUser)
	r.Header.Del(headerRole)`,
        why: `Behind the gateway, services trust headers like the user id. An attacker outside could send those headers themselves. The first thing the gateway does is delete them, so only the gateway can set them.`,
        guide: 'http',
      },
      {
        snippet: `token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")`,
        why: `CutPrefix removes the "Bearer " part and also says whether it was there. The gateway checks the login token once, so none of the services behind it has to.`,
        guide: 'strings',
      },
      {
        snippet: `if !ok || err != nil {
			fail(w, http.StatusUnauthorized, "invalid or missing token")
			return
		}`,
        why: `Either problem gives the same 401 answer and the same message, so an attacker cannot tell a missing token from a wrong one. After writing the error we must return, or the request would continue to the service.`,
        guide: 'http',
      },
      {
        snippet: `r.Header.Set(headerUser, claims.Sub)`,
        why: `Now the gateway writes the verified identity into a header for the services to read. Since it deleted any incoming copy earlier, a service can trust this value, provided it came through the gateway.`,
        guide: 'http',
      },
    ],
  },
  {
    key: '8ihdm4',
    starts: '// Sign returns the signature that proves these identity headers were set by the gateway.',
    points: [
      {
        snippet: `m := hmac.New(sha256.New, secret)
	fmt.Fprintf(m, "%s\\n%s\\n%s\\n%d", user, role, requestID, at.Unix())`,
        why: `Anything you can write to can be a destination for Fprintf, and a hash is one. We write the user, the role, the request id and the time into the HMAC. Change any of them and the signature no longer matches, so the headers cannot be edited on the way.`,
        guide: 'strings',
      },
      {
        snippet: `return hex.EncodeToString(m.Sum(nil))`,
        why: `Sum finishes the hash and gives raw bytes. Hex turns them into readable text, which fits safely in an HTTP header.`,
        guide: 'strings',
      },
      {
        snippet: `ts, err := strconv.ParseInt(h.Get("X-Identity-Timestamp"), 10, 64)
	if err != nil {
		return false
	}`,
        why: `Header values are text. ParseInt turns the text into a number (base 10, 64 bits) and gives an error if it is not a number. A bad value means "not trusted", so the function simply returns false.`,
        guide: 'errors',
      },
      {
        snippet: `if d := now.Sub(at); d > tolerance || d < -tolerance {`,
        why: `A short statement works out how old the signature is, then the same line tests it. The limit applies in both directions, so an old captured request and one dated far in the future are both refused. now is passed in, so tests can fix the clock.`,
        guide: 'time',
      },
      {
        snippet: `return hmac.Equal([]byte(want), []byte(h.Get("X-Identity-Signature")))`,
        why: `We calculate what the signature should be and compare in constant time. A normal == would stop at the first different character, and the tiny timing difference can leak the right answer.`,
        guide: 'strings',
      },
    ],
  },
  {
    key: 'yach3p',
    starts: '// ServerConfig requires and verifies a client certificate from the CA: no certificate, no conversation.',
    points: [
      {
        snippet: `return &tls.Config{`,
        why: `We build a configuration struct and return a pointer to it. Fields are set by name, so adding settings later does not break the call.`,
        guide: 'structs',
      },
      {
        snippet: `ClientAuth:     tls.RequireAndVerifyClientCert,`,
        why: `This is mutual TLS. The server demands a certificate from the caller and checks it against the trusted authority. A caller with no certificate, or a forged one, cannot even finish the handshake, so our code never sees its request.`,
      },
      {
        snippet: `GetCertificate: func(*tls.ClientHelloInfo) (*tls.Certificate, error) { return cert.get(), nil },`,
        why: `Instead of a fixed certificate we give a function that returns the current one for each new connection. That lets us swap in a fresh certificate without restarting. The parameter has no name because we do not use it.`,
        guide: 'closures',
      },
      {
        snippet: `who, err := Caller(r) // read from the VERIFIED certificate, never from a header`,
        why: `The caller's name comes from the certificate that TLS already verified, which cannot be faked. A header such as X-Caller could be typed by anyone, so it is never used for identity.`,
        guide: 'http',
      },
      {
        snippet: `http.Error(w, "unauthenticated", http.StatusUnauthorized)`,
        why: `401 means we do not know who you are. Compare with the next check: 403 means we do know, and the answer is still no. Keeping the two apart makes problems much easier to diagnose.`,
        guide: 'http',
      },
      {
        snippet: `http.Error(w, "service "+who+" may not call this", http.StatusForbidden)`,
        why: `Plus joins strings. The caller is known (authentication passed) but is not on the allowed list (authorisation failed). Least privilege means each service may call only what it needs.`,
        guide: 'strings',
      },
    ],
  },
  {
    key: 'mtqmk9',
    starts: 'func AllowRoutes(rules map[string][]string, next http.Handler) http.Handler {',
    points: [
      {
        snippet: `allowed := map[string]map[string]bool{}`,
        why: `A map of maps: for each service, a set of the "METHOD /path" strings it may call. The rules arrive as a simple list per service, and are turned into this form once, so each request only needs a quick lookup.`,
        guide: 'slices-maps',
      },
      {
        snippet: `for svc, routes := range rules {
		allowed[svc] = map[string]bool{}`,
        why: `Range over a map gives each key and value. The inner map must be created before we write to it, because writing into a nil map crashes the program.`,
        guide: 'nil',
      },
      {
        snippet: `allowed[svc][rt] = true`,
        why: `Marking each permitted route as true. Any route not listed is not in the map, so looking it up gives the zero value false. The default is "deny", which is the safe direction.`,
        guide: 'variables',
      },
      {
        snippet: `if !allowed[who][r.Method+" "+r.URL.Path] {`,
        why: `A lookup in two steps: the caller's map first, then the route. For an unknown caller the first lookup gives a nil map, and reading a nil map is safe and returns false. So an unknown service is denied without any special code.`,
        guide: 'nil',
      },
      {
        snippet: `return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {`,
        why: `HandlerFunc turns a plain function into a handler. The function is a closure that remembers allowed and next from the outer function, which is the usual shape of middleware.`,
        guide: 'closures',
      },
    ],
  },
  {
    key: 'nbmvz5',
    starts: '// checkValues compares fields whose exact value matters to the consumer, not just their type.',
    points: [
      {
        snippet: `func checkValues(name string, expect map[string]any, got map[string]any) []string {`,
        why: `map[string]any is a map from field name to a value of any type, which is how decoded JSON looks. The function returns a list of problems, so one run can report every difference instead of only the first.`,
        guide: 'interfaces',
      },
      {
        snippet: `keys := make([]string, 0, len(expect))
	for k := range expect {
		keys = append(keys, k)
	}
	sort.Strings(keys)`,
        why: `Go maps are read in a random order on purpose. If we reported problems in that order, the messages would change from run to run. Collecting the keys and sorting them makes the output the same every time.`,
        guide: 'slices-maps',
      },
      {
        snippet: `v, ok := got[k]
		if !ok {
			continue // the type check has already reported a missing field
		}`,
        why: `Reading a map with two variables tells us whether the field is there. continue skips to the next field. A missing field was already reported by another check, so repeating it would be noise.`,
        guide: 'slices-maps',
      },
      {
        snippet: `if !reflect.DeepEqual(v, expect[k]) {`,
        why: `DeepEqual compares two values of any type, looking inside lists and maps. A plain == cannot compare slices or maps, and would not even compile for them. Note that numbers from JSON arrive as float64.`,
        guide: 'json',
      },
      {
        snippet: `fmt.Sprintf("%s: field %q is %v (a %s), the consumer expects %v", name, k, v, typeName(v), expect[k])`,
        why: `A good failure message says which field, what it was, what its type was, and what the consumer expected. %q quotes the field name, and %v prints any value. Clear messages make a contract failure easy to fix.`,
        guide: 'strings',
      },
    ],
  },
  {
    key: '1xrsal9',
    starts: '// ContextHandler adds request_id, trace_id and span_id to every record logged with a context that has them.',
    points: [
      {
        snippet: `func (h ContextHandler) Handle(ctx context.Context, r slog.Record) error {`,
        why: `slog lets you wrap its handlers. This one adds extra information to every log line and then passes it on. Because the context travels with the call, any log line written inside a request automatically carries that request's ids.`,
        guide: 'context',
      },
      {
        snippet: `if id, ok := ctx.Value(ridKey{}).(string); ok && id != "" {`,
        why: `ctx.Value returns any, so .(string) checks that it really is a string. The two-value form gives ok instead of crashing when it is not. The key is a private empty type, so no other package can collide with it.`,
        guide: 'type-switch',
      },
      {
        snippet: `if sc := trace.SpanContextFromContext(ctx); sc.IsValid() {`,
        why: `If a trace is running, its trace id and span id are added to the log line. Later you can search your logs by trace id and see everything one request did across all services.`,
        guide: 'context',
      },
      {
        snippet: `return h.Handler.Handle(ctx, r)`,
        why: `After adding our fields we pass the record to the handler we wrapped, which does the real writing. h.Handler works because ContextHandler embeds the other handler.`,
        guide: 'embedding',
      },
      {
        snippet: `func redact(_ []string, a slog.Attr) slog.Attr {`,
        why: `A function that looks at each field before it is logged. The underscore means we ignore the first argument. It protects against a developer logging a password or token by accident.`,
        guide: 'functions',
      },
      {
        snippet: `if strings.Contains(k, s) {
			return slog.String(a.Key, "[redacted]")
		}`,
        why: `If the field name contains a sensitive word, we keep the name but replace the value. The name is lowercased first, so "Authorization" and "authorization" are both caught. Logs are copied to many places, so a secret in a log is a leaked secret.`,
        guide: 'strings',
      },
    ],
  },
  {
    key: '1bfwwxe',
    starts: '// RegisterLag exposes how long the oldest unpublished event has waited. A growing value means the relay is stuck,',
    points: [
      {
        snippet: `func (m *Metrics) RegisterLag(lag func() time.Duration) {`,
        why: `The function receives another function that tells it how long the oldest event has waited. The metrics code does not need to know where that number comes from, which keeps it simple and easy to test.`,
        guide: 'functions',
      },
      {
        snippet: `prometheus.NewGaugeFunc(prometheus.GaugeOpts{`,
        why: `A gauge is a number that can go up and down. A GaugeFunc runs our function whenever Prometheus asks, so the value is fresh at each scrape. We never have to remember to update it.`,
      },
      {
        snippet: `}, func() float64 { return lag().Seconds() }))`,
        why: `A small function written inline, a closure that remembers lag. It converts the Duration to a plain number of seconds, because that is what Prometheus stores.`,
        guide: 'closures',
      },
      {
        snippet: `m.Registry.MustRegister(`,
        why: `Must in a name means "panic if this fails". Registering the same metric twice is a programming mistake, so we want a loud crash at start-up, not a silent problem later.`,
        guide: 'panic',
      },
      {
        snippet: `ConstLabels: prometheus.Labels{"name": name},`,
        why: `A label adds a fixed tag to the metric, so one metric name can describe several breakers and you can tell them apart in a graph. Labels is a map from label name to value.`,
        guide: 'slices-maps',
      },
      {
        snippet: `if state() == "open" {
			return 1
		}
		return 0`,
        why: `A circuit breaker has a state like open or closed, but a graph needs a number. We use 1 for open and 0 for anything else, which makes a simple alert: fire when the value is 1 for a while.`,
        guide: 'functions',
      },
    ],
  },
  {
    key: '1sr4qej',
    starts: '// InjectKafka stores the current trace in the record so the consumer\'s span joins the producer\'s trace.',
    points: [
      {
        snippet: `func InjectKafka(ctx context.Context, rec *kgo.Record) { Propagator.Inject(ctx, KafkaCarrier{rec}) }`,
        why: `A trace normally lives inside one program. To follow a request across Kafka, we write the trace id into the message headers when we send it. KafkaCarrier wraps the record so the tracing library can write into its headers. One short function, one line of work.`,
        guide: 'functions',
      },
      {
        snippet: `return Propagator.Extract(ctx, KafkaCarrier{rec})`,
        why: `On the consumer side we read the trace id back out of the headers and put it in a new context. Any span started from that context becomes part of the same trace, even though it runs in another process, later.`,
        guide: 'context',
      },
      {
        snippet: `func (PgxTracer) TraceQueryStart(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryStartData) context.Context {`,
        why: `The receiver has a type but no name, because the method does not use it. pgx calls this before every query, because PgxTracer has the methods pgx expects. The underscore ignores the connection argument.`,
        guide: 'interfaces',
      },
      {
        snippet: `ctx, _ = Tracer().Start(ctx, "db.query", trace.WithSpanKind(trace.SpanKindClient),`,
        why: `Starting a span returns a new context and the span. We assign with = so the new context replaces the parameter, and ignore the span, because it is ended later from the context in TraceQueryEnd. Every database statement now appears as a child of the request that issued it.`,
        guide: 'variables',
      },
      {
        snippet: `attribute.String("db.statement", d.SQL)`,
        why: `We record the SQL text on the span. Because values go through $1 placeholders and are not part of the text, no user data or secrets are recorded this way. Putting values into the SQL text would also put them into your traces.`,
        guide: 'strings',
      },
    ],
  },
  {
    key: '1yt02ej',
    starts: '// traceparentOf returns the W3C traceparent for the span active in ctx, or "" if there is none.',
    points: [
      {
        snippet: `carrier := propagation.MapCarrier{}`,
        why: `A carrier is anything the tracing library can write headers into. A MapCarrier is just a map from name to value, so we can collect the headers and then use them however we want.`,
        guide: 'slices-maps',
      },
      {
        snippet: `obs.Propagator.Inject(ctx, carrier)`,
        why: `Inject writes the current trace into the carrier, following the standard W3C format. The same function works for HTTP headers, Kafka headers or a map, because they all look the same to it.`,
        guide: 'interfaces',
      },
      {
        snippet: `return carrier["traceparent"]`,
        why: `Reading a key that does not exist gives the empty string, so when there is no active trace the function returns "". The outbox saves this text with the event, so the trace can continue when the event is published later, after the original request has ended.`,
        guide: 'slices-maps',
      },
    ],
  },
  {
    key: 'fyqlw2',
    starts: '// BurnRate says how fast the budget is being spent relative to the pace that would use exactly all of it by the',
    points: [
      {
        snippet: `func BurnRate(errorRate, target float64) float64 { return errorRate / Budget(target) }`,
        why: `The budget is the share of failures you may have: for a 99.9 percent target it is 0.1 percent. The burn rate is the real error rate divided by that. 1 means exactly on budget, and 14.4 means the whole month's budget would be gone in about two days.`,
        guide: 'functions',
      },
      {
        snippet: `return BurnRate(longErrorRate, target) >= r.Factor && BurnRate(shortErrorRate, target) >= r.Factor`,
        why: `An alert needs both windows to be bad. The long window proves it is real and not a blip. The short window proves it is still happening now, so you are not woken up for a problem that already ended. && only checks the second part if the first is true.`,
        guide: 'functions',
      },
      {
        snippet: `var Rules = []Rule{`,
        why: `A slice of structs written directly in the code. Each rule is a row in a table, so adding or changing an alert means changing one line, and the rules are easy to read side by side.`,
        guide: 'structs',
      },
      {
        snippet: `{Name: "fast burn", Long: time.Hour, Short: 5 * time.Minute, Factor: 14.4, PageNotTicket: true},`,
        why: `Durations are written as numbers times a unit, like 5 * time.Minute, so nobody has to guess whether a bare number means seconds or minutes. Fast burn pages a person at once, because the budget is vanishing.`,
        guide: 'time',
      },
      {
        snippet: `{Name: "slow burn", Long: 3 * 24 * time.Hour, Short: 6 * time.Hour, Factor: 1, PageNotTicket: false},`,
        why: `A slow leak does not need a 3 a.m. call. PageNotTicket is false, so this one opens a ticket for working hours. Matching how urgent an alert is to how fast the harm happens avoids alert fatigue.`,
        guide: 'time',
      },
    ],
  },
  {
    key: 'y4n5ns',
    starts: '// LatencySLI is the share of requests that finished within threshold seconds, read from cumulative histogram',
    points: [
      {
        snippet: `func LatencySLI(buckets map[float64]uint64, total uint64, threshold float64) (SLI, error) {`,
        why: `A histogram counts how many requests were faster than each limit. The map is from a limit in seconds to a count of requests under it. uint64 is a number that can never be negative, which suits counts.`,
        guide: 'slices-maps',
      },
      {
        snippet: `good, ok := buckets[threshold]
	if !ok {`,
        why: `Looking up the threshold with two variables tells us whether a bucket exists exactly there. Without ok, a missing bucket would give 0 and look like "no request was fast enough", which is a silently wrong answer.`,
        guide: 'slices-maps',
      },
      {
        snippet: `return SLI{}, fmt.Errorf("slo: no histogram bucket at %v seconds; add one so the objective is measured exactly", threshold)`,
        why: `We refuse to guess between two buckets. An approximate number would make the objective only roughly true. The error tells the person what to do: add a bucket at that value.`,
        guide: 'errors',
      },
      {
        snippet: `return SLI{Good: float64(good), Total: float64(total)}, nil`,
        why: `We convert the counts to floats, because later we divide them to get a ratio. Doing that division with whole numbers would throw away the decimals.`,
        guide: 'variables',
      },
    ],
  },
];
