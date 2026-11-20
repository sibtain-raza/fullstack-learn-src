import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const internetDnsHttp: LessonSource = {
  id: 'mk-internet-dns-http',
  title: 'What happens when a buyer opens your shop: DNS, TCP, TLS, HTTP and where the milliseconds go',
  level: 'Beginner',
  summary:
    'Follow one request from a typed address to the first byte: name lookup, connection, encryption and the server\'s own time. Measure each phase in Go with httptrace, see why connection reuse matters, and learn what hosting, domains and browsers contribute before your handler runs.',
  objectives: [
    'Describe the steps between typing a URL and receiving a response, and which ones your code controls',
    'Explain what DNS, TCP, TLS and HTTP each add, including TLS 1.3 and HTTP/2 negotiation',
    'Measure the phases of a request with net/http/httptrace and read the numbers',
    'Explain why keep-alive and connection pooling change latency, and what domains and hosting provide',
  ],
  sections: [
    {
      heading: 'The journey before your handler runs',
      paragraphs: [
        'A buyer types `shop.example.com` and presses enter. Your Go handler is the last step of a longer trip, and most of the time a slow page is lost before the handler is reached. The trip has five parts. **Name lookup** turns `shop.example.com` into an address such as `93.184.216.34`. A **TCP connection** opens a reliable byte stream to that address and a port. **TLS** negotiates encryption and proves the server is who it claims. **HTTP** sends the request and reads the response. Finally the **browser** parses the response, requests more files and draws the page. A backend engineer owns the middle three and shapes the last two, so you should know what each costs.',
        '**DNS** is a distributed phone book. The browser asks a **resolver** (usually your provider\'s), which walks from the root servers to the servers for `.com` to the **authoritative** server for `example.com`, and gets back records: `A` for an IPv4 address, `AAAA` for IPv6, `CNAME` to say "this name is an alias of that name", `MX` for mail. Every answer carries a **TTL**, how long it may be cached. A long TTL means fewer lookups and slow changes: if you move the shop to a new server, some users keep going to the old address until their cached answer expires. Lower the TTL a day before a migration, not during it.',
        'A **domain** is a name you rent from a registrar, and **hosting** is the machine that answers at the address the name points to. Between them sit decisions you will meet again in later phases: a **load balancer** or reverse proxy in front of several instances, a **CDN** that answers static files from a server near the user, and **health checks** that remove a dead instance from DNS or from the balancer. The name is a level of indirection: users keep the name while you replace everything behind it.',
      ],
    },
    {
      heading: 'Measuring one request',
      paragraphs: [
        'The package `internal/netdemo` wraps one GET in an `httptrace.ClientTrace`, which calls your functions at each step: `DNSStart` and `DNSDone`, `ConnectStart` and `ConnectDone`, `TLSHandshakeStart` and `TLSHandshakeDone`, `GotConn`, `WroteRequest` and `GotFirstResponseByte`. Subtracting the timestamps gives the phases. One detail is easy to miss: the callbacks run on the transport\'s own goroutines, so writing to shared variables without a lock is a data race. The race detector caught it the first time we ran the test, and a mutex fixed it.',
        'Against a local TLS server that sleeps 20 ms before answering, the **first request** measured: DNS 1.3 ms, TCP connect 0.2 ms, TLS handshake 9.1 ms, server wait 22.3 ms, total 34.4 ms. The **second request** on the same client had no DNS, no connect and no handshake: the transport reused the connection, `GotConn` reported `Reused: true`, and the total was 21.5 ms, which is the server\'s own 20 ms plus a little. Locally the network is almost free; across an ocean a connect costs one round trip and a TLS 1.3 handshake costs one more, each often 80 to 150 ms. Reuse is the largest cheap win in HTTP.',
        'The same test confirmed two negotiation results. The handshake produced **TLS 1.3**, the version that finishes in one round trip and drops obsolete ciphers. And the response protocol was **HTTP/2.0**, chosen inside the handshake by ALPN (a field where client and server list the protocols they speak). HTTP/2 multiplexes many requests over one connection, so a page with forty small files does not need forty connections. HTTP/1.1 can reuse a connection but sends one request at a time on it. A third test set `DisableKeepAlives` and showed that every one of three requests then paid for a new connection and handshake, which is what happens when a client forgets to read the body to the end or builds a new `http.Client` per call.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/netdemo/netdemo.go',
          code: `trace := &httptrace.ClientTrace{
	DNSStart:          func(httptrace.DNSStartInfo) { locked(func() { dnsStart = time.Now() }) },
	DNSDone:           func(httptrace.DNSDoneInfo) { locked(func() { t.DNS = time.Since(dnsStart) }) },
	ConnectStart:      func(_, _ string) { locked(func() { connStart = time.Now() }) },
	ConnectDone:       func(_, _ string, _ error) { locked(func() { t.Connect = time.Since(connStart) }) },
	TLSHandshakeStart: func() { locked(func() { tlsStart = time.Now() }) },
	GotConn:           func(i httptrace.GotConnInfo) { locked(func() { t.Reused = i.Reused }) },
	GotFirstResponseByte: func() { locked(func() { t.ServerWait = time.Since(wroteAt) }) },
}
// The body must be read to the end, or the connection cannot go back to the pool:
_, _ = io.Copy(io.Discard, resp.Body)`,
        },
      ],
      walkthrough: {
        title: 'A first visit and a second visit',
        steps: [
          'The browser has no cached answer for `shop.example.com`, so it asks its resolver. The resolver follows the chain of name servers and returns an `A` record with a TTL of 300 seconds. This costs a few to a few hundred milliseconds.',
          'The browser opens a TCP connection to the address on port 443: one round trip for the SYN and its reply. Then TLS 1.3 runs one more round trip: the server sends its certificate, the browser checks it was signed by an authority it trusts and is valid for this name, and both derive session keys.',
          'The handshake also picked HTTP/2. The browser sends the request for the page on a stream; the load balancer forwards it to one of your instances; your handler runs and the first byte comes back. Only this last step is your code.',
          'The page references twenty more files. HTTP/2 sends all twenty requests over the one connection that is already open, with no new lookups and no new handshakes.',
          'The buyer clicks to the next page a minute later. The DNS answer is still cached and the connection may still be open, so this request pays almost nothing except the server\'s time.',
        ],
      },
    },
    {
      heading: 'What this means for your service',
      paragraphs: [
        'Every client your service uses is also a client of someone else\'s journey. When the marketplace calls the payment provider, an object store or another internal service, it should use **one long-lived `http.Client`** with a transport that pools connections, not a new client per call. Set timeouts on all of them (connect, TLS, response header, whole request) because the defaults wait for ever. And always read and close response bodies, or the pool starves and every call pays the full price again.',
        'On the server side, terminate TLS once at the edge and speak plain HTTP or mTLS inside. Send a `Cache-Control` header on responses that can be cached, so browsers and CDNs avoid the trip entirely: the fastest request is the one not made. Return correct status codes, because proxies, browsers and monitors act on them. And be careful with DNS in your own infrastructure: a client that resolves a name once at start-up keeps using the old address after the target moves, while a client that resolves on every connection and honours TTL follows the change.',
        'Know where to look when something is slow. A high **DNS** time points at the resolver or a very low TTL. A high **connect** time is distance or a saturated network. A high **TLS** time is distance, or an expensive certificate chain or handshake on a loaded server. A high **server wait** is your code and your database, which is what the rest of this course measures. Splitting the problem by phase stops you tuning SQL for a latency that was a DNS lookup.',
      ],
      callout: {
        tone: 'tip',
        title: 'A free diagnostic',
        body: 'curl can print the same phases: use its write-out option with time_namelookup, time_connect, time_appconnect and time_starttransfer. Run it from your laptop and from a server in your region and compare.',
      },
    },
  ],
  takeaways: [
    'A request is DNS, then TCP, then TLS, then HTTP; your handler is the last part, and a new connection pays for all the earlier ones.',
    'DNS answers carry a TTL: caching makes lookups cheap and migrations slow, so lower the TTL before moving, not during.',
    'httptrace measures each phase; its callbacks run on other goroutines, so guard shared variables with a lock.',
    'The first request cost 34.4 ms and the reused one 21.5 ms against a 20 ms server; connection reuse is the cheapest large win.',
    'TLS 1.3 needs one round trip and HTTP/2 is negotiated inside the handshake; use one long-lived client, set timeouts and always read the body.',
  ],
  recall: [
    {
      prompt: 'What are the steps between typing a URL and the first byte of the response?',
      answer: 'DNS lookup, TCP connect, TLS handshake, then the HTTP request and the server\'s own processing time; the browser then parses and fetches more.',
    },
    {
      prompt: 'Why does a second request on the same client finish faster?',
      answer: 'The transport reuses the open connection, so it skips the DNS lookup, the TCP connect and the TLS handshake.',
    },
    {
      prompt: 'What does the TTL on a DNS record control, and what is the consequence?',
      answer: 'How long an answer may be cached: long TTLs reduce lookups but make changes slow to reach everyone.',
    },
    {
      prompt: 'Why must a client read the whole response body?',
      answer: 'The connection can only return to the pool once the body is consumed; otherwise every later call opens a new connection.',
    },
  ],
  exercises: [
    {
      title: 'Prove that a new client per call is slower',
      prompt:
        'Write a test that makes ten requests to the TLS test server in two ways: ten requests through one shared client, and ten requests each through a brand new client (a new `http.Transport` each time). Use `Trace` and count how many requests reported `Reused`. Assert the shared client reuses nine connections and the per-call clients reuse none, and log the total time of each approach.',
      hints: [
        'Reuse the test helper that builds a client for the TLS server; clone its transport to make a fresh client with an empty pool.',
        'Call Trace in a loop and count the results where Reused is true.',
        'Run both loops against the same server so the only difference is whether the pool is shared.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/netdemo/netdemo_test.go',
          code: `func TestANewClientPerCallNeverReusesAConnection(t *testing.T) {
	_, u, shared := tlsServer(t, 0)
	count := func(clientFor func() *http.Client) (reused int, total time.Duration) {
		start := time.Now()
		for i := 0; i < 10; i++ {
			tm, err := Trace(context.Background(), clientFor(), u)
			if err != nil {
				t.Fatal(err)
			}
			if tm.Reused {
				reused++
			}
		}
		return reused, time.Since(start)
	}
	r1, d1 := count(func() *http.Client { return shared })
	tr := shared.Transport.(*http.Transport)
	r2, d2 := count(func() *http.Client {
		return &http.Client{Transport: tr.Clone()} // a fresh transport: an empty pool
	})
	t.Logf("shared: %d of 10 reused in %v; new each call: %d of 10 reused in %v", r1, d1, r2, d2)
	if r1 != 9 || r2 != 0 {
		t.Fatalf("shared reused %d (want 9), per-call reused %d (want 0)", r1, r2)
	}
}`,
        },
      ],
      explanation:
        'In our run the shared client finished ten requests in 12 ms with nine reused, and ten fresh clients took 89 ms with none reused. Connection reuse is a property of the client object, not of the URL. Creating a client per call throws the pool away every time, so each call pays DNS, connect and handshake again.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A small Go package that traces the phases of an HTTPS request (lookup, connect, handshake, server wait) against a local TLS server, with tests that prove a first request pays for a connection and a second does not, that keep-alives off make every request pay again, and that TLS 1.3 and HTTP/2 are negotiated.',
    minutes: 60,
    steps: [
      'Write `Trace` using httptrace, guarding the shared timings with a mutex, and read the response body to the end.',
      'Start an httptest TLS server with HTTP/2 enabled and a 20 ms handler delay; make a client that trusts it and trace two requests; assert the phases of each.',
      'Turn on `DisableKeepAlives` and assert that three requests never reuse a connection.',
      'Run `curl` with the timing write-out variables against a real site and compare its phases with your trace; note which phase dominates from your location.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A second request on the same http.Client reports no DNS, connect or TLS time. What explains this?',
      [
        'The transport reused the open connection from its pool for the second request',
        'The server cached the response and answered without opening a connection at all',
        'The operating system skipped the lookup because the address was already stored',
        'HTTP/2 removes the need for any handshake on every request after the first one',
      ],
      0,
      'The first request opened and encrypted a connection. The second one reused that connection from the pool, so those phases did not happen.',
    ),
    q(
      undefined,
      'You will move the shop to a new server tomorrow. What should you do today?',
      [
        'Lower the TTL on the DNS record so that old answers expire quickly',
        'Raise the TTL on the DNS record so that more answers can be cached',
        'Delete the DNS record so that every client has to look it up again',
        'Change the certificate so that browsers have to verify it once more',
      ],
      0,
      'Cached answers keep pointing at the old address until their TTL ends, so a short TTL before the move makes the switch fast.',
    ),
    q(
      undefined,
      'Which protocol is chosen during the TLS handshake and lets one connection carry many requests at once?',
      [
        'HTTP/2, negotiated through ALPN while the TLS connection is being set up',
        'HTTP/1.0, which opens a separate connection for every file on the page',
        'FTP, which was designed for sending many files over a single connection',
        'DNS, which is able to carry the responses of several requests together',
      ],
      0,
      'ALPN lets client and server agree on HTTP/2 inside the handshake, and HTTP/2 multiplexes streams over one connection.',
    ),
    q(
      'Spot the bug',
      'Why does every call to this function pay for a new connection and handshake?',
      [
        'A new Client and Transport are created on each call, so there is no shared pool',
        'The function sets a timeout, and a timeout always closes the connection after use',
        'The function returns the status code instead of returning the whole response body',
        'The URL is passed as a string, which makes the transport open a new connection',
      ],
      0,
      'Reuse lives in the Transport. A fresh Transport per call has an empty pool, so nothing can be reused.',
      `func status(url string) (int, error) {
	c := &http.Client{Transport: &http.Transport{}, Timeout: 5 * time.Second}
	resp, err := c.Get(url)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	return resp.StatusCode, nil
}`,
    ),
    q(
      undefined,
      'A trace shows 400 ms of server wait and 3 ms of DNS. Where should you look first?',
      [
        'Your handler and its database queries, because the server wait is your code',
        'The DNS provider, because name lookups are always the slowest of the phases',
        'The TLS certificate, because the handshake dominates the first request time',
        'The browser, because rendering the page is included in the server wait time',
      ],
      0,
      'Server wait is the time between sending the request and the first response byte, which is what your handler and its dependencies spend.',
    ),
    q(
      undefined,
      'The httptrace callbacks write to shared variables and the race detector complains. Why?',
      [
        'The callbacks are called from the transport\'s own goroutines, not the caller\'s',
        'The race detector reports every closure that is passed to a standard package',
        'The variables are declared inside a function, which makes them global state',
        'The callbacks are called in a random order, which changes the final timings',
      ],
      0,
      'The transport calls the hooks from goroutines it manages, so unsynchronised writes to shared timings race with the caller\'s reads.',
    ),
  ],
};
