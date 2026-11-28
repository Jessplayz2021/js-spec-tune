// Personal settings that stay on this PC: config.local.json next to server.mjs (git-ignored).
// Copy config.example.json to config.local.json and edit it. Every key is optional.
//   { "matsumiRuns": "../js-spec-matsumi/data/runs.json" }
// Relative paths are resolved from the app folder. Environment variables still win.

import fs from 'node:fs';
import path from 'node:path';

/** The Matsumi board Tune looks for when nothing is configured: a sibling js-spec-matsumi folder. */
export const defaultMatsumi = (root) => path.join(root, '..', 'js-spec-matsumi', 'data', 'runs.json');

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

/** Where to read Matsumi cars from: TUNE_MATSUMI_RUNS, then config.local.json, then the sibling folder. */
export function resolveMatsumi({ root, env = process.env, settings = {} }) {
  if (env.TUNE_MATSUMI_RUNS) return env.TUNE_MATSUMI_RUNS;
  if (settings.matsumiRuns) return path.resolve(root, settings.matsumiRuns);
  return defaultMatsumi(root);
}
