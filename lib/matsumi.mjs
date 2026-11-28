// Read-only peek at the JS SPEC // MATSUMI board so car names can be picked from it.
// This module only ever reads the file. It never opens it for writing.

import fs from 'node:fs/promises';
import { CLASSES, DRIVETRAINS } from './tune.mjs';

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_CARS = 2000;

/** Unique cars from a Matsumi runs file (an array, or { runs: [...] }). Never throws. */
export async function readMatsumiCars(file) {
  if (!file) return { available: false, cars: [], reason: 'No Matsumi file configured.' };
  let text;
  try {
    const info = await fs.stat(file);
    if (!info.isFile()) return { available: false, cars: [], reason: 'The Matsumi path is not a file.' };
    if (info.size > MAX_BYTES) return { available: false, cars: [], reason: 'The Matsumi file is too big to read.' };
    text = await fs.readFile(file, 'utf8');
  } catch (err) {
    return { available: false, cars: [], reason: err.code === 'ENOENT' ? 'No Matsumi board found.' : `Couldn't read the Matsumi board (${err.code ?? 'error'}).` };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { available: false, cars: [], reason: 'The Matsumi board isn\'t valid JSON.' };
  }
  const runs = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.runs) ? parsed.runs : [];
  const byKey = new Map();
  for (const run of runs) {
    if (!run || typeof run !== 'object') continue;
    const car = String(run.car ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
    if (!car) continue;
    const key = car.toLowerCase();
    const prev = byKey.get(key) ?? { car, class: '', pi: null, drivetrain: '', runs: 0 };
    const cls = String(run.class ?? '').trim().toUpperCase();
    const pi = Number(run.pi);
    const dt = String(run.drivetrain ?? '').trim().toUpperCase();
    // Later runs win, but an empty field never wipes a known one.
    byKey.set(key, {
      car: prev.car,
      class: CLASSES.includes(cls) ? cls : prev.class,
      pi: Number.isInteger(pi) && pi >= 100 && pi <= 999 ? pi : prev.pi,
      drivetrain: DRIVETRAINS.includes(dt) ? dt : prev.drivetrain,
      runs: prev.runs + 1,
    });
    if (byKey.size >= MAX_CARS) break;
  }
  const cars = [...byKey.values()].sort((a, b) => a.car.localeCompare(b.car, undefined, { sensitivity: 'base' }));
  return { available: true, cars };
}
