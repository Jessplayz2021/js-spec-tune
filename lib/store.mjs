// Builds live in one readable JSON file. Writes are atomic (temp file + rename) and queued,
// and memory only changes once the file is safely on disk. A dated backup is taken before
// the first change each day.

import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { normaliseBuild } from './builds.mjs';

const KEEP_BACKUPS = 30;
const localDate = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const fail = (msg, status) => Object.assign(new Error(msg), { status });

export class Store {
  constructor(file) {
    this.file = path.resolve(file);
    this.backupDir = path.join(path.dirname(this.file), 'backups');
    this.data = { version: 1, builds: [] };
    this.queue = Promise.resolve();
    this.lastDailyBackup = null;
    this.tmpCount = 0;
  }

  async load() {
    try {
      const parsed = JSON.parse(await fs.readFile(this.file, 'utf8'));
      this.data = { version: 1, builds: Array.isArray(parsed.builds) ? parsed.builds : [] };
    } catch (err) {
      // A broken file is never silently replaced - stop and say so.
      if (err.code !== 'ENOENT') throw new Error(`Could not read ${this.file}: ${err.message}`);
    }
    return this;
  }

  get builds() {
    return this.data.builds;
  }

  get(id) {
    return this.data.builds.find((b) => b.id === id) ?? null;
  }

  // Serialise every change. fn works on a copy; the copy only replaces memory after the write lands.
  #mutate(fn) {
    const next = this.queue.then(async () => {
      const draft = structuredClone(this.data);
      const result = await fn(draft);
      await this.#dailyBackup();
      await this.#write(draft);
      this.data = draft;
      return result;
    });
    this.queue = next.catch(() => {});
    return next;
  }

  async #write(data) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.${++this.tmpCount}.tmp`;
    try {
      await fs.writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`);
      await fs.rename(tmp, this.file);
    } catch (err) {
      await fs.rm(tmp, { force: true }).catch(() => {});
      throw err;
    }
  }

  async backup(reason = 'daily') {
    try {
      await fs.access(this.file);
    } catch {
      return null; // nothing to back up yet
    }
    await fs.mkdir(this.backupDir, { recursive: true });
    const stamp = reason === 'daily' ? localDate() : new Date().toISOString().replace(/[:.]/g, '-');
    const target = path.join(this.backupDir, `builds-${stamp}${reason === 'daily' ? '' : `-${reason}`}.json`);
    await fs.copyFile(this.file, target);
    const all = (await fs.readdir(this.backupDir)).filter((f) => /^builds-.*\.json$/.test(f)).sort();
    for (const old of all.slice(0, Math.max(0, all.length - KEEP_BACKUPS))) {
      await fs.rm(path.join(this.backupDir, old), { force: true });
    }
    return target;
  }

  async #dailyBackup() {
    const today = localDate();
    if (this.lastDailyBackup === today) return;
    await this.backup('daily');
    this.lastDailyBackup = today;
  }

  add(input) {
    const { build, error } = normaliseBuild(input);
    if (error) return Promise.reject(fail(error, 400));
    return this.#mutate(async (data) => {
      const now = new Date().toISOString();
      const saved = { id: randomUUID(), ...build, createdAt: now, updatedAt: now };
      data.builds.push(saved);
      return saved;
    });
  }

  update(id, input) {
    const { build, error } = normaliseBuild(input);
    if (error) return Promise.reject(fail(error, 400));
    return this.#mutate(async (data) => {
      const i = data.builds.findIndex((b) => b.id === id);
      if (i === -1) throw fail('That build no longer exists.', 404);
      const saved = { ...data.builds[i], ...build, updatedAt: new Date().toISOString() };
      data.builds[i] = saved;
      return saved;
    });
  }

  duplicate(id) {
    return this.#mutate(async (data) => {
      const src = data.builds.find((b) => b.id === id);
      if (!src) throw fail('That build no longer exists.', 404);
      const now = new Date().toISOString();
      const copy = { ...structuredClone(src), id: randomUUID(), name: `${src.name} (copy)`.slice(0, 120), createdAt: now, updatedAt: now };
      data.builds.push(copy);
      return copy;
    });
  }

  remove(id) {
    return this.#mutate(async (data) => {
      const i = data.builds.findIndex((b) => b.id === id);
      if (i === -1) throw fail('That build no longer exists.', 404);
      const [gone] = data.builds.splice(i, 1);
      return gone;
    });
  }
}
