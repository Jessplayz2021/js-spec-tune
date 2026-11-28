import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

import {
  CLASSES, DRIVETRAINS, COMPOUNDS, USES, STYLES, FEELS, AERO_OPTIONS,
  normaliseCar, computeTune, applyFeel, tuneFor, defaultRanges, convertRanges, formatValue,
} from '../lib/tune.mjs';
import { normaliseBuild, exportText } from '../lib/builds.mjs';
import { readMatsumiCars } from '../lib/matsumi.mjs';
import { Store } from '../lib/store.mjs';
import { createServer } from '../server.mjs';
import { loadRemote, parseRemote } from '../lib/remote.mjs';

const tmpDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'tune-'));
const BASE = { name: 'Alfa Romeo Giulia QV', units: 'metric', weight: 1520, frontPct: 54, powerHp: 505, drivetrain: 'RWD', piClass: 'S1', compound: 'semi', aero: 'both', use: 'road' };
const car = (over = {}) => normaliseCar({ ...BASE, ...over }).car;

// Every number must be a real number, inside the slider limits, inside its own try-window.
function assertSane(tune, label) {
  for (const s of tune.sections) {
    for (const key of s.keys) {
      const it = tune.items[key];
      assert.ok(it, `${label}: ${key} missing`);
      if (it.na) { assert.equal(it.value, null); continue; }
      for (const f of ['value', 'lo', 'hi', 'min', 'max']) assert.ok(Number.isFinite(it[f]), `${label}: ${key}.${f} is ${it[f]}`);
      assert.ok(it.min <= it.lo && it.lo <= it.value && it.value <= it.hi && it.hi <= it.max, `${label}: ${key} ${it.min} <= ${it.lo} <= ${it.value} <= ${it.hi} <= ${it.max}`);
      assert.ok(typeof it.why === 'string' && it.why.length > 10 && !/NaN|undefined/.test(it.why), `${label}: ${key} why = ${it.why}`);
      assert.ok(!/NaN|undefined/.test(formatValue(it)), `${label}: ${key} format`);
    }
  }
}

// ---------- tune maths ----------

test('every output stays in range with no NaNs across drivetrain × use × compound × class × style × units', () => {
  let count = 0;
  for (const drivetrain of DRIVETRAINS) for (const use of USES.map((u) => u.id)) for (const compound of COMPOUNDS.map((c) => c.id))
    for (const piClass of CLASSES) for (const style of STYLES.map((s) => s.id)) for (const units of ['metric', 'imperial']) {
      const weight = units === 'imperial' ? 3300 : 1500;
      const c = car({ drivetrain, use, compound, piClass, units, weight, ranges: defaultRanges(units) });
      assertSane(computeTune(c, style), `${drivetrain}/${use}/${compound}/${piClass}/${style}/${units}`);
      count++;
    }
  assert.equal(count, 3 * 5 * 7 * 8 * 3 * 2);
});

test('extreme cars and odd slider ranges still stay in range', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 800; i++) {
    const lo = (a, b) => a + rnd() * (b - a);
    const sMin = lo(10, 400);
    const ranges = {
      springsF: [sMin, sMin + lo(1, 900)], springsR: [sMin, sMin + lo(1, 900)],
      heightF: [lo(2, 10), lo(10.5, 30)], heightR: [lo(2, 10), lo(10.5, 30)],
      aeroF: [lo(0, 200), lo(201, 700)], aeroR: [lo(0, 200), lo(201, 700)],
      arb: [1, 65], rebound: [lo(1, 5), lo(6, 20)], bump: [lo(1, 3), lo(4, 20)], final: [lo(2, 3), lo(3.1, 6.5)],
    };
    const c = car({
      drivetrain: DRIVETRAINS[i % 3], use: USES[i % 5].id, compound: COMPOUNDS[i % 7].id, piClass: CLASSES[i % 8], aero: AERO_OPTIONS[i % 4].id,
      weight: lo(400, 4000), frontPct: lo(25, 75), powerHp: lo(30, 3000), torque: i % 2 ? lo(20, 4000) : '', stockFinal: lo(1.5, 7),
      tyreWidthF: i % 3 ? lo(150, 400) : '', tyreWidthR: i % 3 ? lo(150, 400) : '', aspiration: ['', 'turbo', 'electric'][i % 3], ranges,
    });
    const t = computeTune(c, STYLES[i % 3].id);
    assertSane(t, `fuzz ${i}`);
    for (const f of FEELS) assertSane(applyFeel(t, f.id, c.drivetrain).tune, `fuzz ${i} ${f.id}`);
  }
});

