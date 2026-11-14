/**
 * The health log is stored encrypted. The passcode is stretched into an AES key with PBKDF2, and
 * the key lives only in memory, so a reload locks the page again. There is no server and no reset.
 */
import { isState, type HealthState } from './health';

const VAULT_KEY = 'jvm-path:health:vault:v1';
/** Where the log was stored before the page had a passcode. */
const LEGACY_KEY = 'jvm-path:health:v1';
const ITERATIONS = 310_000;

interface Vault {
  salt: string;
  iv: string;
  data: string;
}

interface Session {
  key: CryptoKey;
  salt: string;
  state: HealthState;
}

let session: Session | null = null;
let writes: Promise<void> = Promise.resolve();

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return window.btoa(text);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const raw = window.atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

async function deriveKey(passcode: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * A salted PBKDF2 hash of the owner's password. Only the hash ships with the site, never the
 * password, and it uses a different salt from the vault so it cannot be used as the AES key.
 */
const OWNER = { salt: 'JEZjbJXvFZrY0u5bWoLn4A==', hash: '3DlL26xotxnuVFOomEBuSrDi3xBjFE1LnMjGrdfAV+4=' };

/** True when this is the owner's password. Everyone else is stopped at the login page. */
export async function verifyOwner(passcode: string): Promise<boolean> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromBase64(OWNER.salt), iterations: ITERATIONS, hash: 'SHA-256' },
    material,
    256,
  );
  return toBase64(new Uint8Array(bits)) === OWNER.hash;
}

async function write(key: CryptoKey, salt: string, state: HealthState): Promise<void> {
  // A fresh IV for every write: AES-GCM must never reuse one with the same key.
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(state)));
  const vault: Vault = { salt, iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
  window.localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
}

function readVault(): Vault | null {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(VAULT_KEY) ?? 'null') as Vault | null;
    return parsed && parsed.salt && parsed.iv && parsed.data ? parsed : null;
  } catch {
    return null;
  }
}

/** A log saved before the passcode existed, to be moved into the vault. */
function legacyState(): HealthState | null {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(LEGACY_KEY) ?? 'null');
    return isState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function hasVault(): boolean {
  return readVault() !== null;
}

/** The unlocked log, or null while the page is locked. */
export function unlockedState(): HealthState | null {
  return session?.state ?? null;
}

/** First visit: encrypts the starting log (or an older unprotected one) under a new passcode. */
export async function createVault(passcode: string, fresh: HealthState): Promise<HealthState> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passcode, salt);
  const state = legacyState() ?? fresh;
  await write(key, toBase64(salt), state);
  window.localStorage.removeItem(LEGACY_KEY);
  session = { key, salt: toBase64(salt), state };
  return state;
}

/** Returns the log, or null when the passcode is wrong. */
export async function unlock(passcode: string): Promise<HealthState | null> {
  const vault = readVault();
  if (!vault) return null;
  try {
    const key = await deriveKey(passcode, fromBase64(vault.salt));
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(vault.iv) }, key, fromBase64(vault.data));
    const state: unknown = JSON.parse(new TextDecoder().decode(plain));
    if (!isState(state)) return null;
    session = { key, salt: vault.salt, state };
    return state;
  } catch {
    // AES-GCM authenticates the data, so a wrong passcode fails here.
    return null;
  }
}

/** Saves the log. Writes are queued so an older state can never land after a newer one. */
export function saveState(state: HealthState): void {
  if (!session || session.state === state) return;
  session.state = state;
  const { key, salt } = session;
  writes = writes.then(() => write(key, salt, state)).catch(() => undefined);
}

export function lock(): void {
  session = null;
}

/** Deletes the encrypted log for good. The only way out of a forgotten passcode. */
export function eraseVault(): void {
  session = null;
  window.localStorage.removeItem(VAULT_KEY);
}
