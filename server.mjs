// JS SPEC // TUNE - local tuning calculator server. Plain Node, no dependencies.
//   node server.mjs        then open http://127.0.0.1:4181

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Store } from './lib/store.mjs';
import { summarise } from './lib/summary.mjs';
import { exportText } from './lib/builds.mjs';
import { readMatsumiCars } from './lib/matsumi.mjs';
import { loadLocalSettings, locateMatsumi, MATSUMI_SOURCE } from './lib/settings.mjs';
import { loadRemote, remoteGate, remoteBanner, PRIVATE_MESSAGE, REMOTE_OFF } from './lib/remote.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MAX_BODY = 1024 * 1024;
const HOST = '127.0.0.1'; // never anything else

// Only these files are served - nothing else on disk is reachable.
const JS = 'text/javascript; charset=utf-8';
const STATIC = {
  '/': ['public/index.html', 'text/html; charset=utf-8'],
  '/index.html': ['public/index.html', 'text/html; charset=utf-8'],
  '/app.css': ['public/app.css', 'text/css; charset=utf-8'],
  '/app.js': ['public/app.js', JS],
  '/favicon.svg': ['public/favicon.svg', 'image/svg+xml'],
  '/fonts/archivo-narrow-500.woff2': ['public/fonts/archivo-narrow-500.woff2', 'font/woff2'],
  '/fonts/archivo-narrow-600.woff2': ['public/fonts/archivo-narrow-600.woff2', 'font/woff2'],
  '/fonts/archivo-narrow-700.woff2': ['public/fonts/archivo-narrow-700.woff2', 'font/woff2'],
  '/edition.js': ['public/edition.js', JS], // the local edition: builds are saved through this server
  '/lib/tune.mjs': ['lib/tune.mjs', JS],
  '/lib/builds.mjs': ['lib/builds.mjs', JS],
  '/lib/transfer.mjs': ['lib/transfer.mjs', JS],
  '/lib/storage-api.mjs': ['lib/storage-api.mjs', JS],
  '/lib/shortcuts.mjs': ['lib/shortcuts.mjs', JS],
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...extra });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('That request is too big (1 MB max).'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req);
  try {
    return JSON.parse(buf.toString('utf8') || '{}');
  } catch {
    throw Object.assign(new Error('Request body was not valid JSON.'), { status: 400 });
  }
}

const safeName = (s) => String(s).replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'build';

