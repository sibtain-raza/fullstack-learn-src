import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const securityHardening: LessonSource = {
  id: 'mk-security-hardening',
  title: 'Hardening the API: security headers, exact-match CORS and an outbound client that cannot be turned on your own network',
  level: 'Advanced',
  summary:
    'Close the gaps a real attacker would try: response headers that make browsers refuse whole classes of attack, a CORS policy that matches origins exactly, and protection against server-side request forgery for any feature that fetches a URL a user supplied, checked both when the URL is registered and again at the moment of connecting. Plus a short threat model and the checklist the earlier phases already satisfy.',
  objectives: [
    'Set the response headers an API needs and explain what each one prevents',
    'Write a CORS middleware that matches origins exactly, never reflects Origin, never pairs a wildcard with credentials and always varies by Origin',
    'Explain server-side request forgery and block it with a dial-time address check, redirect limits and no proxy',
    'Build a short threat model and map each threat to the control and the test that covers it',
  ],
  sections: [
    {
      heading: 'Think like the attacker, briefly',
      paragraphs: [
        'Security work goes wrong in two ways: doing nothing because the list of threats is endless, or adding controls at random and feeling safe. A short **threat model** fixes both. List what an attacker would want (other users\' data, free goods, your servers, your money), where they can reach you (the public API, an uploaded file, a webhook, a dependency), and for each pair ask what stops them. The marketplace has already answered many of these in earlier phases: argon2id and constant-time checks protect passwords, ownership predicates stop one seller editing another\'s product, row-level security stops private data leaking between sellers, signed webhooks stop forged payment events, idempotency keys stop double charges, presigned upload verification stops a hostile file being served, and rate limits slow guessing.',
        'This lesson closes three remaining gaps, each a classic. **Browser-facing attacks**: a response that a browser interprets in a way you did not intend (a JSON file executed as a script, your API embedded in a hostile page). **Cross-origin access**: another website using a signed-in user\'s browser to call your API. **Server-side request forgery (SSRF)**: a feature that makes your server fetch a URL chosen by a user, which an attacker points at addresses only your server can reach. Each has a small, precise defence, and each defence has a test.',
        'Keep a perspective on cost. These controls are cheap when built in and expensive when retrofitted after a breach. They also do not replace the basics that cause most real incidents: patched dependencies (the govulncheck lesson), secrets kept out of code and logs, least-privilege cloud roles, and monitoring that notices abuse. Defence in depth means a failure of one layer is caught by the next.',
      ],
    },
    {
      heading: 'Security headers, one line of reasoning each',
      paragraphs: [
        'The `SecurityHeaders` middleware adds headers to every response, and each one removes a class of attack. **`X-Content-Type-Options: nosniff`** stops browsers guessing a content type: without it a response labelled JSON but containing script-like text could be sniffed and executed. **`Content-Security-Policy: default-src \'none\'; frame-ancestors \'none\'`** tells the browser this response may load nothing and may never be shown inside a frame, which is the right policy for an API (a front end page needs a looser one of its own). **`Referrer-Policy: no-referrer`** keeps your URLs, which may contain ids, out of other sites\' logs. **`Strict-Transport-Security`** tells browsers to use HTTPS only for the next two years, so a downgrade attack on a café network fails (it is honoured only when received over HTTPS, so it is harmless in local tests). **`Cross-Origin-Resource-Policy: same-site`** stops other sites embedding your responses.',
        'One more rule is about caching. A response containing one user\'s data must never be stored by a shared proxy or shown to the next person on the same browser history. The middleware sets `Cache-Control: no-store` whenever the request carries an `Authorization` header. We confirmed all of this on a real response from the container: `Content-Security-Policy`, `Referrer-Policy`, `Strict-Transport-Security` and `X-Content-Type-Options` were present on a plain `GET /products/{id}`.',
        'Headers are a safety net, not the fix for the underlying bug. If your API can be tricked into echoing script into a page, fix the encoding; the header just limits the damage. And remember what headers cannot do: they are instructions to **browsers**. An attacker using curl ignores every one of them, which is why none of them is an access control. Authentication and authorisation are.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/httpapi/security.go',
          code: `func SecurityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
		h.Set("Cross-Origin-Resource-Policy", "same-site")
		if r.Header.Get("Authorization") != "" {
			h.Set("Cache-Control", "no-store") // never let a shared cache keep one user's data
		}
		next.ServeHTTP(w, r)
	})
}`,
        },
      ],
    },
    {
      heading: 'CORS: a browser rule, configured exactly',
      paragraphs: [
        'Browsers stop a page on `evil.example.com` from reading responses from `api.example.com` unless the API opts in with **CORS** headers. Opting in is where mistakes happen. The wrong implementation reflects whatever `Origin` the request carries into `Access-Control-Allow-Origin` and allows credentials: that lets **every website on the internet** call your API as the signed-in user. The right implementation matches the origin **exactly** against a list and sends nothing for anything else. Our `CORS` middleware does that, and the tests cover the traps: a trailing slash in the configured list does not break a match, but `https://shop.example.com.evil.io` (a longer hostname that merely starts the same), `http://shop.example.com` (wrong scheme), `https://shop.example.com:8443` (wrong port) and `null` (sent by sandboxed documents and some redirects) are all refused with no CORS headers at all.',
        'Three more rules. **Never combine `*` with credentials**: browsers refuse it, and a server that works around it by echoing the origin has recreated the hole. Always send **`Vary: Origin`**, so a cache cannot hand a response meant for one origin to another; the test checks it for listed, unlisted and absent origins. And handle the **preflight**: before a cross-origin POST with a custom header such as `Authorization` or `Idempotency-Key`, the browser sends an OPTIONS request asking permission. For a listed origin the middleware answers 204 with the allowed methods and headers and a `Max-Age`; for an unlisted one it answers with none of them, so a hostile site does not even learn which methods exist.',
        'The most important thing to understand about CORS is its limit. It protects **users\' browsers**, nothing else. A script on a hostile server, curl and a mobile app ignore it completely. It is not authentication, and it does not stop cross-site request forgery for cookie-based sessions (that needs SameSite cookies and CSRF tokens). Our API authenticates with a bearer token in a header that a hostile page cannot add to someone else\'s request, which is the main reason it does not need CSRF tokens. If you ever move to cookie sessions, that changes.',
      ],
    },
    {
      heading: 'SSRF: do not let a user aim your server',
      paragraphs: [
        'Suppose sellers can register a webhook URL, or import a product image by URL. Your server will now make an HTTP request to an address a stranger chose. A hostile seller enters `http://169.254.169.254/latest/meta-data/`, the **cloud metadata service**, reachable only from inside the cloud, which returns the server\'s temporary credentials. Or `http://localhost:6060/debug/pprof/`, or `http://10.0.0.5:5432`, or an internal admin port. Your server, trusted by your network, makes the request and may return the answer. That is **server-side request forgery**, and it has caused major breaches.',
        'The naive defence is to check the hostname before fetching. It fails in several ways: a hostname can resolve to a private address, it can resolve to a public address when you check and a private one when you connect (**DNS rebinding**), the URL can redirect to an internal host, and addresses have many spellings (`::ffff:127.0.0.1`, decimal and octal forms). The reliable defence checks the **actual IP address the socket is about to connect to**. The `safenet` client does this in the dialer\'s `Control` hook, which runs **after** DNS resolution with the final address, so no trick with names, redirects or rebinding can avoid it. It refuses loopback, private (RFC 1918), link-local (including `169.254.169.254`), multicast, unspecified and carrier-grade NAT ranges, and it unwraps IPv4-in-IPv6 addresses first.',
        'The tests show the layers. Every internal address in a table is blocked, including `::ffff:127.0.0.1`, while public ones pass. A request to a local test server fails with `address is not allowed: 127.0.0.1` and the server\'s hit counter stays at **zero**: the check happens before connecting. A redirect from a permitted host to an internal one is refused at the second dial. The client also limits redirects to three, refuses a redirect from https to http, uses no proxy (a proxy would make the request from elsewhere and bypass the check) and sets timeouts. A second, earlier check, `ValidateTarget`, runs when a URL is **registered**: it rejects bad schemes, credentials in the URL and any host that resolves to **any** internal address (one public and one private answer is refused), giving the seller a clear error immediately. It is a convenience; the dial-time check is the defence, and you need both.',
      ],
      walkthrough: {
        title: 'A seller registers a hostile webhook',
        steps: [
          'The seller submits `https://hooks.attacker.example/x`. `ValidateURL` accepts the syntax: https, no credentials, a host. `CheckHost` resolves the name and finds `93.184.216.34`, a public address, so registration succeeds.',
          'The attacker then changes the DNS record so the name resolves to `169.254.169.254`. Nothing in your database changed, so a registration-time check alone has been defeated.',
          'When an order is paid, your server delivers the webhook with the `safenet` client. The dialer resolves the name, gets `169.254.169.254`, and the `Control` hook sees the exact address about to be dialled.',
          'The hook finds the address is link-local and returns `ErrBlocked`. The TCP connection is never opened, so the metadata service receives nothing, and the delivery fails with a clear error you can log and alert on.',
          'If the attacker instead uses a public server that answers with a redirect to `http://10.0.0.7/admin`, the redirect is followed by the same client, the dial to the private address is blocked the same way, and the attempt is recorded as a failed delivery.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Also restrict what the server can reach',
        body: 'Network policies (default deny, from the Kubernetes lesson) and requiring the newer metadata service version with a session token limit the damage if an SSRF slips through. Application checks, network rules and least-privilege roles each catch what the others miss.',
      },
    },
  ],
  takeaways: [
    'A short threat model (what an attacker wants, where they can reach you, what stops them) beats random controls; most threats are already covered by earlier phases.',
    'Security headers (nosniff, a restrictive CSP, no-referrer, HSTS, CORP, no-store for authenticated responses) remove classes of browser attack but are not access control.',
    'CORS must match origins exactly, never reflect Origin, never pair a wildcard with credentials, always send Vary: Origin, and answer preflight only for listed origins.',
    'SSRF is stopped by checking the actual dialled IP in the dialer after resolution, blocking loopback, private, link-local and similar ranges, limiting redirects and using no proxy.',
    'Validate a URL when it is registered for a clear error, and again at connect time for safety; both are needed because DNS answers change.',
  ],
  recall: [
    {
      prompt: 'Why is the CORS origin matched exactly against a list rather than reflected from the request?',
      answer: 'Reflecting Origin with credentials allowed lets every website call the API as the signed-in user; an exact list refuses look-alike origins, the wrong scheme or port, and null.',
    },
    {
      prompt: 'Why check the address in the dialer instead of the hostname before fetching?',
      answer: 'Names can resolve to private addresses, change between check and connect (DNS rebinding) or redirect inward; the dialer sees the exact IP the socket will use.',
    },
    {
      prompt: 'What does Vary: Origin protect against?',
      answer: 'A cache handing a response with one origin\'s CORS headers to a different origin.',
    },
    {
      prompt: 'Why are security headers not access control?',
      answer: 'They instruct browsers only. A script, curl or a mobile app ignores them, so authentication and authorisation must still protect the data.',
    },
  ],
  exercises: [
    {
      title: 'Webhook registration that refuses internal targets',
      prompt:
        'Write `Register(ctx, resolver, rawURL) error` for a webhook endpoint that stores a URL only after `safenet.ValidateTarget` accepts it. Test with a fake resolver: a public host is accepted; a host resolving to `10.0.0.9` is refused; a host with one public and one private address is refused; `http://169.254.169.254/` is refused; a URL with credentials is refused. Then explain in one sentence why this check alone is not enough.',
      hints: [
        'Reuse `safenet.ValidateTarget(ctx, resolver, rawURL)`, which already runs the syntax checks then `CheckHost`.',
        'The fake resolver returns a slice of addresses per name, so a mixed answer is easy to simulate.',
        'The one-sentence answer is about DNS changing after registration, so delivery must use the safe client too.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/safenet/register_test.go',
          code: `func TestRegisterRefusesInternalTargets(t *testing.T) {
	dns := fakeDNS{
		"hooks.example.com": {"93.184.216.34"},
		"inside.example.com": {"10.0.0.9"},
		"mixed.example.com":  {"93.184.216.34", "10.0.0.9"},
	}
	register := func(u string) error { return ValidateTarget(context.Background(), dns, u) }
	if err := register("https://hooks.example.com/x"); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{
		"https://inside.example.com/x", "https://mixed.example.com/x",
		"http://169.254.169.254/", "https://u:p@hooks.example.com/",
	} {
		if register(bad) == nil {
			t.Errorf("%s must be refused", bad)
		}
	}
	// Not enough on its own: the name can resolve differently later, so delivery uses safenet.Client too.
}`,
        },
      ],
      explanation:
        'Registration checks give an early, friendly error, but the DNS answer can change afterwards. The dial-time check in the client is what actually keeps the request from reaching an internal address.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A security middleware set in your marketplace (security headers, exact-match CORS with preflight) and an SSRF-safe HTTP client with a registration-time check, tested for blocked address ranges including IPv4-in-IPv6, a dial-time refusal that never reaches the internal server, a redirect to an internal address, look-alike CORS origins and Vary: Origin.',
    minutes: 110,
    steps: [
      'Write `SecurityHeaders` and test every header, plus `no-store` only when an Authorization header is present; check the headers on a real response from your running service.',
      'Write `CORS` with an exact-match list and preflight handling; test look-alike hosts, wrong scheme and port, null, trailing slashes, `Vary: Origin` and that an unlisted origin learns nothing from a preflight.',
      'Write `safenet.Client` with a dialer `Control` hook, a redirect limit and no proxy; test the blocked-address table, a refused local server whose hit counter stays zero and a redirect to an internal host.',
      'Write `ValidateURL`, `CheckHost` and `ValidateTarget` with a fake resolver, including a mixed answer, then write a short threat model mapping each threat to its control and test.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A CORS middleware copies the request Origin into Access-Control-Allow-Origin and allows credentials. What is the risk?',
      [
        'Any website can call the API as the signed-in user',
        'Browsers refuse every request because the header is invalid',
        'Only the origins on the configured list can call the API',
        'The API stops working for requests that come from curl',
      ],
      0,
      'Reflecting an arbitrary origin with credentials lets hostile pages read responses as the victim. Match against an exact list.',
    ),
    q(
      undefined,
      'Which origin is accepted when the list holds https://shop.example.com?',
      [
        'https://shop.example.com',
        'https://shop.example.com.evil.io',
        'http://shop.example.com',
        'https://shop.example.com:8443',
      ],
      0,
      'Only an exact match passes. A longer hostname, a different scheme and a different port are different origins.',
    ),
    q(
      undefined,
      'A hostname passes a check before the request, then resolves to 169.254.169.254 when the server connects. What defeats this?',
      [
        'Checking the dialled IP address inside the dialer after resolution',
        'Checking the hostname again just before the request is sent out',
        'Using a longer timeout so that the lookup has time to be checked',
        'Following more redirects so the real address is eventually found',
      ],
      0,
      'DNS rebinding changes the answer between check and use. The dialer check sees the exact address the socket will use.',
    ),
    q(
      'Spot the bug',
      'Why does this SSRF defence fail?',
      [
        'It checks only the hostname, which can resolve to a private address later',
        'It limits the number of redirects that the client will follow to three',
        'It sets a hard timeout on the whole request that the client makes',
        'It refuses URLs that have a user name and password inside of them',
      ],
      0,
      'Checking a name before fetching is defeated by DNS rebinding, redirects and alternate address spellings. Check the connected IP.',
      `func fetch(rawURL string) (*http.Response, error) {
	u, _ := url.Parse(rawURL)
	if u.Hostname() == "localhost" || strings.HasPrefix(u.Hostname(), "10.") {
		return nil, errors.New("internal host refused")
	}
	return http.Get(rawURL) // default client: follows redirects and resolves names itself
}`,
    ),
    q(
      undefined,
      'Which address must a safe outbound client refuse?',
      [
        '169.254.169.254, the cloud metadata service',
        '93.184.216.34, a public web server address',
        '8.8.8.8, a public DNS resolver address',
        '2606:4700:4700::1111, a public resolver',
      ],
      0,
      'Link-local addresses such as the metadata service are reachable only from inside the cloud and hold credentials. Public addresses are fine.',
    ),
    q(
      undefined,
      'Security headers are present on every response. What can they not do?',
      [
        'Stop a script that ignores browser rules from calling the API',
        'Stop a browser from sniffing a JSON response as a script file',
        'Stop other sites from showing the API inside of a hidden frame',
        'Stop shared caches from keeping responses meant for one user',
      ],
      0,
      'Headers instruct browsers. A script or curl ignores them, so authentication and authorisation are still required.',
    ),
  ],
};
