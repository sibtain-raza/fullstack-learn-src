import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const authMethods: LessonSource = {
  id: 'auth-methods',
  title: 'Authentication: sessions, tokens, OAuth 2, OIDC and SAML',
  level: 'Intermediate',
  summary:
    'How a server decides who is calling: Basic authentication, cookie sessions and bearer tokens, and then the standards for letting one application act for a user (OAuth 2), learn who they are (OpenID Connect) or sign them in across companies (SAML). The authorization code flow with PKCE is traced step by step.',
  objectives: [
    'Compare Basic, session-cookie and bearer-token authentication, and the trade-off between them',
    'Trace the OAuth 2 authorization code flow with PKCE and say what each parameter prevents',
    'State what OAuth 2, OpenID Connect and SAML are each for',
  ],
  sections: [
    {
      heading: 'Authentication is not authorization',
      paragraphs: [
        'Two questions are easy to blur, and every security mistake in this area starts with doing so. **Authentication** asks "who are you?": verifying an identity, usually with a password or a token. **Authorization** asks "what are you allowed to do?": deciding whether this identity may perform this action on this object. This lesson is about the first. The JWT and web-security lessons return to the second.',
        'Because HTTP is stateless, the server remembers nothing between requests, as the HTTP lesson established. So every request must carry proof of identity again. The methods below differ only in what that proof is, where it is kept, and how the server checks it.',
      ],
    },
    {
      heading: 'Basic, session and token',
      paragraphs: [
        '**Basic authentication** sends `Authorization: Basic base64(user:password)` with every request. Base64 is an encoding, not encryption: anyone who sees the header has the password. That is acceptable only over HTTPS and for simple internal tools or scripts, because the password travels on every call and cannot be revoked without changing it.',
        'A **session** moves the proof out of the request. The user logs in once with a password. The server creates a session record (user id, expiry) in memory or in a store such as Redis, and returns a long random **session id** in a cookie. From then on the browser sends the cookie automatically, and the server looks the id up. Sessions are simple, and you can end one instantly by deleting the record. Their cost is that the server holds state: with several instances the store must be shared. Cookies must be set `HttpOnly` (script cannot read them), `Secure` (HTTPS only) and `SameSite` (limits cross-site sending), and because browsers attach them automatically, cookie-based apps also need **CSRF** protection.',
        'A **bearer token** is the stateless alternative. After login the server returns a token, and the client sends it in `Authorization: Bearer <token>`. If the token is a signed **JWT**, the server can verify it with a key, without any lookup, and it carries claims such as the user id and expiry. That scales neatly across instances and services, and it suits mobile apps and APIs. The price is revocation: a signed token stays valid until it expires, so ending a login early needs extra machinery. Keep access tokens short-lived (minutes) and pair them with a longer-lived refresh token that can be revoked. Where the client stores the token matters too: in a browser, a token in `localStorage` can be stolen by any injected script, which is why many applications keep tokens in `HttpOnly` cookies after all.',
        'The honest summary is a trade-off between state and revocation. Sessions: easy to revoke, need a shared store. Tokens: no lookup, awkward to revoke. For a browser app talking to its own backend, cookie sessions are often the simplest safe choice. For mobile clients and service-to-service calls, tokens fit better.',
      ],
      code: [
        {
          lang: 'text',
          file: 'the three proofs on the wire',
          code: `GET /orders HTTP/1.1
Authorization: Basic YXNoYTpzM2NyZXQ=                  # base64("asha:s3cret"): sent on EVERY request

GET /orders HTTP/1.1
Cookie: SESSION=Zk9rcWx3Qk5ZaE5tYXN0ZXI                # random id; the server looks it up

GET /orders HTTP/1.1
Authorization: Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIi...  # signed claims; verified with a key`,
        },
      ],
    },
    {
      heading: 'OAuth 2: letting an app act for a user',
      paragraphs: [
        'A different problem needs a different tool. A photo-printing site wants to read your photos from a storage service. The naive solution is to give the printing site your storage password, which hands over everything, for ever, with no way to take back just that access. **OAuth 2** solves this: it is a framework for **delegated authorization**. You grant an application limited access to your data, without ever giving it your password, and you can revoke that access later.',
        'It names four roles. The **resource owner** is the user. The **client** is the application asking for access. The **authorization server** authenticates the user, asks for consent, and issues tokens. The **resource server** is the API holding the data, which accepts the access token. In many systems the first two servers are the same product. The client receives an **access token**, which grants specific **scopes** (such as `photos.read`) for a short time, and often a **refresh token** for getting new access tokens without bothering the user again.',
        'The flow to use for a web or mobile application is the **authorization code flow with PKCE**. The "code" in the name is a short-lived, one-time ticket. The client does not receive tokens directly through the browser, where they could leak; it receives a code, and then exchanges the code for tokens in a separate back-channel request.',
      ],
      walkthrough: {
        title: 'Authorization code flow with PKCE, step by step',
        steps: [
          '**Prepare.** The client invents a random secret, the `code_verifier`, and computes `code_challenge = BASE64URL(SHA-256(code_verifier))`. It also makes a random `state` value and remembers both.',
          '**Redirect.** The client sends the user\'s browser to the authorization server: `/authorize?response_type=code&client_id=printer&redirect_uri=https://printer.example/cb&scope=photos.read&state=xyz&code_challenge=...&code_challenge_method=S256`. Only the **challenge** is sent, never the verifier.',
          '**Authenticate and consent.** The user logs in at the authorization server (the client never sees the password) and approves the requested scopes.',
          '**Return the code.** The server redirects the browser back to the registered `redirect_uri` with `?code=abc123&state=xyz`. The client checks that `state` matches what it sent, which defeats forged callbacks (CSRF on the login itself).',
          '**Exchange.** The client calls the token endpoint directly from its back end: `POST /token` with `grant_type=authorization_code`, the `code`, the same `redirect_uri`, its `client_id`, and the **`code_verifier`**.',
          '**Verify.** The server hashes the verifier and compares it with the challenge it stored for that code. It also checks the code is unused and unexpired and that `redirect_uri` and `client_id` match. Only then does it return the access token, once. A thief who intercepted the code in step 4 does not have the verifier, so the code is useless to them.',
        ],
      },
      code: [
        {
          lang: 'text',
          file: 'PKCE in two lines',
          code: `code_verifier  = random 43-128 chars          # kept secret by the client
code_challenge = BASE64URL( SHA-256(code_verifier) )   # sent in the first redirect

# At the token endpoint the server recomputes the hash of the verifier it receives
# and compares it with the challenge it stored when it issued the code.`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'OAuth 2 alone does not tell you who the user is',
        body: 'An access token says "the holder may call this API with these scopes". It is not a statement of identity. Treating "I received a token" as "the user is Asha" is a classic mistake, and the reason OpenID Connect exists.',
      },
    },
    {
      heading: 'OpenID Connect and SAML: knowing who signed in',
      paragraphs: [
        '**OpenID Connect (OIDC)** is a thin identity layer on top of OAuth 2. The same flow is used, with the extra scope `openid`, and the authorization server returns an **ID token** as well: a signed JWT stating who authenticated (`sub`, the stable user id), when, and for which client (`aud`), plus optional profile claims such as email. This is what "Sign in with Google" is. Your application validates the ID token\'s signature, issuer, audience and expiry, and then knows the user\'s identity without ever handling a password.',
        '**SAML** solves the same single-sign-on problem for the enterprise, and is older. It exchanges signed **XML assertions** between an identity provider (the company\'s directory, such as Okta or Azure AD) and a service provider (your app), mostly through browser redirects. You will meet it when a corporate customer wants their employees to log in to your product with company credentials. New designs prefer OIDC, but SAML is entrenched in large organisations, and many products support both.',
        'To choose: signing users in to your own application with a password, use sessions or tokens with a secure password store. Letting users sign in with an existing account, or serving mobile and single-page apps, use OIDC. Letting a third-party application call your API on a user\'s behalf, offer OAuth 2 with scopes. Selling to enterprises, expect to support SAML or OIDC single sign-on. And do not write the protocol yourself: use your framework\'s resource-server and client support (Spring Security) and a mature identity provider, because the security of these flows lives in details such as validating `state`, `aud` and `iss` on every token.',
      ],
    },
  ],
  takeaways: [
    'Authentication proves who you are; authorization decides what you may do.',
    'Basic sends the password on every call; sessions keep state on the server; tokens are stateless but hard to revoke.',
    'OAuth 2 is delegated authorization: an app gets scoped, revocable access without the user\'s password.',
    'In the code flow with PKCE, only the hash of a secret goes out first; the secret itself proves the code belongs to this client.',
    '`state` stops forged callbacks; `redirect_uri` matching stops code theft by redirect.',
    'OIDC adds an ID token to say who the user is; SAML does single sign-on with XML for enterprises.',
  ],
  exercises: [
    {
      title: 'What does an attacker get?',
      prompt:
        'An attacker intercepts the redirect back to the client and obtains `?code=abc123&state=xyz`. For each defence below, say what the attacker can or cannot do with the stolen code when it is **absent**, and what changes when it is **present**.\n\n(a) PKCE (`code_verifier`). (b) A check that the code is used only once. (c) Matching `redirect_uri` at the token endpoint. (d) Verifying `state` on the callback (consider a different attack: the attacker tricks the victim\'s browser into completing a login the attacker started).',
      hints: [
        'What must the attacker present at the token endpoint besides the code?',
        'Who gets the tokens if the legitimate client exchanged the code first?',
        'For (d), whose account does the victim end up logged in to if state is not checked?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) Without PKCE the attacker exchanges the code for tokens (for a public client with no secret).
    With PKCE they also need the code_verifier, which never left the legitimate client: the exchange fails.
(b) Without it the code can be replayed any number of times. With it, a second exchange is rejected,
    and good servers also revoke tokens already issued from a code that is replayed.
(c) Without it a code issued for one redirect could be redeemed in a request naming another. With the
    match, the server only honours the exact registered redirect_uri.
(d) Without state, an attacker can feed the victim a callback carrying the ATTACKER's code, so the victim
    ends up signed in to the attacker's account (login CSRF). With state, the callback must carry the
    value the victim's own browser session created, so a forged callback is rejected.`,
        },
      ],
      explanation:
        'Each parameter closes a different hole: PKCE binds the code to its requester, single use stops replay, redirect matching stops redirection tricks, and state binds the callback to the session that started it.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A small authorization server issues one-time codes bound to a PKCE challenge, and refuses every wrong exchange: wrong verifier, reused code, wrong redirect, wrong client, expired code.',
    minutes: 45,
    steps: [
      'Run `./lab auth-methods`. Start with `Pkce`: `challengeFor(verifier)` is `BASE64URL(SHA-256(verifier))` with no padding. The first test checks the exact value from RFC 7636.',
      'Implement `AuthorizationServer.authorize`: it creates a random code, stores what the code is bound to (client, redirect URI, challenge, expiry from the injected clock) and returns it.',
      'Implement `exchange`: look the code up, remove it so it works only once, then check expiry, client, redirect URI, and the verifier against the stored challenge. Each failure throws `OAuthException` with the error code the tests expect.',
      'Also check `state` handling in `ClientSession`, which remembers the state it sent and rejects a callback with a different one.',
      'Finally implement `BasicAuth.parse`, which decodes an `Authorization: Basic` header and shows how little protection base64 gives.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A user logs in and receives a signed JWT valid for 24 hours. They click "log out everywhere" an hour later. What is the problem for a purely stateless server?',
      [
        'The token stays valid until it expires',
        'The signature fails to verify at once',
        'The user cannot log in again',
        'The token is deleted from the client',
      ],
      0,
      'A stateless server verifies only the signature and expiry, so it has no way to know the user logged out. Short lifetimes, refresh tokens and a revocation list are how this is handled.',
    ),
    q(
      'Which is better',
      'A browser application talks to its own backend and needs easy, immediate logout. Which approach is the simplest safe choice?',
      [
        'A long-lived JWT in localStorage',
        'Basic authentication on every call',
        'A server-side session in an HttpOnly cookie',
        'Passing the password in the URL',
      ],
      2,
      'A session record can be deleted at once, and an `HttpOnly`, `Secure`, `SameSite` cookie keeps the id away from page scripts. A JWT in localStorage can be read by any injected script.',
    ),
    q(
      'Spot the bug',
      'The callback handler below accepts any code that arrives. What attack does it allow?',
      [
        'Forging a login with an attacker\'s code',
        'Reading the user\'s password at login',
        'Guessing the code verifier by brute force',
        'Skipping the token endpoint exchange',
      ],
      0,
      'Without checking `state` against the value the user\'s own session created, an attacker can make the victim\'s browser complete a flow the attacker started, signing the victim in to the attacker\'s account.',
      `@GetMapping("/callback")
String callback(@RequestParam String code, @RequestParam String state) {
    TokenResponse tokens = oauth.exchange(code, codeVerifier, redirectUri);
    session.setUser(tokens.idToken());
    return "redirect:/home";
}`,
    ),
    q(
      undefined,
      'What does PKCE\'s `code_challenge` protect against?',
      [
        'A stolen code being exchanged',
        'Passwords sent without HTTPS',
        'Expired access tokens',
        'Cross-site request forgery',
      ],
      0,
      'The challenge binds the code to the client that started the flow. Only the holder of the matching `code_verifier` can exchange it, so an intercepted code alone is useless.',
    ),
    q(
      undefined,
      'Which standard gives your application a signed statement of who the user is, as part of the same flow as OAuth 2?',
      ['SAML 1.0', 'OpenID Connect', 'Basic authentication', 'WS-Security'],
      1,
      'OpenID Connect adds an ID token (a signed JWT with `sub`, `iss`, `aud` and expiry) to the OAuth 2 code flow. A plain OAuth 2 access token says what may be called, not who the user is.',
    ),
  ],
  recall: [
    {
      prompt: 'Compare Basic, session cookie and bearer token authentication: where is state kept and how is each ended?',
      answer:
        'Basic: no state, password sent on every request, ended only by changing the password. Session cookie: the server keeps a session record behind a random id; ending it is deleting the record, but the store must be shared across instances. Bearer token (JWT): the client holds signed claims and the server keeps nothing, which scales but cannot be revoked before expiry without extra machinery, so tokens are short-lived with a refresh token.',
    },
    {
      prompt: 'Describe the authorization code flow with PKCE and what `state`, `redirect_uri` and the verifier each prevent.',
      answer:
        'The client sends the user to the authorization server with a code challenge (hash of a secret verifier) and a state. After login and consent the server redirects back with a one-time code and the state. The client checks state, then calls the token endpoint with the code and the verifier; the server checks the code is unused and unexpired, redirect_uri and client match, and the verifier hashes to the challenge. State stops forged callbacks, redirect_uri matching stops redeeming a code through another URL, and the verifier makes a stolen code useless.',
    },
    {
      prompt: 'What are OAuth 2, OpenID Connect and SAML each for?',
      answer:
        'OAuth 2: delegated authorization, letting an application act for a user with scoped, revocable access tokens. OpenID Connect: an identity layer on OAuth 2 whose ID token states who authenticated, used for "sign in with" accounts. SAML: older XML-based single sign-on between an identity provider and a service provider, common in enterprise customers.',
    },
  ],
};
