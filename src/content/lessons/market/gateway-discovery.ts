import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const gatewayDiscovery: LessonSource = {
  id: 'mk-gateway-discovery',
  title: 'The API gateway and service discovery: one front door, healthy instances, trusted identity headers',
  level: 'Advanced',
  summary:
    'Put one gateway in front of the services: route by path, authenticate once at the edge and pass identity as headers the client cannot forge, rate limit, spread load round-robin over instances that are skipped when they fail, retry only what is safe, and find instances through discovery without trusting a lookup failure.',
  objectives: [
    'Explain what an API gateway does and what it should not do',
    'Authenticate at the edge, strip client-supplied identity headers and set trustworthy ones from a verified token',
    'Implement round-robin balancing with passive and active health checks and safe failover (idempotent requests only)',
    'Refresh instances from a resolver without emptying the pool when the lookup fails, and map upstream failures to 502, 503 and 504',
  ],
  sections: [
    {
      heading: 'Why a front door',
      paragraphs: [
        'With the payments service split out, a client now faces several backends: the main API, payments (for provider webhooks), later more. If each client talks to each service directly, every service must re-implement authentication, rate limiting, request ids and TLS, every client must know every address, and one change to the topology breaks them all. An **API gateway** is a single entry point that does the **cross-cutting** work once and routes each request to the right place: the clients see one stable address, and the services stay simple.',
        'What belongs in a gateway: **routing** (path prefix to service), **authentication** at the edge, **rate limiting** by client, **request id** creation, **TLS termination**, **timeouts**, **load balancing** across instances, and coarse protection against abuse. What does **not** belong: business logic and data aggregation that grows into a second monolith. A gateway that knows what an order is has become a service with a bad name. Keep it thin, configuration-driven and boring, and every team will be able to reason about it.',
        'The cost is that the gateway becomes a **critical path**: if it is down or slow, everything is. So it must be stateless (run several), fast, and well monitored, and it needs its own resilience: per-route timeouts, health-aware balancing, and a sensible answer when no healthy instance exists. In production you would likely use an established gateway (Envoy, NGINX, Kong, a cloud load balancer); building a small one here shows exactly what those do for you and what you must configure correctly.',
      ],
    },
    {
      heading: 'Authenticate at the edge, and never trust identity headers from outside',
      paragraphs: [
        'Verifying the JWT in every service means every service needs the key and the code, and each is a place to get it wrong. With a gateway, **verify once** at the edge and tell the services **who the caller is** with headers: `X-User-ID` and `X-User-Role`. The services then trust those headers and do their authorisation (role checks, the ownership predicate in the SQL) from them.',
        'That trust is dangerous in exactly one way, and it is the most common gateway security bug: **a client can send those headers too**. If the gateway forwards a request carrying `X-User-Role: admin` unchanged, any user is an admin. So the gateway does two things on **every** request, in this order: it **deletes** any incoming `X-User-ID` and `X-User-Role`, and then, only after successfully verifying a token, **sets** them from the verified claims. The tests prove both halves: a caller who sends a valid buyer token plus forged admin headers reaches the service as `user-7` with role `buyer`; and on a **public route** (no authentication at all) a forged identity header is still removed, so the service sees none.',
        'This design also fixes the **network** assumption: services must accept these headers **only from the gateway**. If a service is reachable directly (a pod IP, an open security group), an attacker can bypass the gateway and set the headers themselves. Restrict ingress so the only path to a service is through the gateway (network policy, private subnets), or have the gateway sign the headers (or pass the original token for services that want to verify it again). **Defence in depth**: sensitive services such as payments may verify the token themselves as well.',
        'Order matters inside the gateway. The test sequence is: remove spoofable headers, rate limit by client address (**before** spending anything on authentication, so floods cost little), authenticate (route-dependent: login, the catalog and the provider\'s signed webhooks are public), assign the request id, then forward. A request that fails authentication **never reaches** the service, and one that is rate limited never reaches it either; the tests assert the backend hit counters stay at zero.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/gateway/gateway.go',
          code: `func (g *Gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	rt := g.route(r.URL.Path)
	if rt == nil {
		fail(w, http.StatusNotFound, "no such route")
		return
	}
	// 1. Never believe identity headers from outside.
	r.Header.Del(headerUser)
	r.Header.Del(headerRole)

	// 2. Rate limit by client address, before spending anything on authentication.
	// ...

	// 3. Authenticate once, here, for every service behind the gateway.
	if !rt.Public {
		token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		claims, err := g.Signer.Verify(token)
		if !ok || err != nil {
			fail(w, http.StatusUnauthorized, "invalid or missing token")
			return
		}
		r.Header.Set(headerUser, claims.Sub)
		r.Header.Set(headerRole, claims.Role)
	}
	// 4. One request id from the edge to every service, then forward.
}`,
        },
      ],
    },
    {
      heading: 'Balancing, health and safe failover',
      paragraphs: [
        'Each service runs as several **instances**, and a `Pool` picks one per request. **Round robin** (the next healthy instance in turn) is simple and fair when requests cost about the same: our test sends 30 requests to three instances and each gets exactly 10. (Least-connections or power-of-two-choices do better when request costs vary a lot.) The pool must also **steer away from broken instances**, and there are two complementary ways. **Passive** health checking learns from real traffic: after `MaxFailures` consecutive failures an instance is taken out for a `Cooldown`. **Active** checking probes each instance\'s `/healthz` on a timer, so a recovered instance returns without waiting out the cooldown and without risking a real request on it.',
        'Failover has one rule you must not break: **retry only requests that are safe to repeat, and only when the instance never saw the request.** When connecting to an instance is **refused**, nothing was processed, and a `GET` can go to the next instance. The test closes one of two instances: ten GETs all succeed against the healthy one, and the dead one drops out of rotation. But a `POST /checkout` that hits the dead instance gets a **502** and the gateway does **not** replay it elsewhere; the healthy instance\'s hit counter stays at zero. Replaying a POST behind the client\'s back can double an order if the first instance did process it before dying. The client, which has an idempotency key, is the one entitled to retry.',
        'Map upstream failures to the right status codes so clients and monitors can tell them apart. **502 Bad Gateway**: the upstream failed or sent garbage. **503 Service Unavailable**: no healthy instance exists, with the test showing an empty pool answers 503 immediately. **504 Gateway Timeout**: the upstream was too slow; a 2-second backend with a 150 ms route timeout returns 504 in about 150 ms instead of hanging. Each route has its own timeout, shorter for the catalog and longer for checkout, and the gateway\'s deadline is the outer bound for everything below it.',
      ],
      walkthrough: {
        title: 'One instance dies in the middle of traffic',
        steps: [
          'A route for `/products` has two instances, A and B, both in rotation. Requests alternate between them.',
          'Instance A crashes. The next GET picks A, the connection is refused, and the proxy reports an error before any byte of the request was processed.',
          'The pool records a failure for A, and because the request is a GET the gateway **tries B** within the same client request. The client receives a normal 200 and never knows.',
          'After `MaxFailures` (two) consecutive failures A is taken out of rotation for the cooldown, so later requests go straight to B without paying for a failed connection each time.',
          'A is restarted. The next active probe of `/healthz` gets a 200 and puts A back into rotation immediately, without waiting for the cooldown to expire.',
        ],
      },
    },
    {
      heading: 'Service discovery: finding the instances',
      paragraphs: [
        'Instances come and go: deploys, autoscaling, crashes. Hard-coding addresses breaks the first time one moves. **Service discovery** is how a caller learns the current set. The common forms are **DNS** (the service name resolves to one record per instance; Kubernetes headless services and many registries work this way), a **registry** (Consul, etcd, Eureka: instances register and the registry answers queries), or the platform itself (Kubernetes Endpoints, a cloud load balancer\'s target groups). The gateway\'s `Resolver` interface abstracts these; `DNSResolver` uses `net.DefaultResolver.LookupHost`, and a `Refresh` method re-resolves the name and updates the pool every few seconds.',
        'Two details separate a robust implementation from a fragile one. First, **keep health state across refreshes**: when the registry reports the old instances plus a new one, the existing instances keep their failure history, so a refresh does not instantly put a known-bad instance back in rotation (the test: with one failing instance, adding a third instance still leaves exactly two healthy). Second, **a failed lookup must not empty the pool**. If DNS times out for three seconds and the code replaces its list with the empty result, every request becomes a 503 because of a transient problem in a dependency. The rule is: on error or an empty answer, **keep the last known good list** and report the error. The test confirms a simulated DNS failure leaves the pool intact.',
        'Mind the **caches**: DNS answers have a TTL, JVM-style process-level caches and operating-system resolvers can hold stale records, and a load balancer in front may add another layer. Refresh on a short interval, use the platform\'s own mechanism where it exists, and remember the combination of discovery plus health checks is what makes a rolling deploy invisible: new instances appear, pass their health check and join, old ones fail the check during shutdown (`NOT_SERVING`) and leave, and no request is sent to something that is not ready.',
      ],
      callout: {
        tone: 'tip',
        title: 'Readiness is not liveness',
        body: 'Liveness asks "is the process alive?" (restart it if not). Readiness asks "can it take traffic right now?" (a service still warming up, or with its database down, is alive but not ready). Point the gateway\'s probe at readiness so it never sends requests to an instance that cannot serve them, and never let a failing dependency restart a healthy process.',
      },
    },
  ],
  takeaways: [
    'A gateway does the cross-cutting work (routing, edge authentication, rate limits, request ids, timeouts, balancing) once; keep business logic out of it.',
    'Delete X-User-ID and X-User-Role from every incoming request and set them only from a verified token, on public routes too; restrict network access so services accept them only from the gateway.',
    'Round robin over healthy instances, with passive checks from real failures and active probes that bring instances back; rate limit before authenticating.',
    'Fail over only idempotent requests and only when the instance never saw them; a POST gets 502 and the client retries with its idempotency key.',
    'Discovery must keep health state across refreshes and keep the last good list when a lookup fails; map failures to 502, 503 and 504.',
  ],
  recall: [
    {
      prompt: 'Why does the gateway delete X-User-ID and X-User-Role before doing anything else?',
      answer: 'A client can send those headers too. If they were forwarded, anyone could claim to be an admin; the gateway sets them only from a verified token.',
    },
    {
      prompt: 'Why is a GET retried on another instance but a POST is not?',
      answer: 'A GET is safe to repeat. A POST might already have been processed by the failed instance, so replaying it behind the client\'s back could duplicate the effect.',
    },
    {
      prompt: 'What is the difference between passive and active health checking?',
      answer: 'Passive learns from real request failures and removes instances after repeated errors. Active probes a health endpoint on a timer, so recovered instances return quickly without risking a real request.',
    },
    {
      prompt: 'What should discovery do when a DNS lookup fails?',
      answer: 'Keep the last known good instance list and report the error, so a transient lookup problem does not empty the pool and cause 503s.',
    },
  ],
  exercises: [
    {
      title: 'Sign the identity headers',
      prompt:
        'A service reachable by accident (an open port) would trust forged identity headers. Make the gateway add `X-Identity-Signature`, an HMAC-SHA256 over `userID + "\\n" + role + "\\n" + requestID + "\\n" + unixTimestamp` with a secret shared with the services, and an `X-Identity-Timestamp`. Write `Verify(secret, headers, now, tolerance)` for the services. Test: a request through the gateway verifies; changing the role fails; an old timestamp fails; and a request that skipped the gateway (no signature) fails.',
      hints: [
        'Reuse the constant-time comparison idea from the webhook lesson: `hmac.Equal` over the hex strings.',
        'Include the request id and a timestamp in the signed text so a captured set of headers cannot be replayed for a different request later.',
        'Set the signature after the user and role headers, from the same values, so they cannot disagree.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/gateway/identity.go',
          code: `// Sign returns the signature that proves these identity headers were set by the gateway.
func Sign(secret []byte, user, role, requestID string, at time.Time) string {
	m := hmac.New(sha256.New, secret)
	fmt.Fprintf(m, "%s\\n%s\\n%s\\n%d", user, role, requestID, at.Unix())
	return hex.EncodeToString(m.Sum(nil))
}

// Verify is what a service calls before trusting X-User-ID and X-User-Role.
func Verify(secret []byte, h http.Header, now time.Time, tolerance time.Duration) bool {
	ts, err := strconv.ParseInt(h.Get("X-Identity-Timestamp"), 10, 64)
	if err != nil {
		return false
	}
	at := time.Unix(ts, 0)
	if d := now.Sub(at); d > tolerance || d < -tolerance {
		return false
	}
	want := Sign(secret, h.Get("X-User-ID"), h.Get("X-User-Role"), h.Get("X-Request-ID"), at)
	return hmac.Equal([]byte(want), []byte(h.Get("X-Identity-Signature")))
}`,
        },
      ],
      explanation:
        'The signature turns "headers set by whoever reached me" into "headers set by someone who knows the secret", so a service that is reachable directly still refuses forged identity.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A gateway in your marketplace with path routing, edge authentication that overwrites identity headers, rate limiting, request ids, per-route timeouts, health-aware round robin with failover for GET only, active probes and a discovery resolver that keeps the last good list, each proven by a test with fake backends.',
    minutes: 130,
    steps: [
      'Write `Pool` with `Pick`, `Report` (passive) and `Probe` (active), and test round robin across three instances (10 requests each) and a probe reviving an instance.',
      'Write `Gateway.ServeHTTP`: strip identity headers, rate limit, authenticate on non-public routes, set identity and request-id headers, and forward with the reverse proxy; test forged headers on protected and public routes.',
      'Add failover: connection refused on a GET tries another instance; a POST gets 502 and the healthy instance is never hit; a slow service gives 504 near the route timeout; an empty pool gives 503.',
      'Add `Resolver` and `Refresh`; test that a scale-up keeps existing health state and that a failed lookup leaves the pool intact; then add the signed identity headers from the exercise.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A client sends a valid buyer token plus the header X-User-Role: admin. What should the service behind the gateway see?',
      [
        'The role buyer, taken from the verified token',
        'The role admin, because the client asked for it',
        'No role header at all, so the service must decide',
        'Both roles, and the service chooses the higher one',
      ],
      0,
      'The gateway deletes incoming identity headers and sets them from the verified claims, so a client cannot choose its own role.',
    ),
    q(
      undefined,
      'A public route receives X-User-ID: admin-1 from an anonymous caller. What should happen to the header?',
      [
        'It is removed before the request is forwarded to the service',
        'It is forwarded because public routes do no checking at all',
        'It is replaced by the gateway\'s own service account identity',
        'It is logged and the request is blocked with a 403 response',
      ],
      0,
      'The header is stripped on every request, public or not, so a service never sees an identity nobody verified.',
    ),
    q(
      undefined,
      'An instance refuses connections. Which request may the gateway safely retry on another instance?',
      [
        'GET /products/7, which is safe to repeat',
        'POST /checkout, which creates a new order',
        'POST /orders/7/pay, which charges a card',
        'Any request, because the instance never answered',
      ],
      0,
      'Only idempotent requests are replayed by the gateway. Non-idempotent ones are returned as 502 for the client to retry with its idempotency key.',
    ),
    q(
      'Spot the bug',
      'What is the failure mode of this Refresh when DNS times out?',
      [
        'The pool is emptied, so every request gets a 503 error',
        'The pool keeps the last known good list of the instances',
        'The pool adds the loopback address as a safe fallback',
        'The pool retries the lookup in a loop until it succeeds',
      ],
      0,
      'Replacing the list with an empty result turns a transient lookup failure into a total outage. Keep the old list on error or when the answer is empty.',
      `func (p *Pool) Refresh(ctx context.Context, r Resolver, name string) {
	addrs, _ := r.Resolve(ctx, name) // the error is ignored
	p.Set(addrs)                     // an empty list replaces the working one
}`,
    ),
    q(
      undefined,
      'The service takes two seconds and the route timeout is 150 ms. What does the client receive and when?',
      [
        '504 after about 150 ms, instead of waiting two seconds',
        '200 after two seconds, because the service did answer it',
        '502 after two seconds, because the answer arrived too late',
        '503 at once, because the service is considered unhealthy',
      ],
      0,
      'The gateway\'s per-route deadline cuts the call off and answers 504 Gateway Timeout.',
    ),
    q(
      undefined,
      'Why does the gateway rate limit before it authenticates?',
      [
        'So that floods are rejected cheaply, before any verification work',
        'Because tokens cannot be read until the limit has been checked',
        'Because rate limits must apply only to the unauthenticated users',
        'So the identity headers are set before the limit is applied',
      ],
      0,
      'Rejecting excess traffic first keeps an attack from spending your CPU on signature checks.',
    ),
  ],
};