test('springs and ARBs follow each axle\'s share of the weight', () => {
  const nose = computeTune(car({ frontPct: 62 }), 'balanced').items;
  const tail = computeTune(car({ frontPct: 42 }), 'balanced').items;
  assert.ok(nose['springs.front'].value > nose['springs.rear'].value);
  assert.ok(tail['springs.front'].value < tail['springs.rear'].value);
  assert.ok(nose['arb.front'].value > tail['arb.front'].value);
  // 50/50, A class, sport tyres, balanced: exactly the middle of the slider.
  const mid = computeTune(car({ frontPct: 50, piClass: 'A', compound: 'sport' }), 'balanced').items;
  assert.equal(mid['arb.front'].value, 33);
  assert.equal(mid['springs.front'].value, 8.5);
});

test('rebound follows the springs and bump sits at 50–70% of rebound', () => {
  for (const use of USES.map((u) => u.id)) for (const drivetrain of DRIVETRAINS) {
    const t = computeTune(car({ use, drivetrain }), 'balanced').items;
    for (const a of ['F', 'R']) {
      const ratio = t[`damp.bump${a}`].value / t[`damp.rebound${a}`].value;
      assert.ok(ratio >= 0.45 && ratio <= 0.75, `${use} ${a}: bump/rebound ${ratio}`);
    }
  }
  const soft = computeTune(car({ piClass: 'D', compound: 'street' }), 'balanced').items;
  const stiff = computeTune(car({ piClass: 'X', compound: 'slick' }), 'balanced').items;
  assert.ok(stiff['damp.reboundF'].value > soft['damp.reboundF'].value);
});

test('pressures by compound and use, converted for metric', () => {
  const psi = (over) => computeTune(car({ units: 'imperial', weight: 3086, frontPct: 50, ...over }), 'balanced').items;
  assert.equal(psi({ compound: 'slick' })['tyres.front'].value, 28);
  assert.equal(psi({ compound: 'street' })['tyres.front'].value, 30);
  const drag = psi({ use: 'drag', compound: 'drag' });
  assert.ok(drag['tyres.front'].value > drag['tyres.rear'].value + 15);
  const drift = psi({ use: 'drift', compound: 'drift' });
  assert.ok(drift['tyres.rear'].value > drift['tyres.front'].value);
  const bar = computeTune(car({ frontPct: 50, weight: 1400, compound: 'slick' }), 'balanced').items['tyres.front'];
  assert.equal(bar.unit, 'bar');
  assert.equal(bar.value, 1.93);
});

test('diff by drivetrain: only the relevant diffs appear', () => {
  const keys = (dt) => computeTune(car({ drivetrain: dt }), 'js').sections.find((s) => s.id === 'diff').keys;
  assert.deepEqual(keys('RWD'), ['diff.rearAccel', 'diff.rearDecel']);
  assert.deepEqual(keys('FWD'), ['diff.frontAccel', 'diff.frontDecel']);
  assert.deepEqual(keys('AWD'), ['diff.frontAccel', 'diff.frontDecel', 'diff.rearAccel', 'diff.rearDecel', 'diff.centre']);
  const awd = computeTune(car({ drivetrain: 'AWD' }), 'balanced').items;
  assert.equal(awd['diff.centre'].value, 65);
  assert.equal(computeTune(car({ drivetrain: 'RWD', use: 'drift' }), 'balanced').items['diff.rearAccel'].value, 100);
});

