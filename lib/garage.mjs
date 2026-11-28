// The garage rules: how a list of saved builds changes when you add, update, duplicate or
// delete one. Pure functions with no I/O, so both places that keep builds use exactly the
// same rules:
//   - lib/store.mjs            (local edition: data/builds.json on your PC)
//   - lib/storage-browser.mjs  (web edition: localStorage in your browser)
// Each function changes the array it is given and returns the build it touched. Callers
// hand in a *copy* and only keep it once it has been saved safely.

import { normaliseBuild } from './builds.mjs';
import { STYLES } from './tune.mjs';

/** An Error with an HTTP-style status (400 bad input, 404 missing) that the server passes on. */
export const fail = (message, status) => Object.assign(new Error(message), { status });

function valid(input) {
  const { build, error } = normaliseBuild(input);
  if (error) throw fail(error, 400);
  return build;
}

function indexOf(builds, id) {
  const i = builds.findIndex((b) => b.id === id);
  if (i === -1) throw fail('That build no longer exists.', 404);
  return i;
}

/** Validate untrusted input and add it as a new build. `stamp` is { id, now }. */
export function addBuild(builds, input, { id, now }) {
  const saved = { id, ...valid(input), createdAt: now, updatedAt: now };
  builds.push(saved);
  return saved;
}

/** Replace a build's inputs (and tune snapshot), keeping its id and createdAt. */
export function updateBuild(builds, id, input, now) {
  const build = valid(input); // bad input is reported before "no longer exists"
  const i = indexOf(builds, id);
  const saved = { ...builds[i], ...build, updatedAt: now };
  builds[i] = saved;
  return saved;
}

/** Copy a build under a new id, named "<name> (copy)". */
export function duplicateBuild(builds, sourceId, { id, now }) {
  const src = builds[indexOf(builds, sourceId)];
  const copy = { ...structuredClone(src), id, name: `${src.name} (copy)`.slice(0, 120), createdAt: now, updatedAt: now };
  builds.push(copy);
  return copy;
}

/** Delete a build and return it. */
export function removeBuild(builds, id) {
  const [gone] = builds.splice(indexOf(builds, id), 1);
  return gone;
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * A light shape check for builds read back from storage we wrote ourselves. It is enough to
 * be sure the page can draw the build. (Imported files get the full check in transfer.mjs.)
 */
export function isStoredBuild(b) {
  return isObject(b)
    && typeof b.id === 'string' && b.id.length > 0
    && typeof b.name === 'string'
    && isObject(b.car)
    && STYLES.some((s) => s.id === b.style)
    && Array.isArray(b.feels)
    && isObject(b.tune) && Array.isArray(b.tune.sections) && isObject(b.tune.items);
}
