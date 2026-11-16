// Tests for the sign-in and sync server. Run with:  npm run test:api
// No network and no database: the handlers run against an in-memory store and a mock of Supabase's REST API.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { hashPassword, parseCookies, sessionKey, signSession, verifyPassword, verifySession } from '../api/_lib/crypto.js';
import { createSessionHandler, createStateHandler } from '../api/_lib/handlers.js';
import { createMemoryStore, createSupabaseStore } from '../api/_lib/store.js';

let passed = 0;
const test = async (name, fn) => {
  try {
    await fn();
    passed += 1;
  } catch (error) {
    console.error(`FAIL  ${name}\n      ${error.message}`);
    process.exitCode = 1;
  }
};

const PASSWORD = 'correct horse battery staple';
const hash = await hashPassword(PASSWORD);
const makeDeps = (extra = {}) => {
  const clock = { t: 1_000_000_000_000 };
  return {
    clock,
    deps: {
      env: { ROOT_PASSWORD_HASH: hash, FULL_SUPABASE_JWT_SECRET: 'server-secret', ...extra.env },
      store: extra.store ?? createMemoryStore(),
      now: () => clock.t,
      delay: async () => {},
    },
  };
};

function call(handler, { method = 'GET', body, cookie, headers = {}, url = '/api/x' } = {}) {
  const req = { method, url, body, headers: { host: 'site.test', ...(cookie ? { cookie } : {}), ...headers } };
  const out = { status: 0, headers: {}, body: null };
  const res = {
    statusCode: 200,
    setHeader(name, value) { out.headers[name.toLowerCase()] = value; },
    end(text) { out.status = res.statusCode; out.body = text ? JSON.parse(text) : null; },
  };
  return handler(req, res).then(() => out);
}

/* ---------- crypto ---------- */

await test('a password hashes to a salted, parseable string and verifies', async () => {
  assert(hash.startsWith('scrypt$16384$8$1$'));
  assert(await verifyPassword(PASSWORD, hash));
  assert(!(await verifyPassword('wrong', hash)));
  assert((await hashPassword(PASSWORD)) !== hash, 'each hash uses a fresh salt');
});
await test('verifyPassword never throws on junk', async () => {
  for (const junk of ['', 'abc', 'scrypt$x$y$z$q$w', null, undefined, 'scrypt$16384$8$1$AAAA$']) assert.equal(await verifyPassword('x', junk), false);
});
await test('unicode passwords are normalised', async () => {
  const h = await hashPassword('café-password-1');
  assert(await verifyPassword('café-password-1', h));
});
await test('sessions: sign, verify, tamper, expire', () => {
  const key = sessionKey('secret', hash);
  const token = signSession({ iat: 1, exp: 5000 }, key);
  assert.equal(verifySession(token, key, 1000).exp, 5000);
  assert.equal(verifySession(token, key, 6000), null, 'expired');
  const [v, body, sig] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ iat: 1, exp: 9e15 })).toString('base64url');
  assert.equal(verifySession(`${v}.${forged}.${sig}`, key, 1000), null, 'payload edited');
  assert.equal(verifySession(`${v}.${body}.${sig.slice(0, -2)}AA`, key, 1000), null, 'signature edited');
  assert.equal(verifySession(token, sessionKey('other', hash), 1000), null, 'other server secret');
  assert.equal(verifySession('', key), null);
  assert.equal(verifySession('garbage', key), null);
});
await test('a new password hash signs every old session out', async () => {
  const newHash = await hashPassword('another long password 99');
  const token = signSession({ iat: 1, exp: 9e15 }, sessionKey('secret', hash));
  assert.equal(verifySession(token, sessionKey('secret', newHash)), null);
});
await test('cookie parsing', () => {
  assert.deepEqual(parseCookies('a=1; session=abc.def; b=c%20d'), { a: '1', session: 'abc.def', b: 'c d' });
  assert.deepEqual(parseCookies(undefined), {});
});

/* ---------- sign in ---------- */

const login = (handler, password, extra = {}) => call(handler, { method: 'POST', body: { password }, ...extra });
const cookieOf = (out) => String(out.headers['set-cookie']).split(';')[0];