// With no matsumiFile, it finds the board the way the app does with no settings (lib/settings.mjs).
export function createServer({ store, matsumiFile = locateMatsumi({ root: ROOT }).file, guardHost = true, remote = REMOTE_OFF }) {
  const server = http.createServer(async (req, res) => {
    try {
      // IDM #117: only origin-form targets ("/path"). An absolute-form one ("GET http://evil.example/
      // HTTP/1.1") or "*" names no page of this app's, whatever the Host header says; nor does one
      // that starts "//" (or "/\"), which a URL parser reads as another host ("//evil.example/api/x").
      if (typeof req.url !== 'string' || !req.url.startsWith('/') || req.url.startsWith('//')) return send(res, 421, { error: 'Unknown host.' });
      const url = new URL(req.url, 'http://local');
      if (url.host !== 'local') return send(res, 421, { error: 'Unknown host.' });
      const port = server.address()?.port;

      // DNS-rebinding guard: a random website can't pretend to be 127.0.0.1. The one extra name
      // allowed is this PC's tailnet name, and only for the logins in remote.json.
      if (guardHost) {
        const host = String(req.headers.host ?? '');
        const name = host.replace(/:\d+$/, '');
        const loopbackOk = LOOPBACK.has(name) && host === `${name}:${port}`;
        const gate = remoteGate({ loopbackOk, headers: req.headers, port, remote });
        if (gate.status === 403) return send(res, 403, PRIVATE_MESSAGE, 'text/plain; charset=utf-8');
        if (!gate.ok) return send(res, 421, { error: 'Unknown host.' });
      }

      if (url.pathname === '/health' && req.method === 'GET') return send(res, 200, { ok: true, app: 'js-spec-tune' });
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);

      const entry = STATIC[url.pathname];
      if (!entry || (req.method !== 'GET' && req.method !== 'HEAD')) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
      const body = await fs.readFile(path.join(ROOT, entry[0]));
      return send(res, 200, req.method === 'HEAD' ? '' : body, entry[1]);
    } catch (err) {
      const status = err.status ?? 500;
      if (status === 500) console.error(err);
      if (!res.headersSent) send(res, status, { error: status === 500 ? 'Something broke on the server - check the terminal.' : err.message });
    }
  });

  async function api(req, res, url) {
    const { method } = req;
    const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]

    // Writes need our custom header. Browsers won't send it cross-site without a CORS
    // preflight, which this server never approves - so other sites can't touch your builds.
    if (method !== 'GET' && method !== 'HEAD' && req.headers['x-tune'] !== '1') return send(res, 403, { error: 'Missing app header.' });

    if (parts[1] === 'builds' && parts.length === 2) {
      if (method === 'GET') return send(res, 200, { builds: store.builds, dataFile: store.file });
      if (method === 'POST') return send(res, 201, { build: await store.add(await readJson(req)) });
    }
    if (parts[1] === 'builds' && parts.length >= 3) {
      const id = decodeURIComponent(parts[2]);
      if (parts.length === 3) {
        if (method === 'GET') {
          const build = store.get(id);
          return build ? send(res, 200, { build }) : send(res, 404, { error: 'That build no longer exists.' });
        }
        if (method === 'PUT') return send(res, 200, { build: await store.update(id, await readJson(req)) });
        if (method === 'DELETE') return send(res, 200, { build: await store.remove(id) });
      }
      if (parts.length === 4 && parts[3] === 'duplicate' && method === 'POST') {
        return send(res, 201, { build: await store.duplicate(id) });
      }
      if (parts.length === 4 && parts[3] === 'export' && method === 'GET') {
        const build = store.get(id);
        if (!build) return send(res, 404, { error: 'That build no longer exists.' });
        const extra = url.searchParams.get('download') === '1' ? { 'Content-Disposition': `attachment; filename="tune-${safeName(build.name)}.txt"` } : {};
        return send(res, 200, exportText(build), 'text/plain; charset=utf-8', extra);
      }
    }

    // For JS SPEC // HUB's live widget: counts and the latest build's name, never notes or times.
    if (parts[1] === 'summary' && parts.length === 2 && method === 'GET') return send(res, 200, summarise(store.builds));

    if (parts[1] === 'matsumi' && parts[2] === 'cars' && parts.length === 3 && method === 'GET') {
      return send(res, 200, await readMatsumiCars(matsumiFile));
    }

    return send(res, 404, { error: 'No such API route.' });
  }

  return server;
}

// ---------- run directly ----------

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const PORT = Number(process.env.PORT ?? 4181);
  const dataFile = process.env.TUNE_DATA ?? path.join(ROOT, 'data', 'builds.json');
  const local = loadLocalSettings(process.env.TUNE_CONFIG ?? path.join(ROOT, 'config.local.json'));
  if (local.problem) console.warn(`  config.local.json: ${local.problem} - using defaults.`);
  const { file: matsumiFile, from: matsumiFrom } = locateMatsumi({ root: ROOT, settings: local.settings });
  const store = await new Store(dataFile).load();
  const matsumi = await readMatsumiCars(matsumiFile);

  const remote = loadRemote();
  const server = createServer({ store, matsumiFile, remote });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') console.error(`\n  Port ${PORT} is busy - Tune is probably already running. Try http://127.0.0.1:${PORT}\n`);
    else console.error(err);
    process.exit(1);
  });
  server.listen(PORT, HOST, () => {
    console.log(`\n  JS SPEC // TUNE`);
    console.log(`  Calculator:  http://127.0.0.1:${PORT}`);
    console.log(`  Data file:   ${store.file}  (${store.builds.length} builds)`);
    console.log(`  ${remoteBanner(PORT, remote)}`);
    const where = `${matsumiFile}, via ${MATSUMI_SOURCE[matsumiFrom]}`;
    console.log(`  Matsumi:     ${matsumi.available ? `${matsumi.cars.length} cars (read-only) from ${where}` : `${matsumi.reason} (${where})`}`);
    console.log(`  Ctrl+C to stop.\n`);
  });
}
