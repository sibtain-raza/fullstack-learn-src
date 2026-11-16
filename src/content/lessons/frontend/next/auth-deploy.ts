import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const nextAuthDeploy: LessonSource = {
  id: 'next-auth-deploy',
  title: 'Authentication, the proxy and deploying Next.js',
  level: 'Advanced',
  summary:
    'Where authentication checks belong in an App Router app, what the request proxy is for and what it is not, how sessions and cookies should be stored, and the options and checks for getting an app into production.',
  objectives: [
    'Design authentication with HttpOnly session cookies and checks in the data layer, not only at the edge',
    'Use the proxy for cheap, optimistic redirects and explain why it is not the security boundary',
    'Choose a deployment target and list the configuration needed for production',
  ],
  sections: [
    {
      heading: 'Authentication: who is asking?',
      paragraphs: [
        '**Authentication** proves who the user is, and **authorisation** decides what that user may do. Almost every vulnerability in this area comes from checking in the wrong place. In an App Router app there are several places a request passes through: the proxy, layouts, pages, Server Components, Server Actions and route handlers. The rule that keeps you safe is to **check at the point where data is read or changed**, called the **data access layer**, because that is the only place that all paths share. A check in a layout or page is not enough on its own: layouts are **not re-rendered on every navigation**, so a layout-level check can be skipped, and a Server Action can be called directly with no page involved.',
        'The common approach is a **session**. After the user signs in, the server creates a record or a signed, encrypted token and sends it as a **cookie** with the flags `HttpOnly` (scripts cannot read it, so an XSS bug cannot steal it), `Secure` (HTTPS only) and `SameSite=Lax` or `Strict` (limits cross-site sending, which helps against CSRF). Server code reads the cookie with `await cookies()`. A **database session** stores state on the server and can be revoked instantly. A **stateless token** such as a signed JWT needs no lookup but is hard to revoke before it expires. Both are valid, with different trade-offs, and storing either in `localStorage` is the mistake to avoid.',
        'You rarely need to write the cryptography yourself. Libraries such as **Auth.js**, and hosted providers, handle sign-in flows, OAuth, password hashing and session management. What you must still write is the **authorisation**: given the signed-in user, may they read or edit this particular record? Put one function, such as `getCurrentUser()` or `requireUser()`, in a server-only module, and call it first in every Server Action, route handler and data function that touches protected data. Check ownership explicitly (`where: { id, ownerId: user.id }`) instead of assuming that a valid session implies permission.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'lib/session.ts',
          code: `import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { db } from './db';

export const getCurrentUser = cache(async () => {      // one lookup per request
  const token = (await cookies()).get('session')?.value;
  if (!token) return null;
  const session = await db.session.findUnique({ where: { token }, include: { user: true } });
  if (!session || session.expiresAt < new Date()) return null;
  return { id: session.user.id, name: session.user.name, role: session.user.role };
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) throw new Error('UNAUTHENTICATED');
  return user;
}

// lib/orders.ts : the data layer enforces ownership every time
export async function getOrder(id: string) {
  const user = await requireUser();
  return db.order.findFirst({ where: { id, ownerId: user.id } });   // not found for other users' orders
}

// Setting the cookie after sign-in
export async function createSession(userId: string) {
  const token = crypto.randomUUID();
  await db.session.create({ data: { token, userId, expiresAt: new Date(Date.now() + 7 * 864e5) } });
  (await cookies()).set('session', token, { httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
}`,
        },
      ],
    },
    {
      heading: 'The proxy: fast, optimistic checks',
      paragraphs: [
        'The **proxy** is code that runs **before a request is completed**, which lets you redirect, rewrite, set headers or return a response early. In Next.js 16 it lives in a file named **`proxy.ts`** at the project root (or inside `src`, beside `app`), and it exports a function `proxy(request)`. In earlier versions the same feature was called **middleware** and lived in `middleware.ts`, so older tutorials use that name. You control which paths it runs on with `export const config = { matcher: [...] }`, which should exclude static files and images so it does not run for them.',
        'It is the right place for **cheap, early decisions**: redirecting visitors without a session cookie from `/dashboard` to `/login`, adding locale or A/B test routing, setting security headers or handling simple redirects. The key word is **optimistic**. A proxy that checks only that a cookie **exists** improves experience, because users are bounced quickly, but it is **not a security boundary**. Cookies can be forged or expired, the proxy should not do slow data fetching or full session validation, and it does not protect Server Actions or route handlers that someone calls directly, unless they are also in its matcher. The real check must still happen in the data layer.',
        'So think in two layers. The proxy gives **fast, coarse** filtering of the obvious cases. The data access layer gives **authoritative** checks on every read and write. Never rely on the first as a substitute for the second. For simple, static redirects, the `redirects` option in `next.config.ts` is usually better than code in the proxy.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'proxy.ts',
          code: `import { NextResponse, type NextRequest } from 'next/server';

export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has('session');           // optimistic: only checks presence
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/dashboard') && !hasSession) {
    const url = new URL('/login', request.url);
    url.searchParams.set('next', pathname);                    // remember where they were going
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/account/:path*'],           // do not run on every request
};

// The real checks remain in requireUser() inside every action, route handler and data function.`,
        },
      ],
      walkthrough: {
        title: 'A request for /dashboard/orders/42, layer by layer',
        steps: [
          'The browser requests `/dashboard/orders/42` with no session cookie. The proxy matches `/dashboard/:path*`, sees no cookie and redirects to `/login?next=...`. The page code never runs.',
          'The user signs in. A Server Action verifies the password, creates a session record, and sets an `HttpOnly`, `Secure`, `SameSite=Lax` cookie.',
          'The user returns to the dashboard. The proxy finds a session cookie and lets the request through. This only checked that a cookie exists.',
          'The page calls `getOrder("42")`. The data layer calls `requireUser()`, which validates the session in the database and finds the user.',
          'The query is `where: { id: "42", ownerId: user.id }`. If order 42 belongs to someone else, it returns nothing and the page calls `notFound()`.',
          'An attacker who skips the page and posts to a Server Action directly hits the same data-layer checks, so the missing proxy redirect gives them nothing.',
        ],
      },
    },
    {
      heading: 'Getting to production',
      paragraphs: [
        'You have several ways to run a Next.js app. The simplest is a **Node.js server**: `next build` produces an optimised build and `next start` serves it, supporting all features. A **Docker container** does the same in a portable form, and the **`output: "standalone"`** option produces a minimal folder with only the files needed, which makes small images. A **static export**, `output: "export"`, generates plain HTML files for any static host, but it is limited: features that need a server, such as dynamic rendering, Server Actions and route handlers that read requests, are not supported. Hosting platforms such as Vercel, Netlify and Cloudflare run Next.js with their own integrations, so you push your repository and they build and scale it.',
        'Whichever you choose, run through a short checklist. **Environment variables**: set them in the host, keep secrets out of the repository, remember that only `NEXT_PUBLIC_` ones reach the browser, and validate that they exist at startup. **Caching across instances**: with several server instances, the default in-memory cache is not shared, so use the platform\'s cache or a configured shared cache handler so that revalidation reaches every instance. **Health checks and logs**: expose a simple route handler for the load balancer and send logs somewhere searchable. **Images and fonts**: the built-in image optimisation needs a server or a configured loader on static hosts. **Security headers**: set a content security policy and the other headers you learned about in the web security material.',
        'Finally, verify before you ship. Run `next build` locally, which catches type errors and shows which routes are static, dynamic or partially prerendered, then `next start` and click through the real build. Run Lighthouse and the accessibility checks on the production build, not on the dev server, because development mode is much slower and behaves differently. Add error tracking so that failures in production reach you, which the production track covers.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'next.config.ts',
          code: `import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',               // smaller Docker images: only the needed files are traced
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ];
  },
};
export default config;`,
        },
        {
          lang: 'text',
          file: 'Dockerfile',
          code: `FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
EXPOSE 3000
CMD ["node", "server.js"]`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'The proxy is a convenience, not a lock',
        body: 'Treat the proxy as a way to send people to the right page quickly. Anything it protects must also be protected where the data is read or changed, because requests can reach actions and route handlers without passing through a page.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Next.js docs cover the [proxy](https://nextjs.org/docs/app/getting-started/proxy), [deploying](https://nextjs.org/docs/app/getting-started/deploying) and a guide to [authentication](https://nextjs.org/docs/app/guides/authentication). For libraries see [Auth.js](https://authjs.dev/), and for session safety the [OWASP Session Management cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) and the MDN guide to [cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies). The [OWASP web frontend cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/Web_Frontend_Security_Cheat_Sheet.html) covers headers and browser-side concerns.',
      ],
    },
  ],
  takeaways: [
    'Authentication proves who a user is; authorisation decides what they may do. Check at the data layer.',
    'Store sessions in `HttpOnly`, `Secure`, `SameSite` cookies, never in `localStorage`.',
    'Put one `requireUser` style function in a server-only module and call it first in every action and data function.',
    'The proxy (`proxy.ts`, formerly `middleware.ts`) is for cheap, optimistic redirects and headers, not security.',
    'Layouts are not re-rendered on every navigation, so do not rely on a layout check.',
    'Production needs env vars, a shared cache story, health checks, logs, security headers and a tested production build.',
  ],
  recall: [
    {
      prompt: 'Why is checking permissions only in a layout unsafe?',
      answer: 'Layouts are not re-rendered on every navigation, and Server Actions and route handlers can be called directly without any page, so the check must be where data is read or changed.',
    },
    {
      prompt: 'What cookie flags should a session cookie have?',
      answer: '`HttpOnly` so scripts cannot read it, `Secure` so it travels only over HTTPS, and `SameSite` set to Lax or Strict to limit cross-site sending.',
    },
    {
      prompt: 'What was `proxy.ts` called in earlier Next.js versions?',
      answer: '`middleware.ts`. Starting with Next.js 16 it is called the proxy, with the same functionality.',
    },
    {
      prompt: 'What is a limitation of a static export?',
      answer: 'It produces plain HTML files, so features that need a server, such as Server Actions and request-dependent rendering, are not supported.',
    },
  ],
  exercises: [
    {
      title: 'Audit the auth design',
      prompt:
        'A teammate built the setup below. List every problem (at least five) and describe the corrected design: where the session is stored, what the proxy does, and where authorisation is enforced.',
      starter: {
        lang: 'text',
        file: 'design.txt',
        code: `- On login, the JWT is saved with localStorage.setItem('token', jwt) and sent in an Authorization header by fetch().
- app/dashboard/layout.tsx checks the token and redirects to /login if it is missing.
- proxy.ts decodes the JWT and loads the user from the database on every request, for all paths.
- deleteOrder(orderId, userId) is a Server Action. The form includes a hidden userId field.
- Secrets are stored in NEXT_PUBLIC_API_SECRET.
- Deployed with output: 'export' because the host only serves static files.`,
      },
      hints: [
        'Which of these can be read by a script, and which can be forged by the caller?',
        'Which checks run only on page navigation, and what can bypass that?',
        'Does a static export support Server Actions?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Problems:
1. The token in localStorage can be stolen by any XSS bug. Use an HttpOnly, Secure, SameSite cookie.
2. The layout check can be skipped: layouts are not re-rendered on each navigation, and actions bypass pages.
3. The proxy does heavy work (decoding and a database load) on every request for all paths. Keep it cheap,
   check only that a cookie exists, and use a matcher.
4. deleteOrder trusts a userId from the form, which anyone can change. Use the session user and check ownership.
5. NEXT_PUBLIC_API_SECRET is bundled into the browser, so the secret is public. Remove the prefix and keep it server-side.
6. output: 'export' does not support Server Actions or request-time rendering, so this design cannot work as written.

Corrected design:
- Session: server-side session record, id in an HttpOnly, Secure, SameSite=Lax cookie.
- Proxy: optimistic redirect for /dashboard when the cookie is absent, with a narrow matcher.
- Authorisation: requireUser() in a server-only module, called first in every action, route handler and data
  function. deleteOrder(orderId) takes the user from the session and queries with { id, ownerId: user.id }.
- Deploy on a Node or platform host that supports a server, with env secrets set in the host.`,
        },
      ],
      explanation:
        'Each problem comes from checking in the wrong place or trusting the client. The corrected design puts authority in the data layer and uses the proxy only as a fast convenience.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small authenticated Next.js app with cookie sessions, an optimistic proxy redirect, ownership checks in the data layer, a forged-request test, and a Docker image that runs the production build.',
    minutes: 60,
    steps: [
      'Build a simple sign-in with a database or in-memory session and an `HttpOnly`, `Secure`, `SameSite` cookie. Confirm in the Application panel that JavaScript cannot read it.',
      'Add `proxy.ts` that redirects unauthenticated visits to `/dashboard`. Delete the cookie and confirm the redirect, then call a Server Action with `curl` and no cookie to prove the data layer rejects it.',
      'Create two users and orders. Try to open and delete the other user\'s order by changing the id, and confirm the ownership check returns not found.',
      'Add `output: "standalone"` and the Dockerfile from the lesson, build the image, run it with environment variables, and record the route table printed by `next build`.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Where should the session identifier be stored in the browser?',
      [
        'In an HttpOnly cookie',
        'In localStorage',
        'In a JavaScript variable on window',
        'In the URL query string',
      ],
      0,
      'An `HttpOnly` cookie cannot be read by scripts, so a cross-site scripting bug cannot steal it. `localStorage` and window variables are script-readable.',
    ),
    q(
      'Spot the bug',
      'A user opens an action URL directly and deletes another person\'s order. What is the cause?',
      [
        'The action trusts a userId sent in the form',
        'The proxy runs on too many paths',
        'The page layout has no loading file',
        'The cookie lacks a path',
      ],
      0,
      'The caller controls form fields. The action must use the user from the server-side session and check that the order belongs to them.',
      `export async function deleteOrder(formData: FormData) {\n  'use server';\n  const userId = String(formData.get('userId'));\n  await db.order.deleteMany({ where: { id: String(formData.get('id')), ownerId: userId } });\n}`,
    ),
    q(
      undefined,
      'What is the correct role of the proxy in an auth design?',
      [
        'Fast, optimistic redirects before the page runs',
        'The only place permissions are enforced',
        'Loading full user records for each request',
        'Storing session data in memory',
      ],
      0,
      'The proxy filters obvious cases cheaply. Authoritative checks belong in the data layer, since actions and route handlers can be reached without passing through a page.',
    ),
    q(
      undefined,
      'Why is a check inside a layout not enough?',
      [
        'Layouts are not re-rendered on every navigation',
        'Layouts cannot read cookies',
        'Layouts run only in the browser',
        'Layouts are deleted after one visit',
      ],
      0,
      'A layout persists across navigation between its pages, so its check may not re-run, and direct requests to actions never involve it.',
    ),
    q(
      undefined,
      'Which output setting cannot support Server Actions?',
      [
        'output: "export"',
        'output: "standalone"',
        'The default Node server',
        'A Docker deployment',
      ],
      0,
      'A static export produces only HTML files with no server, so server features such as actions and request-time rendering do not work.',
    ),
    q(
      'Which is better',
      'You deploy several server instances and revalidate a tag after a change. What do you need to plan for?',
      [
        'A cache that is shared between instances',
        'A good deal more client-side JavaScript code',
        'A noticeably larger web font file for the site',
        'A second Git repository for the cache files',
      ],
      0,
      'In-memory caches are per instance, so a revalidation on one instance would not reach the others. Use the platform\'s cache or a shared cache handler.',
    ),
  ],
};
