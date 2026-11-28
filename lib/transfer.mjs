// Export and import of saved builds as a JSON file (web edition).
//
// An imported file is untrusted: it may come from anywhere, so it is size-capped, parsed in
// a try/catch, and every build goes through normaliseBuild() from builds.mjs, the same check
// the local server runs on every save. Nothing from the file is kept as-is:
//   - ids are always new (a file can't overwrite or collide with a build you already have),
//   - the tune snapshot is thrown away and worked out again from the car's inputs,
//   - names, notes and times are trimmed to the usual lengths,
//   - unknown fields are dropped.
// A real data/builds.json from the local edition is a valid import file too.

import { normaliseBuild } from './builds.mjs';

export const APP_ID = 'js-spec-tune';
export const MAX_IMPORT_BYTES = 1024 * 1024; // 1 MB, the same cap as the local server's API
export const MAX_IMPORT_BUILDS = 500;

const MB = `${MAX_IMPORT_BYTES / 1024 / 1024} MB`;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The export file: { filename, text }. `builds` are the saved builds, as stored. */
export function exportFile(builds, date = new Date()) {
  const payload = { app: APP_ID, kind: 'builds', version: 1, exportedAt: date.toISOString(), builds };
  return { filename: `js-spec-tune-builds-${date.toISOString().slice(0, 10)}.json`, text: `${JSON.stringify(payload, null, 2)}\n` };
}

/** A timestamp from a file, only if it is a sensible ISO date. Otherwise null. */
function safeDate(v) {
  if (typeof v !== 'string' || v.length > 40) return null;
  const t = Date.parse(v);
  if (!Number.isFinite(t) || t < Date.UTC(2000, 0, 1) || t > Date.now() + 86_400_000) return null;
  return new Date(t).toISOString();
}

/** A short, printable label for a skipped entry in the import report. */
function entryName(entry, index) {
  const raw = isObject(entry) && typeof entry.name === 'string' ? entry.name.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 40) : '';
  return raw ? `"${raw}"` : `Build ${index + 1}`;
}

/**
 * Check an import file's text. Throws an Error with a plain-English message if the whole file
 * is unusable. Otherwise returns
 *   { builds: [{ name, car, style, feels, linkedTime, notes, tune, createdAt, updatedAt }],
 *     skipped: [{ index, name, reason }] }
 * where `builds` are freshly validated (no ids yet) and `skipped` lists entries that failed.
 */
export function parseImport(text) {
  if (typeof text !== 'string') throw new Error('That file could not be read as text.');
  // Cheap check first (a character is at least one byte), then the exact byte count.
  if (text.length > MAX_IMPORT_BYTES || new TextEncoder().encode(text).length > MAX_IMPORT_BYTES) {
    throw new Error(`That file is too big to import (${MB} max).`);
  }
  let parsed;
  try {
    parsed = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new Error("That file isn't valid JSON, so it can't be a Tune builds export.");
  }
  // Our export ({ app, builds }), a local data/builds.json ({ version, builds }) or a bare array.
  const list = Array.isArray(parsed) ? parsed : isObject(parsed) && Array.isArray(parsed.builds) ? parsed.builds : null;
  if (!list) throw new Error("That file doesn't contain any Tune builds.");
  if (isObject(parsed) && parsed.app !== undefined && parsed.app !== APP_ID) throw new Error('That file was made by a different app, not JS SPEC // TUNE.');
  if (list.length === 0) throw new Error('That file has no builds in it.');
  if (list.length > MAX_IMPORT_BUILDS) throw new Error(`That file has ${list.length} builds. The most one import can take is ${MAX_IMPORT_BUILDS}.`);

  const builds = [];
  const skipped = [];
  list.forEach((entry, index) => {
    // normaliseBuild reports bad values as { error }, but a hostile entry can still make it
    // throw (an object where text should be, or arrays nested thousands deep). That entry is
    // skipped like any other bad one, so it can't stop the rest of the file importing.
    let build;
    let error;
    try {
      ({ build, error } = normaliseBuild(entry));
    } catch {
      error = "That entry couldn't be read as a build.";
    }
    if (error) {
      skipped.push({ index, name: entryName(entry, index), reason: error });
      return;
    }
    const createdAt = safeDate(entry.createdAt);
    const updatedAt = safeDate(entry.updatedAt) ?? createdAt;
    builds.push({ ...build, createdAt, updatedAt });
  });
  return { builds, skipped };
}

/** What makes two builds "the same" for import: everything you typed, not ids or dates. */
export function fingerprint(b) {
  return JSON.stringify([b.name, b.car, b.style, b.feels, b.linkedTime ?? '', b.notes ?? '']);
}

/**
 * Add parsed builds to a list (changing it), skipping ones already there.
 * `stamp()` returns { id, now }. Returns { added, duplicates }.
 */
export function mergeImport(existing, parsedBuilds, stamp) {
  const seen = new Set(existing.map(fingerprint));
  let added = 0;
  let duplicates = 0;
  for (const b of parsedBuilds) {
    const key = fingerprint(b);
    if (seen.has(key)) { duplicates++; continue; }
    seen.add(key);
    const { id, now } = stamp();
    existing.push({ id, ...b, createdAt: b.createdAt ?? now, updatedAt: b.updatedAt ?? now });
    added++;
  }
  return { added, duplicates };
}

/** One line for the toast after an import. */
export function importSummary({ added, duplicates, skipped }) {
  const n = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
  const parts = [added ? `Imported ${n(added, 'build')}.` : 'No new builds imported.'];
  if (duplicates) parts.push(`${n(duplicates, 'build')} ${duplicates === 1 ? 'was' : 'were'} already here.`);
  if (skipped.length) parts.push(`${n(skipped.length, 'entry', 'entries')} skipped: ${skipped[0].name}: ${skipped[0].reason}`);
  return parts.join(' ');
}
