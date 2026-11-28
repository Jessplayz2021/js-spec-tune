// Export / import files. An import file is untrusted, so most of this is about hostile files.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { exportFile, parseImport, mergeImport, fingerprint, importSummary, MAX_IMPORT_BYTES, MAX_IMPORT_BUILDS } from '../lib/transfer.mjs';
import { normaliseBuild } from '../lib/builds.mjs';

const CAR = { name: 'Golf R', units: 'metric', weight: 1500, frontPct: 60, powerHp: 315, drivetrain: 'AWD', piClass: 'A', compound: 'sport', aero: 'none', use: 'road' };
const ENTRY = { name: 'Golf', car: CAR, style: 'balanced', feels: [], linkedTime: '', notes: '' };
const file = (builds, extra = {}) => JSON.stringify({ app: 'js-spec-tune', kind: 'builds', version: 1, ...extra, builds });

test('export: a dated, readable JSON file that imports straight back', () => {
  const { build } = normaliseBuild(ENTRY);
  const saved = [{ id: 'a', ...build, createdAt: '2026-01-02T03:04:05.000Z', updatedAt: '2026-02-03T04:05:06.000Z' }];
  const out = exportFile(saved, new Date('2026-11-28T09:00:00Z'));
  assert.equal(out.filename, 'js-spec-tune-builds-2026-11-28.json');
  const data = JSON.parse(out.text);
  assert.deepEqual([data.app, data.kind, data.version, data.exportedAt], ['js-spec-tune', 'builds', 1, '2026-11-28T09:00:00.000Z']);
  assert.match(out.text, /\n {2}"builds"/, 'pretty-printed, so you can read it');

  const back = parseImport(out.text);
  assert.equal(back.skipped.length, 0);
  assert.equal(back.builds[0].name, 'Golf');
  assert.equal(back.builds[0].createdAt, '2026-01-02T03:04:05.000Z', 'dates survive');
  assert.equal(back.builds[0].id, undefined, 'ids never come from the file');
  assert.equal(fingerprint(back.builds[0]), fingerprint(saved[0]));
});

test('import accepts our export, a local data/builds.json and a bare array', () => {
  assert.equal(parseImport(file([ENTRY])).builds.length, 1);
  assert.equal(parseImport(JSON.stringify({ version: 1, builds: [ENTRY] })).builds.length, 1);
  assert.equal(parseImport(JSON.stringify([ENTRY, ENTRY])).builds.length, 2);
  assert.equal(parseImport(`﻿${file([ENTRY])}`).builds.length, 1, 'a byte-order mark from Notepad is fine');
});

