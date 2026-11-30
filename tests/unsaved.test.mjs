// Unsaved changes: the page compares tuneSnapshot() of what's on screen with the one it took when
// the tune was last loaded or saved, and asks before New tune or Load would throw edits away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { tuneSnapshot, normaliseBuild } from '../lib/builds.mjs';
import { defaultRanges } from '../lib/tune.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAR = { name: 'Alfa Romeo Giulia QV', units: 'metric', weight: 1250, frontPct: 54, powerHp: 505, drivetrain: 'RWD', piClass: 'S1', compound: 'semi', aero: 'both', use: 'road' };
const META = { name: 'Build A', linkedTime: '', notes: '' };
const snap = (over = {}) => tuneSnapshot({ car: CAR, style: 'js', feels: [], meta: META, ...over });

test('unsaved: a saved build and the same tune typed into the form match', () => {
  const { build } = normaliseBuild({ name: 'Build A', car: CAR, style: 'js', feels: [] });
  const saved = tuneSnapshot({ car: build.car, style: build.style, feels: build.feels, meta: { name: build.name, linkedTime: build.linkedTime, notes: build.notes } });
  // The form gives strings, blanks for the optional numbers, and the ranges as strings too.
  const ranges = Object.fromEntries(Object.entries(defaultRanges('metric')).map(([k, v]) => [k, v.map(String)]));
  const fromForm = { ...CAR, weight: '1250', frontPct: '54', powerHp: '505', torque: '', tyreWidthF: '', tyreWidthR: '', stockFinal: '3.5', aspiration: '', name: ' Alfa Romeo Giulia QV ', ranges };
  assert.equal(tuneSnapshot({ car: fromForm, style: 'js', feels: [], meta: META }), saved);
});

test('unsaved: any change that saving would keep counts', () => {
  const base = snap();
  assert.notEqual(snap({ car: { ...CAR, weight: 1666 } }), base, 'weight');
  assert.notEqual(snap({ car: { ...CAR, name: 'Something else' } }), base, 'car name');
  assert.notEqual(snap({ style: 'stable' }), base, 'style');
  assert.notEqual(snap({ feels: ['entry-understeer'] }), base, 'a feel tweak');
  assert.notEqual(snap({ meta: { ...META, notes: 'new note' } }), base, 'notes');
  assert.notEqual(snap({ car: { ...CAR, ranges: { ...defaultRanges('metric'), arb: [1, 50] } } }), base, 'a slider range');
  assert.notEqual(snap({ car: { ...CAR, weight: 'oops' } }), base, 'a car that fails the checks never matches');
  assert.equal(snap({ car: { ...CAR, weight: '1250.0' } }), base, 'the same number written differently is not a change');
});

test('unsaved: both guards in the page use the unsaved-changes check', async () => {
  const app = await fs.readFile(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const fn = (name) => app.slice(app.indexOf(`function ${name}(`), app.indexOf('\n}', app.indexOf(`function ${name}(`)));
  assert.match(fn('newTune'), /isDirty\(\) && !confirm\(/);
  assert.match(fn('loadBuild'), /isDirty\(\) && !confirm\(/);
  assert.match(fn('newTune'), /markSaved\(\)/);
  assert.match(fn('loadBuild'), /markSaved\(\)/);
  assert.doesNotMatch(app, /state\.feels\.length && state\.loadedId !== b\.id/, 'the old feels-only guard is gone');
});
