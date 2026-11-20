import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mtlsServiceMesh: LessonSource = {
  id: 'mk-mtls-service-mesh',
  title: 'Service identity with mTLS, and what a service mesh does for you: certificates, authorisation and rotation',
  level: 'Advanced',
  summary:
    'Make every internal call prove who is calling. Issue short-lived certificates from a CA, require and verify client certificates on the server, authorise callers by their signed identity, reject forged, expired and unknown certificates, and rotate certificates without a restart. Then see how a service mesh such as Istio or Linkerd does the same for every service through sidecar proxies, and what it costs.',
  objectives: [
    'Explain mutual TLS and why a network position or a header is not an identity',
    'Issue service certificates carrying a SPIFFE-style identity and verify them against a CA',
    'Separate authentication (who) from authorisation (may they), and answer 401 versus 403 correctly',
    'Describe what a service mesh adds (sidecars, a control plane, mTLS, retries, traffic splitting) and when it is worth its cost',
  ],
  sections: [
    {
      heading: 'Inside the network is not a safe place',
      paragraphs: [
        'After Phase 9 the marketplace is several services calling each other: the gateway calls the market service and the payments service, payments calls the provider, notifications reads events. Early on it is tempting to say "these calls are on a private network, so they are trusted". That assumption fails in a predictable way. One compromised instance, one misconfigured proxy or one engineer with a shell can send requests that look exactly like the gateway\'s. If the payments service accepts anything from inside, an attacker who gets a foothold anywhere can ask it to refund money. The security principle is **zero trust**: every call proves who is making it, every time, regardless of where it comes from.',
        'A header such as `X-Caller: gateway` proves nothing, since anyone can type it. A source IP address proves little, because addresses change and can be spoofed on some networks. What proves identity is cryptography: the caller holds a **private key** that only it has, and a **certificate** signed by an authority the receiver trusts, binding that key to a name. **Mutual TLS (mTLS)** is TLS where both sides present certificates. In ordinary HTTPS only the server proves itself and the client stays anonymous. With mTLS the handshake fails unless the client also shows a valid certificate, so by the time your handler runs, the caller is authenticated and its name is known.',
        'The pieces are the **CA** (certificate authority) that signs certificates, a **certificate** per service holding its identity, and **verification** on both sides against the CA\'s public certificate. The package `internal/mtls` builds all three so the mechanism is visible. In production the CA is your own internal authority or a service such as HashiCorp Vault, AWS Private CA, or the control plane of a mesh, not a key generated in memory.',
      ],
    },
    {
      heading: 'Issuing, requiring and checking identities',
      paragraphs: [
        '`NewCA` creates a CA key and a self-signed CA certificate. `Issue("payments", time.Hour)` creates a key pair and a certificate signed by the CA with a **URI subject alternative name** `spiffe://market/payments`. SPIFFE is a standard naming scheme for workload identities; the point is that the identity is a verifiable name inside the signed certificate, not a field the sender fills in. The certificate is valid for one hour. Short lifetimes are the design: a stolen certificate is useful for minutes or hours, not for years, and revocation lists (hard to operate) matter much less.',
        'The server is configured with `tls.RequireAndVerifyClientCert`, the CA\'s pool as the trusted clients, and a minimum of TLS 1.3. The client trusts only the same CA for the server\'s certificate, so **both** directions are verified. Our test matrix shows the result. A client with a certificate for `gateway` signed by our CA got `200 hello gateway`: the handler read the name from the verified certificate with `Caller(r)`. A client with **no certificate** could not finish the handshake at all. A client whose certificate claimed to be `gateway` but was signed by a **different CA** was refused: a name is trusted only because the right CA signed it. A client whose certificate had **expired** was refused. And a client that verified the server against another CA refused to talk to it, which is the "mutual" part: a rogue server cannot impersonate payments either.',
        'Authentication says who you are; **authorisation** says what you may do. `Allow` wraps a handler with a set of permitted service names. A request with no verified identity gets **401 Unauthorized**. A known service that is not on the list, in our test `notifications`, gets **403 Forbidden** with `service notifications may not call this`. Keeping the two apart matters for debugging and for security: 401 means fix your credentials, 403 means you are who you claim and the answer is still no. The allowed list is the **least privilege** map of the system: the gateway and the market service may call payments, notifications may not. In a mesh, such rules are written as policies.',
        'Certificates must be replaced before they expire, so replacement must be routine. `Rotating` holds the current certificate behind a lock and is read through `GetCertificate` and `GetClientCertificate`, which TLS calls for each new handshake. Our test swapped in a new server certificate while the server was running; the next connection presented the **new serial number** and calls kept working, with no restart. Existing connections keep their old session until they close, which is fine because the old certificate is still valid for its remaining lifetime. A background loop that requests a new certificate at two thirds of its lifetime is the whole renewal system.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/mtls/mtls.go',
          code: `// ServerConfig requires and verifies a client certificate from the CA: no certificate, no conversation.
func ServerConfig(ca *CA, cert *Rotating) *tls.Config {
	return &tls.Config{
		MinVersion:     tls.VersionTLS13,
		ClientAuth:     tls.RequireAndVerifyClientCert,
		ClientCAs:      ca.Pool,
		GetCertificate: func(*tls.ClientHelloInfo) (*tls.Certificate, error) { return cert.get(), nil },
	}
}

// Allow is authorization on top of authentication: knowing who called is not the same as letting them in.
func Allow(allowed map[string]bool, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		who, err := Caller(r) // read from the VERIFIED certificate, never from a header
		if err != nil {
			http.Error(w, "unauthenticated", http.StatusUnauthorized)
			return
		}
		if !allowed[who] {
			http.Error(w, "service "+who+" may not call this", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}`,
        },
      ],
      walkthrough: {
        title: 'The gateway calls payments',
        steps: [
          'At start-up each service asks the CA for a one-hour certificate with its identity (`spiffe://market/gateway`) and loads it into a `Rotating` holder. A goroutine renews it after forty minutes.',
          'The gateway opens a TLS 1.3 connection to payments. Payments sends its certificate; the gateway checks it was signed by the CA and is still valid, and so verifies that it is really talking to payments.',
          'Payments requires a client certificate. The gateway presents its own; payments verifies the CA signature and the expiry. If either check fails, the handshake ends and no HTTP request is ever read.',
          'The `Allow` middleware reads the verified identity `gateway` from the certificate and finds it on the allowed list, so the request reaches the handler. A call from `notifications` would get 403, and a call with no certificate would never get this far.',
          'Forty minutes later the gateway\'s certificate is replaced in the `Rotating` holder. New connections use it automatically, old connections finish naturally, and nothing restarts.',
        ],
      },
    },
    {
      heading: 'What a service mesh does for you',
      paragraphs: [
        'Writing this into every service is possible, and every language and team will do it slightly differently. A **service mesh** (Istio, Linkerd, Consul) moves it out of the application. A small **sidecar proxy** runs next to each instance (in Kubernetes, a second container in the same pod). All of the service\'s traffic goes through the sidecar, which performs **mTLS** with certificates issued automatically by the mesh\'s **control plane**, enforces authorisation policy, and adds the resilience features you wrote by hand in Phase 8: **retries with budgets, timeouts, circuit breaking and load balancing**, plus **traffic splitting** for canaries ("send 5% to the new version"), and **uniform metrics and traces** for every call. The application keeps speaking plain HTTP to localhost and knows nothing of it.',
        'The trade-offs are real, and honest teams list them. **Cost**: a proxy per instance adds memory, CPU and a little latency to every call (typically a millisecond or less per hop, but it adds up across a chain). **Complexity**: another system to install, upgrade and debug; when a call fails, the cause may be in the application, the sidecar, the policy or the control plane. **Skills**: the team must learn the mesh\'s configuration model. **Scope**: it secures service-to-service traffic, not the logic inside services, and it does not replace application-level authorisation (a service must still check that this user may see this order).',
        'When is it worth it? With a handful of services, written in one language, a shared library like `internal/mtls` and the resilience package from Phase 8 may be simpler. With dozens of services in several languages, strict compliance needs for encryption in transit, and a platform team to run it, a mesh pays for itself by making the rules uniform and auditable. Be clear about our own state: in this course the mTLS package is written, tested and ready, but **no mesh is installed**, and the gateway and payments service in the reference repository still talk over plain gRPC on the private network of the drills. Wiring `internal/mtls` into them, or installing a mesh in the Kubernetes cluster, is the next step in a real deployment. The lesson\'s tests show the mechanism; they do not claim a hardened network.',
        'Whichever you choose, keep three habits. **Least privilege**: list exactly which service may call which endpoint and deny the rest. **Short-lived credentials**: hours, not years, with automatic renewal. **Defence in depth**: mTLS proves which service called, but the user\'s identity still travels as a signed token, and each service still checks it, so a compromised internal service cannot act as every user.',
      ],
      callout: {
        tone: 'warn',
        title: 'Do not trust identity headers',
        body: 'Any header an internal caller can set (X-User, X-Caller) can be forged by a compromised caller. Derive service identity from the verified certificate, and carry user identity in a signed token that each service verifies itself.',
      },
    },
  ],
  takeaways: [
    'Being inside the network proves nothing; with zero trust every call proves its identity with cryptography, not with a header or an address.',
    'mTLS makes both sides present certificates; a client with no certificate, a forged name from another CA, or an expired certificate could not complete the handshake.',
    'Authenticate first (401 when there is no verified identity), then authorise (403 for a known service that is not allowed): the Allow middleware reads the name from the verified certificate.',
    'Short-lived certificates with a rotating holder were swapped on a running server, and the next connection presented the new serial with no restart.',
    'A service mesh does this and more (retries, traffic splitting, telemetry) through sidecars and a control plane, at the cost of resources and complexity; it is not installed in this course.',
  ],
  recall: [
    {
      prompt: 'What does mutual TLS add to ordinary HTTPS?',
      answer: 'The client also presents a certificate that the server verifies, so the server knows who is calling before any request is read.',
    },
    {
      prompt: 'What is the difference between a 401 and a 403 here?',
      answer: '401 means there is no verified identity; 403 means the identity is verified but that service is not allowed to call this endpoint.',
    },
    {
      prompt: 'Why use short-lived certificates?',
      answer: 'A stolen certificate is useful only until it expires, which reduces the need for hard-to-run revocation.',
    },
    {
      prompt: 'What are the main costs of a service mesh?',
      answer: 'A sidecar proxy per instance adds resource use and latency, and the mesh is another complex system to run, upgrade and debug.',
    },
  ],
  exercises: [
    {
      title: 'Authorise by endpoint, not just by service',
      prompt:
        'Right now `Allow` gives a service access to everything behind it. Write `AllowRoutes(rules map[string][]string, next http.Handler)` where rules map a service name to the list of `METHOD path` pairs it may call, for example `"gateway": {"POST /refunds", "GET /payments"}`. A known service calling something not listed gets 403; no identity gets 401. Test it with three services over a real mTLS connection.',
      hints: [
        'Build the key as `r.Method + " " + r.URL.Path` and look it up in a set built from the rules.',
        'Reuse `Caller(r)` for the identity and keep the 401 for a missing identity.',
        'Use the existing test rig that issues certificates for several service names.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/mtls/mtls.go',
          code: `func AllowRoutes(rules map[string][]string, next http.Handler) http.Handler {
	allowed := map[string]map[string]bool{}
	for svc, routes := range rules {
		allowed[svc] = map[string]bool{}
		for _, rt := range routes {
			allowed[svc][rt] = true
		}
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		who, err := Caller(r)
		if err != nil {
			http.Error(w, "unauthenticated", http.StatusUnauthorized)
			return
		}
		if !allowed[who][r.Method+" "+r.URL.Path] {
			http.Error(w, who+" may not "+r.Method+" "+r.URL.Path, http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}`,
        },
      ],
      explanation:
        'Least privilege at the endpoint level means a compromised gateway can read payments but cannot issue refunds unless refunds are explicitly granted to it.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'An mTLS package for your marketplace that creates a CA, issues short-lived certificates with a service identity, requires and verifies client certificates on a TLS 1.3 server, authorises callers by name with 401 and 403 answers, and rotates the server certificate without a restart, with tests for a valid caller, a forbidden caller, no certificate, a forged CA, an expired certificate and a rogue server.',
    minutes: 110,
    steps: [
      'Write `NewCA` and `Issue` (ECDSA keys, a URI identity, an expiry) and the `Rotating` holder with `ServerConfig` and `ClientConfig`.',
      'Write `Caller` and `Allow`; test a known and allowed service (200), a known but forbidden service (403) and a plain request (401).',
      'Write the refusal tests: no client certificate, a certificate from another CA claiming to be the gateway, an expired certificate, and a client verifying a server from another CA.',
      'Write the rotation test comparing certificate serial numbers before and after `Set`; then write down which of your services would use the package and which rules each allows.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A client presents a certificate claiming to be the gateway, but signed by an unknown CA. What happens?',
      [
        'The handshake is refused, because the name is only trusted when the right CA signed it',
        'The request succeeds, because the certificate contains the name of the gateway service',
        'The request is let in with a 403, because the CA is unknown but the name is on the list',
        'The server accepts the certificate the first time and remembers it for later requests',
      ],
      0,
      'Identity comes from the CA signature, not from the name inside the certificate.',
    ),
    q(
      undefined,
      'A verified service named notifications calls an endpoint it is not allowed to use. Which status fits?',
      [
        '403 Forbidden, because the caller is known and the answer is still no',
        '401 Unauthorized, because the caller has not proven who it really is',
        '404 Not Found, because a service should not learn that the path exists',
        '500 Internal Server Error, because the allow list does not include it',
      ],
      0,
      '401 is for a missing or invalid identity; 403 is for a valid identity that lacks permission.',
    ),
    q(
      undefined,
      'Why issue certificates that live for one hour instead of one year?',
      [
        'A stolen certificate becomes useless quickly, so revocation matters much less',
        'Short certificates are encrypted with stronger keys than long certificates are',
        'TLS 1.3 refuses any certificate that is valid for longer than a single day',
        'Browsers display a warning for certificates that have a lifetime above an hour',
      ],
      0,
      'Short lifetimes shrink the window in which a leaked key can be abused, at the cost of needing automatic renewal.',
    ),
    q(
      'Spot the bug',
      'What is the security flaw in this authorisation check?',
      [
        'It trusts a header that any caller can set instead of the verified certificate',
        'It reads the caller name before it calls the handler that serves the request',
        'It returns a 403 status code when the caller is not on the allowed services list',
        'It uses a map to look up the caller, which is not safe for concurrent requests',
      ],
      0,
      'A compromised or malicious caller can send any X-Caller value. Identity must come from the verified client certificate.',
      `func Allow(allowed map[string]bool, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		who := r.Header.Get("X-Caller")
		if !allowed[who] {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}`,
    ),
    q(
      undefined,
      'What does the sidecar proxy in a service mesh do for the application?',
      [
        'Handles mTLS, policy, retries and telemetry while the app speaks plain HTTP locally',
        'Replaces the database so that every service can share the same data without a network',
        'Compiles the application into a smaller binary that starts faster in the cluster',
        'Stores the certificates of the users who log in to the marketplace web application',
      ],
      0,
      'The sidecar intercepts the service\'s traffic and applies the mesh\'s rules, so the code does not have to.',
    ),
    q(
      undefined,
      'When is a service mesh probably not worth installing?',
      [
        'With a few services in one language that already share a small, tested library',
        'With dozens of services written in several languages and a platform team to run it',
        'When compliance rules say that all traffic between services has to be encrypted',
        'When you want the same retry and timeout rules applied to every service uniformly',
      ],
      0,
      'A mesh adds resources and operational complexity, which a small system does not need to pay.',
    ),
  ],
};
