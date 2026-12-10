// A saved build = the car inputs + style + the feel fixes applied, in order.
// The tune itself is recomputed on the server from those inputs, and a snapshot is kept so the
// exported text always matches what you saved, even if the formulas change later.

import { tuneFor, normaliseCar, defaultRanges, STYLES, FEELS, formatValue, USES, COMPOUNDS, ASPIRATIONS, UNITS } from './tune.mjs';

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
// filled in: ?car=<URI-encoded JSON>, the same fields normaliseCar() takes. A shared tune (Share
// link, below) adds &style=<id> and &feels=<id,id,...>, the feel tweaks in the order they were
// applied. The link is untrusted: it's capped, parsed, and goes through the same checks as typing
// the car in. Unknown fields are dropped, and nothing in it is ever saved without you pressing Save.
export const MAX_LINK_CAR = 2048; // characters of JSON
const LINK_PARAMS = ['car', 'style', 'feels'];
const MAX_LINK_FEELS = MAX_FEELS * 20; // characters: comfortably more than 40 of the longest feel id

/**
 * null when the link carries no car, { car, style, feels } when it's usable, or { error } (a
 * sentence to show). With no style in the link it's JS Spec; with no feels, there are none.
 */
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
  if (error) return { error: `The car in that link couldn't be opened: ${error}` };

  const style = params.get('style') || 'js';
  if (!STYLES.some((s) => s.id === style)) return { error: "The style in that link isn't one Tune knows, so the link wasn't opened." };
  const rawFeels = params.get('feels') ?? '';
  if (rawFeels.length > MAX_LINK_FEELS) return { error: 'The feel tweaks in that link are too long to open.' };
  const feels = rawFeels ? rawFeels.split(',') : [];
  if (feels.length > MAX_FEELS) return { error: `That link has more than ${MAX_FEELS} feel tweaks, so it wasn't opened.` };
  if (feels.some((f) => !FEELS.some((x) => x.id === f))) return { error: "A feel tweak in that link isn't one Tune knows, so the link wasn't opened." };
  return { car, style, feels };
}

/** The same query string without the link's car, style and feels, for tidying the address once read. */
export function withoutLinkCar(search) {
  const params = new URLSearchParams(String(search ?? ''));
  for (const p of LINK_PARAMS) params.delete(p);
  const rest = params.toString();
  return rest ? `?${rest}` : '';
}

/**
 * A link that opens this tune for someone else: the car's numbers, the style and the feel tweaks,
 * in the ?car= shape carFromLink() reads. Never the build's own name, linked time or notes: those
 * stay with you. Blank optional numbers and slider ranges left at the defaults are left out, to
 * keep the link short. `base` is the page the link opens: this site, or the public site for the
 * local edition. Returns { url } or { error } (a sentence to show). Nothing is sent anywhere: the
 * whole tune is in the link.
 */
export function shareLink(base, { car, style = 'js', feels = [] } = {}) {
  const { car: clean, error } = normaliseCar(car);
  if (error) return { error: `Fix this first: ${error}` };
  if (!STYLES.some((s) => s.id === style)) return { error: 'Pick a style first.' };
  const tweaks = Array.isArray(feels) ? feels : [];
  if (tweaks.length > MAX_FEELS || tweaks.some((f) => !FEELS.some((x) => x.id === f))) return { error: "Those feel tweaks can't go in a link." };

  const compact = {};
  for (const [k, v] of Object.entries(clean)) {
    if (k !== 'ranges' && v !== null && v !== '') compact[k] = v;
  }
  const defaults = defaultRanges(clean.units);
  const ranges = Object.fromEntries(Object.entries(clean.ranges).filter(([k, [lo, hi]]) => lo !== defaults[k][0] || hi !== defaults[k][1]));
  if (Object.keys(ranges).length) compact.ranges = ranges;
  const json = JSON.stringify(compact);
  if (json.length > MAX_LINK_CAR) return { error: 'This car has too much in it to fit in a link.' };

  let url;
  try {
    url = new URL(base);
  } catch {
    return { error: "Couldn't make a link from this page's address." };
  }
  const params = new URLSearchParams({ car: json, style });
  if (tweaks.length) params.set('feels', tweaks.join(','));
  url.search = `?${params}`;
  url.hash = 'tune';
  return { url: url.href };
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
