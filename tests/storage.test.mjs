// The storage adapters: one interface, two places to keep builds.
//   - storage-browser.mjs (web edition) is tested with a fake localStorage, including damaged
//     data, a full quota and blocked storage.
//   - storage-api.mjs (local edition) is tested against the real server, so the local edition
//     is proven to work through the adapter end to end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createBrowserStorage, BUILDS_KEY, DAMAGED_PREFIX, MESSAGES } from '../lib/storage-browser.mjs';
import { createApiStorage } from '../lib/storage-api.mjs';
import { addBuild, updateBuild, duplicateBuild, removeBuild, isStoredBuild } from '../lib/garage.mjs';
import { Store } from '../lib/store.mjs';
import { createServer } from '../server.mjs';

const CAR = { name: 'Alfa Romeo Giulia QV', units: 'metric', weight: 1520, frontPct: 54, powerHp: 505, drivetrain: 'RWD', piClass: 'S1', compound: 'semi', aero: 'both', use: 'road' };
const INPUT = { name: 'Giulia', car: CAR, style: 'js', feels: ['entry-understeer'] };

/** A stand-in for window.localStorage: string values, an optional size quota, and failure switches. */
class FakeStorage {
  constructor({ quota = Infinity } = {}) {
    this.map = new Map();
    this.quota = quota;
    this.failWrites = null; // set to an Error to make every setItem throw it
  }
  get size() {
    let n = 0;
    for (const [k, v] of this.map) n += k.length + v.length;
    return n;
  }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) {
    if (this.failWrites) throw this.failWrites;
    const value = String(v);
    const after = this.size - (this.map.has(k) ? k.length + this.map.get(k).length : 0) + k.length + value.length;
    if (after > this.quota) throw Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError', code: 22 });
    this.map.set(k, value);
  }
  removeItem(k) { this.map.delete(k); }
}

/** A browser storage on a fake localStorage with predictable ids and a fixed clock. */
function browserStorage(fake = new FakeStorage()) {
  let n = 0;
  const storage = createBrowserStorage({ getStorage: () => fake, newId: () => `id-${++n}`, clock: () => new Date('2026-11-28T12:00:00Z') });
  return { storage, fake };
}

// ---------- the shared garage rules ----------

test('garage rules: add, update, duplicate, remove, with the server\'s messages', () => {
  const builds = [];
  const a = addBuild(builds, INPUT, { id: 'a', now: 't1' });
  assert.equal(a.id, 'a');
  assert.equal(a.createdAt, 't1');
  assert.ok(a.tune.items['arb.front'], 'the tune snapshot is worked out');
  assert.ok(isStoredBuild(a));

  const u = updateBuild(builds, 'a', { ...INPUT, name: 'Renamed', style: 'stable' }, 't2');
  assert.deepEqual([u.id, u.name, u.style, u.createdAt, u.updatedAt], ['a', 'Renamed', 'stable', 't1', 't2']);

  const c = duplicateBuild(builds, 'a', { id: 'c', now: 't3' });
  assert.equal(c.name, 'Renamed (copy)');
  c.car.weight = 1; // a deep copy: changing it leaves the original alone
  assert.equal(builds[0].car.weight, 1520);

  assert.equal(removeBuild(builds, 'a').id, 'a');
  assert.deepEqual(builds.map((b) => b.id), ['c']);
  assert.throws(() => removeBuild(builds, 'a'), (e) => e.status === 404 && /no longer exists/.test(e.message));
  assert.throws(() => addBuild(builds, { ...INPUT, style: 'nope' }, { id: 'x', now: 't' }), (e) => e.status === 400 && /Style/.test(e.message));
  // Bad input is reported before "missing", like the server always did.
  assert.throws(() => updateBuild(builds, 'missing', { ...INPUT, style: 'nope' }, 't'), (e) => e.status === 400);
  assert.equal(builds.length, 1, 'failed changes add nothing');
  assert.equal(isStoredBuild({ id: 'x' }), false);
});

// ---------- web edition: localStorage ----------

test('browser storage: save, list, update, duplicate, delete, all in one readable JSON value', async () => {
  const { storage, fake } = browserStorage();
  assert.deepEqual(await storage.list(), { builds: [], where: "this browser's storage (localStorage)", problem: '' });

  const a = await storage.add(INPUT);
  assert.equal(a.id, 'id-1');
  const raw = JSON.parse(fake.getItem(BUILDS_KEY));
  assert.equal(raw.version, 1, 'same shape as data/builds.json');
  assert.equal(raw.builds[0].name, 'Giulia');

  // A second adapter on the same storage (another tab, or after a reload) sees it.
  const { storage: again } = browserStorage(fake);
  assert.equal((await again.list()).builds.length, 1);

  const u = await storage.update(a.id, { ...INPUT, name: 'Giulia v2' });
  assert.equal(u.name, 'Giulia v2');
  const c = await storage.duplicate(a.id);
  assert.equal(c.name, 'Giulia v2 (copy)');
  assert.equal((await storage.remove(a.id)).id, a.id);
  assert.deepEqual((await storage.list()).builds.map((b) => b.name), ['Giulia v2 (copy)']);

  await assert.rejects(storage.remove('nope'), /no longer exists/);
  await assert.rejects(storage.add({ ...INPUT, car: { ...CAR, weight: 2 } }), /Weight/);
  assert.equal((await storage.list()).builds.length, 1, 'rejected changes write nothing');
});