test('each use shapes the tune', () => {
  const t = (use) => computeTune(car({ use }), 'balanced').items;
  assert.ok(t('rally')['height.front'].value > t('road')['height.front'].value);
  assert.ok(t('rally')['springs.front'].value < t('road')['springs.front'].value);
  assert.ok(t('topspeed')['gearing.final'].value < t('road')['gearing.final'].value, 'top speed = longer gearing');
  assert.ok(t('rally')['gearing.final'].value > t('road')['gearing.final'].value, 'rally = shorter gearing');
  assert.equal(t('drift')['align.camberF'].value, -5);
  assert.equal(t('drift')['align.caster'].value, 7);
  assert.equal(t('drag')['aero.rear'].value, 70);
  assert.equal(t('drag')['align.camberF'].value, 0);
});

test('aero is n/a when it can\'t be adjusted', () => {
  const none = computeTune(car({ aero: 'none' }), 'js').items;
  assert.ok(none['aero.front'].na && none['aero.rear'].na);
  const rear = computeTune(car({ aero: 'rear' }), 'js').items;
  assert.ok(rear['aero.front'].na && !rear['aero.rear'].na);
});

test('car validation and unit conversion', () => {
  assert.match(normaliseCar({ ...BASE, weight: 90 }).error, /Weight/);
  assert.match(normaliseCar({ ...BASE, frontPct: 90 }).error, /Front weight/);
  assert.match(normaliseCar({ ...BASE, drivetrain: '4WD' }).error, /drivetrain/);
  assert.match(normaliseCar({ ...BASE, piClass: 'Z' }).error, /PI class/);
  assert.match(normaliseCar({ ...BASE, ranges: { ...defaultRanges('metric'), arb: [40, 10] } }).error, /min has to be lower/);
  assert.ok(normaliseCar({ ...BASE, weight: '3300', units: 'imperial' }).car);
  const back = convertRanges(convertRanges(defaultRanges('metric'), 'metric', 'imperial'), 'imperial', 'metric');
  assert.ok(Math.abs(back.springsF[1] - 14.3) < 0.2);
  const imp = convertRanges(defaultRanges('metric'), 'metric', 'imperial');
  assert.ok(Math.abs(imp.springsF[0] - 150) < 5 && Math.abs(imp.springsF[1] - 800) < 5, 'metric and imperial spring defaults describe the same range');
  assert.deepEqual(back.arb, [1, 65]);
});

// ---------- styles ----------

test('JS Spec: softer front, freer rear, more front camber, more accel diff, less rear aero', () => {
  for (const drivetrain of DRIVETRAINS) {
    const c = car({ drivetrain });
    const js = computeTune(c, 'js').items;
    const bal = computeTune(c, 'balanced').items;
    const st = computeTune(c, 'stable').items;
    assert.ok(js['arb.front'].value < bal['arb.front'].value && bal['arb.front'].value < st['arb.front'].value, `${drivetrain} front ARB`);
    assert.ok(js['arb.rear'].value > bal['arb.rear'].value && bal['arb.rear'].value > st['arb.rear'].value, `${drivetrain} rear ARB`);
    assert.ok(js['springs.front'].value < bal['springs.front'].value, `${drivetrain} front springs`);
    assert.ok(st['springs.rear'].value < bal['springs.rear'].value, `${drivetrain} stable rear springs`);
    assert.ok(js['align.camberF'].value < bal['align.camberF'].value, `${drivetrain} camber`);
    assert.ok(js['align.toeF'].value > bal['align.toeF'].value, `${drivetrain} toe`);
    assert.ok(js['aero.rear'].value < bal['aero.rear'].value && bal['aero.rear'].value < st['aero.rear'].value, `${drivetrain} rear aero`);
    assert.ok(js['brake.balance'].value < st['brake.balance'].value);
    const accel = drivetrain === 'FWD' ? 'diff.frontAccel' : 'diff.rearAccel';
    assert.ok(js[accel].value > bal[accel].value && bal[accel].value > st[accel].value, `${drivetrain} accel diff`);
    if (drivetrain === 'AWD') assert.ok(js['diff.centre'].value > bal['diff.centre'].value);
    assert.equal(js['tyres.front'].value, bal['tyres.front'].value, 'style leaves pressures alone');
  }
});

