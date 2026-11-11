import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const webServersProxies: LessonSource = {
  id: 'web-servers-proxies',
  title: 'Web servers, reverse proxies and TLS termination',
  level: 'Intermediate',
  summary:
    'What Nginx, Apache, Caddy or a cloud load balancer does in front of your Spring Boot application: routing by path, ending TLS, balancing between copies and skipping failed ones. And the part that bites: your app sees the proxy, not the user, unless it is told how to trust the forwarded headers.',
  objectives: [
    'Explain what a reverse proxy does and why production applications sit behind one',
    'Predict which `location` block Nginx picks for a request, and write routing for two backends',
    'Resolve the real client address from `X-Forwarded-For` without trusting spoofed values',
  ],
  sections: [
    {
      heading: 'Why something sits in front of your application',
      paragraphs: [
        'Spring Boot embeds Tomcat, so your application can speak HTTP directly to the internet. In production you almost never let it. A **reverse proxy** (Nginx, Apache, Caddy, HAProxy, or a managed load balancer from your cloud provider) sits in front: it accepts connections from clients and forwards each request to one of your backends. Clients talk to the proxy and never to the application. It is the "load balancer" in the earlier hosting diagram, and it does several jobs your application should not have to.',
        '**TLS termination.** The proxy holds the certificate, does the HTTPS handshake and encryption, and passes plain HTTP to your application over the private network. Certificates are renewed in one place, often automatically, and your application needs no certificate handling.',
        '**Routing.** One public address serves several backends: `/api/` goes to the Spring application, `/` to the static frontend, `/admin/` to a different service. **Load balancing and failover.** Requests are spread across several identical copies, and a copy that stops answering is taken out of rotation, so a deploy or a crash does not show up as errors. **Protection and efficiency.** The proxy can serve static files itself, compress responses, cache, limit request rates and body sizes, and absorb slow clients that would otherwise hold an application thread open for the whole upload.',
        'The cost is one more hop and one more thing to configure and get wrong, and the next sections cover the two places where it goes wrong most often: choosing the route, and telling the application the truth about the client.',
      ],
      code: [
        {
          lang: 'text',
          file: 'the request path',
          code: `browser ──HTTPS──▶ reverse proxy :443 ──HTTP──▶ app copy 1 :8080
                   (certificate, TLS,      ├──HTTP──▶ app copy 2 :8080
                    routing, balancing)    └──HTTP──▶ app copy 3 :8080

The app sees:  connection from 10.0.0.5 (the proxy), plain http, Host: app:8080
The user was:  203.0.113.7, over https, at https://shop.example.com`,
        },
      ],
    },
    {
      heading: 'Configuring routes',
      paragraphs: [
        'Nginx is configured with nested blocks. A `server` block describes one site (the domain, the port, the certificate). Inside it, each `location` block matches request paths and says what to do: serve files, or `proxy_pass` to an `upstream`, a named group of backend servers. Caddy expresses the same ideas more tersely and obtains certificates by itself.',
        'The part worth understanding precisely is **how Nginx picks a location**, because a wrong guess sends traffic to the wrong place and the config looks right. The rules are checked in this order. An **exact** match (`location = /health`) wins immediately. Otherwise Nginx finds the **longest matching prefix** (`location /api/`) and remembers it. If that prefix was marked `^~`, it is used and the search stops. Otherwise **regular expression** locations (`~` and `~*`) are tried in the order they appear in the file, and the first one that matches wins. If no regex matches, the remembered longest prefix is used.',
        'Two consequences catch people out. Order matters only among regex locations, not among prefixes. And a regex location can silently take over a request that a prefix location was meant to handle, which is exactly what `^~` is for.',
      ],
      code: [
        {
          lang: 'nginx',
          file: '/etc/nginx/conf.d/shop.conf',
          code: `upstream shop_app {
    server 10.0.0.11:8080 max_fails=3 fail_timeout=10s;   # taken out for 10 s after 3 failures
    server 10.0.0.12:8080 max_fails=3 fail_timeout=10s;
}

server {
    listen 443 ssl;
    server_name shop.example.com;
    ssl_certificate     /etc/letsencrypt/live/shop.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/shop.example.com/privkey.pem;

    location = /health { return 200 "ok"; }                    # exact match

    location /api/ {                                           # prefix: all API traffic
        proxy_pass http://shop_app;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location ^~ /static/ { root /var/www/shop; expires 7d; }   # files: no regex may override this

    location ~* \\.(png|jpg|css|js)$ { root /var/www/shop; }    # regex, after the prefixes
    location / { root /var/www/shop/spa; try_files $uri /index.html; }   # the single-page app
}`,
        },
        {
          lang: 'text',
          file: 'Caddyfile (the same idea)',
          code: `shop.example.com {
    handle /api/* {
        reverse_proxy 10.0.0.11:8080 10.0.0.12:8080 {
            health_uri /actuator/health/readiness
        }
    }
    handle {
        root * /var/www/shop/spa
        try_files {path} /index.html
        file_server
    }
}   # certificates are obtained and renewed automatically`,
        },
      ],
      walkthrough: {
        title: 'Which block handles `GET /static/logo.png`?',
        steps: [
          'Nginx first looks for an **exact** location equal to `/static/logo.png`. There is none.',
          'It then finds the **longest matching prefix** among `/api/`, `/static/` (the `^~` one) and `/`. The path starts with `/static/`, and `/static/` is longer than `/`, so `/static/` is the remembered prefix.',
          'That prefix carries the `^~` modifier, which means "if this prefix is the best one, use it and **do not look at regular expressions**".',
          'Without `^~`, Nginx would continue to the regex locations in file order, and `\\.(png|jpg|css|js)$` would match `logo.png` and take over, losing the `expires 7d` setting.',
          'So the request is served by the `/static/` block from `/var/www/shop`. For `GET /images/logo.png` (no `^~` prefix) the regex wins instead, and for `GET /api/orders/7` the longest prefix `/api/` wins, so it is proxied to the application.',
        ],
      },
    },
    {
      heading: 'Behind a proxy, your app sees the proxy',
      paragraphs: [
        'Once TLS ends at the proxy, every request reaches your application as plain HTTP from the proxy\'s address. Left alone, the application concludes that every client is `10.0.0.5`, every request is `http`, and the host is `app:8080`. The consequences are practical: rate limiting treats all users as one, access logs and audits record the wrong address, and redirects and links the application builds point at `http://app:8080/...`, which does not work for a browser.',
        'The proxy passes the truth along in headers it adds. `X-Forwarded-For` lists the client address, and each proxy on the way **appends** the address it received the connection from, so after two proxies it reads `203.0.113.7, 10.0.1.9`. `X-Forwarded-Proto` says whether the client used `https`. `X-Forwarded-Host` carries the host the user typed. Standardised as one `Forwarded` header, these are all conventions: nothing enforces them.',
        'That is the danger. **Any client can send these headers itself.** If your application believes `X-Forwarded-For` blindly, an attacker simply sends `X-Forwarded-For: 127.0.0.1` and appears to come from localhost, or invents a new address on every request to escape a rate limit. The header must be trusted **only when the connection really came from your proxy.**',
        'The correct way to read it follows from how it is built. Proxies append, so the **right-most** entries were added by systems you control, and the further left you go, the more the value was supplied by the client. Start from the connecting address. If it is not one of your trusted proxies, ignore the header completely: that connection is the client. If it is trusted, walk the list from the right, skipping addresses that are also trusted proxies, and the first untrusted address you meet is the real client.',
      ],
      code: [
        {
          lang: 'yaml',
          file: 'application.yml',
          code: `server:
  forward-headers-strategy: framework      # honour X-Forwarded-* (via Spring's filter)
  tomcat:
    remoteip:
      internal-proxies: 10\\.0\\..*           # trust forwarded headers ONLY from these addresses
      remote-ip-header: X-Forwarded-For
      protocol-header: X-Forwarded-Proto`,
        },
        {
          lang: 'text',
          file: 'resolving the client address',
          code: `trusted proxies: 10.0.0.0/8

connection from 10.0.0.5, X-Forwarded-For: 203.0.113.7
   -> 10.0.0.5 is trusted; right-most entry 203.0.113.7 is not   =>  client = 203.0.113.7

connection from 10.0.0.5, X-Forwarded-For: 6.6.6.6, 203.0.113.7
   -> right-most 203.0.113.7 is not trusted: stop                =>  client = 203.0.113.7
      (6.6.6.6 was supplied by the client and is ignored)

connection from 198.51.100.9 (not a proxy!), X-Forwarded-For: 127.0.0.1
   -> connecting address is untrusted: ignore the header         =>  client = 198.51.100.9`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Never read the left-most value and call it the client',
        body: 'Taking the first entry of `X-Forwarded-For` is the common mistake: it is the one an attacker controls. Take the first untrusted address from the right, and only after checking that the connection came from a trusted proxy. Also make sure the application port is reachable only from the proxy, or anyone can connect directly and send any headers.',
      },
    },
  ],
  takeaways: [
    'A reverse proxy ends TLS, routes, balances, drops failed backends and absorbs slow clients.',
    'Nginx location order: exact, then longest prefix (`^~` stops there), then regexes in file order, then the prefix.',
    'Behind a proxy the app sees the proxy: it needs forwarded headers to know the client, scheme and host.',
    '`X-Forwarded-For` is appended to by each proxy and can be forged by any client.',
    'Trust the header only from known proxies, and take the first untrusted address from the right.',
    'Keep the application port closed to everything except the proxy.',
  ],
  exercises: [
    {
      title: 'Route, then resolve',
      prompt:
        'Part 1: with the Nginx config from the lesson, which location handles each request? (a) `GET /health` (b) `GET /api/orders/7` (c) `GET /static/app.css` (d) `GET /images/hero.jpg` (e) `GET /checkout`.\n\nPart 2: trusted proxies are `10.0.0.0/8`. Give the client address the application should use. (f) connection `10.0.0.5`, header `203.0.113.7`. (g) connection `10.0.0.5`, header `1.2.3.4, 203.0.113.7, 10.0.0.9`. (h) connection `198.51.100.9`, header `10.0.0.1`. (i) connection `10.0.0.5`, no header.',
      hints: [
        'For Part 1, check exact, then the longest prefix and whether it has `^~`, then the regexes.',
        'For (g), start at the right and skip trusted addresses.',
        'For (h) and (i), ask who is actually connected.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) = /health            exact match
(b) /api/                longest prefix, proxied to shop_app
(c) ^~ /static/          prefix with ^~: regexes are skipped
(d) ~* \\.(png|jpg|...)   no ^~ prefix applies, so the regex wins over "/"
(e) /                    only the catch-all prefix matches: the single-page app

(f) 203.0.113.7          trusted proxy, first untrusted from the right
(g) 203.0.113.7          10.0.0.9 is trusted and skipped; 1.2.3.4 was supplied by the client
(h) 198.51.100.9         not a trusted proxy: the header is ignored, the connecting address is the client
(i) 10.0.0.5             the proxy is the only address known (no forwarded information)`,
        },
      ],
      explanation:
        'Routing is an ordered decision procedure, and client-address resolution is a walk from the trusted end of the chain. Neither works by taking the first thing that looks right.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'An Nginx-style location matcher, a client-address resolver that cannot be spoofed, and a round-robin balancer that skips failed backends and brings them back after a cool-down.',
    minutes: 45,
    steps: [
      'Run `./lab web-servers-proxies`. Start with `LocationMatcher.match(path)`: exact first, then the longest prefix, `^~` stopping the search, then regexes in the order added, then the remembered prefix. It returns the target name or empty.',
      'Then `ClientAddress.resolve`: ignore the header unless the connection is from a trusted proxy, then take the first untrusted address from the right. `TrustedProxies.contains` is given.',
      'Finally `RoundRobinBalancer`: `next()` rotates through backends; `markFailed(backend)` removes one for the cool-down period (read the injected clock); when every backend is down it throws `NoBackendException`.',
      'Read the spoofing tests last. Each one is an attack from the lesson.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'With these locations, which one handles `GET /static/logo.png`?',
      [
        '`location /static/`',
        '`location ^~ /static/`',
        '`location ~* \\.png$`',
        '`location /`',
      ],
      1,
      'The longest matching prefix is `^~ /static/`. The `^~` modifier means that when this prefix is the best match, regular expressions are not tried, so the PNG regex never applies.',
      `location /              { ... }
location ^~ /static/    { ... }
location ~* \\.png$      { ... }`,
    ),
    q(
      'Spot the bug',
      'An attacker sends `X-Forwarded-For: 127.0.0.1` and gets through the localhost-only admin check. What is wrong?',
      [
        'It trusts the left-most forwarded value',
        'It compares the string with equals',
        'It should read the Host header',
        'It runs before TLS terminates',
      ],
      0,
      'The left-most entry is the one the client controls. Trust forwarded headers only from known proxies, and take the first untrusted address from the right.',
      `String client = request.getHeader("X-Forwarded-For").split(",")[0].trim();
if (client.equals("127.0.0.1")) { allowAdmin(); }`,
    ),
    q(
      'Which is better',
      'Behind a TLS-terminating proxy your app builds a redirect URL that points to `http://app:8080/login`. What is the right fix?',
      [
        'Hard-code the public https URL',
        'Make the proxy accept plain http',
        'Trust forwarded headers from the proxy',
        'Disable redirects in the app',
      ],
      2,
      'The proxy tells the application the original scheme and host in `X-Forwarded-Proto` and `X-Forwarded-Host`. Configure the application to honour them, from the proxy only.',
    ),
    q(
      undefined,
      'Which is NOT a normal job of a reverse proxy?',
      [
        'Ending TLS with the certificate',
        'Choosing a healthy backend copy',
        'Enforcing business rules on orders',
        'Serving static files directly',
      ],
      2,
      'Routing, TLS, balancing and static content belong at the proxy. Business rules belong in the application, where they can be tested and apply however the request arrived.',
    ),
    q(
      undefined,
      'The application port 8080 is reachable from the internet as well as from the proxy. Why is that a problem for forwarded headers?',
      [
        'Callers can bypass the proxy and forge headers',
        'Tomcat will refuse the forwarded headers',
        'The proxy certificate becomes invalid',
        'Responses can no longer be compressed',
      ],
      0,
      'A client that connects straight to the application can send any `X-Forwarded-*` headers, and the application may trust them. Close the port to everything except the proxy.',
    ),
  ],
  recall: [
    {
      prompt: 'List what a reverse proxy does for a production backend and what it costs.',
      answer:
        'It terminates TLS (one place for certificates), routes by path or host to different backends, balances between copies and removes failed ones, serves static files, compresses, caches, limits rates and absorbs slow clients. The cost is an extra hop and extra configuration, and the application must be told the truth about the client through forwarded headers.',
    },
    {
      prompt: 'State the order in which Nginx chooses a `location`.',
      answer:
        'An exact match (`=`) wins at once. Otherwise take the longest matching prefix; if it is `^~`, use it and stop. Otherwise try regex locations in file order and use the first match. If none matches, use the longest prefix remembered.',
    },
    {
      prompt: 'How do you safely find the real client address behind proxies, and why is the left-most `X-Forwarded-For` value wrong?',
      answer:
        'Ignore the header unless the connecting address is a trusted proxy. If it is, walk the list from the right, skipping trusted proxy addresses; the first untrusted address is the client. Proxies append, so the left-most value is whatever the client sent and can be forged to bypass rate limits and IP allow-lists.',
    },
  ],
};