test('browser storage: two tabs don\'t undo each other\'s saves', async () => {
  const fake = new FakeStorage();
  const { storage: tab1 } = browserStorage(fake);
  const { storage: tab2 } = browserStorage(fake);
  await tab1.add({ ...INPUT, name: 'From tab 1' });
  await tab2.add({ ...INPUT, name: 'From tab 2' }); // re-reads first, so tab 1's build survives
  assert.deepEqual((await tab1.list()).builds.map((b) => b.name), ['From tab 1', 'From tab 2']);
});

test('browser storage: a full quota gives a clear message and changes nothing', async () => {
  const fake = new FakeStorage();
  const { storage } = browserStorage(fake);
  await storage.add(INPUT);
  const before = fake.getItem(BUILDS_KEY);
  fake.quota = fake.size + 100; // room for almost nothing more

  await assert.rejects(storage.add({ ...INPUT, name: 'One too many' }), (e) => e.message === MESSAGES.full);
  await assert.rejects(storage.duplicate('id-1'), (e) => e.message === MESSAGES.full);
  assert.equal(fake.getItem(BUILDS_KEY), before, 'the saved builds are exactly as they were');
  // Deleting frees space, so it still works.
  await storage.remove('id-1');
  assert.equal((await storage.list()).builds.length, 0);

  // Browsers name the error differently: old Firefox used NS_ERROR_DOM_QUOTA_REACHED.
  fake.failWrites = Object.assign(new Error('full'), { name: 'NS_ERROR_DOM_QUOTA_REACHED' });
  await assert.rejects(storage.add(INPUT), (e) => e.message === MESSAGES.full);
});

test('browser storage: blocked storage is reported, never thrown at the page', async () => {
  const blocked = createBrowserStorage({ getStorage: () => { throw new DOMException('denied', 'SecurityError'); } });
  assert.deepEqual(await blocked.list(), { builds: [], where: "this browser's storage (localStorage)", problem: MESSAGES.blocked });
  await assert.rejects(blocked.add(INPUT), (e) => e.message === MESSAGES.blocked);
  await assert.rejects(blocked.exportBuilds(), (e) => e.message === MESSAGES.blocked);

  const missing = createBrowserStorage({ getStorage: () => undefined });
  assert.equal((await missing.list()).problem, MESSAGES.blocked);

  // Readable but every write refused (e.g. Safari private mode in the past).
  const fake = new FakeStorage();
  fake.failWrites = new DOMException('nope', 'SecurityError');
  const { storage } = browserStorage(fake);
  await assert.rejects(storage.add(INPUT), (e) => e.message === MESSAGES.blocked);
});

test('browser storage: damaged data is kept aside, never silently overwritten', async (t) => {
  for (const [label, raw] of [
    ['not JSON', '{ not json'],
    ['wrong shape', JSON.stringify({ version: 1, builds: 'nope' })],
    ['a broken build inside', JSON.stringify({ version: 1, builds: [{ id: 'x', name: 'half a build' }] })],
    ['null', 'null'],
  ]) {
    await t.test(label, async () => {
      const fake = new FakeStorage();
      fake.setItem(BUILDS_KEY, raw);
      const { storage } = browserStorage(fake);
      const listed = await storage.list();
      assert.deepEqual(listed.builds, []);
      const key = `${DAMAGED_PREFIX}2026-11-28T12:00:00.000Z`;
      assert.equal(listed.problem, MESSAGES.damaged(key));
      assert.equal(fake.getItem(key), raw, 'the damaged text is kept, byte for byte');
      assert.equal(fake.getItem(BUILDS_KEY), null);
      // The garage works again from empty.
      await storage.add(INPUT);
      assert.equal((await storage.list()).builds.length, 1);
      assert.equal(fake.getItem(key), raw);
    });
  }

  await t.test('no room to keep it aside: saving is switched off instead', async () => {
    const fake = new FakeStorage();
    fake.setItem(BUILDS_KEY, '{ damaged');
    fake.quota = fake.size; // full: the copy can't be written
    const { storage } = browserStorage(fake);
    assert.equal((await storage.list()).problem, MESSAGES.damagedLocked);
    await assert.rejects(storage.add(INPUT), (e) => e.message === MESSAGES.damagedLocked);
    assert.equal(fake.getItem(BUILDS_KEY), '{ damaged', 'still untouched');
  });

  await t.test('written by a newer version: left alone, saving switched off', async () => {
    const fake = new FakeStorage();
    const newer = JSON.stringify({ version: 2, builds: [], somethingNew: true });
    fake.setItem(BUILDS_KEY, newer);
    const { storage } = browserStorage(fake);
    assert.equal((await storage.list()).problem, MESSAGES.newer);
    await assert.rejects(storage.add(INPUT), (e) => e.message === MESSAGES.newer);
    assert.equal(fake.getItem(BUILDS_KEY), newer);
  });
});