test('JS Spec stays inside its safe limits', () => {
  // Low-power RWD so the cap is what bites: 55 base + 8 bias is fine, but nothing above 75.
  for (const piClass of CLASSES) for (const compound of COMPOUNDS.map((x) => x.id)) {
    const t = computeTune(car({ piClass, compound, powerHp: 150 }), 'js').items;
    assert.ok(t['diff.rearAccel'].value <= 75);
    assert.ok(t['align.camberF'].value >= -3);
  }
  // From S1 up, the rear wing never drops below the front wing's slider position.
  for (const piClass of ['S1', 'S2', 'R', 'X']) {
    const t = computeTune(car({ piClass }), 'js').items;
    const p = (it) => (it.value - it.min) / (it.max - it.min);
    assert.ok(p(t['aero.rear']) >= p(t['aero.front']) - 0.01, piClass);
  }
});

test('style bias is skipped for straight-line uses', () => {
  for (const use of ['drag', 'topspeed']) {
    const js = computeTune(car({ use }), 'js');
    const bal = computeTune(car({ use }), 'balanced');
    for (const k of Object.keys(bal.items)) assert.deepEqual(js.items[k].value, bal.items[k].value, `${use} ${k}`);
    assert.ok(js.notes.some((n) => /style bias is not applied/.test(n)));
  }
});

// ---------- track feel ----------

test('every feel fix changes something for every drivetrain and never mutates the input', () => {
  for (const drivetrain of DRIVETRAINS) for (const f of FEELS) {
    const c = car({ drivetrain });
    const before = computeTune(c, 'js');
    const snapshot = JSON.stringify(before);
    const { tune, changes } = applyFeel(before, f.id, drivetrain);
    assert.ok(changes.length >= 2, `${drivetrain} ${f.id}`);
    for (const ch of changes) {
      assert.notEqual(ch.from, ch.to);
      assert.equal(tune.items[ch.key].value, ch.to);
      assert.match(ch.text, /→/);
    }
    assert.equal(JSON.stringify(before), snapshot);
  }
});

test('feel fixes do what they say', () => {
  const c = car({ drivetrain: 'RWD' });
  const t = computeTune(c, 'balanced');
  const after = (id) => applyFeel(t, id, 'RWD').tune.items;
  assert.ok(after('entry-understeer')['arb.front'].value < t.items['arb.front'].value);
  assert.ok(after('entry-understeer')['brake.balance'].value < t.items['brake.balance'].value);
  assert.ok(after('exit-oversteer')['diff.rearAccel'].value < t.items['diff.rearAccel'].value);
  assert.ok(after('bumpy')['height.front'].value > t.items['height.front'].value);
  assert.ok(after('bumpy')['springs.rear'].value < t.items['springs.rear'].value);
  assert.ok(after('traction')['gearing.final'].value < t.items['gearing.final'].value);
  assert.ok(after('traction')['tyres.rear'].value < t.items['tyres.rear'].value);
  assert.ok(after('high-speed')['aero.rear'].value > t.items['aero.rear'].value);
  assert.ok(after('high-speed')['align.toeR'].value < t.items['align.toeR'].value);
  // FWD: traction works on the front axle and adds accel lock.
  const f = computeTune(car({ drivetrain: 'FWD' }), 'balanced');
  const fx = applyFeel(f, 'traction', 'FWD').tune.items;
  assert.ok(fx['arb.front'].value < f.items['arb.front'].value);
  assert.ok(fx['diff.frontAccel'].value > f.items['diff.frontAccel'].value);
});

test('feel fixes saturate at the limits and say so', () => {
  let t = computeTune(car({ aero: 'none' }), 'js');
  let lastNotes = [];
  for (let i = 0; i < 40; i++) {
    for (const f of FEELS) {
      const out = applyFeel(t, f.id, 'RWD');
      t = out.tune;
      lastNotes = out.notes;
      assertSane(t, `round ${i} ${f.id}`);
      for (const a of ['F', 'R']) assert.ok(t.items[`damp.bump${a}`].value <= t.items[`damp.rebound${a}`].value);
    }
  }
  assert.ok(lastNotes.some((n) => /rear wing/.test(n)));
  const pinned = applyFeel(t, 'bumpy', 'RWD');
  assert.ok(pinned.notes.some((n) => /already at its/.test(n)));
  assert.throws(() => applyFeel(t, 'nope', 'RWD'), /Unknown feel/);
});

