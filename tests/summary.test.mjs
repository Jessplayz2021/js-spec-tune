// GET /api/summary: the few counts JS SPEC // HUB shows on Tune's live widget.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { summarise } from '../lib/summary.mjs';
import { Store } from '../lib/store.mjs';
import { createServer } from '../server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = new Date('2026-11-30T12:00:00Z');
const CAR = { name: 'Alfa Romeo Giulia QV', units: 'metric', weight: 1520, frontPct: 54, powerHp: 505, drivetrain: 'RWD', piClass: 'S1', compound: 'semi', aero: 'both', use: 'road' };
const build = ({ car, ...over } = {}) => ({ id: 'x', name: 'Build', style: 'js', feels: [], linkedTime: '', notes: '', updatedAt: '2026-11-20T12:00:00Z', ...over, car: { ...CAR, ...car } });

function checkLimits(s) {
  assert.ok(s.headline.length <= 80, `headline too long: ${s.headline}`);
  for (const it of s.items) {
    assert.equal(typeof it.label, 'string');
    assert.equal(typeof it.value, 'string');
    assert.ok(it.label.length <= 24, it.label);
    assert.ok(it.value.length <= 16, it.value);
  }
}

test('summary: counts builds, distinct cars, builds with a time, and the latest build', () => {
  const s = summarise([
    build({ id: 'a', name: 'Giulia JS', linkedTime: '2:19.990', updatedAt: '2026-11-28T10:00:00Z' }),
    build({ id: 'b', name: 'Giulia stable', car: { name: '  alfa romeo giulia qv ' }, updatedAt: '2026-11-29T10:00:00Z' }),
    build({ id: 'c', name: 'Supra drift', car: { name: 'Toyota Supra', piClass: 'S2', drivetrain: 'RWD' }, linkedTime: '1:02.000', notes: 'secret note', updatedAt: '2026-11-30T09:00:00Z' }),
    build({ id: 'd', name: 'No car name', car: { name: '' }, updatedAt: '2026-11-01T09:00:00Z' }),
  ], { now: NOW });
  assert.deepEqual(s, {
    app: 'js-spec-tune',
    builds: 4,
    headline: '4 builds · latest: Supra drift (S2 RWD)',
    items: [
      { label: 'Builds', value: '4' },
      { label: 'Cars', value: '2' },
      { label: 'With a time', value: '2' },
      { label: 'Latest', value: '30 Nov' },
    ],
  });
  // Nothing private: no notes, no times, no tune values.
  const json = JSON.stringify(s);
  assert.doesNotMatch(json, /secret|2:19|1:02/);
  checkLimits(s);
});

test('summary: no builds, one build, an old build, long names and junk entries', () => {
  const empty = summarise([], { now: NOW });
  assert.equal(empty.builds, 0);
  assert.equal(empty.headline, 'No saved builds yet');
  assert.deepEqual(empty.items.map((i) => i.value), ['0', '0', '0', '—']);
  checkLimits(empty);

  const one = summarise([build({ name: 'Solo', updatedAt: '2025-06-03T12:00:00Z' })], { now: NOW });
  assert.equal(one.headline, '1 build · latest: Solo (S1 RWD)');
  assert.equal(one.items[3].value, '3 Jun 2025', 'a date from another year carries the year');
  checkLimits(one);

  const long = summarise([build({ name: 'A really long build name '.repeat(10) })], { now: NOW });
  assert.match(long.headline, /^1 build · latest: A really long.*… \(S1 RWD\)$/);
  checkLimits(long);

  const junk = summarise([null, 'nope', { name: 'Bare' }, build({ updatedAt: 'not a date' })], { now: NOW });
  assert.equal(junk.builds, 2);
  checkLimits(junk);
  assert.deepEqual(summarise(undefined, { now: NOW }).builds, 0);
});

test('API: GET /api/summary reads the saved builds and changes nothing', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tune-summary-'));
  const file = path.join(dir, 'builds.json');
  const store = await new Store(file).load();
  const server = createServer({ store, matsumiFile: path.join(dir, 'none.json') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(async () => { server.close(); await fs.rm(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;

  const first = await fetch(`${base}/api/summary`);
  assert.equal(first.status, 200);
  assert.match(first.headers.get('content-type'), /application\/json/);
  assert.equal((await first.json()).headline, 'No saved builds yet');

  const W = { 'x-tune': '1', 'Content-Type': 'application/json' };
  await fetch(`${base}/api/builds`, { method: 'POST', headers: W, body: JSON.stringify({ name: 'Giulia JS', car: CAR, style: 'js', notes: 'private' }) });
  const s = await (await fetch(`${base}/api/summary`)).json();
  assert.equal(s.app, 'js-spec-tune');
  assert.equal(s.builds, 1);
  assert.equal(s.headline, '1 build · latest: Giulia JS (S1 RWD)');
  assert.doesNotMatch(JSON.stringify(s), /private/);

  // Read-only: writes to it are not a route.
  assert.equal((await fetch(`${base}/api/summary`, { method: 'POST', headers: W, body: '{}' })).status, 404);
  assert.equal((await fetch(`${base}/api/summary/x`)).status, 404);
});

test('summary: nothing the browser loads asks for /api/summary (the website has no server)', async () => {
  for (const f of ['public/app.js', 'public/edition.js', 'public/edition-web.js', 'lib/storage-api.mjs', 'lib/storage-browser.mjs']) {
    assert.doesNotMatch(await fs.readFile(path.join(ROOT, f), 'utf8'), /api\/summary/, f);
  }
});
