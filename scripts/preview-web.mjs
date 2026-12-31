// npm run preview:web   then open http://127.0.0.1:4321
//
// Serves the built web edition (site/) so you can try it before deploying. You need a server:
// browsers won't load ES modules from file://, so double-clicking site/index.html shows nothing.
//
// It behaves like GitHub Pages on purpose: no security headers (the page's CSP <meta> tag has to
// do the job, just as it will online) and 404.html for any address that doesn't exist.
// It only listens on 127.0.0.1 and only serves files inside site/.

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
};

/** The file under `dir` that a URL path points to, or null if it points outside `dir`. */
export function resolveInside(dir, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const file = path.resolve(dir, `.${path.posix.normalize(`/${decoded}`)}`);
  return file === dir || file.startsWith(dir + path.sep) ? file : null;
}

export function createPreviewServer(dir = path.join(ROOT, 'site')) {
  dir = path.resolve(dir);
  return http.createServer(async (req, res) => {
    const send = (status, body, type) => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method not allowed', 'text/plain; charset=utf-8');
    const urlPath = new URL(req.url, 'http://preview').pathname;
    let file = resolveInside(dir, urlPath);
    try {
      if (file && (await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html');
      if (!file) throw new Error('outside');
      return send(200, await fs.readFile(file), TYPES[path.extname(file)] ?? 'text/plain; charset=utf-8');
    } catch {
      const page = await fs.readFile(path.join(dir, '404.html')).catch(() => 'Not found');
      return send(404, page, 'text/html; charset=utf-8');
    }
  });
}

// ---------- run directly ----------

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT ?? 4321);
  const dir = path.join(ROOT, 'site');
  try {
    await fs.access(path.join(dir, 'index.html'));
  } catch {
    console.error('\n  No site/ yet. Run npm run build:web first.\n');
    process.exit(1);
  }
  createPreviewServer(dir).listen(port, '127.0.0.1', () => {
    console.log(`\n  JS SPEC // TUNE web edition preview: http://127.0.0.1:${port}\n  Serving ${dir}. Ctrl+C to stop.\n`);
  });
}
