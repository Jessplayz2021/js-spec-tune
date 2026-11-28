// Web edition storage: saved builds live in this browser's localStorage.
// It has the same methods as storage-api.mjs (the local edition), so app.js never needs to
// know which one it is using. The interface is described in public/edition.js.
//
// The same promises as the local data/builds.json, as far as a browser allows:
//   - One readable JSON value: { version: 1, builds: [...] }, the same shape as builds.json.
//   - Every change re-reads storage first, applies the shared garage.mjs rule and writes the
//     whole list back. Nothing changes unless the write succeeds. (Re-reading also means two
//     open tabs don't quietly undo each other's saves.)
//   - Damaged data is never silently overwritten: it is copied aside under its own key first.
//   - If storage is blocked (some private windows, strict privacy settings) or full, you get a
//     clear message instead of a crash. The calculator itself keeps working either way.

import { addBuild, updateBuild, duplicateBuild, removeBuild, isStoredBuild } from './garage.mjs';
import { exportFile, parseImport, mergeImport } from './transfer.mjs';

export const BUILDS_KEY = 'js-spec-tune:builds';
export const DAMAGED_PREFIX = 'js-spec-tune:damaged:';

export const MESSAGES = {
  blocked: "This browser isn't letting Tune save anything (storage is blocked, or this is a private window). The calculator still works: use Copy as text to keep a tune.",
  full: "Your browser's storage for this site is full, so that wasn't saved. Export your builds as a backup, delete a few, then try again.",
  damaged: (key) => `Your saved builds in this browser were damaged and couldn't be read. They were kept aside under "${key}" in this site's storage, and the garage starts empty.`,
  damagedLocked: "Your saved builds in this browser are damaged and couldn't be read. Tune won't save over them, so saving is switched off until the damaged data is cleared from this site's storage.",
  newer: 'Your saved builds were written by a newer version of Tune. Reload the page to get it. Saving is switched off here so nothing is lost.',
};

const isQuotaError = (err) => err?.name === 'QuotaExceededError' || err?.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err?.code === 22 || err?.code === 1014;

/**
 * @param {object} [options]  Only tests need these.
 * @param {() => Storage} [options.getStorage]  Where to keep builds. Even *reading*
 *        window.localStorage can throw when storage is blocked, so it is fetched inside a try.
 * @param {() => string} [options.newId]  New build ids.
 * @param {() => Date} [options.clock]  The current time.
 */
export function createBrowserStorage({
  getStorage = () => globalThis.localStorage,
  newId = () => globalThis.crypto.randomUUID(),
  clock = () => new Date(),
} = {}) {
  const stamp = () => ({ id: newId(), now: clock().toISOString() });

  function open() {
    try {
      return getStorage() ?? null;
    } catch {
      return null;
    }
  }

  /** The current builds, plus `problem` (a message) and `locked` (true = don't write). */
  function read() {
    const store = open();
    let raw;
    try {
      if (!store) throw new Error('no storage');
      raw = store.getItem(BUILDS_KEY);
    } catch {
      return { builds: [], problem: MESSAGES.blocked, locked: true };
    }
    if (raw === null) return { builds: [], problem: '', locked: false };

    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch { /* handled as damaged below */ }
    if (parsed && typeof parsed === 'object' && typeof parsed.version === 'number' && parsed.version > 1) {
      return { builds: [], problem: MESSAGES.newer, locked: true };
    }
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.builds) && parsed.builds.every(isStoredBuild)) {
      return { builds: parsed.builds, problem: '', locked: false };
    }

    // Damaged. Keep a copy under its own key *before* the garage starts again, so nothing is
    // lost. If even that copy can't be written (storage full), stop writing altogether.
    const aside = `${DAMAGED_PREFIX}${clock().toISOString()}`;
    try {
      store.setItem(aside, raw);
      store.removeItem(BUILDS_KEY);
      return { builds: [], problem: MESSAGES.damaged(aside), locked: false };
    } catch {
      return { builds: [], problem: MESSAGES.damagedLocked, locked: true };
    }
  }

  function write(builds) {
    const store = open();
    if (!store) throw new Error(MESSAGES.blocked);
    try {
      store.setItem(BUILDS_KEY, JSON.stringify({ version: 1, builds }));
    } catch (err) {
      throw new Error(isQuotaError(err) ? MESSAGES.full : MESSAGES.blocked);
    }
  }

  /** Read, change a copy with `change(builds)`, write it back. Returns what `change` returns. */
  function mutate(change) {
    const { builds, problem, locked } = read();
    if (locked) throw new Error(problem);
    const draft = structuredClone(builds);
    const result = change(draft);
    write(draft); // throws on failure, and then nothing was changed
    return result;
  }

  return {
    kind: 'browser',
    canTransfer: true,

    async list() {
      const { builds, problem } = read();
      return { builds, where: "this browser's storage (localStorage)", problem };
    },
    async add(input) {
      return mutate((builds) => addBuild(builds, input, stamp()));
    },
    async update(id, input) {
      return mutate((builds) => updateBuild(builds, id, input, clock().toISOString()));
    },
    async duplicate(id) {
      return mutate((builds) => duplicateBuild(builds, id, stamp()));
    },
    async remove(id) {
      return mutate((builds) => removeBuild(builds, id));
    },

    /** { filename, text } of a JSON file with every saved build. */
    async exportBuilds() {
      const { builds, problem, locked } = read();
      if (locked && problem) throw new Error(problem);
      if (!builds.length) throw new Error('There are no saved builds to export yet.');
      return exportFile(builds, clock());
    },

    /** Validate an import file's text and add its builds. Returns { added, duplicates, skipped }. */
    async importBuilds(text) {
      const { builds: incoming, skipped } = parseImport(text); // throws a clear message if unusable
      const { added, duplicates } = incoming.length ? mutate((builds) => mergeImport(builds, incoming, stamp)) : { added: 0, duplicates: 0 };
      return { added, duplicates, skipped };
    },
  };
}
