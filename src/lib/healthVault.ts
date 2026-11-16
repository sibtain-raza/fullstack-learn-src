/**
 * The health log used to live in this browser, encrypted with its own password. It now lives on the server
 * behind the site login, so this file only exists to bring an existing local log across once.
 */
import { isState, type HealthState } from './health';

const VAULT_KEY = 'jvm-path:health:vault:v1';
/** Where the log was stored before it had a password. */
const LEGACY_KEY = 'jvm-path:health:v1';
const ITERATIONS = 310_000;

interface Vault {
  salt: string;
  iv: string;
  data: string;
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const raw = window.atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

function readVault(): Vault | null {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(VAULT_KEY) ?? 'null') as Vault | null;
    return parsed && parsed.salt && parsed.iv && parsed.data ? parsed : null;
  } catch {
    return null;
  }
}

function legacyLog(): HealthState | null {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(LEGACY_KEY) ?? 'null');
    return isState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** An encrypted log from the old version is still stored in this browser. */
export function hasEncryptedLog(): boolean {
  return readVault() !== null;
}

/** A log from before there was any password is still stored in this browser. */
export function hasPlainLog(): boolean {
  return legacyLog() !== null;
}

export const plainLog = legacyLog;

/** Decrypts the old local log with its old password. Returns null when the password is wrong. */
export async function decryptOldLog(password: string): Promise<HealthState | null> {
  const vault = readVault();
  if (!vault) return null;
  try {
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: fromBase64(vault.salt), iterations: ITERATIONS, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt'],
    );
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(vault.iv) }, key, fromBase64(vault.data));
    const state: unknown = JSON.parse(new TextDecoder().decode(plain));
    return isState(state) ? state : null;
  } catch {
    // AES-GCM authenticates the data, so a wrong password fails here.
    return null;
  }
}

/** Deletes the old local copies. Only call this after the log has been saved on the server. */
export function eraseOldLog(): void {
  window.localStorage.removeItem(VAULT_KEY);
  window.localStorage.removeItem(LEGACY_KEY);
}
