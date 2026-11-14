import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const awsCognitoSpring: LessonSource = {
  id: 'aws-cognito-spring',
  title: 'Protecting a Spring Boot API with Cognito tokens',
  level: 'Advanced',
  summary:
    'What a resource server must verify on every request (signature, issuer, expiry, token type, client), how to map Cognito groups to Spring roles, and why 401 and 403 mean different things.',
  objectives: [
    'List the checks a resource server performs on a bearer token and the order they matter in',
    'Configure Spring Security as an OAuth2 resource server with a custom decoder and validators',
    'Map the cognito:groups claim to roles and use 401 and 403 correctly',
    'Explain key rotation, token lifetime and revocation trade-offs for stateless APIs',
  ],
  sections: [
    {
      heading: 'What the API has to decide',
      paragraphs: [
        'The previous lesson ended with a client holding an access token. Now the **API** receives it as `Authorization: Bearer <token>` and has to decide: is this token genuine, is it meant for me, is it still valid, who is the caller, and what are they allowed to do? An API that is a **resource server** does this **without calling Cognito on each request**. That is the main benefit of signed tokens: the API fetches Cognito\'s **public keys** once (they are published at the pool\'s **JWKS** address, `<issuer>/.well-known/jwks.json`), caches them, and verifies each token locally with cryptography. There is no session store and no shared state, so any instance of the API can serve any request.',
        'The verification has a fixed list, and skipping any one is a vulnerability. (1) **Signature**: recompute it with the issuer\'s public key (found by the `kid` in the token header); a token whose payload was edited fails here, which is why a forged `cognito:groups: ["admins"]` is rejected. (2) **Issuer** (`iss`): it must equal your user pool\'s issuer exactly, otherwise a token from **any other pool** (or any other identity provider that signs tokens) could be accepted if its signature happened to verify against keys you were told to trust. (3) **Expiry** (`exp`) and not-before: reject expired tokens, allowing a few seconds of clock skew. (4) **Token type** (`token_use`): require `access`, so that an **ID token**, which is a validly signed token from the same pool, cannot be used as an API credential. (5) **Audience or client**: access tokens carry `client_id` (ID tokens carry `aud`); require your own app client, so tokens issued to some unrelated application sharing the pool are refused. Only after all five do you trust the claims.',
        'Then comes **authorisation**, a separate question from authentication. **401 Unauthorized** (confusingly named) means "I do not know who you are": no token, a bad token, an expired token. **403 Forbidden** means "I know who you are, and you may not do this": a valid token without the needed role. Returning the right one matters to clients (a 401 should trigger a token refresh or a login, a 403 should not) and to security reviews. The decision comes from the verified claims: scopes, or **groups**, which Spring turns into authorities.',
      ],
    },
    {
      heading: 'Spring Security as a resource server',
      paragraphs: [
        'Spring Boot makes the common case small. With `spring-boot-starter-oauth2-resource-server` on the classpath and one property, `spring.security.oauth2.resourceserver.jwt.issuer-uri=https://cognito-idp.<region>.amazonaws.com/<poolId>`, Spring fetches the issuer\'s discovery document, finds the JWKS, and validates signature, expiry and issuer for you. That is a good default. It does **not** check `token_use` or `client_id`, which is why the lab has you configure the decoder yourself: you build a `NimbusJwtDecoder` from the JWKS address and attach a `DelegatingOAuth2TokenValidator` that combines the default validators (timestamp and issuer) with your two extra checks. Each validator returns success or a failure with a reason, and any failure produces a 401.',
        'The filter chain then states the rules. `permitAll` for public endpoints, `hasRole("admins")` for admin paths, `authenticated()` for everything else; **stateless** sessions because the token is the only credential and no cookie session exists; and CSRF protection **off** for this API, because CSRF attacks rely on the browser attaching a cookie automatically, and a bearer token in a header is never attached automatically (if you ever switch the API to cookie-based auth, switch CSRF protection back on). Roles come from a `JwtAuthenticationConverter`: read the `cognito:groups` claim (null when the user is in no group) and turn each group into an authority named `ROLE_<group>`, because `hasRole("admins")` checks for `ROLE_admins`. Note the claim is a list of strings, and Cognito group names are case-sensitive.',
        'Controllers then receive the verified token as `@AuthenticationPrincipal Jwt jwt` and read `username`, `sub` or any claim. Prefer authorisation at the **filter chain or method level** (`@PreAuthorize("hasRole(\'admins\')")`) over `if` statements scattered in controllers, so the rules can be read in one place and tested. And test with **real tokens** from the identity provider (as the lab does), not by hand-making tokens or turning security off, so that the signature, issuer and claim checks are genuinely exercised: the interesting tests are the failures (a garbage token, an ID token, a token from another pool, an edited token).',
      ],
      code: [
        {
          lang: 'java',
          file: 'SecurityConfig.java',
          code: `@Bean
SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
    http.authorizeHttpRequests(a -> a
            .requestMatchers("/api/public").permitAll()
            .requestMatchers("/api/admin/**").hasRole("admins")          // needs the authority ROLE_admins
            .anyRequest().authenticated())
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .csrf(AbstractHttpConfigurer::disable)                            // bearer tokens are not sent automatically
        .oauth2ResourceServer(o -> o.jwt(j -> j.jwtAuthenticationConverter(groupsToRoles())));
    return http.build();
}

@Bean
JwtDecoder jwtDecoder(String issuer, String clientId) {
    NimbusJwtDecoder decoder = NimbusJwtDecoder.withJwkSetUri(issuer + "/.well-known/jwks.json").build();   // signature + expiry
    decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
        JwtValidators.createDefaultWithIssuer(issuer),                    // issuer
        tokenUseIsAccess,                                                 // not an ID token
        clientIdMatches));                                                // issued to MY app client
    return decoder;
}`,
        },
      ],
      walkthrough: {
        title: 'Seven requests, seven outcomes',
        steps: [
          '`GET /api/public` with no token: the rule says `permitAll`, so the answer is **200**. No token is needed or looked at.',
          '`GET /api/me` with no `Authorization` header: the rule needs authentication and there is none, so **401**.',
          '`GET /api/me` with `Bearer garbage`: the decoder cannot parse it as a JWT, so **401**. The same happens if the token is well-formed but its **signature does not verify**, for example because someone edited the payload to add `admins` to the groups.',
          '`GET /api/me` with an **ID token** from the right pool: the signature and issuer are fine, but the `token_use` validator sees `id`, not `access`, so **401**. A token that is validly signed is still not necessarily a valid credential for this API.',
          '`GET /api/me` with a genuine **access token**: all five checks pass and the controller reads `username` from the verified claims. **200**.',
          '`GET /api/admin/report` with an access token for an ordinary user: authenticated, but the authorities contain no `ROLE_admins`, so **403**. The same user, after being added to the `admins` group **and logging in again**, carries `cognito:groups: ["admins"]` and gets **200**. The old token still gets 403 until it expires.',
          'An access token for the same user issued to a **different app client**, or a token from a **different user pool**, fails the client or issuer check: **401**. The API trusts exactly one issuer and one client.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Validly signed is not the same as valid for this API',
        body: 'A signature proves who issued a token, not that it was meant for you. Always check the issuer, the token type and the client or audience as well, or a token issued for another purpose becomes a key to your API.',
      },
    },
    {
      heading: 'Keys, lifetimes and revocation',
      paragraphs: [
        'Because the API verifies locally, three operational questions follow. **Key rotation**: identity providers rotate their signing keys, and the JWKS lists the current ones. A good decoder **caches** the key set (so each request is not a network call) and **refetches** when it sees a `kid` it does not know; Spring\'s Nimbus decoder does this. If your JWKS fetch fails at startup or during rotation, requests fail, so make the dependency visible in monitoring.',
        '**Revocation** is the price of stateless tokens: once issued, an access token is valid until it expires, even if the user is deleted, disabled or removed from a group. The mitigations are **short access token lifetimes** (minutes to an hour), refresh tokens that you can revoke (so the user cannot get new access tokens), and, for the rare case of needing immediate cut-off, a small deny-list of token ids (`jti`) or user ids checked on each request, which gives back some state in exchange for control. Choose the lifetime from the damage a stolen token could do: an admin API deserves five minutes, a read-only dashboard can live with an hour.',
        'Finally, think about **where trust ends**. The API trusts the identity provider\'s signature; it should still apply its own **authorisation on the data**: a valid user may only read **their own** orders, which means checking the `sub` against the order owner, not just checking that a token is present. Role checks answer "may this kind of user call this endpoint?", ownership checks answer "may this user touch this record?", and most real authorisation bugs are missing ownership checks, not missing authentication.',
      ],
    },
  ],
  takeaways: [
    'A resource server verifies tokens locally with the issuer\'s published JWKS, so it needs no session store and no call to Cognito per request.',
    'Verify signature, issuer, expiry, token type (access, not ID) and client or audience; skipping one is a vulnerability.',
    '401 means unauthenticated (no or bad token); 403 means authenticated but not allowed.',
    'In Spring: an oauth2ResourceServer jwt decoder with extra validators, stateless sessions, CSRF off for bearer-token APIs, and a converter from cognito:groups to ROLE_ authorities.',
    'Group changes reach the API only with newly issued tokens; keep access tokens short-lived and refresh tokens revocable.',
    'Authorise on data as well as endpoints: check that the token\'s sub owns the record.',
  ],
  exercises: [
    {
      title: 'Find the holes',
      prompt:
        'An API accepts any JWT whose signature verifies against Cognito\'s keys, then reads the `cognito:groups` claim to grant admin rights. List what could go wrong, for example with an ID token, a token from another app client in the same pool, a token from a different pool, a user removed from a group an hour ago, and an ordinary user who requests `/api/orders/17` belonging to someone else. Give the missing check for each, then run the lab.',
      hints: [
        'Which claims identify the type of token and the app it was issued to?',
        'What does an old token still say after a group change?',
        'Is a role check enough to protect one customer\'s data from another?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `ID token:                 validly signed, groups included -> require token_use = access.
Other app client (same pool): validly signed -> require client_id (or aud) to equal your client.
Different pool:           would only pass if its keys were trusted; pin the issuer and fetch keys only from that issuer.
Removed from group:       the old token still lists the group until it expires -> short access token lifetime, revoke refresh tokens,
                          deny-list for urgent cases.
Someone else's order:     a role check is not an ownership check -> compare the verified sub with the order's owner (and return 404 or 403).
Also: expiry and issuer checks, stateless sessions, and tests that use real tokens for each failure.`,
        },
      ],
      explanation:
        'Each hole is a claim that was signed but not checked. The fix is always to state what a valid token for this API looks like and reject everything else.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'A Spring Boot API protected by Cognito tokens: a JWT decoder that verifies the signature and issuer and also requires an access token for your own app client, a group-to-role mapping, and rules that give 401, 403 and 200 in the right places, tested with real tokens.',
    minutes: 55,
    steps: [
      'Start the emulator and run `./lab aws-cognito-spring`. The test starts the API on a random port with a freshly created user pool, logs users in through the previous lab\'s `AuthService`, and calls the API over HTTP with real tokens.',
      'In `SecurityConfig.filterChain` allow `/api/public` for everyone, require the role `admins` for `/api/admin/**` and authentication for the rest, make sessions stateless, switch CSRF protection off and enable the JWT resource server with your converter.',
      '`jwtDecoder` builds a `NimbusJwtDecoder` from the issuer\'s JWKS address and installs a `DelegatingOAuth2TokenValidator` of the default issuer validator plus two checks of your own: `token_use` must be `access`, and `client_id` must equal the configured app client.',
      '`groupsToRoles` converts the `cognito:groups` claim (possibly absent) into `ROLE_<group>` authorities. The tests cover missing, garbage, edited and ID tokens, other app clients and pools, ordinary users versus admins, and a group change that only takes effect at the next login.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'An API accepts a bearer token whose signature verifies. Which extra check stops an ID token from being used as an API credential?',
      [
        'Require token_use to be access',
        'Require the token to be short',
        'Require the user to be confirmed',
        'Require the refresh token as well',
      ],
      0,
      'ID tokens are validly signed by the same pool. Only the token_use claim distinguishes them from access tokens, so the API must require access.',
    ),
    q(
      'Spot the bug',
      'A valid user without admin rights receives a 401 from the admin endpoint, and the client keeps trying to refresh their token. What is the likely mistake?',
      [
        'The decoder is not stateless',
        'It returns 401 where 403 fits',
        'The signature key is too short',
        'The converter lowercases groups',
      ],
      1,
      'A caller who is identified but not permitted should get 403. Returning 401 tells the client the credentials are bad, so it needlessly refreshes and retries.',
      `http.authorizeHttpRequests(a -> a.requestMatchers("/api/admin/**").hasRole("admins"))
    .exceptionHandling(e -> e.accessDeniedHandler((req, res, ex) -> res.setStatus(401)));   // should be 403`,
    ),
    q(
      'Predict the output',
      'A user\'s access token is edited so its payload lists the group admins, but the signature part is unchanged. What status does the API return for /api/admin/report?',
      ['200', '401', '403', '500'],
      1,
      'The signature no longer matches the edited payload, so token verification fails and the request is unauthenticated: 401. It never reaches the role check that would have returned 200 or 403.',
    ),
    q(
      undefined,
      'A user is removed from the admins group. Their one-hour access token was issued 20 minutes ago. What can the user still do?',
      [
        'Nothing, tokens update instantly',
        'Use admin endpoints until it expires',
        'Use admin endpoints for ten minutes',
        'Only call public endpoints now',
      ],
      1,
      'Access tokens are signed snapshots that the API verifies locally, so the old group claim stays valid until expiry. Short lifetimes, revocable refresh tokens and a deny-list limit the exposure.',
    ),
    q(
      undefined,
      'Why can the bearer-token API switch CSRF protection off?',
      [
        'Tokens are encrypted on the wire',
        'Browsers do not auto-send the header',
        'CSRF only affects database writes',
        'Spring handles it in the decoder',
      ],
      1,
      'CSRF abuses the browser attaching cookies automatically. A bearer token must be added by script to the Authorization header, so another site cannot make the browser send it.',
    ),
  ],
  recall: [
    {
      prompt: 'List the checks a resource server performs on a bearer token.',
      answer:
        'Signature (with the issuer\'s public key from the JWKS, chosen by kid), issuer equal to your pool, expiry and not-before, token type access (not an ID token), and client_id or audience equal to your app client. Only then trust the claims; then authorise from groups or scopes, and check ownership of the data.',
    },
    {
      prompt: 'Describe the Spring Security setup for a Cognito-protected API.',
      answer:
        'Resource-server dependency, a NimbusJwtDecoder from the issuer\'s JWKS with a DelegatingOAuth2TokenValidator (default issuer and timestamp checks plus token_use and client_id), a filter chain with permitAll, hasRole and authenticated rules, stateless sessions and CSRF off for bearer tokens, and a JwtAuthenticationConverter mapping cognito:groups to ROLE_ authorities.',
    },
    {
      prompt: 'Explain 401 versus 403 and the revocation trade-off.',
      answer:
        '401 means the caller is not authenticated (missing, malformed, expired, wrongly signed or wrong-type token); 403 means authenticated but not permitted. Because tokens are verified locally and signed, an issued token stays valid until it expires even if the user is removed from a group, so use short access token lifetimes, revocable refresh tokens and, if needed, a deny-list.',
    },
  ],
};