test('import refuses unusable files with a plain message', () => {
  const refused = (text, re) => assert.throws(() => parseImport(text), re);
  refused('', /isn't valid JSON/);
  refused('{ "builds": [', /isn't valid JSON/);
  refused('<html><script>alert(1)</script></html>', /isn't valid JSON/);
  refused('"just a string"', /doesn't contain any Tune builds/);
  refused('42', /doesn't contain any Tune builds/);
  refused('null', /doesn't contain any Tune builds/);
  refused(JSON.stringify({ builds: 'nope' }), /doesn't contain any Tune builds/);
  refused(JSON.stringify({ runs: [] }), /doesn't contain any Tune builds/);
  refused(file([]), /no builds in it/);
  refused(file([ENTRY], { app: 'js-spec-matsumi' }), /different app/);
  refused(JSON.stringify(Array(MAX_IMPORT_BUILDS + 1).fill(ENTRY)), /most one import can take/);
  assert.throws(() => parseImport(undefined), /could not be read/);
});

test('import has a size cap, counted in bytes', () => {
  const pad = (n) => file([ENTRY], { pad: 'x'.repeat(n) });
  const base = Buffer.byteLength(pad(0));
  assert.doesNotThrow(() => parseImport(pad(MAX_IMPORT_BYTES - base)));
  assert.throws(() => parseImport(pad(MAX_IMPORT_BYTES - base + 1)), /too big/);
  // Multi-byte characters: under the cap in characters, over it in bytes.
  const emoji = file([ENTRY], { pad: '🏎'.repeat(Math.ceil(MAX_IMPORT_BYTES / 4)) });
  assert.ok(emoji.length < MAX_IMPORT_BYTES * 1.1);
  assert.throws(() => parseImport(emoji), /too big/);
});

test('import checks every build with the same rules as saving, and reports the bad ones', () => {
  const entries = [
    ENTRY,
    { ...ENTRY, name: 'Too light', car: { ...CAR, weight: 2 } },
    { ...ENTRY, name: 'Odd style', style: 'unsafe' },
    { ...ENTRY, name: 'Odd feel', feels: ['launch-rockets'] },
    { ...ENTRY, name: 'Too many feels', feels: Array(41).fill('entry-understeer') },
    { ...ENTRY, name: 'Bad range', car: { ...CAR, ranges: { springsF: [100, 10] } } },
    'a string',
    null,
    [1, 2, 3],
  ];
  const { builds, skipped } = parseImport(JSON.stringify(entries));
  assert.equal(builds.length, 1);
  assert.deepEqual(skipped.map((s) => s.index), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(skipped[0].name, '"Too light"');
  assert.match(skipped[0].reason, /Weight/);
  assert.match(skipped[1].reason, /Style/);
  assert.match(skipped[2].reason, /Unknown track feel/);
  assert.match(skipped[3].reason, /more than 40/);
  assert.equal(skipped[6].name, 'Build 8', 'entries without a name get their 1-based place in the file');
});

test('import keeps nothing from the file as-is', () => {
  const hostile = {
    ...ENTRY,
    id: '../../evil',
    name: `  <img src=x onerror=alert(1)>${'n'.repeat(500)}  `,
    notes: 'x'.repeat(5000),
    linkedTime: '1'.repeat(500),
    tune: { items: { 'arb.front': { value: 'javascript:alert(1)' } }, sections: [] },
    car: { ...CAR, name: 'Golf\u0000R', extra: 'dropped', constructor: { prototype: { polluted: true } } },
    createdAt: 'yesterday',
    updatedAt: '9999-01-01T00:00:00Z',
    isAdmin: true,
  };
  const text = JSON.stringify([hostile]).replace('"isAdmin":true', '"isAdmin":true,"__proto__":{"polluted":true}');
  const { builds: [b] } = parseImport(text);

  assert.equal(b.id, undefined);
  assert.equal(b.isAdmin, undefined, 'unknown fields are dropped');
  assert.equal(b.name.length, 120, 'names are trimmed to 120 characters');
  assert.ok(b.name.startsWith('<img'), 'text stays text: the page shows it with textContent, never as HTML');
  assert.equal(b.notes.length, 1000);
  assert.equal(b.linkedTime.length, 40);
  assert.equal(b.car.extra, undefined);
  assert.ok(b.tune.items['arb.front'].value > 0, 'the tune is worked out again, not taken from the file');
  assert.equal(b.createdAt, null, 'a nonsense date is ignored');
  assert.equal(b.updatedAt, null, 'a date in the future is ignored');
  assert.equal({}.polluted, undefined, 'no prototype pollution');
  assert.equal(Object.getPrototypeOf(b), Object.prototype);
});

test('an entry that makes the checks throw is skipped, and the rest of the file still imports', () => {
  const deep = (n) => '['.repeat(n) + ']'.repeat(n);
  const text = `[${[
    JSON.stringify({ ...ENTRY, name: 'Good' }),
    JSON.stringify({ ...ENTRY, name: { toString: 1 } }), // String() on this throws a TypeError
    JSON.stringify({ ...ENTRY, notes: { valueOf: 1, toString: 1 } }),
    `{"name": ${deep(100000)}, "car": ${JSON.stringify(CAR)}, "style": "js"}`, // String() overflows the stack
  ].join(',')}]`;
  const { builds, skipped } = parseImport(text);
  assert.deepEqual(builds.map((b) => b.name), ['Good']);
  assert.deepEqual(skipped.map((s) => s.index), [1, 2, 3]);
  for (const s of skipped) assert.equal(s.reason, "That entry couldn't be read as a build.", 'a plain message, not a JavaScript error');
  assert.deepEqual(skipped.map((s) => s.name), ['Build 2', '"Golf"', 'Build 4']);
});

test('merging an import skips builds you already have and gives new ids', () => {
  const { builds: incoming } = parseImport(JSON.stringify([ENTRY, ENTRY, { ...ENTRY, name: 'Other' }]));
  const existing = [{ id: 'mine', ...incoming[0], createdAt: 't0', updatedAt: 't0' }];
  let n = 0;
  const result = mergeImport(existing, incoming, () => ({ id: `new-${++n}`, now: 'NOW' }));
  assert.deepEqual(result, { added: 1, duplicates: 2 });
  assert.deepEqual(existing.map((b) => [b.id, b.name, b.createdAt]), [['mine', 'Golf', 't0'], ['new-1', 'Other', 'NOW']]);
});

test('import summary reads naturally', () => {
  assert.equal(importSummary({ added: 1, duplicates: 0, skipped: [] }), 'Imported 1 build.');
  assert.equal(importSummary({ added: 3, duplicates: 2, skipped: [] }), 'Imported 3 builds. 2 builds were already here.');
  assert.equal(importSummary({ added: 0, duplicates: 1, skipped: [{ name: '"X"', reason: 'Weight is wrong.' }, {}] }),
    'No new builds imported. 1 build was already here. 2 entries skipped: "X": Weight is wrong.');
});
