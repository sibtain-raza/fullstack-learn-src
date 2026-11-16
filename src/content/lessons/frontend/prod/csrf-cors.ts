import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const csrfCors: LessonSource = {
  id: 'prod-csrf-cors',
  title: 'CSRF, CORS, cookies and clickjacking',
  level: 'Advanced',
  summary:
    'How other websites can make your users\' browsers send requests to your site, why cookies make that dangerous, how SameSite, tokens and origin checks defend against it, how CORS is commonly misconfigured, and how to stop your pages being framed or messaged unsafely.',
  objectives: [
    'Distinguish same-origin from same-site, and explain how cookies enable cross-site request forgery',
    'Apply layered CSRF defences: SameSite cookies, tokens, origin checks and safe methods',
    'Recognise dangerous CORS configurations and defend against clickjacking and unsafe `postMessage`',
  ],
  sections: [
    {
      heading: 'Origins, sites and why cookies are risky',
      paragraphs: [
        'Two terms look similar and mean different things. An **origin** is the scheme, host and port: `https://app.example.com` and `https://api.example.com` are different origins. A **site** is coarser: the registrable domain plus scheme, so those two are the **same site**, while `https://example.com` and `https://evil.test` are cross-site. The same-origin policy governs what a page may **read** from another origin. **SameSite cookies** and CSRF defences are about **sites**, and about what a browser will **send**.',
        'The key fact behind CSRF: browsers **attach cookies automatically** to every request to the cookie\'s domain, whichever page triggered it. If you are signed in to `bank.example` and then open `evil.test`, a form on that page can submit a POST to `bank.example`, and the browser will include your session cookie. The bank cannot tell the request apart from one you made on purpose. The attacker cannot **read** the response, since the same-origin policy blocks it, but they do not need to: the damage is the **state change**, a transfer, a changed email, a deleted account.',
        'That makes **cross-site request forgery (CSRF)** a problem of ambient authority. It applies to authentication that the browser sends by itself: cookies, and also HTTP basic auth and client certificates. It does **not** apply when the page adds a credential in code, such as an `Authorization: Bearer` header from JavaScript, because a foreign page cannot make your page do that. The trade-off is that a token in JavaScript-readable storage is exposed to XSS, as the previous lesson showed, so most sites keep an `HttpOnly` session cookie and defend against CSRF explicitly.',
      ],
    },
    {
      heading: 'Defending against CSRF in layers',
      paragraphs: [
        'The first layer is the **`SameSite` cookie attribute**. `SameSite=Strict` sends the cookie only for requests that start on your own site. `SameSite=Lax` also sends it on top-level navigations with safe methods (clicking a link to your site) but **not** on cross-site POSTs, form submissions or background requests, and it is the **default in modern browsers** when you set nothing. `SameSite=None` (which requires `Secure`) sends it everywhere, and is needed only for genuinely cross-site embeds. Setting your session cookie to `Lax` or `Strict` blocks the classic attack. Combine it with `HttpOnly` and `Secure`, and with the **`__Host-` prefix** (`__Host-session`), which forces `Secure`, no `Domain` and `Path=/`, so a subdomain cannot overwrite it.',
        'SameSite is not a complete defence. Subdomains count as same-site, so an XSS hole on `blog.example.com` can attack `app.example.com`, and older browsers and some flows behave differently. So add a **second layer**. A **CSRF token** is an unpredictable value the server puts into each form or page and requires on every state-changing request; a foreign site cannot read it, so it cannot forge a valid request. Frameworks implement it as a synchroniser token or a **double-submit cookie**. **Verify the `Origin` header** (or `Referer`) on state-changing requests and reject any that do not match your origin, which is simple and effective. Requiring a **custom header** or **`Content-Type: application/json`** helps too, since a plain cross-site form cannot set them without triggering a CORS preflight.',
        'Finally, follow **method discipline**. A `GET` must never change state, because links, images and prefetching trigger GETs without consent, and SameSite=Lax allows top-level GET navigations. Use POST, PUT, PATCH and DELETE for changes. For especially sensitive actions, such as changing a password or sending money, **re-authenticate** or ask for a confirmation. Modern frameworks such as Next.js apply origin checks to Server Actions, but treat that as a bonus, not the only protection, and keep your own authentication and authorisation checks inside every action.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'session-cookie.ts',
          code: `import { cookies } from 'next/headers';

export async function setSession(token: string) {
  (await cookies()).set('__Host-session', token, {
    httpOnly: true,         // scripts cannot read it (limits XSS damage)
    secure: true,           // HTTPS only
    sameSite: 'lax',        // not sent on cross-site POSTs (blocks classic CSRF)
    path: '/',              // required by the __Host- prefix
    maxAge: 60 * 60 * 24 * 7,
  });
}

// A second layer: verify the Origin on every state-changing request
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const expected = new URL(request.url).origin;
  if (request.method !== 'GET' && request.method !== 'HEAD' && origin !== expected) {
    throw new Response('Forbidden', { status: 403 });
  }
}`,
        },
      ],
      walkthrough: {
        title: 'A CSRF attack, and where each defence stops it',
        steps: [
          'You are signed in to `shop.example`, whose session cookie is sent automatically with requests to that domain.',
          'You open `evil.test`, which contains a hidden form that POSTs to `https://shop.example/account/email` with the attacker\'s address, and submits it with a script.',
          'Without defences, your browser attaches the session cookie, the server sees an authenticated request, and the email is changed.',
          'With `SameSite=Lax`, the browser does **not** attach the cookie to a cross-site POST, so the request arrives unauthenticated and is rejected.',
          'If SameSite did not apply, the missing CSRF token would reject the request, because the attacker\'s page cannot read the token from your pages.',
          'And the `Origin` check would fail too, since the header says `https://evil.test`. Three independent layers each stop the attack.',
        ],
      },
    },
    {
      heading: 'CORS misconfiguration',
      paragraphs: [
        'CORS, from the fetch lesson, is a **relaxation** of the same-origin policy: the server tells the browser which other origins may **read** its responses. It is not authentication and it does not stop requests from being **sent**, which is why it is not a CSRF defence. Its dangers come from misconfiguration. The worst pattern is **reflecting the request\'s `Origin` header** into `Access-Control-Allow-Origin` together with `Access-Control-Allow-Credentials: true`, which lets **any** website read authenticated responses of your users, a complete bypass of the same-origin policy. The spec forbids the wildcard `*` with credentials, which is why developers reach for reflection to "make it work".',
        'Other mistakes: trusting the `null` origin (sent by sandboxed iframes and local files), loose regex or suffix checks (`evil-example.com` matching `example.com`), allowing every method and header, and enabling CORS on endpoints that are not meant to be cross-origin. The safe approach is an **explicit allow-list** of exact origins, `Allow-Credentials` only where you truly need cookies across origins, no wildcard on anything private, a `Vary: Origin` header so that caches do not mix responses, and no CORS headers at all on internal endpoints. Test it: send a request with a hostile `Origin` and confirm it is not echoed back.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'cors.ts',
          code: `const ALLOWED = new Set(['https://app.example.com', 'https://admin.example.com']);   // exact matches only

export function corsHeaders(request: Request): HeadersInit {
  const origin = request.headers.get('origin');
  if (!origin || !ALLOWED.has(origin)) return {};           // no CORS headers for unknown origins
  return {
    'Access-Control-Allow-Origin': origin,                   // an allow-listed origin, not any origin
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',                                          // caches must not share one origin\\'s answer with another
  };
}

// DANGEROUS (do not do this): reflect any origin and allow credentials
// 'Access-Control-Allow-Origin': request.headers.get('origin')!,
// 'Access-Control-Allow-Credentials': 'true',`,
        },
      ],
    },
    {
      heading: 'Clickjacking, postMessage and open redirects',
      paragraphs: [
        '**Clickjacking** loads your page in an invisible iframe on the attacker\'s page, positioned so that the user\'s click on a decoy button lands on your real "Delete account" or "Approve" button. The defence is to forbid framing by untrusted sites: the CSP directive **`frame-ancestors \'none\'`** (or `\'self\'`, or a list of allowed embedders) is the modern way, and the older `X-Frame-Options: DENY` header is the fallback. Do it on every authenticated page. Allow framing only for pages built to be embedded.',
        '**`postMessage`** lets windows talk across origins, and is a frequent source of bugs. When **sending**, always pass the exact `targetOrigin`, never `"*"`, for anything sensitive. When **receiving**, **check `event.origin`** against an allow-list before using the data, and treat `event.data` as untrusted input: validate its shape and never write it to `innerHTML` or `eval` it. A message handler that trusts any sender is an open door for any page that can embed or open yours.',
        'An **open redirect**, such as `/login?next=https://evil.test`, sends users to an attacker\'s site from your trusted domain, which makes phishing convincing and can leak tokens in OAuth flows. Validate redirect targets: accept only **relative paths** that begin with a single `/` and not `//`, or check against an allow-list of hosts. Together with the earlier lessons, these are the browser-side attacks that you can close with a handful of headers and a few lines of validation.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'safe-messaging.ts',
          code: `// Send: name the exact recipient origin
popup.postMessage({ type: 'token-ready' }, 'https://auth.example.com');

// Receive: check who sent it, then validate the data
const TRUSTED = new Set(['https://auth.example.com']);
window.addEventListener('message', (event) => {
  if (!TRUSTED.has(event.origin)) return;                       // ignore every other sender
  const parsed = MessageSchema.safeParse(event.data);           // treat data as untrusted input
  if (!parsed.success) return;
  handle(parsed.data);
});

// Redirect target validation: relative paths only
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return '/';
  return next;
}

// Response headers on authenticated pages
// Content-Security-Policy: frame-ancestors 'none'
// X-Frame-Options: DENY`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'CORS is not a firewall',
        body: 'CORS controls which sites can read your responses, not which requests reach your server. Authenticate and authorise every request on the server, and never rely on an allow-list of origins to protect an endpoint.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'OWASP has cheat sheets on [CSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) and [clickjacking defence](https://cheatsheetseries.owasp.org/cheatsheets/Clickjacking_Defense_Cheat_Sheet.html). web.dev explains [same-site and same-origin](https://web.dev/articles/same-site-same-origin) and [SameSite cookies](https://web.dev/articles/samesite-cookies-explained), and MDN covers [CSRF](https://developer.mozilla.org/en-US/docs/Web/Security/Attacks/CSRF), [Set-Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie), [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS), [`frame-ancestors`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors) and [`postMessage`](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage). The [PortSwigger CSRF labs](https://portswigger.net/web-security/csrf) let you practise.',
      ],
    },
  ],
  takeaways: [
    'Same-origin is scheme, host and port; same-site is the registrable domain. They protect different things.',
    'CSRF works because browsers attach cookies automatically to cross-site requests.',
    'Use `SameSite=Lax` or `Strict`, `HttpOnly`, `Secure` and the `__Host-` prefix for session cookies.',
    'Add a second layer: CSRF tokens, Origin checks or a required custom header, and never change state with GET.',
    'Never reflect arbitrary origins with credentials in CORS; use an exact allow-list and `Vary: Origin`.',
    'Block framing with `frame-ancestors`, check `event.origin` on messages and validate redirect targets.',
  ],
  recall: [
    {
      prompt: 'Why can a malicious site make a forged request that carries your session cookie?',
      answer: 'Browsers attach cookies automatically to every request to the cookie\'s domain, regardless of which page triggered the request.',
    },
    {
      prompt: 'What does `SameSite=Lax` do for cross-site requests?',
      answer: 'The cookie is not sent on cross-site POSTs, forms or background requests, only on top-level navigations with safe methods, which blocks classic CSRF.',
    },
    {
      prompt: 'Why is reflecting the Origin header with credentials allowed dangerous?',
      answer: 'It lets any website read authenticated responses for your users, which defeats the same-origin policy entirely.',
    },
    {
      prompt: 'What defends against clickjacking?',
      answer: 'The CSP directive `frame-ancestors` (or `X-Frame-Options` as a fallback), which stops untrusted sites from framing your pages.',
    },
  ],
  exercises: [
    {
      title: 'Audit an API for request forgery and CORS holes',
      prompt:
        'Review the setup below. List every vulnerability (at least six), the attack that each enables, and the fix. Then write the corrected cookie settings, CORS function and message handler.',
      starter: {
        lang: 'text',
        file: 'exercise.txt',
        code: `Set-Cookie: session=abc123; Path=/; Domain=example.com; SameSite=None
GET /account/delete?confirm=1 deletes the account.
CORS: Access-Control-Allow-Origin: <whatever the Origin header said>; Access-Control-Allow-Credentials: true
No CSRF token. No frame-ancestors or X-Frame-Options.
window.addEventListener('message', (e) => { eval(e.data.code); });
GET /login?next=<any URL> redirects to that URL after sign in.`,
      },
      hints: [
        'Which items let other sites make requests with the user\'s cookie, and which let them read responses?',
        'Which method changes state here?',
        'What does the message handler trust?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. Cookie: not HttpOnly (XSS can read it), no Secure, SameSite=None sends it cross-site (CSRF), Domain widens it to
   all subdomains. Fix: __Host-session; HttpOnly; Secure; SameSite=Lax; Path=/ (no Domain).
2. A GET that deletes: any <img src> or link triggers it; SameSite=Lax even allows top-level GET navigations.
   Fix: use DELETE or POST, require a CSRF token and an Origin check, and re-authenticate for deletion.
3. CORS reflects any origin with credentials: any site can read authenticated responses. Fix: exact allow-list,
   Vary: Origin, no credentials unless required.
4. No CSRF token or Origin check: add a token (or double-submit cookie) and verify Origin on state changes.
5. No framing control: clickjacking. Fix: Content-Security-Policy: frame-ancestors 'none'.
6. message handler evals data from any sender: remote code execution in the page. Fix: check event.origin
   against an allow-list, validate the shape, never eval or write to innerHTML.
7. Open redirect on login: phishing from your domain. Fix: accept only paths starting with a single slash.

Cookie: Set-Cookie: __Host-session=abc123; Path=/; Secure; HttpOnly; SameSite=Lax
window.addEventListener('message', (e) => {
  if (e.origin !== 'https://auth.example.com') return;
  const parsed = MessageSchema.safeParse(e.data);
  if (parsed.success) handle(parsed.data);
});
const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/');`,
        },
      ],
      explanation:
        'Each issue comes from trusting a request, a message or a redirect target that an attacker controls. The fixes layer cookie settings, tokens, origin checks, an exact CORS allow-list, framing control and input validation.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A local demonstration of CSRF against a vulnerable endpoint on two origins, then closed with SameSite, a token and an Origin check, plus a CORS test with a hostile Origin and a safe postMessage handler.',
    minutes: 70,
    steps: [
      'Run a small server on `localhost:4000` with a cookie session and a state-changing GET and a POST. Host an "attacker" page on `localhost:5000` that submits to it, and show that the action succeeds with a cookie set `SameSite=None`.',
      'Set the cookie to `SameSite=Lax; HttpOnly` with the `__Host-` rules (use HTTPS locally if needed), move the action to POST, and show that the cross-site attack now fails. Then add a CSRF token and an Origin check, and test each defence separately by disabling the others.',
      'Write a CORS function with the reflect-everything bug, send a request with `Origin: https://evil.test` using `curl` and see it echoed. Replace it with an exact allow-list and `Vary: Origin` and confirm the hostile origin gets no headers.',
      'Build a page that embeds your app in an iframe (clickjacking) and block it with `frame-ancestors`. Add a `postMessage` listener that checks `event.origin` and validates the message shape.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why does a hidden form on another site succeed in changing your settings?',
      [
        'Your browser sends the session cookie itself',
        'The other site is able to read your password',
        'HTTPS is turned off for all form submissions',
        'The hidden form uses a much longer URL path',
      ],
      0,
      'Cookies are sent with every request to their domain, whichever page caused it, so the forged request looks authenticated unless other defences are in place.',
    ),
    q(
      undefined,
      'Which cookie attribute stops the cookie being sent on cross-site POST requests?',
      ['SameSite=Lax or Strict', 'Path=/ and Secure', 'Max-Age=3600', 'Domain=.example.com'],
      0,
      'SameSite=Lax and Strict stop the browser sending the cookie on cross-site requests such as POSTs, which blocks the classic forged request.',
    ),
    q(
      'Spot the bug',
      'Any website can read private API responses of logged-in users. What is wrong?',
      [
        'Origin is reflected with credentials allowed',
        'The API sends every response body as JSON',
        'The API accepts requests with the POST method',
        'The session cookie has been given a path value',
      ],
      0,
      'Echoing back any origin while allowing credentials lets every site read authenticated responses. Use an exact allow-list of origins.',
      `res.setHeader('Access-Control-Allow-Origin', req.headers.origin);\nres.setHeader('Access-Control-Allow-Credentials', 'true');`,
    ),
    q(
      undefined,
      'Which header or directive prevents clickjacking?',
      ['frame-ancestors', 'Cache-Control', 'Content-Length', 'Accept-Language'],
      0,
      '`frame-ancestors` controls which sites may embed your page in a frame, so an attacker cannot overlay it with a decoy. X-Frame-Options is the older fallback.',
    ),
    q(
      'Spot the bug',
      'A page runs attacker code sent from another window. What is the flaw in this handler?',
      [
        'It never checks event.origin first',
        'It listens for the message event on window',
        'It is written as a short arrow function body',
        'It is registered after the page has loaded',
      ],
      0,
      'Any window that can embed or open the page can post messages. Check `event.origin` against an allow-list and validate the data, and never evaluate it.',
      `window.addEventListener('message', (e) => { eval(e.data.code); });`,
    ),
    q(
      'Which is better',
      'A login page redirects to the `next` query parameter. What is the safe approach?',
      [
        'Accept only paths beginning with a single slash',
        'Redirect to any URL given',
        'Allow every https address',
        'Skip the redirect and show an error',
      ],
      0,
      'An open redirect enables phishing from your own domain. Allow relative paths that start with one slash, or an allow-list of hosts.',
    ),
  ],
};