await test('GET /session reports not signed in, and configured', async () => {
  const { deps } = makeDeps();
  const out = await call(createSessionHandler(deps));
  assert.deepEqual(out.body, { configured: true, authenticated: false });
});
await test('GET /session says not configured when no password hash is set', async () => {
  const { deps } = makeDeps({ env: { ROOT_PASSWORD_HASH: '' } });
  assert.equal((await call(createSessionHandler(deps))).body.configured, false);
  assert.equal((await login(createSessionHandler(deps), PASSWORD)).status, 503);
});
await test('the right password sets a hardened cookie that unlocks /session', async () => {
  const { deps } = makeDeps();
  const handler = createSessionHandler(deps);
  const out = await login(handler, PASSWORD, { headers: { 'x-forwarded-proto': 'https' } });
  assert.equal(out.status, 200);
  const header = out.headers['set-cookie'];
  for (const flag of ['HttpOnly', 'SameSite=Strict', 'Path=/', 'Secure', 'Max-Age=2592000']) assert(header.includes(flag), flag);
  assert.equal((await call(handler, { cookie: cookieOf(out) })).body.authenticated, true);
});
await test('no Secure flag on plain http (local development)', async () => {
  const { deps } = makeDeps();
  const out = await login(createSessionHandler(deps), PASSWORD);
  assert(!out.headers['set-cookie'].includes('Secure'));
});
await test('the wrong password is a 401 with no cookie', async () => {
  const { deps } = makeDeps();
  const out = await login(createSessionHandler(deps), 'nope');
  assert.equal(out.status, 401);
  assert(!out.headers['set-cookie']);
});
await test('bad request bodies are rejected', async () => {
  const { deps } = makeDeps();
  const handler = createSessionHandler(deps);
  for (const body of [{}, { password: 5 }, { password: '' }, { password: 'x'.repeat(201) }, null]) {
    assert.equal((await call(handler, { method: 'POST', body })).status, 400, JSON.stringify(body));
  }
});
await test('five wrong passwords lock sign-in for 15 minutes, even for the right one', async () => {
  const { deps, clock } = makeDeps();
  const handler = createSessionHandler(deps);
  for (let i = 0; i < 4; i += 1) assert.equal((await login(handler, 'bad')).status, 401);
  assert.equal((await login(handler, 'bad')).status, 429, 'the fifth failure locks');
  const locked = await login(handler, PASSWORD);
  assert.equal(locked.status, 429);
  assert(locked.body.retryAfterSeconds > 800);
  clock.t += 16 * 60 * 1000;
  assert.equal((await login(handler, PASSWORD)).status, 200, 'unlocks after the wait');
});
await test('a success resets the failure count', async () => {
  const { deps } = makeDeps();
  const handler = createSessionHandler(deps);
  for (let i = 0; i < 3; i += 1) await login(handler, 'bad');
  assert.equal((await login(handler, PASSWORD)).status, 200);
  for (let i = 0; i < 4; i += 1) assert.equal((await login(handler, 'bad')).status, 401, 'counter started again');
});
await test('sign out clears the cookie', async () => {
  const { deps } = makeDeps();
  const out = await call(createSessionHandler(deps), { method: 'DELETE' });
  assert(out.headers['set-cookie'].includes('Max-Age=0'));
});
await test('writes from another origin are refused', async () => {
  const { deps } = makeDeps();
  const out = await login(createSessionHandler(deps), PASSWORD, { headers: { origin: 'https://evil.test' } });
  assert.equal(out.status, 403);
  assert.equal((await login(createSessionHandler(deps), PASSWORD, { headers: { origin: 'https://site.test' } })).status, 200);
});
await test('unknown methods get 405', async () => {
  const { deps } = makeDeps();
  assert.equal((await call(createSessionHandler(deps), { method: 'PATCH' })).status, 405);
});
await test('without a database the sign-in answers 503, not a crash', async () => {
  const { deps } = makeDeps();
  deps.store = null;
  assert.equal((await login(createSessionHandler(deps), PASSWORD)).status, 503);
});

/* ---------- sync state ---------- */

async function signedIn() {
  const ctx = makeDeps();
  const cookie = cookieOf(await login(createSessionHandler(ctx.deps), PASSWORD));
  return { ...ctx, cookie, state: createStateHandler(ctx.deps) };
}

