import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const N = 16384;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;

const scryptAsync = (password, salt, length, options) =>
  new Promise((resolve, reject) => {
    scrypt(password, salt, length, options, (error, key) => (error ? reject(error) : resolve(key)));
  });

/** A salted scrypt hash, written as scrypt$N$r$p$salt$hash so the cost can change later. */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password.normalize('NFKC'), salt, KEY_LENGTH, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

/** True when the password matches the stored hash. Compares in constant time. Never throws on bad input. */
export async function verifyPassword(password, stored) {
  try {
    const [scheme, n, r, p, salt, hash] = String(stored).split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const expected = Buffer.from(hash, 'base64');
    const actual = await scryptAsync(String(password).normalize('NFKC'), Buffer.from(salt, 'base64'), expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

const b64url = (buffer) => Buffer.from(buffer).toString('base64url');

/**
 * The key that signs session cookies. It mixes the server secret with the password hash, so changing
 * the password signs every device out at once.
 */
export function sessionKey(serverSecret, passwordHash) {
  return createHmac('sha256', serverSecret).update(`session-key\n${passwordHash}`).digest();
}

export function signSession(payload, key) {
  const body = b64url(JSON.stringify(payload));
  return `v1.${body}.${b64url(createHmac('sha256', key).update(`v1.${body}`).digest())}`;
}

/** The payload, or null when the token is forged, malformed or expired. */
export function verifySession(token, key, now = Date.now()) {
  try {
    const [version, body, signature] = String(token).split('.');
    if (version !== 'v1' || !body || !signature) return null;
    const expected = createHmac('sha256', key).update(`v1.${body}`).digest();
    const given = Buffer.from(signature, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return typeof payload.exp === 'number' && payload.exp > now ? payload : null;
  } catch {
    return null;
  }
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0) out[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return out;
}
