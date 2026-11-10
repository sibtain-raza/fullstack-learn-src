import type { TrackSource as Track } from './types';

export const apisTrack: Track = {
  id: 'apis',
  title: 'APIs & web security',
  kicker: 'Track 05',
  description:
    'The wire between systems: API styles, how users and services prove who they are, web servers and proxies, browser and transport security, and real-time delivery.',
  accent: 'sky',
  requires: ['spring'],
  lessons: [
    {
      id: 'api-styles',
      title: 'REST, gRPC, GraphQL, SOAP and OpenAPI',
      minutes: 26,
      level: 'Intermediate',
      summary:
        'Four ways to expose a service, what each is good at, and how to write down a contract with OpenAPI so clients and servers cannot drift apart.',
      objectives: [
        'Choose between REST, gRPC, GraphQL and SOAP for a given need',
        'Explain the N+1 problem in GraphQL and how batching fixes it',
        'Publish an OpenAPI contract from a Spring Boot service',
      ],
      sections: [
        {
          heading: 'Four styles, four sweet spots',
          paragraphs: [
            '**REST over JSON** models resources as URLs and uses HTTP verbs and status codes. It is cacheable, easy to debug with `curl`, understood by every client and the right default for public and browser-facing APIs. Its weakness is over- and under-fetching: a screen may need three calls, or receive fields it never shows.',
            '**gRPC** uses Protocol Buffers over HTTP/2: a strongly typed contract, compact binary messages, streaming in both directions and generated clients. It shines for internal service-to-service calls where latency and type safety matter. Browsers need a proxy (gRPC-Web), and you cannot read the traffic with `curl`.',
            '**GraphQL** gives clients a single endpoint and lets them ask for exactly the fields they need, even across related objects. It fits many different clients (web, mobile) with different needs. Costs: HTTP caching is harder, you must limit query depth and cost, and a naive resolver per field causes N+1 queries, which batching solves.',
            '**SOAP** is XML with a WSDL contract and the WS-* standards. You meet it in banking, insurance and older enterprise integrations. You will rarely choose it for new work, but you may have to call it.',
          ],
          code: [
            {
              lang: 'protobuf',
              file: 'orders/v1/orders.proto',
              code: `syntax = "proto3";
package orders.v1;

service OrderService {
  rpc GetOrder (GetOrderRequest) returns (Order);
  rpc WatchOrders (WatchRequest) returns (stream Order);   // server streaming
}

message GetOrderRequest { string id = 1; }
message WatchRequest    { string customer = 1; }
message Order {
  string id = 1;
  string customer = 2;
  int64 total_cents = 3;
}`,
            },
            {
              lang: 'graphql',
              file: 'schema.graphqls',
              code: `type Query {
  order(id: ID!): Order
}

type Order {
  id: ID!
  customer: String!
  totalCents: Int!
  lines: [Line!]!
}

type Line {
  sku: String!
  qty: Int!
}`,
            },
            {
              lang: 'java',
              file: 'orders/OrderGraphQlController.java',
              code: `@Controller
class OrderGraphQlController {

    @QueryMapping
    Order order(@Argument String id) {
        return orders.find(id);
    }

    // One call for ALL orders in the response, instead of one query per order (N+1).
    @BatchMapping
    Map<Order, List<Line>> lines(List<Order> orders) {
        return lineService.forOrders(orders);
    }
}`,
            },
          ],
        },
        {
          heading: 'A contract you can generate from',
          paragraphs: [
            '**OpenAPI** describes a REST API in a machine-readable document: paths, parameters, schemas, status codes and security. From it you can render documentation, generate typed clients and servers, and validate requests. Either write the contract first and generate code from it, or generate it from your code; whichever you pick, keep it in version control and check it in CI.',
            'With `springdoc-openapi`, adding one dependency exposes `/v3/api-docs` and an interactive page at `/swagger-ui.html`. Annotate sparingly: good type names and validation annotations already produce most of the contract.',
            'Treat the contract as the source of truth for compatibility. Adding an optional field is safe; removing or renaming one is breaking. A CI step that compares the new spec with the last released one catches breaking changes before a client does.',
          ],
          code: [
            {
              lang: 'xml',
              file: 'pom.xml',
              code: `<dependency>
  <groupId>org.springdoc</groupId>
  <artifactId>springdoc-openapi-starter-webmvc-ui</artifactId>
  <version>2.8.5</version>
</dependency>`,
            },
          ],
          callout: {
            tone: 'tip',
            title: 'Pick by consumer, not fashion',
            body: 'Public or browser clients: REST. Internal, latency-sensitive, many services: gRPC. Several UIs with different data needs: GraphQL. Existing partner that mandates it: SOAP.',
          },
        },
      ],
      quiz: [
        {
          question: 'Which style is the usual choice for typed, low-latency internal service-to-service calls?',
          options: ['SOAP', 'gRPC', 'Plain HTML forms', 'GraphQL subscriptions only'],
          answer: 1,
          explanation:
            'gRPC gives a strict contract, compact binary messages over HTTP/2, streaming and generated clients, which suits internal calls.',
        },
        {
          question: 'How is the N+1 problem in a GraphQL API usually solved?',
          options: [
            'Disabling nested fields',
            'Batching the related lookups, for example with a DataLoader or @BatchMapping',
            'Switching to SOAP',
            'Adding more app instances',
          ],
          answer: 1,
          explanation:
            'A per-field resolver runs once per parent object. Batching collects the parents and loads their children in one query.',
        },
      ],
      takeaways: [
        'REST is the default; gRPC for internal typed calls; GraphQL for varied clients; SOAP only when mandated.',
        'Batch GraphQL resolvers and limit query depth to avoid N+1 and abuse.',
        'Keep an OpenAPI contract in version control and check compatibility in CI.',
      ],
      exercises: [
        {
          title: 'Pick the API style',
          prompt:
            'Choose REST, gRPC, GraphQL or SOAP for each and give the deciding reason: (a) a public API for third-party developers, (b) 40 internal microservices calling each other thousands of times a second, (c) a mobile app and a web app that need very different slices of the same data, (d) a bank partner that supplies a WSDL.',
          hints: [
            'Ask who the consumer is and what they can easily call.',
            'Binary contracts and streaming matter most between your own services.',
            'A mandated contract decides the question for you.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answers.txt',
              code: `(a) REST    - universal, cacheable, easy to try with curl and document with OpenAPI
(b) gRPC    - typed contract, compact binary messages, HTTP/2 streaming, generated clients
(c) GraphQL - each client asks for exactly the fields it needs from one endpoint
(d) SOAP    - the partner defines the contract; generate a client from the WSDL`,
            },
          ],
          explanation:
            'There is no best style, only a best fit for the consumer. Naming the consumer first keeps the decision honest.',
        },
      ],
    },

    {
      id: 'auth-methods',
      title: 'Authentication: sessions, tokens, OAuth 2, OIDC and SAML',
      minutes: 24,
      level: 'Intermediate',
      summary:
        'Basic auth, cookie sessions and bearer tokens, then the standards for delegated access and single sign-on, and how to choose among them.',
      objectives: [
        'Compare basic, session-cookie and token authentication',
        'Explain the OAuth 2 authorization code flow with PKCE',
        'Say how OAuth 2, OpenID Connect and SAML differ',
      ],
      sections: [
        {
          heading: 'Basic, session and token',
          paragraphs: [
            '**Basic authentication** sends `Authorization: Basic base64(user:password)` on every request. Base64 is encoding, not encryption, so it is only acceptable over HTTPS, and it exposes the password on every call. Use it for quick internal tools or scripts, never for end users.',
            'A **session cookie** stores identity on the server and gives the browser an opaque id. It is easy to revoke and well supported, but needs shared session storage across instances and CSRF protection. Set the cookie `HttpOnly`, `Secure` and `SameSite`.',
            'A **bearer token** (often a JWT) is sent as `Authorization: Bearer <token>`. It scales without server-side session storage and works for non-browser clients, but cannot be revoked before it expires unless you add a deny-list, so keep lifetimes short.',
          ],
          code: [
            {
              lang: 'yaml',
              file: 'application.yml',
              code: `server:
  servlet:
    session:
      cookie:
        http-only: true      # JavaScript cannot read it
        secure: true         # only sent over HTTPS
        same-site: strict    # not sent on cross-site requests`,
            },
          ],
        },
        {
          heading: 'OAuth 2, OpenID Connect and SAML',
          paragraphs: [
            '**OAuth 2** is about **delegated authorization**: letting an application act on a user\'s behalf without ever seeing their password. The roles are the resource owner (user), the client (the app), the authorization server (issues tokens) and the resource server (your API). For apps with a user, use the **authorization code flow with PKCE**; for service-to-service calls with no user, use the **client credentials** flow.',
            '**OpenID Connect (OIDC)** is a thin identity layer on top of OAuth 2 that adds an **ID token**, so the app learns who signed in. "Sign in with Google" is OIDC. **SAML** is an older XML-based standard for enterprise single sign-on, common with corporate identity providers.',
            'Do not build your own identity system. Use an identity provider (Keycloak, Auth0, Cognito, Entra ID), validate its tokens in your resource server, and enable multi-factor authentication. Your service then only needs to verify tokens and check permissions.',
          ],
          code: [
            {
              lang: 'text',
              file: 'authorization code + PKCE',
              code: `1. App generates a random code_verifier and sends its hash (code_challenge)
2. App redirects the user to /authorize?response_type=code&client_id=...&code_challenge=...
3. User signs in and consents at the authorization server
4. Server redirects back to the app with ?code=abc
5. App POSTs code + the original code_verifier to /token
6. Server returns access_token (+ id_token for OIDC, + refresh_token)
7. App calls the API with  Authorization: Bearer <access_token>`,
            },
            {
              lang: 'yaml',
              file: 'application.yml',
              code: `spring:
  security:
    oauth2:
      resourceserver:
        jwt:
          issuer-uri: https://auth.example.com/realms/shop   # keys are discovered from here`,
            },
          ],
          callout: {
            tone: 'deep',
            title: 'Why PKCE',
            body: 'Public clients (single-page and mobile apps) cannot keep a secret. PKCE binds the authorization code to a one-time verifier, so a stolen code is useless to an attacker.',
          },
        },
      ],
      quiz: [
        {
          question: 'What does OpenID Connect add on top of OAuth 2?',
          options: [
            'Faster tokens',
            'An identity layer: an ID token that tells the app who signed in',
            'Password hashing',
            'Server-side sessions',
          ],
          answer: 1,
          explanation:
            'OAuth 2 delegates access to resources; OIDC adds authentication, so the client learns the user\'s identity.',
        },
        {
          question: 'Why use PKCE with the authorization code flow?',
          options: [
            'It encrypts the access token',
            'It stops an intercepted authorization code from being redeemed by an attacker, which matters for public clients',
            'It removes the need for HTTPS',
            'It shortens the login page',
          ],
          answer: 1,
          explanation:
            'The code can only be exchanged by whoever holds the original verifier, so interception alone is not enough.',
        },
      ],
      takeaways: [
        'Basic auth only over HTTPS and only for simple tools; sessions for browsers; short-lived tokens for APIs.',
        'OAuth 2 delegates authorization; OIDC adds identity; SAML is enterprise SSO.',
        'Use an identity provider and validate tokens in your service; never build your own login system.',
      ],
      exercises: [
        {
          title: 'Choose the flow',
          prompt:
            'Pick the best mechanism for each: (a) a single-page app where users sign in, (b) a nightly batch job calling an internal API with no user, (c) a customer whose company requires its own corporate login, (d) a developer script calling an internal tool over HTTPS.',
          hints: [
            'Public clients cannot hold a secret.',
            'No user means no consent screen.',
            'Enterprise SSO from a corporate identity provider is often SAML or OIDC.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answers.txt',
              code: `(a) OAuth 2 authorization code flow with PKCE (OIDC for the user identity)
(b) OAuth 2 client credentials flow - the job is the client
(c) SAML or OIDC federation with the customer\'s identity provider
(d) Basic auth over HTTPS is acceptable for a throwaway internal tool; a token is better`,
            },
          ],
          explanation:
            'The question to ask each time is whether a user is involved and whether the client can keep a secret. Those two facts select the flow.',
        },
      ],
    },

    {
      id: 'web-servers-proxies',
      title: 'Web servers, reverse proxies and TLS termination',
      minutes: 22,
      level: 'Intermediate',
      summary:
        'What Nginx, Apache, Caddy and IIS do in front of your Spring Boot app, how to configure a reverse proxy, and how the app learns the real client address and scheme.',
      objectives: [
        'Explain what a reverse proxy does and why it sits in front of the app',
        'Write an Nginx and a Caddy configuration for two backends',
        'Make Spring trust forwarded headers only from the proxy',
      ],
      sections: [
        {
          heading: 'Why something sits in front of your app',
          paragraphs: [
            'Spring Boot embeds Tomcat, so it can speak HTTP directly. In production you still put a **web server or reverse proxy** in front: Nginx, Apache, Caddy, or IIS on Windows. A reverse proxy receives client connections and forwards them to one or more backends, so clients never learn the backends exist (a forward proxy does the opposite, sitting in front of clients).',
            'It earns its place by doing work your app should not: **TLS termination** (decrypting HTTPS and managing certificates), serving static files and compression, buffering slow clients so your threads are not tied up, load balancing across instances, rate limiting, and adding security headers. It is also one place to enforce timeouts and request size limits.',
            'A load balancer and a reverse proxy overlap. A load balancer\'s job is spreading traffic; a reverse proxy adds routing, caching and TLS. Nginx and Caddy do both.',
          ],
          code: [
            {
              lang: 'nginx',
              file: '/etc/nginx/conf.d/api.conf',
              code: `upstream app_backend {
    server 10.0.0.11:8080;
    server 10.0.0.12:8080;
}

server {
    listen 443 ssl;
    http2 on;
    server_name api.example.com;

    ssl_certificate     /etc/letsencrypt/live/api.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.example.com/privkey.pem;

    location /static/ {
        root /var/www;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    location /api/ {
        proxy_pass http://app_backend;
        proxy_set_header Host              $host;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 10s;
    }
}`,
            },
            {
              lang: 'text',
              file: 'Caddyfile',
              code: `api.example.com {
    reverse_proxy 10.0.0.11:8080 10.0.0.12:8080 {
        lb_policy least_conn
        health_uri /actuator/health/readiness
    }
}
# Caddy obtains and renews the TLS certificate automatically.`,
            },
          ],
        },
        {
          heading: 'Behind a proxy, your app sees the proxy',
          paragraphs: [
            'Once TLS ends at the proxy, the connection to your app is plain HTTP from the proxy\'s address. Unless told otherwise, the app thinks every request is `http` from one client, and it builds redirect URLs and logs addresses wrongly. The proxy passes the truth in `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host`.',
            'Tell Spring to honour them with `server.forward-headers-strategy`. Only trust those headers when they come from your own proxy: they are ordinary headers, and a client can send fake ones to spoof its address. Make sure the proxy overwrites them and that the app is not reachable except through it.',
            'Operate the proxy like the critical component it is: set timeouts shorter than your clients\', cap request body size, forward a health check, and keep access logs, because they are often the first place an incident is visible.',
          ],
          code: [
            {
              lang: 'yaml',
              file: 'application.yml',
              code: `server:
  forward-headers-strategy: framework   # use X-Forwarded-* from the proxy
  tomcat:
    remoteip:
      internal-proxies: 10\\.0\\.0\\.\\d+    # only trust headers from these proxy addresses`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'What is TLS termination?',
          options: [
            'Closing a database connection',
            'The proxy decrypts HTTPS from clients and forwards the request to the app, often over plain HTTP inside the network',
            'Deleting expired certificates',
            'Compressing responses',
          ],
          answer: 1,
          explanation:
            'Terminating TLS at the proxy centralises certificates and takes the encryption work off the application.',
        },
        {
          question: 'Why must the app only trust `X-Forwarded-*` headers from its own proxy?',
          options: [
            'They are encrypted',
            'They are ordinary headers a client can forge to spoof its address or scheme',
            'Spring ignores them otherwise',
            'They slow down requests',
          ],
          answer: 1,
          explanation:
            'If the app trusts them from anyone, a client can claim to be any address. Trust is restricted to known proxy addresses.',
        },
      ],
      takeaways: [
        'A reverse proxy handles TLS, static files, buffering, routing and load balancing in front of the app.',
        'Pass real client details with X-Forwarded-* and configure Spring to use them.',
        'Trust forwarded headers only from your proxy, and set timeouts and size limits there.',
      ],
      exercises: [
        {
          title: 'Proxy two backends with Caddy',
          prompt:
            'Write a Caddyfile that serves `shop.example.com` over HTTPS and forwards to backends at `10.0.0.21:8080` and `10.0.0.22:8080`. It should stop sending traffic to an instance that fails `/actuator/health/readiness`, and prefer the instance with the fewest active connections.',
          hints: [
            '`reverse_proxy` accepts several upstreams on one line.',
            '`health_uri` defines the active health check.',
            '`lb_policy least_conn` picks the least busy backend.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'Caddyfile',
              code: `shop.example.com {
    reverse_proxy 10.0.0.21:8080 10.0.0.22:8080 {
        lb_policy least_conn
        health_uri /actuator/health/readiness
        health_interval 5s
    }
}`,
            },
          ],
          explanation:
            'Caddy provisions the certificate for the site name automatically. The active health check removes a failing instance within a few seconds, which is what makes rolling deploys invisible to users.',
        },
      ],
    },

    {
      id: 'web-security',
      title: 'Web security: HTTPS, hashing, CORS, CSP and the OWASP list',
      minutes: 26,
      level: 'Intermediate',
      summary:
        'What TLS gives you, why passwords need slow hashes, the browser protections you configure, and the vulnerability classes that cause most real breaches.',
      objectives: [
        'Explain what HTTPS provides and configure HSTS',
        'Choose a password hash and say why MD5 and plain SHA are wrong',
        'Configure CORS and CSP and recognise the OWASP risk categories',
      ],
      sections: [
        {
          heading: 'HTTPS and hashing',
          paragraphs: [
            '**TLS** (the S in HTTPS) provides confidentiality, integrity and server authentication: nobody on the path can read or alter the traffic, and the certificate proves you reached the real domain. Use TLS 1.2 or 1.3, get certificates automatically from Let\'s Encrypt or your platform, and send an **HSTS** header so browsers refuse plain HTTP to your site.',
            'A **hash** turns data into a fixed-size fingerprint. MD5 and SHA-1 are broken for security purposes: collisions can be produced. SHA-256 is fine for integrity checks and signatures, but it is designed to be fast, which is exactly wrong for **passwords**: an attacker with a stolen table can try billions of guesses a second.',
            'Passwords need a deliberately slow, salted algorithm: **bcrypt**, **scrypt** or **Argon2**. The salt makes every hash unique so precomputed tables are useless, and the cost factor lets you slow down as hardware improves. Use the framework\'s `PasswordEncoder`; never write your own.',
          ],
          code: [
            {
              lang: 'java',
              file: 'security/Passwords.java',
              code: `PasswordEncoder encoder = new BCryptPasswordEncoder(12);   // cost factor, includes a random salt

String stored = encoder.encode(rawPassword);               // store this
boolean ok = encoder.matches(rawPassword, stored);         // verify with matches, never equals`,
            },
          ],
        },
        {
          heading: 'Browser protections you configure',
          paragraphs: [
            '**CORS** lets a server opt in to cross-origin reads. List the exact origins you trust, never `*` together with credentials. Remember it is enforced by the browser: it protects users, not your server, so it is not authorization.',
            '**CSP** (Content Security Policy) tells the browser which sources of scripts and other content are allowed, limiting the damage of an XSS bug. Add HSTS, `X-Content-Type-Options: nosniff` and a `frame-ancestors` rule to stop clickjacking. Spring Security can set all of these.',
            'Cookies carry their own protections: `HttpOnly` hides them from scripts, `Secure` limits them to HTTPS and `SameSite` blocks most cross-site request forgery.',
          ],
          code: [
            {
              lang: 'java',
              file: 'security/WebSecurityConfig.java',
              code: `@Bean
CorsConfigurationSource cors() {
    var config = new CorsConfiguration();
    config.setAllowedOrigins(List.of("https://app.example.com"));
    config.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE"));
    config.setAllowedHeaders(List.of("Authorization", "Content-Type"));
    config.setAllowCredentials(true);
    config.setMaxAge(Duration.ofHours(1));

    var source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/api/**", config);
    return source;
}

// in the SecurityFilterChain:
http.headers(headers -> headers
        .contentSecurityPolicy(csp -> csp.policyDirectives("default-src 'self'"))
        .httpStrictTransportSecurity(hsts -> hsts
                .includeSubDomains(true).maxAgeInSeconds(31_536_000)));`,
            },
          ],
        },
        {
          heading: 'The OWASP Top 10 and server hygiene',
          paragraphs: [
            'The OWASP Top 10 ranks the most common web risks. The 2021 edition lists broken access control, cryptographic failures, injection, insecure design, security misconfiguration, vulnerable and outdated components, identification and authentication failures, software and data integrity failures, logging and monitoring failures, and server-side request forgery. Check the current edition when you study, as the list is revised.',
            'Most of the list is prevented by habits already in this course: parameterised queries stop injection, ownership checks stop broken access control, framework password encoders and TLS cover cryptographic failures, and dependency scanning handles outdated components. Server hygiene finishes the job: patch regularly, run as a non-root user, open only needed ports, avoid default credentials, and keep secrets out of images and repositories.',
          ],
          code: [
            {
              lang: 'java',
              file: 'users/UserLookup.java',
              code: `// VULNERABLE: email = "x' OR '1'='1" returns every row
jdbc.sql("SELECT * FROM users WHERE email = '" + email + "'").query(User.class).list();

// SAFE: the value is sent as a parameter, never parsed as SQL
jdbc.sql("SELECT * FROM users WHERE email = :email")
        .param("email", email)
        .query(User.class).list();`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Why is SHA-256 a poor choice for hashing passwords?',
          options: [
            'It is too slow',
            'It is designed to be fast, so a stolen table can be brute-forced quickly; passwords need a slow salted function such as bcrypt or Argon2',
            'It produces hashes that are too long',
            'It cannot be salted',
          ],
          answer: 1,
          explanation:
            'Speed is a virtue for integrity checks and a flaw for passwords. A tunable cost factor and a per-user salt are what protect leaked hashes.',
        },
        {
          question: 'What is wrong with `Access-Control-Allow-Origin: *` on an API that uses cookies or credentials?',
          options: [
            'Nothing',
            'It is a misconfiguration: credentialed requests should allow only exact, trusted origins',
            'It disables HTTPS',
            'It blocks all browsers',
          ],
          answer: 1,
          explanation:
            'Browsers refuse a wildcard with credentials, and trying to work around it by reflecting any origin lets any site read your users\' data.',
        },
      ],
      takeaways: [
        'Use TLS everywhere with HSTS; hash passwords with bcrypt, scrypt or Argon2 through the framework encoder.',
        'List exact CORS origins and add CSP, HSTS and cookie flags.',
        'Parameterise queries, check ownership, patch and scan dependencies: that covers most of the OWASP list.',
      ],
      exercises: [
        {
          title: 'Repair a login',
          prompt:
            'This login is vulnerable in two ways. Fix **both** and explain each fix in one line.',
          starter: {
            lang: 'java',
            file: 'LoginService.java',
            code: `boolean login(String email, String password) {
    String hash = sha256Hex(password);
    var rows = jdbc.sql("SELECT id FROM users WHERE email = '" + email
            + "' AND password_hash = '" + hash + "'").query().listOfRows();
    return !rows.isEmpty();
}`,
          },
          hints: [
            'One problem is how the query is built; the other is how the password is stored and compared.',
            'Look the user up by email only, then verify the password separately.',
            'BCryptPasswordEncoder.matches compares a raw password with a stored salted hash.',
          ],
          solution: [
            {
              lang: 'java',
              file: 'LoginService.java',
              code: `boolean login(String email, String password) {
    var stored = jdbc.sql("SELECT password_hash FROM users WHERE email = :email")
            .param("email", email)                         // parameter: no SQL injection
            .query(String.class)
            .optional();

    // bcrypt: slow, salted hash; matches() does the comparison
    return stored.isPresent() && encoder.matches(password, stored.get());
}`,
            },
          ],
          explanation:
            'The first fix removes SQL injection. The second replaces a fast, unsalted hash with bcrypt, so a leaked table cannot be cracked cheaply. Real systems also rate-limit attempts and avoid revealing whether the email exists.',
        },
      ],
    },

    {
      id: 'realtime-data',
      title: 'Real-time data: polling, SSE and WebSockets',
      minutes: 22,
      level: 'Intermediate',
      summary:
        'Short polling, long polling, Server-Sent Events and WebSockets: which to pick, how to build the common ones in Spring, and what changes when you run several instances.',
      objectives: [
        'Choose between polling, SSE and WebSockets for a feature',
        'Build an SSE endpoint and a STOMP WebSocket endpoint in Spring',
        'Explain how to fan out messages across multiple app instances',
      ],
      sections: [
        {
          heading: 'Four ways to push data',
          paragraphs: [
            '**Short polling**: the client asks every few seconds. It is trivial, works everywhere and wastes requests when nothing changes. **Long polling**: the client asks and the server holds the request open until there is data or a timeout, then the client asks again. Lower latency, same simple HTTP.',
            '**Server-Sent Events (SSE)** keep one HTTP response open and stream `text/event-stream` messages from server to client, with automatic reconnection in browsers. It is one-way and perfect for notifications, progress bars and live status. **WebSockets** upgrade the connection to a full-duplex channel where both sides send at any time: chat, collaborative editing, multiplayer state.',
            'Choose the simplest that fits. If data only flows server to client, prefer SSE. If both sides talk constantly, use WebSockets. If updates are rare or a 30-second delay is fine, plain polling is cheaper to build and run.',
          ],
          code: [
            {
              lang: 'java',
              file: 'orders/OrderEventsController.java',
              code: `@GetMapping(path = "/api/orders/{id}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
SseEmitter events(@PathVariable String id) {
    var emitter = new SseEmitter(60_000L);        // the browser reconnects after a timeout
    subscribers.add(id, emitter);
    emitter.onCompletion(() -> subscribers.remove(id, emitter));
    emitter.onTimeout(emitter::complete);
    return emitter;
}

// when the order changes:
// emitter.send(SseEmitter.event().name("status").data(update));`,
            },
            {
              lang: 'javascript',
              file: 'client.js',
              code: `const source = new EventSource('/api/orders/42/events');
source.addEventListener('status', (event) => render(JSON.parse(event.data)));`,
            },
            {
              lang: 'java',
              file: 'config/WsConfig.java',
              code: `@Configuration
@EnableWebSocketMessageBroker
class WsConfig implements WebSocketMessageBrokerConfigurer {

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.enableSimpleBroker("/topic");
        registry.setApplicationDestinationPrefixes("/app");
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        registry.addEndpoint("/ws").setAllowedOrigins("https://app.example.com");
    }
}`,
            },
          ],
        },
        {
          heading: 'Running it for real',
          paragraphs: [
            'Long-lived connections change your capacity model. Each open connection holds memory and a file descriptor, so budget for the number of **concurrent connections**, not requests per second. Virtual threads make blocking per-connection code affordable, but the proxy and the operating system still have limits to raise.',
            'With several app instances, a message produced on instance A must reach a user connected to instance B. Put a **pub/sub backplane** (Redis pub/sub, or Kafka) between them: every instance subscribes, and each forwards messages to the connections it holds. The simple in-memory broker above only works on a single instance.',
            'Authenticate during the handshake, because a socket stays open long after a token would have expired: re-check or close on expiry. Send heartbeats so dead connections are noticed, set proxy read timeouts above the heartbeat interval, and limit what a slow client can buffer so it cannot exhaust memory.',
          ],
          callout: {
            tone: 'warn',
            title: 'Do not assume a connection means "online"',
            body: 'Mobile and flaky networks drop connections without telling you. Treat presence as something you refresh with heartbeats and expire, not a flag you set once.',
          },
        },
      ],
      quiz: [
        {
          question: 'When is SSE a better fit than WebSockets?',
          options: [
            'When both sides send frequently',
            'When data flows only from server to client, such as notifications or progress, over plain HTTP with automatic reconnect',
            'When you need binary frames in both directions',
            'When you want to avoid HTTP entirely',
          ],
          answer: 1,
          explanation:
            'SSE is simpler and works through ordinary HTTP infrastructure. WebSockets pay off when the client also sends a lot.',
        },
        {
          question: 'Why does a multi-instance WebSocket service need a pub/sub backplane?',
          options: [
            'To compress frames',
            'A message produced on one instance must reach users connected to other instances, and in-memory brokers are per instance',
            'To avoid TLS',
            'To make connections shorter',
          ],
          answer: 1,
          explanation:
            'Connections are tied to one instance. A shared channel lets every instance deliver to its own clients.',
        },
      ],
      takeaways: [
        'Poll when updates are rare, SSE for server-to-client streams, WebSockets for two-way traffic.',
        'Plan for concurrent connections, heartbeats, handshake authentication and slow clients.',
        'Use a pub/sub backplane to fan messages out across instances.',
      ],
      exercises: [
        {
          title: 'Pick the technique',
          prompt:
            'Choose short polling, long polling, SSE or WebSocket for each and say why: (a) live order status on a tracking page, (b) a collaborative text editor, (c) a dashboard that refreshes every 30 seconds, (d) a chat application, (e) a "your export is ready" notification.',
          hints: [
            'Which direction does the data flow?',
            'A fixed, slow refresh rate does not justify a persistent connection.',
            'One-way notifications are the textbook SSE case.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'answers.txt',
              code: `(a) SSE            - one-way status stream, automatic reconnect
(b) WebSocket      - both sides send edits continuously
(c) Short polling  - 30 s refresh does not need a persistent connection
(d) WebSocket      - two-way, low-latency messages
(e) SSE            - one-way notification (long polling also works with simple infrastructure)`,
            },
          ],
          explanation:
            'The cheapest mechanism that meets the latency need wins. Reaching for WebSockets by default means paying for connection management you may not need.',
        },
      ],
    },
  ],
};
