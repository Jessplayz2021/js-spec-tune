// Opening Tune with a car filled in: ?car=<URI-encoded JSON>, as JS SPEC // GARAGE DRAFT builds it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { carFromLink, withoutLinkCar, MAX_LINK_CAR } from '../lib/builds.mjs';
import { defaultRanges, tuneFor } from '../lib/tune.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const link = (input) => `?car=${encodeURIComponent(JSON.stringify(input))}`;

// Exactly the shape Garage Draft's tuneInputFor() (lib/tunebridge.mjs) hands to Tune's maths.
const GARAGE = {
  name: 'Alfa Romeo Giulia QV', units: 'metric', weight: 1585.4, frontPct: 54, powerHp: 560,
  drivetrain: 'RWD', aspiration: 'turbo', compound: 'semi', tyreWidthF: 255, tyreWidthR: 285,
  piClass: 'S1', aero: 'both', use: 'road', stockFinal: 3.5,
};

test('link car: the Garage Draft shape opens as-is, and gives the same tune Garage shows', () => {
  const { car, error } = carFromLink(link(GARAGE));
  assert.equal(error, undefined);
  for (const [k, v] of Object.entries(GARAGE)) assert.deepEqual(car[k], v, k);
  assert.deepEqual(car.ranges, defaultRanges('metric'), 'no ranges in the link: the usual defaults');
  assert.deepEqual(tuneFor(car, 'js', []).tune, tuneFor(GARAGE, 'js', []).tune);
  // Garage's optional bits can be missing or null.
  assert.ok(carFromLink(link({ ...GARAGE, tyreWidthF: null, tyreWidthR: undefined, aspiration: null })).car);
});

test('link car: optional fields, other units, ranges and awkward names', () => {
  const ranges = { ...defaultRanges('imperial'), arb: [5, 50] };
  const { car } = carFromLink(link({ name: 'Ford "GT" & Co + <b>#1</b> ünï', units: 'imperial', weight: 3300, frontPct: 47, powerHp: 650, torque: 550, drivetrain: 'RWD', piClass: 'R', ranges, secret: 'dropped' }));
  assert.equal(car.name, 'Ford "GT" & Co + <b>#1</b> ünï', 'the name survives encoding untouched (the page shows it as text)');
  assert.equal(car.units, 'imperial');
  assert.equal(car.torque, 550);
  assert.deepEqual(car.ranges.arb, [5, 50]);
  assert.equal('secret' in car, false, 'unknown fields are dropped');
  // Other query parameters are left alone.
  assert.ok(carFromLink(`?from=garage&${link(GARAGE).slice(1)}`).car);
});

test('link car: no car, or a bad one, is refused with a plain sentence', () => {
  assert.equal(carFromLink(''), null);
  assert.equal(carFromLink('?from=garage'), null);
  assert.equal(carFromLink(undefined), null);
  for (const bad of ['?car=', '?car=%7Bnope', '?car=[]', '?car=null', '?car=42', '?car="text"']) {
    assert.match(carFromLink(bad).error, /^The car in that link couldn't be read\.$/, bad);
  }
  assert.match(carFromLink(link({ ...GARAGE, weight: 90 })).error, /couldn't be opened: Weight should be/);
  assert.match(carFromLink(link({ ...GARAGE, drivetrain: '4WD' })).error, /drivetrain/);
  assert.match(carFromLink(link({ ...GARAGE, piClass: 'Z' })).error, /PI class/);
});

test('link car: capped at about 2 KB of JSON', () => {
  const pad = (n) => ({ ...GARAGE, filler: 'x'.repeat(n) });
  const size = (n) => JSON.stringify(pad(n)).length;
  const fits = MAX_LINK_CAR - size(0);
  assert.equal(size(fits), MAX_LINK_CAR);
  assert.ok(carFromLink(link(pad(fits))).car, 'exactly at the cap is fine');
  assert.match(carFromLink(link(pad(fits + 1))).error, /too long/);
  assert.match(carFromLink(link(pad(500_000))).error, /too long/);
});

test('link car: the address is tidied to drop only the car', () => {
  assert.equal(withoutLinkCar(link(GARAGE)), '');
  assert.equal(withoutLinkCar(`?a=1&${link(GARAGE).slice(1)}&b=2`), '?a=1&b=2');
  assert.equal(withoutLinkCar(''), '');
});

test('link car: the page reads it once at startup and asks before replacing unsaved work', async () => {
  const app = await fs.readFile(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const start = app.indexOf('function openCarFromLink(');
  const body = app.slice(start, app.indexOf('\n}', start));
  assert.match(body, /carFromLink\(location\.search\)/);
  assert.match(body, /history\.replaceState\(/, 'the car is taken out of the address');
  assert.match(body, /isDirty\(\) && !confirm\(/, 'unsaved work is asked about first');
  assert.match(body, /toast\(found\.error, true\)/, 'a bad link says why, quietly');
  assert.ok(app.indexOf('openCarFromLink();') > app.indexOf('// ---------- boot ----------'), 'called at boot');
});
