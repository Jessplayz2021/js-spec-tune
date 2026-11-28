// Local edition storage: saved builds live on your PC in data/builds.json, behind server.mjs.
// This file only talks to the server's JSON API. It has the same methods as
// storage-browser.mjs (the web edition), so app.js never needs to know which one it is
// using. The interface is described in public/edition.js.

/**
 * One API call. Writes send the `x-tune: 1` header the server insists on (other websites
 * can't send it without a CORS preflight, which the server never approves).
 */
export async function apiRequest(path, { method = 'GET', body, fetchImpl = globalThis.fetch } = {}) {
  const headers = {};
  if (method !== 'GET') headers['x-tune'] = '1';
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetchImpl(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/** @param {{ fetchImpl?: typeof fetch }} [options]  Tests pass their own fetch. */
export function createApiStorage({ fetchImpl = (...args) => globalThis.fetch(...args) } = {}) {
  const api = (path, opts = {}) => apiRequest(path, { ...opts, fetchImpl });
  const one = (id) => `/api/builds/${encodeURIComponent(id)}`;

  return {
    kind: 'server',
    // Your data/builds.json (with daily backups) is already a file you can copy, so the local
    // edition doesn't offer Export/Import buttons.
    canTransfer: false,

    async list() {
      const { builds, dataFile } = await api('/api/builds');
      return { builds, where: dataFile, problem: '' };
    },
    async add(input) {
      return (await api('/api/builds', { method: 'POST', body: input })).build;
    },
    async update(id, input) {
      return (await api(one(id), { method: 'PUT', body: input })).build;
    },
    async duplicate(id) {
      return (await api(`${one(id)}/duplicate`, { method: 'POST' })).build;
    },
    async remove(id) {
      return (await api(one(id), { method: 'DELETE' })).build;
    },
  };
}