test('tuneFor replays feel fixes in order', () => {
  const { tune, log } = tuneFor(BASE, 'js', ['entry-understeer', 'entry-understeer']);
  assert.equal(log.length, 2);
  assert.equal(log[1].changes[0].from, log[0].changes[0].to);
  assert.equal(tune.items['arb.front'].value, log[1].changes[0].to);
  assert.throws(() => tuneFor({ ...BASE, weight: 1 }), /Weight/);
});

// ---------- builds & export ----------

test('export text lists every section in the game\'s menu order', () => {
  const { build } = normaliseBuild({ name: 'Giulia JS', car: BASE, style: 'js', feels: ['traction'], linkedTime: '2:19.990' });
  const text = exportText(build);
  const order = ['TYRES', 'GEARING', 'ALIGNMENT', 'ANTI-ROLL BARS', 'SPRINGS', 'DAMPING', 'AERO', 'BRAKES', 'DIFFERENTIAL'];
  const at = order.map((h) => text.indexOf(`. ${h}`));
  assert.ok(at.every((i) => i > 0), text);
  assert.deepEqual([...at].sort((a, b) => a - b), at);
  assert.match(text, /Matsumi {4}2:19\.990/);
  assert.match(text, /Final drive \.+ \d\.\d\d/);
  assert.match(text, /Feel tweaks: Won't put power down/);
  assert.match(normaliseBuild({ car: BASE, style: 'wild' }).error, /Style/);
  assert.match(normaliseBuild({ car: BASE, style: 'js', feels: ['made-up'] }).error, /feel/);
  assert.equal(normaliseBuild({ car: { ...BASE, name: '' }, style: 'js' }).build.name, 'Untitled build');
});

// ---------- Matsumi (read-only) ----------

test('reads Matsumi cars without ever writing to the file', async () => {
  const dir = await tmpDir();
  const file = path.join(dir, 'runs.json');
  const body = JSON.stringify({ runs: [
    { car: 'Toyota AE86', class: 'C', pi: 500, drivetrain: '' },
    { car: 'toyota ae86', class: 'B', pi: 600, drivetrain: 'RWD' },
    { car: 'Golf R', class: 'A', pi: 622, drivetrain: 'AWD' },
    { car: '', pi: 700 }, null, 'junk',
  ] });
  await fs.writeFile(file, body);
  const before = await fs.stat(file);
  const { available, cars } = await readMatsumiCars(file);
  assert.equal(available, true);
  assert.deepEqual(cars.map((c) => c.car), ['Golf R', 'Toyota AE86']);
  assert.deepEqual(cars[1], { car: 'Toyota AE86', class: 'B', pi: 600, drivetrain: 'RWD', runs: 2 });
  const after = await fs.stat(file);
  assert.equal(after.mtimeMs, before.mtimeMs);
  assert.equal(await fs.readFile(file, 'utf8'), body);

  await fs.writeFile(file, JSON.stringify([{ car: 'Bare array', class: 'S1' }]));
  assert.equal((await readMatsumiCars(file)).cars[0].car, 'Bare array');
  assert.equal((await readMatsumiCars(path.join(dir, 'missing.json'))).available, false);
  await fs.writeFile(file, '{oops');
  assert.equal((await readMatsumiCars(file)).available, false);
  await fs.rm(dir, { recursive: true, force: true });
});

// ---------- store ----------

test('store: atomic writes, queued saves, duplicate and delete', async () => {
  const dir = await tmpDir();
  const file = path.join(dir, 'data', 'builds.json');
  const store = await new Store(file).load();
  const input = { name: 'Giulia', car: BASE, style: 'js', feels: [] };

  // Twenty saves at once all land, in one valid file, with no temp files left over.
  const saved = await Promise.all(Array.from({ length: 20 }, (_, i) => store.add({ ...input, name: `Build ${i}` })));
  assert.equal(new Set(saved.map((b) => b.id)).size, 20);
  const reloaded = await new Store(file).load();
  assert.equal(reloaded.builds.length, 20);
  assert.ok(reloaded.builds[0].tune.items['arb.front']);
  const leftovers = (await fs.readdir(path.dirname(file))).filter((f) => f.endsWith('.tmp'));
  assert.deepEqual(leftovers, []);

  const copy = await store.duplicate(saved[0].id);
  assert.equal(copy.name, 'Build 0 (copy)');
  assert.notEqual(copy.id, saved[0].id);
  const updated = await store.update(copy.id, { ...input, name: 'Renamed', linkedTime: '2:20.100', style: 'stable' });
  assert.equal(updated.createdAt, copy.createdAt);
  assert.equal(updated.style, 'stable');
  await store.remove(saved[1].id);
  await assert.rejects(store.remove(saved[1].id), /no longer exists/);
  await assert.rejects(store.add({ ...input, style: 'nope' }), /Style/);
  assert.equal((await new Store(file).load()).builds.length, 20);

  // A failed write leaves both the file and memory exactly as they were.
  const fileBefore = await fs.readFile(file, 'utf8');
  const countBefore = store.builds.length;
  const realRename = fsp.rename;
  fsp.rename = async () => { throw Object.assign(new Error('disk said no'), { code: 'EIO' }); };
  try {
    await assert.rejects(store.add(input), /disk said no/);
  } finally {
    fsp.rename = realRename;
  }
  assert.equal(await fs.readFile(file, 'utf8'), fileBefore);
  assert.equal(store.builds.length, countBefore);
  assert.deepEqual((await fs.readdir(path.dirname(file))).filter((f) => f.endsWith('.tmp')), []);
  // ...and the queue still works afterwards.
  await store.add(input);
  assert.equal((await new Store(file).load()).builds.length, countBefore + 1);

  // A corrupt file is refused rather than overwritten.
  await fs.writeFile(file, '{ not json');
  await assert.rejects(new Store(file).load(), /Could not read/);
  await fs.rm(dir, { recursive: true, force: true });
});

// ---------- HTTP ----------

test('API: health, static files, CRUD, export, Matsumi, host guard and write header', async (t) => {
  const dir = await tmpDir();
  const matsumiFile = path.join(dir, 'runs.json');
  await fs.writeFile(matsumiFile, JSON.stringify({ runs: [{ car: 'Golf R', class: 'A', pi: 622, drivetrain: 'AWD' }] }));
  const store = await new Store(path.join(dir, 'builds.json')).load();
  const server = createServer({ store, matsumiFile });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(async () => { server.close(); await fs.rm(dir, { recursive: true, force: true }); });
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const W = { 'x-tune': '1', 'Content-Type': 'application/json' };

  assert.deepEqual(await (await fetch(`${base}/health`)).json(), { ok: true, app: 'js-spec-tune' });

  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal((await fetch(`${base}/lib/tune.mjs`)).status, 200);
  assert.equal((await fetch(`${base}/app.js`)).status, 200);
  assert.equal((await fetch(`${base}/server.mjs`)).status, 404);
  assert.equal((await fetch(`${base}/lib/store.mjs`)).status, 404);
  assert.equal((await fetch(`${base}/../data/builds.json`)).status, 404);
  assert.equal((await fetch(`${base}/%2e%2e/package.json`)).status, 404);

  const body = JSON.stringify({ name: 'Giulia JS', car: BASE, style: 'js', feels: ['entry-understeer'], linkedTime: '2:19.990' });

  // No custom header -> refused (blocks cross-site form posts), and nothing was saved.
  assert.equal((await fetch(`${base}/api/builds`, { method: 'POST', body })).status, 403);
  assert.equal((await fetch(`${base}/api/builds`, { method: 'POST', headers: { 'x-tune': '0' }, body })).status, 403);
  assert.equal(store.builds.length, 0);

  assert.equal((await fetch(`${base}/api/builds`, { method: 'POST', headers: W, body: '{nope' })).status, 400);
  const bad = await fetch(`${base}/api/builds`, { method: 'POST', headers: W, body: JSON.stringify({ car: { ...BASE, weight: 2 }, style: 'js' }) });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /Weight/);

  const created = await fetch(`${base}/api/builds`, { method: 'POST', headers: W, body });
  assert.equal(created.status, 201);
  const { build } = await created.json();
  assert.equal(build.feels.length, 1);
  assert.ok(build.tune.items['diff.rearAccel']);

  const put = await fetch(`${base}/api/builds/${build.id}`, { method: 'PUT', headers: W, body: JSON.stringify({ ...JSON.parse(body), name: 'Giulia v2' }) });
  assert.equal((await put.json()).build.name, 'Giulia v2');

  const dup = await fetch(`${base}/api/builds/${build.id}/duplicate`, { method: 'POST', headers: W });
  assert.equal(dup.status, 201);
  assert.equal((await dup.json()).build.name, 'Giulia v2 (copy)');

  const list = await (await fetch(`${base}/api/builds`)).json();
  assert.equal(list.builds.length, 2);

  const text = await fetch(`${base}/api/builds/${build.id}/export?download=1`);
  assert.match(text.headers.get('content-type'), /text\/plain/);
  assert.match(text.headers.get('content-disposition'), /tune-Giulia-v2\.txt/);
  assert.match(await text.text(), /1\. TYRES[\s\S]+9\. DIFFERENTIAL/);

  const cars = await (await fetch(`${base}/api/matsumi/cars`)).json();
  assert.deepEqual(cars.cars.map((c) => c.car), ['Golf R']);

  assert.equal((await fetch(`${base}/api/builds/${build.id}`, { method: 'DELETE', headers: W })).status, 200);
  assert.equal((await fetch(`${base}/api/builds/${build.id}`, { method: 'DELETE', headers: W })).status, 404);
  assert.equal((await fetch(`${base}/api/builds/${build.id}/export`)).status, 404);
  assert.equal((await fetch(`${base}/api/nothing`)).status, 404);

  // DNS-rebinding guard: a foreign Host header is refused, even for /health.
  const hostStatus = (host, p = '/api/builds') => new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port, path: p, headers: { Host: host } }, (res) => { res.resume(); resolve(res.statusCode); });
  });
  assert.equal(await hostStatus('evil.example'), 421);
  assert.equal(await hostStatus(`evil.example:${port}`, '/health'), 421);
  assert.equal(await hostStatus('127.0.0.1:1'), 421);
  assert.equal(await hostStatus(`localhost:${port}`, '/health'), 200);
});

