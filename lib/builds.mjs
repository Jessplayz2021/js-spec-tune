// A saved build = the car inputs + style + the feel fixes applied, in order.
// The tune itself is recomputed on the server from those inputs, and a snapshot is kept so the
// exported text always matches what you saved, even if the formulas change later.

import { tuneFor, normaliseCar, STYLES, FEELS, formatValue, USES, COMPOUNDS, ASPIRATIONS, UNITS } from './tune.mjs';

const clip = (v, max) => String(v ?? '').trim().slice(0, max);
export const MAX_FEELS = 40;

/** Validate a build from the browser. Returns { build } (with a fresh tune snapshot) or { error }. */
export function normaliseBuild(input) {
  if (!input || typeof input !== 'object') return { error: 'Build data is missing.' };
  const style = STYLES.some((s) => s.id === input.style) ? input.style : null;
  if (!style) return { error: `Style must be one of ${STYLES.map((s) => s.label).join(', ')}.` };
  const feels = Array.isArray(input.feels) ? input.feels : [];
  if (feels.length > MAX_FEELS) return { error: `That's more than ${MAX_FEELS} feel tweaks. Clear a few first.` };
  if (feels.some((f) => !FEELS.some((x) => x.id === f))) return { error: 'Unknown track feel tweak.' };

  let result;
  try {
    result = tuneFor(input.car, style, feels);
  } catch (err) {
    return { error: err.message };
  }
  const name = clip(input.name, 120) || result.car.name || 'Untitled build';
  return {
    build: {
      name,
      car: result.car,
      style,
      feels: [...feels],
      linkedTime: clip(input.linkedTime, 40),
      notes: clip(input.notes, 1000),
      tune: result.tune,
    },
  };
}

/**
 * A fingerprint of the tune on screen: everything saving it would keep (car, style, feel tweaks,
 * name, time and notes). The page keeps one from the last load or save and compares, so it knows
 * when there are unsaved changes. The car is tidied first, so the form's strings ("1250") and a
 * saved build's numbers (1250) match. A car that doesn't pass the checks never matches a saved one.
 */
export function tuneSnapshot({ car, style, feels, meta } = {}) {
  const { car: clean } = normaliseCar(car);
  return JSON.stringify({
    car: clean ?? { invalid: car ?? null },
    style: style ?? null,
    feels: Array.isArray(feels) ? feels : [],
    meta: { name: clip(meta?.name, 120), linkedTime: clip(meta?.linkedTime, 40), notes: clip(meta?.notes, 1000) },
  });
}

// A car handed over in a link, so another app (JS SPEC // GARAGE DRAFT) can open Tune with a car
// filled in: ?car=<URI-encoded JSON>, the same fields normaliseCar() takes. The link is untrusted:
// it's capped, parsed, and goes through the same checks as typing the car in. Unknown fields are
// dropped, and nothing in it is ever saved without you pressing Save.
export const MAX_LINK_CAR = 2048; // characters of JSON

/** null when the link carries no car, { car } when it's usable, or { error } (a sentence to show). */
export function carFromLink(search) {
  const params = new URLSearchParams(String(search ?? ''));
  if (!params.has('car')) return null;
  const raw = params.get('car');
  if (raw.length > MAX_LINK_CAR) return { error: "The car in that link is too long to open." };
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return { error: "The car in that link couldn't be read." };
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: "The car in that link couldn't be read." };
  const { car, error } = normaliseCar(input);
  return error ? { error: `The car in that link couldn't be opened: ${error}` } : { car };
}

/** The same query string without its car, for tidying the address once it has been read. */
export function withoutLinkCar(search) {
  const params = new URLSearchParams(String(search ?? ''));
  params.delete('car');
  const rest = params.toString();
  return rest ? `?${rest}` : '';
}

const label = (list, id) => list.find((x) => x.id === id)?.label ?? id;

/**
 * Plain-text tune sheet in the game's menu order, ready to type into the tuning screen.
 * `timeLabel` names the linked time's line: "Matsumi" in the local edition, the edition's own
 * word on the website (public/edition-web.js), which has no Matsumi board.
 */
export function exportText(build, { timeLabel = 'Matsumi' } = {}) {
  const { car, tune } = build;
  const width = 26;
  const lines = [];
  const rule = '-'.repeat(44);
  lines.push(`JS SPEC // TUNE  -  ${build.name}`);
  lines.push(rule);
  lines.push(`Car        ${car.name || '(unnamed)'}`);
  lines.push(`Spec       ${car.piClass} class · ${car.drivetrain} · ${label(USES, car.use)} · ${label(COMPOUNDS, car.compound)} tyres`);
  const u = UNITS[car.units];
  lines.push(`Numbers    ${car.weight} ${u.weight} · ${car.frontPct}% front · ${car.powerHp} hp${car.torque ? ` · ${car.torque} ${u.torque}` : ''}${car.aspiration ? ` · ${label(ASPIRATIONS, car.aspiration)}` : ''}`);
  lines.push(`Style      ${label(STYLES, build.style)}${build.feels?.length ? ` + ${build.feels.length} feel tweak${build.feels.length === 1 ? '' : 's'}` : ''}`);
  if (build.linkedTime) lines.push(`${timeLabel.padEnd(10)} ${build.linkedTime}`);
  lines.push(rule);
  tune.sections.forEach((s, i) => {
    lines.push('');
    lines.push(`${i + 1}. ${s.title.toUpperCase()}`);
    for (const key of s.keys) {
      const it = tune.items[key];
      const name = `   ${it.label} `.padEnd(width, '.');
      lines.push(`${name} ${it.na ? 'n/a' : formatValue(it)}`);
    }
  });
  if (build.feels?.length) {
    lines.push('');
    lines.push(`Feel tweaks: ${build.feels.map((f) => label(FEELS, f)).join(', ')}`);
  }
  if (build.notes) {
    lines.push('');
    lines.push(`Notes: ${build.notes}`);
  }
  lines.push('');
  lines.push('Toe: + out / - in. Brake balance: % front. Centre: % rear. Pressures cold.');
  lines.push('Starting points - refine on track.');
  return `${lines.join('\n')}\n`;
}
