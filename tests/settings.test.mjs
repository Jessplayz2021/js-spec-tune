import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { appDataMatsumi, locateMatsumi, loadLocalSettings, MATSUMI_SOURCE, resolveMatsumi, siblingMatsumi } from '../lib/settings.mjs';

// A fake machine in a temp dir: an app folder, a sibling Matsumi folder, an APPDATA folder and a
// home folder. Nothing here reads the real %APPDATA% or home: env and home are always injected.
async function fakeMachine(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'tune-matsumi-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const root = path.join(base, 'apps', 'js-spec-tune');
  const appData = path.join(base, 'Roaming');
  const home = path.join(base, 'home');
  await fs.mkdir(root, { recursive: true });
  const put = async (file) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '[]');
    return file;
  };
  return {
    root, home, appData,
    env: { APPDATA: appData },
    appDataFile: path.join(appData, 'JS Spec Matsumi', 'runs.json'),
    siblingFile: path.join(base, 'apps', 'js-spec-matsumi', 'data', 'runs.json'),
    put,
  };
}

test('settings: the two default Matsumi places', () => {
  const root = path.join(os.tmpdir(), 'apps', 'js-spec-tune');
  assert.equal(siblingMatsumi(root), path.join(os.tmpdir(), 'apps', 'js-spec-matsumi', 'data', 'runs.json'));
  const appData = path.join(os.tmpdir(), 'Roaming');
  const home = path.join(os.tmpdir(), 'home');
  assert.equal(appDataMatsumi({ env: { APPDATA: appData }, home }), path.join(appData, 'JS Spec Matsumi', 'runs.json'));
  // No APPDATA (macOS, Linux): ~/.config, as Matsumi does.
  assert.equal(appDataMatsumi({ env: {}, home }), path.join(home, '.config', 'JS Spec Matsumi', 'runs.json'));
  assert.equal(appDataMatsumi({ env: { APPDATA: '' }, home }), path.join(home, '.config', 'JS Spec Matsumi', 'runs.json'));
});

test('settings: TUNE_MATSUMI_RUNS wins over everything, even when both default boards exist', async (t) => {
  const m = await fakeMachine(t);
  await m.put(m.appDataFile);
  await m.put(m.siblingFile);
  const abs = path.join(os.tmpdir(), 'elsewhere', 'runs.json');
  const got = locateMatsumi({ root: m.root, home: m.home, env: { ...m.env, TUNE_MATSUMI_RUNS: 'x.json' }, settings: { matsumiRuns: abs } });
  assert.deepEqual(got, { file: 'x.json', from: 'env' });
});

test('settings: config.local.json wins over the defaults, even when both default boards exist', async (t) => {
  const m = await fakeMachine(t);
  await m.put(m.appDataFile);
  await m.put(m.siblingFile);
  const abs = path.join(os.tmpdir(), 'elsewhere', 'runs.json');
  assert.deepEqual(locateMatsumi({ root: m.root, home: m.home, env: m.env, settings: { matsumiRuns: abs } }), { file: abs, from: 'config' });
  // Relative paths start from the app folder, and needn't exist.
  assert.deepEqual(
    locateMatsumi({ root: m.root, home: m.home, env: m.env, settings: { matsumiRuns: '../boards/runs.json' } }),
    { file: path.join(path.dirname(m.root), 'boards', 'runs.json'), from: 'config' },
  );
});

test("settings: with nothing set, Matsumi's app-data board wins over a stale sibling copy", async (t) => {
  const m = await fakeMachine(t);
  await m.put(m.appDataFile);
  await m.put(m.siblingFile);
  assert.deepEqual(locateMatsumi({ root: m.root, home: m.home, env: m.env }), { file: m.appDataFile, from: 'appdata' });
  assert.equal(resolveMatsumi({ root: m.root, home: m.home, env: m.env }), m.appDataFile);
});

test('settings: with no APPDATA, the app-data board is found under ~/.config', async (t) => {
  const m = await fakeMachine(t);
  const dotConfig = await m.put(path.join(m.home, '.config', 'JS Spec Matsumi', 'runs.json'));
  await m.put(m.siblingFile);
  assert.deepEqual(locateMatsumi({ root: m.root, home: m.home, env: {} }), { file: dotConfig, from: 'appdata' });
});

test('settings: with no app-data board, the old sibling folder is used', async (t) => {
  const m = await fakeMachine(t);
  await m.put(m.siblingFile);
  assert.deepEqual(locateMatsumi({ root: m.root, home: m.home, env: m.env }), { file: m.siblingFile, from: 'sibling' });
  // A folder where the app-data file should be doesn't count as a board.
  await fs.mkdir(m.appDataFile, { recursive: true });
  assert.deepEqual(locateMatsumi({ root: m.root, home: m.home, env: m.env }), { file: m.siblingFile, from: 'sibling' });
});

test("settings: with no board anywhere, Tune reports Matsumi's app-data path", async (t) => {
  const m = await fakeMachine(t);
  assert.deepEqual(locateMatsumi({ root: m.root, home: m.home, env: m.env }), { file: m.appDataFile, from: 'none' });
  // Empty settings and env values count as not set.
  assert.deepEqual(locateMatsumi({ root: m.root, home: m.home, env: { ...m.env, TUNE_MATSUMI_RUNS: '' }, settings: {} }), { file: m.appDataFile, from: 'none' });
});

test('settings: locating the board never writes anything', async (t) => {
  const m = await fakeMachine(t);
  const before = await fs.readdir(path.dirname(m.root), { recursive: true });
  for (const env of [m.env, {}]) locateMatsumi({ root: m.root, home: m.home, env });
  assert.deepEqual(await fs.readdir(path.dirname(m.root), { recursive: true }), before);
  await assert.rejects(fs.stat(m.appData), { code: 'ENOENT' });
  await assert.rejects(fs.stat(m.home), { code: 'ENOENT' });
});

test('settings: every Matsumi source has words for the startup banner', () => {
  for (const from of ['env', 'config', 'appdata', 'sibling', 'none']) assert.ok(MATSUMI_SOURCE[from], from);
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
