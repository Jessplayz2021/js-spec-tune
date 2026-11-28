import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { defaultMatsumi, loadLocalSettings, resolveMatsumi } from '../lib/settings.mjs';

test('settings: Matsumi path comes from the env, then config.local.json, then a sibling folder', () => {
  const root = path.join(os.tmpdir(), 'apps', 'js-spec-tune');
  assert.equal(defaultMatsumi(root), path.join(os.tmpdir(), 'apps', 'js-spec-matsumi', 'data', 'runs.json'));
  assert.equal(resolveMatsumi({ root, env: {} }), defaultMatsumi(root));
  assert.equal(resolveMatsumi({ root, env: {}, settings: { matsumiRuns: '../boards/runs.json' } }), path.join(os.tmpdir(), 'apps', 'boards', 'runs.json'));
  const abs = path.join(os.tmpdir(), 'elsewhere', 'runs.json');
  assert.equal(resolveMatsumi({ root, env: {}, settings: { matsumiRuns: abs } }), abs);
  assert.equal(resolveMatsumi({ root, env: { TUNE_MATSUMI_RUNS: 'x.json' }, settings: { matsumiRuns: abs } }), 'x.json');
});

test('settings: config.local.json is optional, and a broken one is reported, not fatal', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tune-settings-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  assert.deepEqual(loadLocalSettings(path.join(dir, 'config.local.json')), { settings: {}, problem: '' });

  const good = path.join(dir, 'good.json');
  await fs.writeFile(good, `﻿${JSON.stringify({ matsumiRuns: ' ../js-spec-matsumi/data/runs.json ', unknown: 1 })}`);
  assert.deepEqual(loadLocalSettings(good), { settings: { matsumiRuns: '../js-spec-matsumi/data/runs.json' }, problem: '' });

  const broken = path.join(dir, 'broken.json');
  await fs.writeFile(broken, '{ "matsumiRuns": ');
  const r = loadLocalSettings(broken);
  assert.deepEqual(r.settings, {});
  assert.match(r.problem, /not valid JSON/);

  const wrong = path.join(dir, 'wrong.json');
  await fs.writeFile(wrong, '[]');
  assert.match(loadLocalSettings(wrong).problem, /must be a JSON object/);
});
