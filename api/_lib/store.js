/**
 * Where the synced data lives. The Supabase store talks to PostgREST with the service key, which only the
 * server holds. The memory store is for local development and tests.
 *
 * Every state row has a version. An update only succeeds when the caller saw the latest version, so two
 * devices can never silently overwrite each other.
 */

export function createMemoryStore() {
  const rows = new Map();
  return {
    kind: 'memory',
    async getState(key) {
      const row = rows.get(key);
      return row ? { data: structuredClone(row.data), version: row.version } : null;
    },
    async insertState(key, data) {
      if (rows.has(key)) return false;
      rows.set(key, { data: structuredClone(data), version: 1 });
      return true;
    },
    async updateState(key, baseVersion, data) {
      const row = rows.get(key);
      if (!row || row.version !== baseVersion) return null;
      rows.set(key, { data: structuredClone(data), version: baseVersion + 1 });
      return { version: baseVersion + 1 };
    },
  };
}

/** The service key can be a legacy JWT or a new sb_secret_ key; the new kind goes in apikey only. */
function headers(serviceKey, extra = {}) {
  const base = { apikey: serviceKey, 'Content-Type': 'application/json', ...extra };
  if (!serviceKey.startsWith('sb_secret_')) base.Authorization = `Bearer ${serviceKey}`;
  return base;
}

export function createSupabaseStore(env, fetchImpl = fetch) {
  const url = String(env.FULL_SUPABASE_URL ?? '').replace(/\/+$/, '');
  const serviceKey = env.FULL_SUPABASE_SERVICE_ROLE_KEY || env.FULL_SUPABASE_SECRET_KEY || '';
  if (!url || !serviceKey) throw new Error('Supabase is not configured on the server.');
  const table = `${url}/rest/v1/app_state`;

  async function call(request, init) {
    const response = await fetchImpl(request, init);
    if (!response.ok) throw new Error(`Database error ${response.status}`);
    return response.json();
  }

  return {
    kind: 'supabase',
    async getState(key) {
      const rows = await call(`${table}?key=eq.${encodeURIComponent(key)}&select=data,version`, {
        headers: headers(serviceKey),
      });
      return rows[0] ? { data: rows[0].data, version: Number(rows[0].version) } : null;
    },
    async insertState(key, data) {
      const rows = await call(`${table}?on_conflict=key`, {
        method: 'POST',
        headers: headers(serviceKey, { Prefer: 'resolution=ignore-duplicates,return=representation' }),
        body: JSON.stringify({ key, data, version: 1 }),
      });
      return rows.length === 1;
    },
    async updateState(key, baseVersion, data) {
      const rows = await call(`${table}?key=eq.${encodeURIComponent(key)}&version=eq.${baseVersion}`, {
        method: 'PATCH',
        headers: headers(serviceKey, { Prefer: 'return=representation' }),
        body: JSON.stringify({ data, version: baseVersion + 1, updated_at: new Date().toISOString() }),
      });
      return rows.length === 1 ? { version: Number(rows[0].version) } : null;
    },
  };
}
