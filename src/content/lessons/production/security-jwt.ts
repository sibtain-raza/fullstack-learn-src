import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const securityJwt: LessonSource = {
  id: 'security-jwt',
  title: 'JWT validation and the Spring Security filter chain',
  level: 'Advanced',
  summary:
    'What is inside a JWT, the exact checks a server must make before trusting one, and the classic forgery tricks they defend against. Then how Spring Security applies authentication and authorisation to every request through a chain of filters, and how to write rules that hold up.',
  objectives: [
    'Describe the three parts of a JWT and list the checks required to validate one safely',
    'Explain the `alg: none` and algorithm-confusion attacks and how a strict verifier stops them',
    'Configure a Spring Security resource server and write authorisation rules by role, scope and ownership',
  ],
  sections: [
    {
      heading: 'What is in a JWT',
      paragraphs: [
        'The earlier authentication lesson introduced the bearer token as signed claims that a server can check without a lookup. A **JSON Web Token (JWT)** is the standard format for it: three Base64URL-encoded parts joined by dots, `header.payload.signature`. Nothing in it is secret. The header and payload are merely encoded, and anyone holding the token can read them. What the signature provides is **integrity**: nobody can change the contents without the server noticing.',
        'The **header** says how it was signed: `{"alg":"HS256","typ":"JWT"}`. The **payload** carries the **claims**, statements about the token and its subject. The registered ones you will always meet are `sub` (the subject, usually the user id), `iss` (the issuer: who created it), `aud` (the audience: who it is meant for), `exp` (expiry), `nbf` (not valid before), `iat` (issued at), plus your own such as `roles` or `scope`. The **signature** is computed over `header.payload` using either a shared secret (**HMAC**, HS256: the same key signs and verifies) or a private key (**RSA or EC**, RS256 or ES256: the issuer signs with the private key and every service verifies with the public one, which is why larger systems prefer it).',
        'Because the payload is readable, never put secrets or sensitive personal data in a JWT. And because it cannot be revoked once issued, keep its lifetime short, minutes rather than days, as the authentication lesson explained.',
      ],
      code: [
        {
          lang: 'text',
          file: 'a decoded token',
          code: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9 . eyJzdWIiOiI0MiIsImlzcyI6Imh0dHBzOi8vYXV0aC5leGFtcGxlIiwiYXVkIjoic2hvcC1hcGkiLCJleHAiOjE3NDM...  . 7b3tWc0bX...

header:    { "alg": "HS256", "typ": "JWT" }
payload:   { "sub": "42", "iss": "https://auth.example", "aud": "shop-api",
             "exp": 1743242400, "nbf": 1743241500, "roles": ["USER"] }
signature: HMAC-SHA256( base64url(header) + "." + base64url(payload), secret )`,
        },
      ],
    },
    {
      heading: 'Validate everything, in the right order',
      paragraphs: [
        'Receiving a token and trusting what it says are very different. A server must verify, every time, a fixed list of things, and skipping any one of them is a vulnerability.',
        '**1. The signature.** Recompute it and compare in constant time. Do this **before** looking at any claim, because until the signature checks out the payload is attacker-controlled text. **2. The algorithm.** Decide in your **configuration** which algorithm you accept, and reject any token whose header says otherwise. **3. The issuer** (`iss`) is the one you trust. **4. The audience** (`aud`) includes your service: a token issued for the billing API must not be accepted by the shop API. **5. Time**: `exp` is in the future, and `nbf` (if present) is in the past, allowing a few seconds of clock skew. Only then do you read `sub` and the roles and act on them.',
        'The famous attacks are all about letting the token choose how it is verified. In the **`alg: none`** attack, the header says "this token is unsigned", and a naive library that obeys the header skips verification, so an attacker writes any claims they like with an empty signature. In **algorithm confusion**, a server expecting RS256 (public-key) is sent a token claiming HS256 and signed with its own **public key** as if it were an HMAC secret, which the attacker knows. A verifier that trusts the header\'s `alg` accepts it. Both disappear with one rule: **the verifier, not the token, decides the algorithm.** Use a maintained library (Spring Security\'s resource server uses Nimbus) configured with the algorithm and key, and never write your own verification in production. The lab asks you to write one so that you can see exactly what it does.',
      ],
      walkthrough: {
        title: 'A forged token against a careless and a strict verifier',
        steps: [
          'An attacker has a valid token for a normal user, `{"sub":"42","roles":["USER"]}`. They decode the payload and change it to `{"sub":"42","roles":["ADMIN"]}`, re-encode it, and keep the old signature.',
          'A **strict verifier** recomputes the HMAC over the new `header.payload` with its secret. The result differs from the signature the token carries, so it rejects the token as tampered. Check 1 stopped it.',
          'The attacker tries again with the header changed to `{"alg":"none"}` and an empty signature, hoping the server skips checking.',
          'The careless verifier reads `alg` from the header, finds "none", and treats the token as valid, giving the attacker an administrator. The strict verifier ignores the header\'s choice: its configuration says HS256 only, and a token claiming anything else is rejected before any signature work. Check 2 stopped it.',
          'Next they replay a genuine token that expired last month. Both signatures are fine and the claims are genuine, but check 5 (`exp` in the past) rejects it.',
          'Finally they present a perfectly valid token that was issued for a different service. Check 4 (`aud` must contain this service) rejects it. A token is valid only for the party it was made for.',
        ],
      },
    },
    {
      heading: 'The Spring Security filter chain',
      paragraphs: [
        'Spring Security protects your application with a **chain of servlet filters** that every request passes through before it reaches a controller. Each filter has one job: one reads the bearer token and builds an authentication, one handles CORS, one applies CSRF protection, one writes security headers, and the last decides whether this request is **authorised** for this URL. If a filter rejects the request, your controller never runs.',
        'For an API that accepts JWTs you configure Spring as an **OAuth 2 resource server**. You give it either the issuer URI (it then fetches the issuer\'s public keys and verifies signatures, issuer and expiry for you) or a key. A `SecurityFilterChain` bean states the rules. Because the API is stateless and authenticates through a header and not a cookie, you disable sessions and CSRF protection (CSRF is an attack on cookies that browsers send automatically, and a bearer header is never sent automatically).',
        'Rules are matched **top to bottom and the first match wins**, so write the most specific first and end with `anyRequest().authenticated()` (or `denyAll()`). A rule list that ends by permitting everything, or that omits a catch-all, fails open: the endpoint you forget is public. Security should **fail closed**.',
      ],
      code: [
        {
          lang: 'java',
          file: 'SecurityConfig.java',
          code: `@Configuration
@EnableMethodSecurity                                    // enables @PreAuthorize
class SecurityConfig {

    @Bean
    SecurityFilterChain api(HttpSecurity http) throws Exception {
        return http
            .csrf(csrf -> csrf.disable())                // stateless, header-based: no cookie to forge
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/actuator/health/**", "/public/**").permitAll()
                .requestMatchers(HttpMethod.GET, "/products/**").permitAll()
                .requestMatchers("/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.POST, "/orders").hasAuthority("SCOPE_orders.write")
                .anyRequest().authenticated())           // everything else: logged in, or 401
            .oauth2ResourceServer(oauth -> oauth.jwt(Customizer.withDefaults()))
            .build();
    }
}
// application.yml
// spring.security.oauth2.resourceserver.jwt.issuer-uri: https://auth.example.com/realms/shop`,
        },
      ],
    },
    {
      heading: 'Authorisation: roles, scopes and ownership',
      paragraphs: [
        'Authentication established who the caller is. **Authorisation** decides what they may do, and it comes in three layers that you usually need together.',
        '**Roles and scopes** are coarse, URL- or method-level rules: only admins reach `/admin`, only a token with the `orders.write` scope may create orders. They map to authorities in Spring (`ROLE_ADMIN`, `SCOPE_orders.write`) and are declared in the filter chain or with `@PreAuthorize("hasRole(\'ADMIN\')")` on a service method. They answer "may this kind of caller use this operation?".',
        '**Ownership** is the fine-grained rule that stops one user reading another\'s data, and no role can express it. "This customer may read this order" depends on the data. As the web-security lesson said, it is enforced by looking up objects **by id and owner**, with the owner taken from the authenticated principal (`@AuthenticationPrincipal Jwt jwt`, then `jwt.getSubject()`), never from a request parameter. The same check belongs in the **service layer**, so that the rule holds for every caller, whether HTTP, a message consumer or a scheduled job.',
        '**Least privilege** is the principle behind all three: give each caller, service account and token the smallest set of rights that lets it do its job. Narrow scopes, short lifetimes, a database user that cannot drop tables, a pipeline token that can only deploy. When something is compromised, the damage is limited by what that credential was allowed to do. The practical test is to ask of each new credential: "if this leaked today, what could someone do with it?".',
      ],
      code: [
        {
          lang: 'java',
          file: 'OrderController.java',
          code: `@GetMapping("/orders/{id}")
OrderResponse get(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
    String owner = jwt.getSubject();                      // from the verified token, never from the request
    return orders.findByIdAndOwner(id, owner)             // owner is part of the query
            .map(OrderResponse::from)
            .orElseThrow(() -> new OrderNotFoundException(id));    // 404 whether it is missing or not yours
}

@PreAuthorize("hasAuthority('SCOPE_orders.refund')")      // method-level rule, enforced in the service too
public void refund(long orderId) { ... }`,
        },
      ],
    },
  ],
  takeaways: [
    'A JWT is `header.payload.signature`: readable by anyone, tamper-evident through the signature, so never put secrets in it.',
    'Verify the signature first, then algorithm, issuer, audience and expiry/not-before; only then read the claims.',
    'The verifier decides the algorithm: this stops `alg: none` and public-key-as-HMAC confusion attacks.',
    'Use a maintained library; configure the issuer or key, the algorithm, and the audience.',
    'Spring Security runs a filter chain: rules match top-down, the first wins, and a catch-all must deny.',
    'Authorise by role or scope, by ownership in the query, and grant every credential the least privilege.',
  ],
  exercises: [
    {
      title: 'Which check stops which attack?',
      prompt:
        'For each attack, name the single validation check that stops it, and say what the server would wrongly do without it.\n\n(a) The attacker edits `roles` in the payload and keeps the old signature. (b) The header is changed to `"alg":"none"` with an empty signature. (c) A token issued by a test environment\'s auth server is presented to production. (d) A token from last week\'s session is replayed. (e) A token issued for the billing API is presented to the shop API. (f) A server expecting RS256 receives an HS256 token signed with the server\'s own public key as the secret.',
      hints: [
        'Decide whether the attack alters the token, or presents a genuine token somewhere it does not belong.',
        'Which checks are about who made it, who it is for, and when it is valid?',
        'For (b) and (f), who should decide how the signature is checked?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) Signature check.     Without it the forged ADMIN role is trusted.
(b) Algorithm decided by the verifier, not read from the header. Without it the token is "valid" unsigned.
(c) Issuer (iss) check.  Without it any auth server's tokens are accepted.
(d) Expiry (exp) check.  Without it old tokens work for ever.
(e) Audience (aud) check. Without it a token minted for another service is accepted here.
(f) Same as (b): the configured algorithm (RS256 only) rejects any token claiming HS256.`,
        },
      ],
      explanation:
        'Two groups: (a), (b) and (f) are about whether the token itself is trustworthy, and (c), (d) and (e) are about whether a genuine token is valid here and now. A secure verifier does all of them, every time.',
    },
  ],
  lab: {
    module: 'production',
    goal: 'A strict HS256 JWT signer and verifier: it rejects tampering, `alg: none`, other algorithms, the wrong issuer or audience, and expired or not-yet-valid tokens, using only the JDK and Jackson.',
    minutes: 55,
    steps: [
      'Run `./lab security-jwt`. `JwtSigner.sign` is given so you can see how a token is built; read it: Base64URL (no padding) of the header and payload, then HMAC-SHA256 over `header.payload`.',
      'Implement `JwtVerifier.verify(token)`. Order matters: split into exactly three parts, check the **header\'s algorithm is HS256** (reject anything else, including none), recompute the HMAC and compare with `MessageDigest.isEqual`, and only then parse the payload.',
      'Then the claims: `iss` must equal the configured issuer, `aud` must contain the configured audience (it may be a string or an array), `exp` must be after now, and `nbf`, when present, must not be after now. Allow 5 seconds of clock skew on the time checks.',
      'Every failure throws `InvalidTokenException` with a reason code the tests check. Never throw anything else for bad input: malformed Base64 and JSON are also just invalid tokens.',
      'The last tests are the attacks from the walkthrough: tampered payload, `alg: none`, and a token signed with the wrong key.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'An attacker sends a token whose header says `{"alg":"none"}` and gets administrator access. What is wrong with this verifier?',
      [
        'It checks the expiry too early',
        'It lets the token choose the algorithm',
        'It uses HMAC instead of RSA',
        'It compares the issuer as a string',
      ],
      1,
      'Reading the algorithm from the token\'s own header lets an attacker select "none", which means no signature check. The verifier\'s configuration must decide which algorithm is accepted.',
      `String alg = header.get("alg").asText();
if (alg.equals("none")) {
    return claims;                 // unsigned token: trusted as is
}
verifyWith(alg, token);`,
    ),
    q(
      'Predict the output',
      'A user changes `"roles":["USER"]` to `["ADMIN"]` in the payload of a valid token and sends it with the original signature. What happens at a correct verifier?',
      [
        'The token is accepted as ADMIN',
        'The token is rejected: bad signature',
        'The token is accepted as USER',
        'The server asks for the secret again',
      ],
      1,
      'The signature covers header and payload, so changing one character makes the recomputed HMAC differ from the one in the token and verification fails.',
    ),
    q(
      undefined,
      'Which claim stops a token meant for the billing API from being accepted by the shop API?',
      ['sub', 'iat', 'aud', 'jti'],
      2,
      'The audience claim names who the token is for. Each service must check that its own identifier is in `aud` and reject tokens issued for other services.',
    ),
    q(
      'Which is better',
      'In a `SecurityFilterChain`, which ending for the rule list fails safe?',
      [
        '`anyRequest().permitAll()`',
        'No catch-all rule at all',
        '`anyRequest().authenticated()`',
        '`anyRequest().hasRole("USER")` only',
      ],
      2,
      'Rules are matched top to bottom, and a catch-all that requires authentication means that an endpoint you forgot to list is protected, not public. Security should fail closed.',
    ),
    q(
      'Spot the bug',
      'A signed-in customer can read any other customer\'s order by changing the id. Which fix is correct?',
      [
        'Require the USER role on the endpoint',
        'Look it up by id and token owner',
        'Hide the id in a Base64 string',
        'Move the check into the browser',
      ],
      1,
      'A role cannot express "this order belongs to this user". Take the owner from the verified token and make it part of the lookup, so a different customer\'s order is simply not found.',
      `@GetMapping("/orders/{id}")
Order get(@PathVariable long id) {
    return orders.findById(id).orElseThrow();
}`,
    ),
  ],
  recall: [
    {
      prompt: 'List the checks a server must make on a JWT, in order, and what each defends against.',
      answer:
        'Signature (tampering), algorithm fixed by the verifier (`alg: none` and algorithm confusion), issuer (tokens from untrusted issuers), audience (tokens for other services), expiry and not-before with small clock skew (replay of old or early tokens). Only after all pass are the claims used.',
    },
    {
      prompt: 'Describe the `alg: none` and algorithm-confusion attacks, and the one rule that prevents both.',
      answer:
        'In `alg: none` the header declares the token unsigned and a verifier that obeys it skips verification. In algorithm confusion a token claims HS256 and is signed with the server\'s public key, which the attacker knows, against a server expecting RS256. Both exploit a verifier that trusts the token\'s header; the rule is that the verifier\'s configuration decides the accepted algorithm and key.',
    },
    {
      prompt: 'How do roles, scopes and ownership differ in authorisation, and what is least privilege?',
      answer:
        'Roles and scopes are coarse rules about kinds of caller and operations, declared in the filter chain or with `@PreAuthorize`. Ownership is a data-level rule enforced by querying with the authenticated owner taken from the token, in the service layer. Least privilege means every credential gets only the rights it needs, so a leak does limited damage.',
    },
  ],
};
