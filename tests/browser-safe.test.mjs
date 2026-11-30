// The code that runs in the browser must not need Node. These tests follow every import from
// the page's entry points (both editions) and check each module only uses relative imports of
// browser-safe files: no node: built-ins, no npm packages, no Node globals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { importsOf } from '../scripts/build-web.mjs';
import { Store } from '../lib/store.mjs';
import { createServer } from '../server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Every module the page loads, starting from app.js. Returns a Map: path as served -> file in
 * the repo. On both servers lib/ sits next to app.js and public/ is the root; `edition` says
 * which file is served as edition.js.
 */
async function importGraph(edition) {
  const seen = new Map();
  const repoPathOf = (served) => (served === 'edition.js' ? edition : served.startsWith('lib/') ? served : `public/${served}`);
  const visit = async (served) => {
    if (seen.has(served)) return;
    const repoPath = repoPathOf(served);
    seen.set(served, repoPath);
    const code = await fs.readFile(path.join(ROOT, repoPath), 'utf8');
    for (const spec of importsOf(code)) {
      assert.match(spec, /^\.\.?\//, `${repoPath} imports "${spec}": the browser can only load relative files, not node: built-ins or packages`);
      await visit(path.posix.normalize(path.posix.join(path.posix.dirname(served), spec)));
    }
  };
  await visit('app.js');
  return seen;
}

const LOCAL = 'public/edition.js';
const WEB = 'public/edition-web.js';

test('lib/tune.mjs imports nothing, so it runs anywhere', async () => {
  const code = await fs.readFile(path.join(ROOT, 'lib', 'tune.mjs'), 'utf8');
  assert.deepEqual(importsOf(code), []);
  const tune = await import(pathToFileURL(path.join(ROOT, 'lib', 'tune.mjs')).href);
  const { tune: t } = tune.tuneFor({ weight: 1400, frontPct: 52, powerHp: 400, drivetrain: 'RWD', piClass: 'A' }, 'js', []);
  assert.ok(t.items['arb.front'].value > 0);
});

test('browser modules use no Node built-ins, packages or globals (both editions)', async () => {
  const graphs = [await importGraph(LOCAL), await importGraph(WEB)];
  const all = new Set(graphs.flatMap((g) => [...g.values()]));
  for (const must of ['lib/tune.mjs', 'lib/builds.mjs', 'lib/garage.mjs', 'lib/transfer.mjs', 'lib/storage-browser.mjs', 'lib/storage-api.mjs']) {
    assert.ok(all.has(must), `${must} is reached from a page`);
  }
  for (const repoPath of all) {
    const code = (await fs.readFile(path.join(ROOT, repoPath), 'utf8')).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(code, /\b(?:process|require|Buffer|__dirname|__filename|global)\b(?!\w)/, `${repoPath} uses a Node-only global`);
  }
  // The private and server-only modules never reach the browser.
  for (const never of ['lib/store.mjs', 'lib/matsumi.mjs', 'lib/settings.mjs', 'lib/remote.mjs', 'lib/summary.mjs']) assert.ok(!all.has(never), never);
  // Each edition only loads its own storage.
  assert.ok(!graphs[0].has('lib/storage-browser.mjs'), 'the local page has no localStorage builds');
  assert.ok(!graphs[1].has('lib/storage-api.mjs'), 'the web page never calls a server');
});

test('every browser module imports cleanly (a module graph with no Node dependency)', async () => {
  for (const f of ['tune', 'builds', 'garage', 'transfer', 'storage-browser', 'storage-api']) {
    const mod = await import(pathToFileURL(path.join(ROOT, 'lib', `${f}.mjs`)).href);
    assert.ok(Object.keys(mod).length > 0, f);
  }
});

test('the local server serves every module the local page imports, and nothing more', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tune-graph-'));
  const store = await new Store(path.join(dir, 'builds.json')).load();
  const server = createServer({ store, matsumiFile: path.join(dir, 'none.json') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(async () => { server.close(); await fs.rm(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;

  for (const [servedAs, repoPath] of await importGraph(LOCAL)) {
    const res = await fetch(`${base}/${servedAs}`);
    assert.equal(res.status, 200, `/${servedAs}`);
    assert.match(res.headers.get('content-type'), /javascript/);
    assert.equal(await res.text(), await fs.readFile(path.join(ROOT, repoPath), 'utf8'));
  }
  // The web-only files are not part of the local app.
  for (const p of ['/edition-web.js', '/lib/storage-browser.mjs', '/lib/garage.mjs']) assert.equal((await fetch(base + p)).status, 404, p);
});

test('the page adds its long-lived listeners once, never on each redraw', async () => {
  // #view outlives every redraw: a listener added to it inside a render function piles up, and
  // one click then runs once per visit to the page (Undo took off several fixes, New asked twice).
  const app = await fs.readFile(path.join(ROOT, 'public', 'app.js'), 'utf8');
  for (const name of ['renderTune', 'renderBuilds', 'renderMethod']) {
    const start = app.indexOf(`function ${name}(`);
    assert.ok(start >= 0, name);
    const body = app.slice(start, app.indexOf('\n}', start));
    assert.doesNotMatch(body, /\broot\.addEventListener\(|\$\('#view'\)\.addEventListener\(/, `${name} adds a listener to #view`);
  }
});
