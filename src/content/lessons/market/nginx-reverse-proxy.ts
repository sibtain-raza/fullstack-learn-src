import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const nginxReverseProxy: LessonSource = {
  id: 'mk-nginx-reverse-proxy',
  title: 'nginx in front of the marketplace: load balancing, TLS termination, safe retries and per-route rate limits',
  level: 'Intermediate',
  summary:
    'Put a reverse proxy between the internet and your instances. Configure nginx to terminate TLS, spread requests with least-connections, take a dead backend out of rotation without a single failed request, retry only what is safe to retry, limit abusive clients and give /login a much stricter limit, then run the real thing in containers and measure it.',
  objectives: [
    'Explain forward versus reverse proxies, and what a web server, a reverse proxy and a load balancer each do',
    'Write an nginx configuration for TLS termination, upstream balancing, keep-alive and forwarded headers',
    'Choose which failures may be retried on another instance, and why a POST must not be',
    'Rate-limit globally and per route, and verify the behaviour with a real run and a test that reads the config',
  ],
  sections: [
    {
      heading: 'What sits in front, and why',
      paragraphs: [
        'A **web server** such as nginx or Apache accepts HTTP connections and serves files. A **reverse proxy** accepts requests on behalf of other servers and forwards them: to the client it looks like the site, and behind it your Go instances do the work. A **load balancer** is a reverse proxy whose main job is choosing which instance gets each request. nginx does all three, which is why one small program appears in front of most production sites. A **forward proxy** is the opposite direction: it sits in front of clients and fetches things on their behalf, for example a corporate proxy. Mixing the two words up is a common source of confusion.',
        'Why not let clients talk to the Go servers directly? Because a proxy gives you a **single front door** for concerns that every service would otherwise repeat. **TLS termination**: certificates and the handshake live in one place, and the instances behind speak plain HTTP or mTLS on a private network. **Load balancing and failover**: add or remove instances without clients noticing. **Protection**: rate limits, request size limits and timeouts stop abusive or slow clients before they reach your code. **Static files and compression**: serve them cheaply. **Observability**: one access log with the instance that answered and the timings. In Kubernetes the same role is played by an ingress controller or the cloud load balancer, and the same ideas apply.',
        'Our Go gateway from Phase 9 already did routing, authentication and header signing. That is application logic: it knows about users and services. nginx sits in front of it and handles the **network-level** work. Keeping the two separate means the application gateway can stay small and testable, and the edge can be replaced (nginx, Envoy, a cloud balancer) without touching business code.',
      ],
    },
    {
      heading: 'The configuration, line by line',
      paragraphs: [
        'The file `deploy/nginx/market.conf` is short enough to read whole. **Upstream**: `upstream market { least_conn; server backend-a:8080 max_fails=2 fail_timeout=5s; server backend-b:8080 ...; keepalive 16; }`. `least_conn` sends each request to the instance with the fewest in flight, which suits requests of uneven duration better than round-robin. `max_fails` and `fail_timeout` take an instance out of rotation for five seconds after two failures. `keepalive 16` keeps sixteen idle connections to the backends open, so nginx does not pay for a TCP connection per request; it needs `proxy_http_version 1.1` and an empty `Connection` header to work, which is a classic thing to forget.',
        '**TLS**: the server listens on 443 with the certificate and key, allows only `TLSv1.2 TLSv1.3`, and adds `Strict-Transport-Security` so browsers insist on HTTPS. Port 80 does nothing except `return 301 https://$host$request_uri`. We ran it: plain HTTP returned **301**, and the TLS connection negotiated **TLSv1.3**. `server_tokens off` stops nginx announcing its version; the response header is just `Server: nginx`, a small piece of information an attacker does not get for free.',
        '**Forwarded headers**: behind a proxy every request appears to come from the proxy\'s address. `X-Forwarded-For`, `X-Real-IP`, `X-Forwarded-Proto` and `Host` carry the original details to your code, which needs them for logging, rate limiting and building URLs. Be careful about trust in the other direction: a client can send its own `X-Forwarded-For`, so the application must believe these headers only when they come from the proxy it controls, which is what the earlier gateway lesson did by stripping and re-adding identity headers at the edge.',
        '**Limits and timeouts**: `client_max_body_size 1m` rejects large bodies (uploads go straight to object storage through presigned URLs, not through here). `proxy_connect_timeout 1s` fails fast on an unreachable backend and `proxy_read_timeout 10s` bounds a slow one. Without timeouts, a stuck backend ties up proxy workers until nothing is left.',
      ],
      code: [
        {
          lang: 'nginx',
          file: 'deploy/nginx/market.conf',
          code: `limit_req_zone $binary_remote_addr zone=perip:10m rate=10r/s;
limit_req_zone $binary_remote_addr zone=login:10m rate=5r/m;   # guessing passwords: 5 tries a minute

upstream market {
  least_conn;
  server backend-a:8080 max_fails=2 fail_timeout=5s;
  server backend-b:8080 max_fails=2 fail_timeout=5s;
  keepalive 16;
}

location = /login {
  limit_req zone=login burst=3 nodelay;
  proxy_pass http://market;
  proxy_next_upstream off;       # a login attempt is never replayed on another instance
}

location / {
  limit_req zone=perip burst=20 nodelay;
  proxy_pass http://market;
  # Retry only failures before the request was handled, never a POST or a 500:
  proxy_next_upstream error timeout http_502 http_503;
  proxy_next_upstream_tries 2;
}`,
        },
      ],
      walkthrough: {
        title: 'A backend dies in the middle of traffic',
        steps: [
          'Thirty requests per second arrive over TLS. nginx terminates the connection, picks the instance with the fewest requests in flight and forwards the request over a kept-alive connection.',
          'Instance A is stopped. The next request chosen for A fails to connect within the 1 second connect timeout, which matches `proxy_next_upstream error timeout`.',
          'Because the request was a GET and nothing was processed, nginx retries it on instance B (one retry, from `proxy_next_upstream_tries 2`) and the client receives a normal 200, unaware.',
          'After two failures within the window `max_fails` marks A unavailable for `fail_timeout`, so nginx stops trying A at all and every request goes straight to B with no extra delay.',
          'When A is restarted and the five seconds pass, nginx tries it again, finds it healthy and resumes balancing across both instances.',
        ],
      },
    },
    {
      heading: 'Safe retries, rate limits and the drill',
      paragraphs: [
        'The retry rule is where proxies cause real damage. Retrying is safe only when the first attempt **did not take effect**. A connection error or timeout before the request reached the app qualifies, and so does a 502 or 503 from a backend that refused it. A `POST /orders` that reached the first instance, was processed, and then timed out on the way back would be applied **twice** if the proxy replayed it on another instance. So the config never lists `non_idempotent` (which would allow POST retries) and never retries `http_500` (an application error that may have partly completed), and a test reads the file to enforce it. For `/login` we turn retries off entirely. The deeper fix is the idempotency key from the Orders phase, so even a retried request is harmless.',
        '**Rate limiting** protects against floods and guessing. `limit_req_zone $binary_remote_addr zone=perip:10m rate=10r/s` tracks each client address in 10 MB of shared memory and allows ten requests per second with a burst of twenty; `limit_req_status 429` answers over-limit requests with **429 Too Many Requests** instead of a confusing 503. In our drill, 60 requests fired at once from one address got **21 through and 39 refused** (an earlier run gave 26 and 34; the split depends on timing at the edge of the burst). Password guessing deserves far less: `/login` has its own zone at **5 per minute** with a burst of 3. Ten quick POSTs produced **4 that reached a backend and 6 refused with 429**. A real attacker gets four guesses a minute from one address instead of thousands.',
        'Know the limits of an address-based limit. Many users can share one address (an office, a mobile carrier), and an attacker can use many addresses, so pair it with the per-account limit that the application already enforces after failed logins, and with a CAPTCHA or proof-of-work for sign-up if abuse appears. In front of a CDN or another proxy, the "client address" nginx sees is the proxy\'s, so use the real-IP module with the proxy\'s address range to read the forwarded address safely.',
        'We then ran the whole arrangement with `scripts/nginx-drill.sh`: nginx and two backend containers on one network. **Forty requests split 20 and 20** across the backends. With backend A stopped, **30 of 30 requests still succeeded**, none failed. We also wrote a test, `TestTheNginxConfigFollowsTheRulesWeDependOn`, that reads the config and fails when a rule disappears; we proved it by turning `server_tokens` on and adding `non_idempotent` to the retry list, and it named both mistakes. Health checking in open-source nginx is **passive** (it learns from real failures); active health checks that probe `/readyz` are a feature of the commercial version, of other proxies such as Envoy and HAProxy, and of cloud balancers, so in Kubernetes the readiness probe plays that part.',
      ],
      callout: {
        tone: 'warn',
        title: 'Test the config, then reload',
        body: 'Run nginx -t before reloading: it parses the file and reports mistakes without touching the running process. A reload applies the new configuration gracefully, finishing existing requests on the old workers, so an edit never needs a restart.',
      },
    },
  ],
  takeaways: [
    'A reverse proxy is the single front door: it terminates TLS, balances, limits, compresses and logs so every service does not repeat that work.',
    'least_conn, max_fails with fail_timeout and upstream keepalive balance by load, drop dead instances and avoid reconnecting; keepalive also needs HTTP/1.1 and an empty Connection header.',
    'Retry only before the request took effect: never POST, never 500; proxy_next_upstream_tries bounds it, and /login is never retried.',
    'Rate limits answered 429: 60 simultaneous requests gave 21 through and 39 refused, and /login at 5 per minute let 4 of 10 through.',
    'In the drill 40 requests split 20 and 20, a stopped backend caused 0 failures out of 30, plain HTTP returned 301 and TLS 1.3 was negotiated.',
  ],
  recall: [
    {
      prompt: 'What is the difference between a reverse proxy and a forward proxy?',
      answer: 'A reverse proxy sits in front of servers and forwards client requests to them; a forward proxy sits in front of clients and fetches things for them.',
    },
    {
      prompt: 'Why must the proxy not retry a POST on another instance?',
      answer: 'The first instance may already have processed it before the failure, so the replay could apply it twice.',
    },
    {
      prompt: 'Why does upstream keepalive need proxy_http_version 1.1 and an empty Connection header?',
      answer: 'The default proxying closes the connection to the backend after each request; HTTP/1.1 with no Connection: close lets the connection stay open for reuse.',
    },
    {
      prompt: 'Why give /login its own, stricter rate limit?',
      answer: 'It is the target of password guessing, so a handful of attempts per minute per address is plenty for people and starves an attacker.',
    },
  ],
  exercises: [
    {
      title: 'Cache product pages at the proxy',
      prompt:
        'Add a `proxy_cache` for `GET /products/` responses: a cache zone of 50 MB, valid for 30 seconds for status 200, with a header `X-Cache-Status` so you can see HIT and MISS. Never cache requests with an `Authorization` header. Add a test that reads the config and fails if `proxy_cache_valid` is missing, if `Authorization` bypasses are missing, or if the validity is over 60 seconds.',
      hints: [
        'Define the zone at http level with `proxy_cache_path`, then use `proxy_cache`, `proxy_cache_valid 200 30s` and `add_header X-Cache-Status $upstream_cache_status` in a location.',
        '`proxy_cache_bypass $http_authorization` and `proxy_no_cache $http_authorization` keep authenticated responses out of a shared cache.',
        'Extract the seconds with a regular expression and assert it is between 1 and 60.',
      ],
      solution: [
        {
          lang: 'nginx',
          file: 'deploy/nginx/market.conf',
          code: `proxy_cache_path /var/cache/nginx keys_zone=products:50m max_size=200m inactive=5m;

location /products/ {
  proxy_pass http://market;
  proxy_cache products;
  proxy_cache_valid 200 30s;
  proxy_cache_bypass $http_authorization;   # a signed-in request is never served from the shared cache
  proxy_no_cache     $http_authorization;   # and its response is never stored in it
  add_header X-Cache-Status $upstream_cache_status;
}`,
        },
      ],
      explanation:
        'A short cache in front of a hot read absorbs most requests, but a shared cache must never hold personalised responses, so the bypass on Authorization is the rule that makes it safe.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'An nginx configuration for your marketplace that terminates TLS (1.2 and 1.3 only), redirects HTTP, balances two instances with least-connections and keep-alive, retries only safe failures, limits clients globally and /login strictly with 429 responses, plus a drill script that measures balancing, failover, the burst limit and the login limit, and a test that reads the config.',
    minutes: 100,
    steps: [
      'Write the upstream, server blocks, forwarded headers, timeouts and body limit; run nginx -t on it in a container.',
      'Write the drill: two backend containers on a network, nginx with a self-signed certificate; measure the 301, TLS version, 40-request split, 30 requests with one backend stopped, and a burst of 60.',
      'Add the stricter /login zone and measure ten quick POSTs; note how many reach a backend and how many get 429.',
      'Write the config policy test (server_tokens off, TLS versions, limits, safe retry list, strict login) and prove it by breaking two rules.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A backend is stopped while nginx proxies GET requests to two instances. What do clients see?',
      [
        'Normal 200 responses, because failed attempts are retried on the other instance',
        'A 502 for every request that was sent to the stopped instance, until it restarts',
        'A 429 for the requests that were sent to the stopped instance, until it restarts',
        'A 301 redirect to the other instance, so that the browser has to repeat the call',
      ],
      0,
      'A connect error or timeout is retried on another upstream, so the client never sees the failure for a safe GET.',
    ),
    q(
      undefined,
      'Why is proxy_next_upstream with non_idempotent dangerous?',
      [
        'A POST processed by the first instance could be replayed and applied twice',
        'It makes nginx wait for every backend before it chooses one of the instances',
        'It turns off the connection reuse between nginx and the backend instances',
        'It stops nginx from sending the original client headers to the next instance',
      ],
      0,
      'Retrying a request that had already taken effect duplicates its effect, such as creating two orders.',
    ),
    q(
      undefined,
      'What status code does limit_req_status 429 give to a client over its rate limit?',
      [
        '429 Too Many Requests, which tells the client to slow down and try later',
        '503 Service Unavailable, which says that the backend servers are not running',
        '401 Unauthorized, which says that the client has not sent any credentials',
        '404 Not Found, which hides the page from clients that send too many requests',
      ],
      0,
      '429 states the real reason; the default 503 would look like an outage in dashboards.',
    ),
    q(
      'Spot the bug',
      'Why will upstream connections not be reused with this config?',
      [
        'The Connection header is not cleared and HTTP/1.1 is not set for the proxy',
        'The keepalive value is too low for the number of backends that are listed',
        'The least_conn directive prevents any idle connection from being reused',
        'The server lines use host names, which cannot be kept open between requests',
      ],
      0,
      'Without proxy_http_version 1.1 and an empty Connection header nginx closes the backend connection after each request.',
      `upstream market {
  server backend-a:8080;
  server backend-b:8080;
  keepalive 16;
}
location / {
  proxy_pass http://market;
}`,
    ),
    q(
      undefined,
      'In the login drill, ten quick POSTs gave 4 responses from a backend and 6 with 429. What explains the 4?',
      [
        'The burst of 3 plus the first allowed request at the rate of 5 per minute',
        'The rate of 4 per minute, since the zone divides the 5 by the number of backends',
        'The first four requests were cached by nginx before they could reach the limit',
        'The limit applies only to every third request, so about four of ten get through',
      ],
      0,
      'A burst of 3 lets three extra requests through immediately, on top of the one the rate allows, giving four.',
    ),
    q(
      undefined,
      'Where should TLS be terminated for the marketplace?',
      [
        'At the proxy or load balancer, with plain HTTP or mTLS on the private network behind it',
        'In every Go instance separately, with its own certificate stored next to the code',
        'In the browser only, because the server cannot decrypt the traffic it receives',
        'In the database, because that is where the sensitive data finally ends up stored',
      ],
      0,
      'Terminating once at the edge keeps certificates in one place; the inside network can use plain HTTP or mTLS.',
    ),
  ],
};