// ---------- remote access over Tailscale ----------

const TAILNET = 'pc.tailnet.ts.net';
const ME = 'me@example.com';
const REMOTE = parseRemote({ hosts: [TAILNET], allowedLogins: [ME] });

async function startTune(t, remote) {
  const dir = await tmpDir();
  const store = await new Store(path.join(dir, 'builds.json')).load();
  const server = createServer({ store, matsumiFile: path.join(dir, 'none.json'), remote });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(async () => { server.close(); await fs.rm(dir, { recursive: true, force: true }); });
  return server.address().port;
}

/** Raw request with any headers (Host included), like tailscale serve would send. */
function rawReq(port, pathname, headers = {}, method = 'GET', body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

test('remote: loopback still works', async (t) => {
  const port = await startTune(t, REMOTE);
  assert.equal((await rawReq(port, '/health')).status, 200);
  assert.equal((await rawReq(port, '/api/builds', { Host: `localhost:${port}` })).status, 200);
});

test('remote: a loopback Host sent through Tailscale Serve is not "this PC", whoever is signed in', async (t) => {
  // Serve keeps whatever Host the tailnet client sent and always adds these headers (checked
  // against tailscale 1.104.7), so a loopback Host that arrives with any proxy header is refused.
  const port = await startTune(t, REMOTE);
  const serve = { 'Tailscale-Headers-Info': 'https://tailscale.com/s/serve-headers', 'X-Forwarded-For': '100.64.0.9', 'X-Forwarded-Host': `127.0.0.1:${port}`, 'X-Forwarded-Proto': 'https' };
  for (const extra of [
    { ...serve, 'Tailscale-User-Login': 'someone@else.com' },
    { ...serve, 'Tailscale-User-Login': ME }, // even the allowed login: from the tailnet, use the tailnet name
    serve, // a tagged device: no identity at all
    { 'X-Forwarded-For': '100.64.0.9' }, { 'Tailscale-User-Login': ME }, { Forwarded: 'for=100.64.0.9' }, { Via: '1.1 proxy' }, { 'X-Real-IP': '100.64.0.9' },
    { Tailscale_User_Login: ME }, { X_Forwarded_For: '100.64.0.9' }, { X_Real_IP: '100.64.0.9' }, // underscore spellings
  ]) {
    for (const loopback of [`127.0.0.1:${port}`, `localhost:${port}`]) {
      assert.equal((await rawReq(port, '/api/builds', { Host: loopback, ...extra })).status, 421, `${loopback} ${JSON.stringify(extra)}`);
    }
  }
  // The way in from the tailnet is the tailnet name, with the same Serve headers.
  assert.equal((await rawReq(port, '/api/builds', { Host: `${TAILNET}:${port}`, ...serve, 'X-Forwarded-Host': `${TAILNET}:${port}`, 'Tailscale-User-Login': ME })).status, 200);
  assert.equal((await rawReq(port, '/api/builds', { Host: `${TAILNET}:${port}`, ...serve, 'X-Forwarded-Host': `${TAILNET}:${port}`, 'Tailscale-User-Login': 'someone@else.com' })).status, 403);
});

test('remote: tailnet host + allowed login gets in; writes still need the app header', async (t) => {
  const port = await startTune(t, REMOTE);
  const H = { Host: `${TAILNET}:${port}`, 'Tailscale-User-Login': ME };
  for (const p of ['/', '/app.js', '/health', '/api/builds']) assert.equal((await rawReq(port, p, H)).status, 200, p);
  assert.equal((await rawReq(port, '/health', { ...H, 'Tailscale-User-Login': ME.toUpperCase() })).status, 200);
  assert.equal((await rawReq(port, '/api/builds', { ...H, 'Content-Type': 'application/json' }, 'POST', '{}')).status, 403);
  const withHeader = await rawReq(port, '/api/builds', { ...H, 'Content-Type': 'application/json', 'x-tune': '1' }, 'POST', '{}');
  assert.ok(![403, 421].includes(withHeader.status), `got ${withHeader.status}`); // past the guards; the body is what's judged now
});

test('remote: tailnet host with another login or none gets 403', async (t) => {
  const port = await startTune(t, REMOTE);
  for (const extra of [{ 'Tailscale-User-Login': 'other@example.com' }, {}, { 'Tailscale-User-Login': '' }]) {
    const res = await rawReq(port, '/api/builds', { Host: `${TAILNET}:${port}`, ...extra });
    assert.equal(res.status, 403, JSON.stringify(extra));
    assert.equal(res.body, 'This app is private.');
  }
});

test('remote: wrong port or spoofed login on another host is still 421', async (t) => {
  const port = await startTune(t, REMOTE);
  for (const host of [`${TAILNET}:${port + 1}`, TAILNET, `evil.example:${port}`, `${TAILNET}.evil.example:${port}`]) {
    assert.equal((await rawReq(port, '/health', { Host: host, 'Tailscale-User-Login': ME })).status, 421, host);
  }
});

test('remote: missing or invalid remote.json leaves remote off', async (t) => {
  const dir = await tmpDir();
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, 'bad.json'), '{ not json');
  for (const remote of [loadRemote(path.join(dir, 'missing.json')), loadRemote(path.join(dir, 'bad.json')), undefined]) {
    assert.equal(remote?.enabled ?? false, false);
    const port = await startTune(t, remote);
    assert.equal((await rawReq(port, '/health', { Host: `${TAILNET}:${port}`, 'Tailscale-User-Login': ME })).status, 421);
    assert.equal((await rawReq(port, '/health')).status, 200);
  }
});