await test('state requires a session', async () => {
  const { deps } = makeDeps();
  const handler = createStateHandler(deps);
  assert.equal((await call(handler, { url: '/api/state?key=progress' })).status, 401);
  assert.equal((await call(handler, { method: 'PUT', body: { key: 'progress', data: {}, baseVersion: 0 } })).status, 401);
  assert.equal((await call(handler, { url: '/api/state?key=progress', cookie: 'session=v1.fake.fake' })).status, 401);
});
await test('an empty key reads as version 0', async () => {
  const { state, cookie } = await signedIn();
  const out = await call(state, { cookie, url: '/api/state?key=progress' });
  assert.deepEqual(out.body, { data: null, version: 0 });
});
await test('first write creates version 1, then updates advance the version', async () => {
  const { state, cookie } = await signedIn();
  const put = (data, baseVersion) => call(state, { method: 'PUT', cookie, body: { key: 'progress', data, baseVersion } });
  assert.deepEqual((await put({ a: 1 }, 0)).body, { version: 1 });
  assert.deepEqual((await put({ a: 2 }, 1)).body, { version: 2 });
  const read = await call(state, { cookie, url: '/api/state?key=progress' });
  assert.deepEqual(read.body, { data: { a: 2 }, version: 2 });
});
await test('a stale write is a 409 that returns the current data', async () => {
  const { state, cookie } = await signedIn();
  const put = (data, baseVersion) => call(state, { method: 'PUT', cookie, body: { key: 'progress', data, baseVersion } });
  await put({ a: 1 }, 0);
  await put({ a: 2 }, 1);
  const stale = await put({ a: 'phone' }, 1);
  assert.equal(stale.status, 409);
  assert.deepEqual(stale.body, { error: 'conflict', version: 2, data: { a: 2 } });
  assert.equal((await put({ a: 'again' }, 0)).status, 409, 'creating over an existing row also conflicts');
});
await test('progress and health are separate rows', async () => {
  const { state, cookie } = await signedIn();
  await call(state, { method: 'PUT', cookie, body: { key: 'progress', data: { p: 1 }, baseVersion: 0 } });
  await call(state, { method: 'PUT', cookie, body: { key: 'health', data: { h: 1 }, baseVersion: 0 } });
  assert.deepEqual((await call(state, { cookie, url: '/api/state?key=health' })).body.data, { h: 1 });
});
await test('only the allowed keys can be read or written (the lockout row is off limits)', async () => {
  const { state, cookie } = await signedIn();
  for (const key of ['auth-lock', 'other', '', undefined]) {
    assert.equal((await call(state, { cookie, url: `/api/state?key=${key ?? ''}` })).status, 400, `GET ${key}`);
    assert.equal((await call(state, { method: 'PUT', cookie, body: { key, data: {}, baseVersion: 0 } })).status, 400, `PUT ${key}`);
  }
});
await test('bad bodies and oversized data are rejected', async () => {
  const { state, cookie } = await signedIn();
  const put = (body) => call(state, { method: 'PUT', cookie, body });
  assert.equal((await put({ key: 'progress', data: [], baseVersion: 0 })).status, 400);
  assert.equal((await put({ key: 'progress', data: 'x', baseVersion: 0 })).status, 400);
  assert.equal((await put({ key: 'progress', data: null, baseVersion: 0 })).status, 400);
  assert.equal((await put({ key: 'progress', data: {}, baseVersion: -1 })).status, 400);
  assert.equal((await put({ key: 'progress', data: {}, baseVersion: 1.5 })).status, 400);
  assert.equal((await put({ key: 'progress', data: {}, baseVersion: '1' })).status, 400);
  assert.equal((await put({ key: 'progress', data: { blob: 'x'.repeat(1_600_000) }, baseVersion: 0 })).status, 413);
});
await test('a write from another origin is refused even with a valid cookie', async () => {
  const { state, cookie } = await signedIn();
  const out = await call(state, { method: 'PUT', cookie, headers: { origin: 'https://evil.test' }, body: { key: 'progress', data: {}, baseVersion: 0 } });
  assert.equal(out.status, 403);
});
await test('responses are never cached', async () => {
  const { state, cookie } = await signedIn();
  assert.equal((await call(state, { cookie, url: '/api/state?key=progress' })).headers['cache-control'], 'no-store');
});
await test('changing the password hash invalidates existing cookies', async () => {
  const ctx = await signedIn();
  ctx.deps.env.ROOT_PASSWORD_HASH = await hashPassword('a brand new password!');
  assert.equal((await call(ctx.state, { cookie: ctx.cookie, url: '/api/state?key=progress' })).status, 401);
});
await test('an expired session is rejected', async () => {
  const ctx = await signedIn();
  ctx.clock.t += 31 * 24 * 60 * 60 * 1000;
  assert.equal((await call(ctx.state, { cookie: ctx.cookie, url: '/api/state?key=progress' })).status, 401);
});

