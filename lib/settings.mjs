// Personal settings that stay on this PC: config.local.json next to server.mjs (git-ignored).
// Copy config.example.json to config.local.json and edit it. Every key is optional.
//   { "matsumiRuns": "D:/Racing/JS Spec Matsumi/runs.json" }
// Relative paths are resolved from the app folder. Environment variables still win.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Where Matsumi v1.1+ keeps its live board: %APPDATA%\JS Spec Matsumi\runs.json
 * (~/.config/JS Spec Matsumi/runs.json where APPDATA isn't set). Same rule Matsumi uses.
 */
export const appDataMatsumi = ({ env = process.env, home = os.homedir() } = {}) =>
  path.join(env.APPDATA || path.join(home, '.config'), 'JS Spec Matsumi', 'runs.json');

/** Where Matsumi before v1.1 kept its board: a sibling js-spec-matsumi folder. Now often a stale copy. */
export const siblingMatsumi = (root) => path.join(root, '..', 'js-spec-matsumi', 'data', 'runs.json');

const isFile = (file) => {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
};

/** Reads config.local.json. Never throws: a missing file means "no local settings". */
export function loadLocalSettings(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    return { settings: {}, problem: err.code === 'ENOENT' ? '' : `couldn't read ${path.basename(file)}: ${err.message}` };
  }
  let raw;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch (err) {
    return { settings: {}, problem: `${path.basename(file)} is not valid JSON: ${err.message}` };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { settings: {}, problem: `${path.basename(file)} must be a JSON object.` };
  const settings = {};
  if (typeof raw.matsumiRuns === 'string' && raw.matsumiRuns.trim()) settings.matsumiRuns = raw.matsumiRuns.trim();
  return { settings, problem: '' };
}

/**
 * Where to read Matsumi cars from, and why: TUNE_MATSUMI_RUNS, then config.local.json, then the
 * first board that exists of Matsumi's app-data folder and the old sibling folder. With neither,
 * the app-data path is reported, since that's where a current Matsumi will put it.
 * `from` is one of 'env', 'config', 'appdata', 'sibling', 'none'. Only checks that files exist.
 */
export function locateMatsumi({ root, env = process.env, settings = {}, home = os.homedir() }) {
  if (env.TUNE_MATSUMI_RUNS) return { file: env.TUNE_MATSUMI_RUNS, from: 'env' };
  if (settings.matsumiRuns) return { file: path.resolve(root, settings.matsumiRuns), from: 'config' };
  const appData = appDataMatsumi({ env, home });
  if (isFile(appData)) return { file: appData, from: 'appdata' };
  const sibling = siblingMatsumi(root);
  if (isFile(sibling)) return { file: sibling, from: 'sibling' };
  return { file: appData, from: 'none' };
}

/** Just the path from locateMatsumi. */
export const resolveMatsumi = (options) => locateMatsumi(options).file;

/** A few words for the startup banner on where the Matsumi path came from. */
export const MATSUMI_SOURCE = {
  env: 'TUNE_MATSUMI_RUNS',
  config: 'config.local.json',
  appdata: "Matsumi's app data folder",
  sibling: 'the old sibling folder (Matsumi 1.1+ keeps its live board in app data)',
  none: "Matsumi's app data; the old sibling folder has none either",
};