test('browser storage: export and import round trip', async () => {
  const { storage } = browserStorage();
  await assert.rejects(storage.exportBuilds(), /no saved builds/);
  await storage.add(INPUT);
  await storage.add({ ...INPUT, name: 'Second', style: 'stable' });
  const { filename, text } = await storage.exportBuilds();
  assert.equal(filename, 'js-spec-tune-builds-2026-11-28.json');
  assert.equal(JSON.parse(text).builds.length, 2);

  // Into a fresh browser: everything arrives, with new ids.
  const { storage: other } = browserStorage();
  assert.deepEqual(await other.importBuilds(text), { added: 2, duplicates: 0, skipped: [] });
  assert.deepEqual((await other.list()).builds.map((b) => b.name), ['Giulia', 'Second']);
  // The same file again: nothing doubles up.
  assert.deepEqual(await other.importBuilds(text), { added: 0, duplicates: 2, skipped: [] });
  assert.equal((await other.list()).builds.length, 2);

  // An unusable file changes nothing.
  await assert.rejects(other.importBuilds('nope'), /isn't valid JSON/);
  assert.equal((await other.list()).builds.length, 2);
});

test('browser storage: an import that doesn\'t fit is refused whole', async () => {
  const fake = new FakeStorage();
  const { storage } = browserStorage(fake);
  await storage.add(INPUT);
  const many = JSON.stringify({ builds: Array.from({ length: 30 }, (_, i) => ({ ...INPUT, name: `Build ${i}` })) });
  fake.quota = fake.size + 2000;
  await assert.rejects(storage.importBuilds(many), (e) => e.message === MESSAGES.full);
  assert.equal((await storage.list()).builds.length, 1, 'no half import');
});

// ---------- local edition: the server API ----------

test('API storage: sends the app header on writes and passes server errors on', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, ...opts });
    if (url === '/api/builds/gone') return new Response(JSON.stringify({ error: 'That build no longer exists.' }), { status: 404 });
    if (url === '/api/builds' && opts.method === 'GET') return new Response(JSON.stringify({ builds: [], dataFile: '/data/builds.json' }));
    return new Response(JSON.stringify({ build: { id: 'x' } }), { status: 201 });
  };
  const storage = createApiStorage({ fetchImpl: fakeFetch });
  assert.equal(storage.canTransfer, false);
  assert.deepEqual(await storage.list(), { builds: [], where: '/data/builds.json', problem: '' });
  assert.equal(calls[0].headers['x-tune'], undefined, 'reads need no header');

  await storage.add(INPUT);
  assert.equal(calls[1].headers['x-tune'], '1');
  assert.equal(calls[1].headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[1].body), INPUT);

  await storage.duplicate('a/b');
  assert.equal(calls[2].url, '/api/builds/a%2Fb/duplicate', 'ids are URL-encoded');
  await assert.rejects(storage.remove('gone'), /no longer exists/);
});

test('API storage: the local edition works end to end through the adapter', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tune-adapter-'));
  const store = await new Store(path.join(dir, 'builds.json')).load();
  const server = createServer({ store, matsumiFile: path.join(dir, 'none.json') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(async () => { server.close(); await fs.rm(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const storage = createApiStorage({ fetchImpl: (url, opts) => fetch(base + url, opts) });

  const a = await storage.add(INPUT);
  const u = await storage.update(a.id, { ...INPUT, name: 'On disk' });
  assert.equal(u.name, 'On disk');
  const c = await storage.duplicate(a.id);
  assert.equal(c.name, 'On disk (copy)');
  await storage.remove(a.id);
  const { builds, where } = await storage.list();
  assert.deepEqual(builds.map((b) => b.name), ['On disk (copy)']);
  assert.equal(where, store.file);
  await assert.rejects(storage.update(a.id, INPUT), /no longer exists/);
  await assert.rejects(storage.add({ ...INPUT, style: 'nope' }), /Style/);
  // And it really is on disk.
  assert.equal(JSON.parse(await fs.readFile(store.file, 'utf8')).builds.length, 1);
});
