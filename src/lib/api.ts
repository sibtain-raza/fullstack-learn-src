/** The browser's side of the sign-in and sync server (the functions in /api). */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly payload: { error?: string; version?: number; data?: unknown; retryAfterSeconds?: number } | null,
  ) {
    super(payload?.error ?? `Request failed (${status})`);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const body = (await response.json().catch(() => null)) as T | null;
  if (!response.ok) throw new ApiError(response.status, body as ApiError['payload']);
  return body as T;
}

export interface SessionInfo {
  /** False until the root password has been created on the server. */
  configured: boolean;
  authenticated: boolean;
}

export const getSession = () => request<SessionInfo>('/api/session');
export const signIn = (password: string) => request<{ authenticated: true }>('/api/session', { method: 'POST', body: JSON.stringify({ password }) });
export const signOut = () => request<{ authenticated: false }>('/api/session', { method: 'DELETE' });

export type SyncKey = 'progress' | 'health';
export interface Remote<T> {
  data: T | null;
  /** 0 when nothing has been saved yet. */
  version: number;
}

export const getRemote = <T>(key: SyncKey) => request<Remote<T>>(`/api/state?key=${key}`);

/** Saves data on top of a version you have seen. Throws ApiError 409, carrying the current data, if it moved on. */
export const putRemote = (key: SyncKey, data: object, baseVersion: number) =>
  request<{ version: number }>('/api/state', { method: 'PUT', body: JSON.stringify({ key, data, baseVersion }) });