/* ---------- the Supabase store, against a mock of its REST API ---------- */

await test('the Supabase store speaks PostgREST correctly (insert, read, versioned update)', async () => {
  const rows = new Map();
  const seen = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      seen.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body: raw ? JSON.parse(raw) : null });
      res.setHeader('Content-Type', 'application/json');
      const eq = (name) => (url.searchParams.get(name) ?? '').replace(/^eq\./, '');
      if (req.method === 'GET') {
        const row = rows.get(eq('key'));
        return res.end(JSON.stringify(row ? [{ data: row.data, version: row.version }] : []));
      }
      if (req.method === 'POST') {
        const body = JSON.parse(raw);
        if (rows.has(body.key)) return res.end('[]');
        rows.set(body.key, { data: body.data, version: body.version });
        return res.end(JSON.stringify([body]));
      }
      if (req.method === 'PATCH') {
        const row = rows.get(eq('key'));
        if (!row || String(row.version) !== eq('version')) return res.end('[]');
        const body = JSON.parse(raw);
        rows.set(eq('key'), { data: body.data, version: body.version });
        return res.end(JSON.stringify([{ version: body.version }]));
      }
      res.statusCode = 400;
      res.end('{}');
    });
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const store = createSupabaseStore({ FULL_SUPABASE_URL: `http://127.0.0.1:${port}/`, FULL_SUPABASE_SERVICE_ROLE_KEY: 'jwt.service.key' });
  assert.equal(await store.getState('progress'), null);
  assert.equal(await store.insertState('progress', { a: 1 }), true);
  assert.equal(await store.insertState('progress', { a: 9 }), false, 'insert never overwrites');
  assert.deepEqual(await store.getState('progress'), { data: { a: 1 }, version: 1 });
  assert.deepEqual(await store.updateState('progress', 1, { a: 2 }), { version: 2 });
  assert.equal(await store.updateState('progress', 1, { a: 3 }), null, 'stale base version');
  assert.deepEqual(await store.getState('progress'), { data: { a: 2 }, version: 2 });
  const insert = seen.find((r) => r.method === 'POST');
  assert.equal(insert.query.on_conflict, 'key');
  assert(insert.headers.prefer.includes('ignore-duplicates'));
  assert.equal(insert.headers.apikey, 'jwt.service.key');
  assert.equal(insert.headers.authorization, 'Bearer jwt.service.key');
  const patch = seen.find((r) => r.method === 'PATCH');
  assert.equal(patch.query.version, 'eq.1');
  assert.equal(patch.path, '/rest/v1/app_state');
  server.close();
});
await test('a new sb_secret_ key is sent as apikey only', async () => {
  let headers;
  const store = createSupabaseStore(
    { FULL_SUPABASE_URL: 'https://x.supabase.co', FULL_SUPABASE_SECRET_KEY: 'sb_secret_abc' },
    async (_url, init) => { headers = init.headers; return { ok: true, json: async () => [] }; },
  );
  await store.getState('progress');
  assert.equal(headers.apikey, 'sb_secret_abc');
  assert.equal(headers.Authorization, undefined);
});
await test('database errors surface as a 500, never as data', async () => {
  const { deps } = makeDeps({ store: createSupabaseStore({ FULL_SUPABASE_URL: 'https://x.supabase.co', FULL_SUPABASE_SERVICE_ROLE_KEY: 'k' }, async () => ({ ok: false, status: 503, json: async () => ({}) })) });
  const out = await login(createSessionHandler(deps), PASSWORD);
  assert.equal(out.status, 500);
  assert(!out.headers['set-cookie']);
});
await test('the store refuses to start without credentials', () => {
  assert.throws(() => createSupabaseStore({}));
  assert.throws(() => createSupabaseStore({ FULL_SUPABASE_URL: 'https://x' }));
});

console.log(process.exitCode ? `\n${passed} passed, some failed` : `all ${passed} API tests pass`);
