import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const authFrontend: LessonSource = {
  id: 'prod-auth-frontend',
  title: 'Authentication in the browser: sessions, OAuth, passkeys and UX',
  level: 'Advanced',
  summary:
    'How sign-in actually works for a web app, why tokens in the browser are risky, the OAuth and OpenID Connect code flow with PKCE, the backend-for-frontend pattern, passkeys and multi-factor sign-in, and the interface choices that make authentication both safer and easier.',
  objectives: [
    'Compare cookie sessions, bearer tokens and the backend-for-frontend pattern, and where each stores credentials',
    'Describe the authorization code flow with PKCE and why the implicit flow is obsolete',
    'Design sign-in, sign-out and recovery flows that resist enumeration and phishing, including passkeys',
  ],
  sections: [
    {
      heading: 'Where the credential lives',
      paragraphs: [
        'After a user proves who they are, the browser needs to **prove it again on every request**. Three designs dominate, and the difference is mainly **where the credential is stored and who can read it**. A **cookie session**: the server keeps a session record, and the browser holds only an opaque id in an `HttpOnly`, `Secure`, `SameSite` cookie. Scripts cannot read it, so XSS cannot steal it, and the server can revoke it instantly. The cost is that you must defend against CSRF, as the previous lesson showed. A **bearer token in JavaScript**: the page stores an access token (often a JWT) and sends it in an `Authorization` header. There is no CSRF, but **any XSS can steal the token**, wherever you keep it (`localStorage`, `sessionStorage` or a variable), and a stolen token works from anywhere until it expires.',
        'The third design, the **backend for frontend (BFF)**, combines the strengths. A small server component, which in a Next.js app is simply your server code, performs the OAuth login and holds the access and refresh tokens **on the server**. The browser gets only a session cookie for the BFF, and the BFF calls the APIs on its behalf. No token ever reaches JavaScript, so XSS cannot exfiltrate it, and the usual CSRF defences apply to one place. This is the pattern current security guidance for browser apps favours, and it fits naturally with Server Components and Server Actions.',
        'Two practical rules follow. **Do not roll your own** password storage, session management or token signing: use a mature library or a hosted identity provider, since subtle mistakes there are costly. And **short-lived access** beats long-lived access: a token that expires in minutes limits what a theft is worth, with a **refresh token** (rotated on each use and revoked on reuse) renewing it, ideally held server-side.',
      ],
    },
    {
      heading: 'OAuth 2.0, OpenID Connect and PKCE',
      paragraphs: [
        'When you add "Sign in with Google" or connect to your company\'s identity provider, you use **OpenID Connect (OIDC)**, an identity layer on top of **OAuth 2.0**. OAuth answers "may this app call that API on the user\'s behalf?" and OIDC adds "who is this user?", delivering an **ID token** that carries the identity. The flow that is right for web and single-page apps is the **authorization code flow with PKCE** (pronounced "pixy", Proof Key for Code Exchange).',
        'The steps: your app generates a random secret, the **code verifier**, and sends its hash, the **code challenge**, in the authorisation request that redirects the user to the identity provider. The user signs in **there**, on the provider\'s own page, not in a form of yours, which is the point. The provider redirects back to your app with a short-lived **authorisation code**. Your app (or its backend) sends that code **plus the original verifier** to the token endpoint, which checks that the verifier matches the earlier challenge, and returns tokens. Because an attacker who steals the code from the redirect does not know the verifier, the code is useless to them. Also send a random **`state`** value and check it when the user returns, to defeat CSRF on the callback, and validate the **redirect URI** exactly.',
        'The older **implicit flow**, which returned tokens directly in the URL fragment, is **obsolete and discouraged**: tokens leak through history, referrers and logs. Use the code flow with PKCE, and let a well-maintained library such as Auth.js or your provider\'s SDK implement it, since the details (state, nonce, redirect validation, token verification) are easy to get wrong by hand.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'pkce.ts',
          code: `// What a PKCE client does (a library normally does this for you)
function base64url(bytes: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
}

export async function startLogin() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)).buffer);   // secret, kept by the app
  const challenge = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = base64url(crypto.getRandomValues(new Uint8Array(16)).buffer);

  sessionStorage.setItem('pkce_verifier', verifier);      // only needed until the callback
  sessionStorage.setItem('oauth_state', state);

  const url = new URL('https://idp.example.com/authorize');
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: 'my-spa',
    redirect_uri: 'https://app.example.com/callback',
    scope: 'openid profile email',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  }).toString();
  location.assign(url.toString());                         // the user signs in on the provider's page
}

// On /callback: check state, then exchange code + verifier for tokens (best done on the server)
// if (params.get('state') !== sessionStorage.getItem('oauth_state')) throw new Error('Bad state');
// POST token endpoint: grant_type=authorization_code, code, redirect_uri, client_id, code_verifier`,
        },
      ],
      walkthrough: {
        title: 'Signing in with PKCE, step by step',
        steps: [
          'The user clicks "Sign in". The app creates a random `code_verifier`, hashes it into a `code_challenge`, and creates a random `state`.',
          'It redirects to the identity provider with the challenge and state. The user enters their password, or uses a passkey, on the provider\'s own domain.',
          'The provider redirects back to the app\'s callback URL with a short-lived `code` and the same `state`.',
          'The app checks that `state` matches the one it stored, which shows that the callback belongs to the login it started.',
          'It sends the `code` and the original `code_verifier` to the token endpoint. The provider hashes the verifier and compares it with the challenge.',
          'They match, so the provider returns tokens. An attacker who intercepted only the code could not complete this step, because they lack the verifier.',
        ],
      },
    },
    {
      heading: 'Passwords, MFA and passkeys',
      paragraphs: [
        'Passwords are the weakest link: they are reused, guessed, phished and leaked. **Multi-factor authentication (MFA)** adds a second proof, but not all factors are equal. SMS codes can be intercepted or phished through SIM swapping, authenticator-app codes can be phished by a convincing fake site that relays them, and **security keys and passkeys** are the strong options. **Passkeys**, built on the **WebAuthn** standard, replace the password with a cryptographic key pair: the private key stays on the user\'s device (or in their password manager), and the site stores only the public key. Signing in means unlocking the device with a fingerprint, face or PIN.',
        'What makes passkeys important is that they are **phishing-resistant**: the browser binds the credential to the real domain, so it will not respond on a look-alike site, and there is **no shared secret** to leak from your database. They are also easier for users, with no password to remember or type. In the browser you call `navigator.credentials.create()` to register and `navigator.credentials.get()` to authenticate, but the server side (challenge generation, signature verification, credential storage) is intricate, so use a library or an identity provider that supports it. Offer passkeys alongside passwords at first, and keep a secure recovery path.',
        'Whatever the factor, design the **password flow** well. Let password managers work with correct `autocomplete` values (`username`, `current-password`, `new-password`, `one-time-code`), allow **paste**, do not impose arbitrary composition rules but do require a decent length and check against **breached password lists**, offer a **show password** toggle, and never silently truncate. Hash passwords on the server with a slow algorithm such as Argon2id, bcrypt or scrypt.',
      ],
    },
    {
      heading: 'Flows that do not leak, and the limits of the client',
      paragraphs: [
        'Several details of the **interface** affect security. **Do not reveal whether an account exists.** A login error such as "no user with that email" lets an attacker enumerate your users, so use one message for both cases ("Email or password is incorrect"), and the same wording and timing for "forgot password" ("If an account exists, we have sent an email"). **Rate-limit** attempts per account and per address, with backoff or a challenge after repeated failures, to resist credential stuffing, where attackers try passwords leaked elsewhere. **Rotate** the session identifier at login (against session fixation), set an **idle and absolute expiry**, and make **logout** revoke the session on the server, not only delete a cookie in the browser.',
        'The recovery path is often the weakest part: a "reset password" email is effectively a password, so make the links **single-use, short-lived and unguessable**, require re-authentication for sensitive changes (email, password, payment details), and notify the user by email when security settings change. Treat **account linking** carefully so that an unverified email from one provider cannot take over an account created with another.',
        'Finally, understand what client-side checks are **not**. Hiding the "Admin" menu from non-admins, redirecting unauthenticated users in a **route guard**, or disabling a button are **user experience**, not security. Anyone can call your API directly, change JavaScript in the browser, or edit local state. **Every authorisation decision must be enforced on the server**, on every request, for every resource, as the Next.js lesson showed. Build the client to handle `401` (send to sign in, once) and `403` (show a clear "you do not have access") globally, and keep secrets and permissions out of the bundle.',
      ],
      callout: {
        tone: 'warn',
        title: 'The client is not a trust boundary',
        body: 'A hidden menu or a guarded route only guides honest users. Authorise on the server for every request, and never put secrets, API keys or role checks that matter into code that ships to the browser.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read the IETF guidance on [OAuth 2.0 for browser-based apps](https://datatracker.ietf.org/doc/draft-ietf-oauth-browser-based-apps/), the explanation of [PKCE](https://oauth.net/2/pkce/) and [how OpenID Connect works](https://openid.net/developers/how-connect-works/). For passkeys see [passkeys.dev](https://passkeys.dev/) and the MDN [Web Authentication API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Authentication_API). The OWASP [authentication cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) and [forgot password cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) list the details, and [Auth.js](https://authjs.dev/) is one library that implements these flows.',
      ],
    },
  ],
  takeaways: [
    'An HttpOnly session cookie resists XSS theft but needs CSRF defences; a script-readable token is exposed to XSS.',
    'The backend-for-frontend pattern keeps tokens on the server and gives the browser only a session cookie.',
    'Use the authorization code flow with PKCE and a state check; the implicit flow is obsolete.',
    'Passkeys (WebAuthn) are phishing-resistant and leave no shared secret to leak; offer them with a recovery path.',
    'Use identical messages and timing so login and reset do not reveal which accounts exist; rate-limit attempts.',
    'Hiding UI and route guards are UX only; enforce authorisation on the server for every request.',
  ],
  recall: [
    {
      prompt: 'Why does the backend-for-frontend pattern improve security?',
      answer: 'Tokens stay on the server and the browser holds only a session cookie, so XSS cannot steal an access or refresh token.',
    },
    {
      prompt: 'What problem does PKCE solve?',
      answer: 'An attacker who steals the authorisation code from the redirect cannot exchange it, because they lack the secret verifier that matches the original challenge.',
    },
    {
      prompt: 'Why are passkeys phishing-resistant?',
      answer: 'The credential is bound to the real domain by the browser, so it will not work on a look-alike site, and there is no shared secret to type or leak.',
    },
    {
      prompt: 'Why is a route guard not a security control?',
      answer: 'It runs in the user\'s browser, which they control, so it only guides honest users. The server must authorise every request itself.',
    },
  ],
  exercises: [
    {
      title: 'Review a sign-in design',
      prompt:
        'A team describes their authentication below. List every weakness (at least seven), the attack it enables and the fix, then describe the improved design: where tokens live, which OAuth flow, how passwords, MFA and recovery work.',
      starter: {
        lang: 'text',
        file: 'design.txt',
        code: `- The SPA uses the OAuth implicit flow and stores the access token in localStorage (valid 30 days).
- Login errors say "No account with that email" or "Wrong password".
- "Forgot password" says "Email not found" when it is not found. The reset link never expires.
- Unlimited password attempts. Passwords hashed with MD5. Pasting into password fields is blocked.
- Only SMS codes are offered for MFA.
- Logout deletes the token from localStorage in the browser.
- The /admin route is protected by a React route guard; the API trusts a role claim sent by the client.`,
      },
      hints: [
        'What can XSS do to a token in localStorage, and how long is it useful?',
        'What do the different error messages let an attacker do?',
        'Which check runs on the server, and which only in the browser?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. Implicit flow and localStorage: tokens leak through URLs and any XSS steals a 30 day token. Use the code flow
   with PKCE and a BFF so tokens stay on the server; the browser gets an HttpOnly, Secure, SameSite session cookie.
   Keep access tokens short-lived and rotate refresh tokens server-side.
2. Different login errors enumerate accounts. Use one message ("Email or password is incorrect") and similar timing.
3. Reset flow leaks existence and the link never expires. Say "If an account exists, we sent an email", use
   single-use, short-lived, unguessable links, and notify the user of the change.
4. Unlimited attempts allow credential stuffing. Rate-limit per account and address, add backoff or a challenge.
5. MD5 is a fast, broken hash. Use Argon2id, bcrypt or scrypt with per-user salts.
6. Blocking paste hurts password managers and security. Allow paste and set correct autocomplete values.
7. SMS-only MFA is phishable and open to SIM swapping. Offer passkeys or security keys, and authenticator apps.
8. Logout only in the browser leaves the session valid. Revoke it server-side and rotate ids at login.
9. A route guard is only UX, and trusting a client role claim lets anyone become admin. Authorise on the server
   for every request using server-side session data.

Improved design: OIDC code flow with PKCE through a BFF, HttpOnly session cookie with SameSite and CSRF defences,
passkeys plus authenticator apps for MFA, Argon2id hashing, breached-password checks, uniform error messages,
rate limits, server-side revocation, short idle and absolute expiry, and server-side authorisation everywhere.`,
        },
      ],
      explanation:
        'Each weakness comes from storing or trusting something an attacker can reach in the browser, or from revealing information. The improved design keeps credentials server-side, uses strong factors and enforces authorisation on the server.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A working OIDC sign-in with PKCE against a test identity provider, an HttpOnly session cookie issued by a backend, uniform login errors with rate limiting, and a demonstration that a client-side guard does not protect an API route.',
    minutes: 75,
    steps: [
      'Set up a free test identity provider (or a local one such as Keycloak) and implement the authorization code flow with PKCE using a library, then trace the redirect, the `state` and the token exchange in the Network panel.',
      'Move the token exchange to the server, store the session in an `HttpOnly`, `Secure`, `SameSite` cookie, and verify in the Application panel that JavaScript cannot read it. Implement logout that revokes the server session.',
      'Build a password form with correct `autocomplete`, paste allowed and uniform error messages. Add a per-account rate limit and show the response after repeated failures.',
      'Protect `/admin` only with a React route guard, then call the admin API with `curl` and no role, showing that it succeeds. Fix it by authorising on the server, and add a passkey registration with a library if your provider supports it.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which design keeps access tokens out of JavaScript entirely?',
      [
        'A backend for frontend, tokens on the server',
        'Storing the token in localStorage for later use',
        'Storing the token inside of sessionStorage',
        'Keeping the token in a global page variable',
      ],
      0,
      'With a BFF, the server holds the tokens and the browser has only a session cookie, so injected script has no token to steal.',
    ),
    q(
      undefined,
      'What does PKCE protect against?',
      [
        'A stolen code being exchanged by an attacker',
        'Passwords being typed in too slowly by users',
        'Cookies being sent to the server over plain HTTP',
        'Images being loaded from other websites at all',
      ],
      0,
      'The code can only be exchanged together with the secret verifier that matches the original challenge, so intercepting the redirect alone is not enough.',
    ),
    q(
      'Spot the bug',
      'An attacker can discover which email addresses have accounts. What is the flaw?',
      [
        'The error says no account has that email',
        'The form uses a password input field type',
        'The page is being served to users over HTTPS',
        'The submit button is labelled with Sign in text',
      ],
      0,
      'Distinct messages for unknown email and wrong password let attackers enumerate users. Use one generic message and similar timing for both.',
      `if (!user) return error('No account with that email');\nif (!ok) return error('Wrong password');`,
    ),
    q(
      undefined,
      'Why are passkeys resistant to phishing?',
      [
        'The credential is bound to the real domain',
        'They simply use much longer typed passwords',
        'They are always delivered to users by email',
        'They expire automatically after every minute',
      ],
      0,
      'The browser only releases the credential to the site it was created for, so a look-alike domain cannot obtain it, and there is no shared secret to type.',
    ),
    q(
      'Spot the bug',
      'A user who is not an admin can call the admin API directly. What is wrong?',
      [
        'Only a client-side route guard protects it',
        'The route uses a dynamic segment',
        'The API returns JSON',
        'The page uses a layout file',
      ],
      0,
      'A guard in the browser guides honest users but does not stop direct requests. The server must authorise every request from trusted session data.',
      `// React\nif (user.role !== 'admin') return <Navigate to="/" />;\n// API: GET /api/admin/users returns data for anyone signed in`,
    ),
    q(
      'Which is better',
      'The "forgot password" page must not help attackers find accounts. What should it say?',
      [
        'If an account exists, we have sent an email',
        'No account found for that address',
        'Account found, check your inbox',
        'That address is not registered here',
      ],
      0,
      'A single response for both cases avoids revealing which addresses are registered, so the page cannot be used to enumerate accounts.',
    ),
  ],
};
