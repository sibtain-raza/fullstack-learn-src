import { parseCookies, sessionKey, signSession, verifyPassword, verifySession } from './crypto.js';
import { createMemoryStore, createSupabaseStore } from './store.js';

const COOKIE = 'session';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const LOCK_KEY = 'auth-lock';
/** The only rows a browser may read or write. The lockout row is never reachable from outside. */
const STATE_KEYS = new Set(['progress', 'health']);
const MAX_BODY = 1_500_000;

function safeStore(env) {
  try {
    return env.FULL_SUPABASE_URL ? createSupabaseStore(env) : null;
  } catch {
    return null;
  }
}

export function defaultDeps(env = process.env) {
  return {
    env,
    store: safeStore(env),
    now: () => Date.now(),
    delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object') return req.body;
    return JSON.parse(String(req.body));
  }
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_BODY) throw new Error('too-large');
  }
  return JSON.parse(text || '{}');
}

/** A browser sends Origin on writes. If it names another site, refuse. A missing Origin is allowed (SameSite still protects). */
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

function isHttps(req, env) {
  return String(req.headers['x-forwarded-proto'] ?? '').includes('https') || Boolean(env.VERCEL);
}

function cookieHeader(value, maxAge, secure) {
  return `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function authKey(env) {
  const secret = env.FULL_SUPABASE_JWT_SECRET || env.SESSION_SECRET;
  if (!secret || !env.ROOT_PASSWORD_HASH) return null;
  return sessionKey(secret, env.ROOT_PASSWORD_HASH);
}

function authenticated(req, deps) {
  const key = authKey(deps.env);
  if (!key) return false;
  const token = parseCookies(req.headers.cookie)[COOKIE];
  return Boolean(token && verifySession(token, key, deps.now()));
}

async function readLock(store) {
  const row = await store.getState(LOCK_KEY);
  return row ?? { data: { failed: 0, lockedUntil: 0 }, version: 0 };
}

async function writeLock(store, row, data) {
  if (row.version === 0) {
    if (await store.insertState(LOCK_KEY, data)) return;
    const current = await store.getState(LOCK_KEY);
    if (current) await store.updateState(LOCK_KEY, current.version, data);
  } else {
    await store.updateState(LOCK_KEY, row.version, data);
  }
}

export function createSessionHandler(deps) {
  return async function sessionHandler(req, res) {
    const { env, store, now, delay } = deps;
    try {
      if (req.method === 'GET') {
        return send(res, 200, { configured: Boolean(authKey(env)), authenticated: authenticated(req, deps) });
      }

      if (req.method === 'DELETE') {
        if (!sameOrigin(req)) return send(res, 403, { error: 'forbidden' });
        return send(res, 200, { authenticated: false }, { 'Set-Cookie': cookieHeader('', 0, isHttps(req, env)) });
      }

      if (req.method !== 'POST') return send(res, 405, { error: 'method' }, { Allow: 'GET, POST, DELETE' });
      if (!sameOrigin(req)) return send(res, 403, { error: 'forbidden' });

      const key = authKey(env);
      if (!key || !store) return send(res, 503, { error: 'not-configured' });

      let password;
      try {
        password = (await readJson(req)).password;
      } catch {
        return send(res, 400, { error: 'bad-request' });
      }
      if (typeof password !== 'string' || password.length === 0 || password.length > 200) {
        return send(res, 400, { error: 'bad-request' });
      }

      const lock = await readLock(store);
      if (lock.data.lockedUntil > now()) {
        return send(res, 429, { error: 'locked', retryAfterSeconds: Math.ceil((lock.data.lockedUntil - now()) / 1000) });
      }

      if (!(await verifyPassword(password, env.ROOT_PASSWORD_HASH))) {
        const failed = (lock.data.failed ?? 0) + 1;
        const locked = failed >= MAX_FAILURES;
        await writeLock(store, lock, { failed: locked ? 0 : failed, lockedUntil: locked ? now() + LOCK_MS : 0 });
        await delay(600);
        return locked
          ? send(res, 429, { error: 'locked', retryAfterSeconds: Math.ceil(LOCK_MS / 1000) })
          : send(res, 401, { error: 'wrong-password' });
      }

      if ((lock.data.failed ?? 0) > 0) await writeLock(store, lock, { failed: 0, lockedUntil: 0 });
      const token = signSession({ iat: now(), exp: now() + SESSION_MS }, key);
      return send(res, 200, { authenticated: true }, { 'Set-Cookie': cookieHeader(token, SESSION_MS / 1000, isHttps(req, env)) });
    } catch {
      return send(res, 500, { error: 'server' });
    }
  };
}

export function createStateHandler(deps) {
  return async function stateHandler(req, res) {
    const { store } = deps;
    try {
      if (!authenticated(req, deps)) return send(res, 401, { error: 'unauthorized' });
      if (!store) return send(res, 503, { error: 'not-configured' });

      if (req.method === 'GET') {
        const key = req.query?.key ?? new URL(req.url, 'http://local').searchParams.get('key');
        if (!STATE_KEYS.has(key)) return send(res, 400, { error: 'bad-key' });
        const row = await store.getState(key);
        return send(res, 200, row ? { data: row.data, version: row.version } : { data: null, version: 0 });
      }

      if (req.method === 'PUT') {
        if (!sameOrigin(req)) return send(res, 403, { error: 'forbidden' });
        let body;
        try {
          body = await readJson(req);
        } catch {
          return send(res, 400, { error: 'bad-request' });
        }
        const { key, data, baseVersion } = body ?? {};
        if (!STATE_KEYS.has(key)) return send(res, 400, { error: 'bad-key' });
        if (!data || typeof data !== 'object' || Array.isArray(data)) return send(res, 400, { error: 'bad-data' });
        if (!Number.isInteger(baseVersion) || baseVersion < 0) return send(res, 400, { error: 'bad-version' });
        if (JSON.stringify(data).length > MAX_BODY) return send(res, 413, { error: 'too-large' });

        const saved =
          baseVersion === 0 ? ((await store.insertState(key, data)) ? { version: 1 } : null) : await store.updateState(key, baseVersion, data);
        if (saved) return send(res, 200, { version: saved.version });
        const current = await store.getState(key);
        return send(res, 409, { error: 'conflict', version: current?.version ?? 0, data: current?.data ?? null });
      }

      return send(res, 405, { error: 'method' }, { Allow: 'GET, PUT' });
    } catch {
      return send(res, 500, { error: 'server' });
    }
  };
}

export { createMemoryStore };
