// The tune maths. Pure functions, no I/O, shared by the server and the browser.
//
// Everything here is a *starting point* built from well-known community heuristics
// (weight-distribution springs/ARBs, rebound from spring stiffness, pressures by compound,
// diff by drivetrain). Refine on track. The README explains each formula.
//
// Conventions (Forza style):
//   - Toe: positive = toe-out, negative = toe-in.
//   - Brake balance: % to the front.
//   - Centre diff balance: % to the rear.
//   - Pressures are cold.

export const CLASSES = ['D', 'C', 'B', 'A', 'S1', 'S2', 'R', 'X'];
export const DRIVETRAINS = ['FWD', 'RWD', 'AWD'];

export const COMPOUNDS = [
  { id: 'street', label: 'Street' },
  { id: 'sport', label: 'Sport' },
  { id: 'semi', label: 'Semi-slick' },
  { id: 'slick', label: 'Slick' },
  { id: 'rally', label: 'Rally' },
  { id: 'drift', label: 'Drift' },
  { id: 'drag', label: 'Drag' },
];

export const USES = [
  { id: 'road', label: 'Road / circuit' },
  { id: 'drift', label: 'Drift' },
  { id: 'rally', label: 'Rally / dirt' },
  { id: 'drag', label: 'Drag' },
  { id: 'topspeed', label: 'Top speed' },
];

export const ASPIRATIONS = [
  { id: '', label: 'Not set' },
  { id: 'na', label: 'Naturally aspirated' },
  { id: 'turbo', label: 'Turbo' },
  { id: 'twinturbo', label: 'Twin turbo' },
  { id: 'supercharged', label: 'Supercharged' },
  { id: 'electric', label: 'Electric' },
];

export const AERO_OPTIONS = [
  { id: 'both', label: 'Front and rear' },
  { id: 'front', label: 'Front only' },
  { id: 'rear', label: 'Rear only' },
  { id: 'none', label: 'Not adjustable' },
];

export const STYLES = [
  {
    id: 'js',
    label: 'JS Spec',
    tagline: 'Front grip. Rear problems.',
    blurb: 'Sharp front-end response, predictable rotation, and just enough rear looseness to keep you honest.',
    changes: [
      'Front ARB 15% softer, rear ARB 8% stiffer',
      'Front springs 8% softer',
      'Front camber −0.3°, toe-out +0.1°, caster +0.2°',
      'Accel diff +8% (FWD +4%, AWD centre +5% rear)',
      'Rear aero −8% of the slider, brakes 1% rearward',
    ],
    limits: 'Capped: road RWD accel diff ≤ 75%, front camber no lower than −3.0°, and from S1 up the rear wing stays at or above the front wing\'s slider position.',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    tagline: 'The plain community numbers.',
    blurb: 'Straight weight-distribution maths with no bias either way. A neutral reference point.',
    changes: ['No bias: every formula as written'],
    limits: '',
  },
  {
    id: 'stable',
    label: 'Stable',
    tagline: 'Planted rear, calm hands.',
    blurb: 'Leans toward a car that holds its line: a stiffer front, a softer and grippier rear, and less diff lock.',
    changes: [
      'Front ARB 8% stiffer, rear ARB 12% softer',
      'Rear springs 6% softer',
      'Rear toe-in +0.1°',
      'Accel diff −8% (FWD −4%, AWD centre −5%)',
      'Rear aero +8% of the slider, brakes 1% forward',
    ],
    limits: '',
  },
];

const NEUTRAL = { arbF: 1, arbR: 1, springF: 1, springR: 1, camberF: 0, toeF: 0, toeR: 0, caster: 0, accel: 0, accelFWD: 0, centre: 0, aeroR: 0, brake: 0 };
export const STYLE_BIAS = {
  js: { ...NEUTRAL, arbF: 0.85, arbR: 1.08, springF: 0.92, camberF: -0.3, toeF: 0.1, caster: 0.2, accel: 8, accelFWD: 4, centre: 5, aeroR: -0.08, brake: -1 },
  balanced: { ...NEUTRAL },
  stable: { ...NEUTRAL, arbF: 1.08, arbR: 0.88, springR: 0.94, toeR: -0.1, accel: -8, accelFWD: -4, centre: -5, aeroR: 0.08, brake: 1 },
};

// ---------- units ----------

export const UNITS = {
  metric: { id: 'metric', label: 'Metric', weight: 'kg', torque: 'N·m', pressure: 'bar', spring: 'kgf/mm', height: 'cm', aero: 'kgf' },
  imperial: { id: 'imperial', label: 'Imperial', weight: 'lb', torque: 'lb-ft', pressure: 'psi', spring: 'lb/in', height: 'in', aero: 'lb' },
};
// metric value × factor = imperial value
export const TO_IMPERIAL = { weight: 2.20462, torque: 0.737562, pressure: 14.5038, spring: 55.9974, height: 0.393701, aero: 2.20462 };

// Slider ranges differ per car, so they are inputs. Which unit each range uses:
export const RANGE_KEYS = [
  { key: 'springsF', label: 'Springs front', kind: 'spring', step: 0.1 },
  { key: 'springsR', label: 'Springs rear', kind: 'spring', step: 0.1 },
  { key: 'heightF', label: 'Ride height front', kind: 'height', step: 0.1 },
  { key: 'heightR', label: 'Ride height rear', kind: 'height', step: 0.1 },
  { key: 'aeroF', label: 'Aero front', kind: 'aero', step: 1 },
  { key: 'aeroR', label: 'Aero rear', kind: 'aero', step: 1 },
  { key: 'arb', label: 'Anti-roll bars', kind: null, step: 0.1 },
  { key: 'rebound', label: 'Rebound', kind: null, step: 0.1 },
  { key: 'bump', label: 'Bump', kind: null, step: 0.1 },
  { key: 'final', label: 'Final drive', kind: null, step: 0.01 },
];

const DEFAULT_RANGES = {
  imperial: { springsF: [150, 800], springsR: [150, 800], heightF: [4, 8], heightR: [4, 8], aeroF: [100, 300], aeroR: [150, 450] },
  metric: { springsF: [2.7, 14.3], springsR: [2.7, 14.3], heightF: [10, 20], heightR: [10, 20], aeroF: [45, 135], aeroR: [70, 205] },
  shared: { arb: [1, 65], rebound: [1, 20], bump: [1, 20], final: [2.2, 6.1] },
};

export function defaultRanges(units = 'metric') {
  const set = DEFAULT_RANGES[units === 'imperial' ? 'imperial' : 'metric'];
  const out = {};
  for (const { key } of RANGE_KEYS) out[key] = [...(set[key] ?? DEFAULT_RANGES.shared[key])];
  return out;
}

export function convertRanges(ranges, from, to) {
  if (from === to) return structuredClone(ranges);
  const out = {};
  for (const { key, kind, step } of RANGE_KEYS) {
    const pair = ranges[key];
    if (!kind) { out[key] = [...pair]; continue; }
    const f = to === 'imperial' ? TO_IMPERIAL[kind] : 1 / TO_IMPERIAL[kind];
    out[key] = pair.map((v) => roundTo(v * f, step));
  }
  return out;
}

// ---------- small maths helpers ----------

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const decimalsOf = (step) => (String(step).split('.')[1] ?? '').length;
export function roundTo(v, step) {
  return Number((Math.round(v / step) * step).toFixed(decimalsOf(step)));
}
const fit = (v, min, max, step) => clamp(roundTo(clamp(v, min, max), step), min, max);
const pos = (p) => clamp(p, 0.04, 0.96); // keep slider positions off the stops
const at = ([min, max], p) => min + clamp(p, 0, 1) * (max - min);
const posIn = ([min, max], v) => (max === min ? 0 : (v - min) / (max - min));
const pct = (x) => `${Math.round(x * 100)}%`;
const fmt = (v, step) => v.toFixed(decimalsOf(step));

// ---------- car input ----------

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));
const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);

export const CAR_DEFAULTS = {
  name: '', units: 'metric', weight: 1400, frontPct: 52, powerHp: 400, torque: null,
  drivetrain: 'RWD', aspiration: '', compound: 'sport', tyreWidthF: null, tyreWidthR: null,
  piClass: 'A', aero: 'none', use: 'road', stockFinal: 3.5,
};

/** Validate and tidy car input (strings from a form are fine). Returns { car } or { error }. */
export function normaliseCar(input) {
  if (!input || typeof input !== 'object') return { error: 'Car data is missing.' };
  const units = input.units === 'imperial' ? 'imperial' : 'metric';
  const car = { ...CAR_DEFAULTS, units };
  car.name = String(input.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);

  const weight = num(input.weight);
  const kg = units === 'imperial' ? weight / TO_IMPERIAL.weight : weight;
  if (!Number.isFinite(kg) || kg < 400 || kg > 4000) return { error: `Weight should be between ${units === 'imperial' ? '880 and 8,800 lb' : '400 and 4,000 kg'}.` };
  car.weight = Math.round(weight * 10) / 10;

  const frontPct = num(input.frontPct);
  if (!Number.isFinite(frontPct) || frontPct < 25 || frontPct > 75) return { error: 'Front weight should be between 25% and 75%.' };
  car.frontPct = Math.round(frontPct * 10) / 10;

  const hp = num(input.powerHp);
  if (!Number.isFinite(hp) || hp < 30 || hp > 3000) return { error: 'Power should be between 30 and 3,000 hp.' };
  car.powerHp = Math.round(hp);

  const torque = num(input.torque);
  if (Number.isFinite(torque) && torque !== 0) {
    if (torque < 20 || torque > 4000) return { error: 'Torque should be between 20 and 4,000 (or leave it blank).' };
    car.torque = Math.round(torque);
  }

  for (const k of ['tyreWidthF', 'tyreWidthR']) {
    const w = num(input[k]);
    if (Number.isFinite(w) && w !== 0) {
      if (w < 100 || w > 450) return { error: 'Tyre widths should be between 100 and 450 mm (or leave them blank).' };
      car[k] = Math.round(w);
    }
  }

  if (!DRIVETRAINS.includes(input.drivetrain)) return { error: 'Pick a drivetrain: FWD, RWD or AWD.' };
  car.drivetrain = input.drivetrain;
  if (!CLASSES.includes(input.piClass)) return { error: `PI class must be one of ${CLASSES.join(', ')}.` };
  car.piClass = input.piClass;
  car.compound = pick(input.compound, COMPOUNDS.map((c) => c.id), 'sport');
  car.use = pick(input.use, USES.map((u) => u.id), 'road');
  car.aero = pick(input.aero, AERO_OPTIONS.map((a) => a.id), 'none');
  car.aspiration = pick(input.aspiration ?? '', ASPIRATIONS.map((a) => a.id), '');

  const stockFinal = input.stockFinal === undefined || input.stockFinal === '' ? CAR_DEFAULTS.stockFinal : num(input.stockFinal);
  if (!Number.isFinite(stockFinal) || stockFinal < 1.5 || stockFinal > 7) return { error: 'Stock final drive should be between 1.50 and 7.00.' };
  car.stockFinal = Math.round(stockFinal * 100) / 100;

  const defaults = defaultRanges(units);
  car.ranges = {};
  for (const { key, label } of RANGE_KEYS) {
    const given = input.ranges?.[key];
    const pair = Array.isArray(given) ? given.map(num) : defaults[key];
    if (pair.length !== 2 || !pair.every(Number.isFinite)) return { error: `${label}: enter a min and a max.` };
    if (!(pair[0] < pair[1])) return { error: `${label}: the min has to be lower than the max.` };
    if (pair[0] < 0 || pair[1] > 100_000) return { error: `${label}: that range doesn't look right.` };
    car.ranges[key] = [pair[0], pair[1]];
  }
  return { car };
}

// ---------- the tune ----------

const CLASS_K = [0.86, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.18]; // D..X: faster classes run stiffer
const COMPOUND_K = { street: 0.92, sport: 1, semi: 1.05, slick: 1.1, rally: 0.85, drift: 1, drag: 1 };
const USE_K = {
  road: { spring: [1, 1], arb: [1, 1], reb: [1, 1], bump: [0.62, 0.62], height: [0.15, 0.2], fd: 1 },
  drift: { spring: [1.1, 0.9], arb: [1.15, 0.8], reb: [1, 0.9], bump: [0.6, 0.6], height: [0.3, 0.35], fd: 1.04 },
  rally: { spring: [0.55, 0.55], arb: [0.6, 0.6], reb: [0.7, 0.7], bump: [0.5, 0.5], height: [0.75, 0.8], fd: 1.08 },
  drag: { spring: [0.9, 0.5], arb: [1, 0.4], reb: [0.6, 1], bump: [0.7, 0.5], height: [0.35, 0.25], fd: 0.97 },
  topspeed: { spring: [1.1, 1.1], arb: [1, 1], reb: [1.05, 1.05], bump: [0.65, 0.65], height: [0.05, 0.05], fd: 0.86 },
};
const BASE_PSI = { street: [30, 30], sport: [29, 29], semi: [28.5, 28.5], slick: [28, 28], rally: [26, 26], drift: [30, 34], drag: [40, 18] };
const PSI_LIMITS = [15, 55];

// [accel, decel] by drivetrain and use. AWD also has a centre balance (% rear).
const DIFF = {
  RWD: { road: [55, 20], drift: [100, 45], rally: [45, 15], drag: [100, 0], topspeed: [60, 10] },
  FWD: { road: [30, 10], drift: [50, 20], rally: [30, 5], drag: [100, 0], topspeed: [25, 5] },
  AWD_F: { road: [25, 5], drift: [20, 0], rally: [30, 5], drag: [70, 0], topspeed: [20, 0] },
  AWD_R: { road: [60, 25], drift: [100, 40], rally: [50, 15], drag: [90, 0], topspeed: [60, 10] },
  CENTRE: { road: 65, drift: 85, rally: 60, drag: 55, topspeed: 65 },
};

export const SECTIONS = [
  { id: 'tyres', title: 'Tyres', keys: ['tyres.front', 'tyres.rear'] },
  { id: 'gearing', title: 'Gearing', keys: ['gearing.final'] },
  { id: 'alignment', title: 'Alignment', keys: ['align.camberF', 'align.camberR', 'align.toeF', 'align.toeR', 'align.caster'] },
  { id: 'arb', title: 'Anti-roll bars', keys: ['arb.front', 'arb.rear'] },
  { id: 'springs', title: 'Springs', keys: ['springs.front', 'springs.rear', 'height.front', 'height.rear'] },
  { id: 'damping', title: 'Damping', keys: ['damp.reboundF', 'damp.reboundR', 'damp.bumpF', 'damp.bumpR'] },
  { id: 'aero', title: 'Aero', keys: ['aero.front', 'aero.rear'] },
  { id: 'brakes', title: 'Brakes', keys: ['brake.balance', 'brake.pressure'] },
  { id: 'diff', title: 'Differential', keys: ['diff.frontAccel', 'diff.frontDecel', 'diff.rearAccel', 'diff.rearDecel', 'diff.centre'] },
];

function makeItem(key, o) {
  const value = fit(o.value, o.min, o.max, o.step);
  return {
    key, label: o.label, unit: o.unit ?? '', step: o.step, decimals: decimalsOf(o.step), signed: !!o.signed,
    min: o.min, max: o.max, spread: o.spread, value,
    lo: fit(value - o.spread, o.min, o.max, o.step), hi: fit(value + o.spread, o.min, o.max, o.step),
    why: o.why,
  };
}

/** Move an item to a new value, keeping it on its step, inside its limits, with a fresh window. */
export function refit(item, value) {
  if (item.na) return item;
  return makeItem(item.key, { ...item, value });
}

const naItem = (key, label, why) => ({ key, label, na: true, value: null, why });

export function formatValue(item, value = item.value) {
  if (item.na || value === null || value === undefined) return '—';
  const sign = item.signed && value > 0 ? '+' : '';
  const unit = !item.unit ? '' : item.unit === '°' || item.unit === '%' ? item.unit : ` ${item.unit}`;
  return `${sign}${value.toFixed(item.decimals)}${unit}`;
}

/** The whole tune for a normalised car. Pure and deterministic. */
export function computeTune(car, style = 'js') {
  if (!STYLE_BIAS[style]) style = 'js';
  const b = STYLE_BIAS[style];
  const u = UNITS[car.units];
  const R = car.ranges;
  const use = USE_K[car.use];
  const f = car.frontPct / 100;
  const r = 1 - f;
  const ci = CLASSES.indexOf(car.piClass);
  const kg = car.units === 'imperial' ? car.weight / TO_IMPERIAL.weight : car.weight;
  const pw = car.powerHp / (kg / 1000); // hp per tonne
  const torqueNm = car.torque ? (car.units === 'imperial' ? car.torque / TO_IMPERIAL.torque : car.torque) : null;
  const tpt = torqueNm ? torqueNm / (kg / 1000) : null; // N·m per tonne
  const dt = car.drivetrain;
  const road = car.use === 'road';
  const styled = ['road', 'rally', 'drift'].includes(car.use); // style biases don't apply to straight-line uses
  const sb = styled ? b : STYLE_BIAS.balanced;
  const styleNote = (txt) => (styled && style !== 'balanced' && txt ? ` ${STYLES.find((s) => s.id === style).label}: ${txt}` : '');
  const grip = CLASS_K[ci] * COMPOUND_K[car.compound];
  const gripWhy = `scaled ×${grip.toFixed(2)} for ${car.piClass} class on ${COMPOUNDS.find((c) => c.id === car.compound).label.toLowerCase()} tyres`;

  // Wider rear tyres carry more grip, so the rear can take a touch more stiffness.
  const stagger = car.tyreWidthF && car.tyreWidthR ? car.tyreWidthR / car.tyreWidthF : 1;
  const sk = clamp(1 + (stagger - 1) * 0.5, 0.95, 1.08);
  const staggerWhy = sk !== 1 ? ` Tyre stagger ${stagger.toFixed(2)} ×${sk.toFixed(2)}.` : '';

  const items = {};
  const notes = [];

  // ---- tyres ----
  let psi = [...BASE_PSI[car.compound]];
  const showP = (v) => (car.units === 'metric' ? `${(v / TO_IMPERIAL.pressure).toFixed(2)} bar` : `${v} psi`);
  const [bf, br] = BASE_PSI[car.compound];
  let psiWhy = `${COMPOUNDS.find((c) => c.id === car.compound).label} tyres start around ${bf === br ? showP(bf) : `${showP(bf)} front, ${showP(br)} rear`} cold.`;
  if (car.use === 'drift' && car.compound !== 'drift') { psi = [30, 33]; psiWhy = 'Drift: a higher rear pressure trims rear grip so the car slides more easily.'; }
  if (car.use === 'drag') { psi = [40, car.compound === 'drag' ? 18 : 24]; psiWhy = 'Drag: a hard front rolls easily, a soft rear widens the launch contact patch.'; }
  if (car.use === 'rally' && car.compound !== 'rally') { psi = psi.map((p) => p - 2); psiWhy += ` ${car.units === 'metric' ? '0.14 bar' : '2 psi'} lower for loose surfaces.`; }
  if (car.use === 'topspeed') { psi = psi.map((p) => p + 3); psiWhy += ` ${car.units === 'metric' ? '0.21 bar' : '3 psi'} higher to cut rolling resistance.`; }
  const loadAdj = clamp((kg - 1400) / 600, -1, 1.5);
  psi = [psi[0] + (f - 0.5) * 10 + loadAdj, psi[1] + (r - 0.5) * 10 + loadAdj];
  const toP = car.units === 'metric' ? (v) => v / TO_IMPERIAL.pressure : (v) => v;
  const pLim = car.units === 'metric' ? [1.03, 3.79] : PSI_LIMITS;
  const pStep = car.units === 'metric' ? 0.01 : 0.1;
  const pSpread = car.units === 'metric' ? 0.04 : 0.5;
  const pressure = (key, label, v, axle) => makeItem(key, {
    label, value: toP(v), min: pLim[0], max: pLim[1], step: pStep, unit: u.pressure, spread: pSpread,
    why: `${psiWhy} ${axle} carries ${pct(axle === 'Front' ? f : r)} of ${car.weight.toLocaleString("en-GB")} ${u.weight}, so it gets ${((axle === 'Front' ? f : r) - 0.5) * 10 + loadAdj >= 0 ? 'a bit more' : 'a bit less'}.`,
  });
  items['tyres.front'] = pressure('tyres.front', 'Front pressure', psi[0], 'Front');
  items['tyres.rear'] = pressure('tyres.rear', 'Rear pressure', psi[1], 'Rear');

  // ---- gearing ----
  const pwF = clamp(1 - (pw - 200) * 0.00025, 0.92, 1.05);
  const dtF = dt === 'AWD' ? 1.02 : dt === 'RWD' && pw > 300 ? 0.98 : 1;
  const aspF = car.aspiration === 'turbo' || car.aspiration === 'twinturbo' ? 1.01 : 1;
  const tqF = tpt && tpt > 450 ? 0.98 : 1;
  const fdFactor = use.fd * pwF * dtF * aspF * tqF;
  const fdValue = car.stockFinal * fdFactor;
  const change = fdFactor - 1;
  const reasons = [`${USES.find((x) => x.id === car.use).label.toLowerCase()} ×${use.fd}`, `${Math.round(pw)} hp/t ×${pwF.toFixed(2)}`];
  if (dtF !== 1) reasons.push(`${dt} ×${dtF}`);
  if (aspF !== 1) reasons.push('turbo ×1.01 keeps it spooled');
  if (tqF !== 1) reasons.push('big torque ×0.98');
  items['gearing.final'] = makeItem('gearing.final', {
    label: 'Final drive', value: fdValue, min: R.final[0], max: R.final[1], step: 0.01, spread: 0.15,
    why: `${Math.abs(change) < 0.005 ? 'Same as' : `${Math.abs(change * 100).toFixed(0)}% ${change > 0 ? 'shorter' : 'longer'} than`} stock ${car.stockFinal.toFixed(2)} (${reasons.join(', ')}). Higher number = shorter gears.`,
  });

  const gearing = {
    road: ['Set top gear so it just touches the limiter at the end of the longest straight.', 'Keep the middle gears close so each upshift lands back in peak power.', 'First only needs to get you off the line. Lengthen it if it just spins.'],
    drift: ['Aim to hold 2nd or 3rd through a whole corner without hitting the limiter.', 'Space 2nd to 4th evenly so a shift mid-drift doesn\'t bog the engine.', 'Shorter gears help low-power cars break traction. Longer ones calm big-power cars.'],
    rally: ['Short and close: most stages live in 2nd to 4th.', 'Keep 1st short for hairpins and tight switchbacks.', 'Top gear only needs the stage\'s fastest straight, not the car\'s top speed.'],
    drag: ['Lengthen 1st until it just stops spinning off the line.', 'Space each gear so the shift drops you right at peak torque.', 'Set top gear to hit the limiter just past the finish line.'],
    topspeed: ['Lengthen the final drive until top gear stops just short of the limiter.', 'Space the upper gears evenly. The low gears hardly matter here.', 'If it won\'t pull top gear, shorten the final drive by 0.05 at a time.'],
  }[car.use].slice();
  if (car.aspiration === 'electric') gearing.unshift('Most EVs have a single fixed gear, so the final drive is the only gearing you can change.');
  if (car.aspiration === 'turbo' || car.aspiration === 'twinturbo') gearing.push('Turbo: keep the gears tight enough that shifts land above the boost threshold.');

  // ---- alignment ----
  let camberF;
  let camberR;
  const slickBonus = car.compound === 'slick' ? 0.2 : car.compound === 'semi' ? 0.1 : 0;
  if (road) { camberF = -(1 + 0.12 * ci) - slickBonus; camberR = -(0.6 + 0.08 * ci) - slickBonus / 2; }
  else if (car.use === 'drift') { camberF = -5; camberR = -1; }
  else if (car.use === 'rally') { camberF = -1; camberR = -0.5; }
  else if (car.use === 'drag') { camberF = 0; camberR = 0; }
  else { camberF = -0.5; camberR = -0.3; }
  const camberBase = camberF;
  camberF = Math.max(camberF + sb.camberF, car.use === 'drift' ? -5 : -3);
  items['align.camberF'] = makeItem('align.camberF', {
    label: 'Front camber', value: camberF, min: -5, max: 5, step: 0.1, unit: '°', signed: true, spread: 0.3,
    why: road ? `Grows with class (more grip, more lean): ${camberBase.toFixed(1)}° for ${car.piClass}${slickBonus ? ' with sticky tyres' : ''}.${styleNote('0.3° more for front bite.')}`
      : { drift: 'Drift: full negative front camber keeps the outside tyre flat at big steering angles.', rally: 'Rally: little camber, because loose surfaces don\'t load the tyre edges much.', drag: 'Drag: flat tyres put the whole contact patch down in a straight line.', topspeed: 'Top speed: minimal camber cuts drag and tyre scrub.' }[car.use] + styleNote(car.use === 'drift' ? '' : '0.3° more for front bite.'),
  });
  items['align.camberR'] = makeItem('align.camberR', {
    label: 'Rear camber', value: camberR, min: -5, max: 5, step: 0.1, unit: '°', signed: true, spread: 0.3,
    why: road ? 'Less than the front: the rear needs a flat patch for traction under power.' : car.use === 'drift' ? 'Drift: a little rear camber keeps grip predictable while sliding.' : 'Kept small so the rear tyre stays flat for traction.',
  });

  const toeF = { road: 0, drift: 0.5, rally: 0.1, drag: 0, topspeed: 0 }[car.use] + sb.toeF;
  const toeR = { road: dt === 'RWD' && pw > 300 ? -0.1 : 0, drift: -0.2, rally: -0.1, drag: 0, topspeed: 0 }[car.use] + sb.toeR;
  items['align.toeF'] = makeItem('align.toeF', {
    label: 'Front toe', value: toeF, min: -5, max: 5, step: 0.1, unit: '°', signed: true, spread: 0.1,
    why: `${car.use === 'drift' ? 'Drift: toe-out helps the car hold big angle.' : car.use === 'rally' ? 'A hint of toe-out sharpens turn-in on loose surfaces.' : 'Zero is the neutral start. + is toe-out (sharper turn-in), - is toe-in (calmer).'}${styleNote(sb.toeF ? '0.1° toe-out for a quicker front.' : '')}`,
  });
  items['align.toeR'] = makeItem('align.toeR', {
    label: 'Rear toe', value: toeR, min: -5, max: 5, step: 0.1, unit: '°', signed: true, spread: 0.1,
    why: `${toeR < 0 ? 'A little toe-in steadies the rear under power and at speed.' : 'Zero: no extra stability needed for this setup.'}${styleNote(sb.toeR ? '0.1° extra toe-in for stability.' : '')}`,
  });
  const caster = { road: 5 + 0.15 * ci, drift: 7, rally: 5, drag: 5, topspeed: 5.5 }[car.use] + sb.caster;
  items['align.caster'] = makeItem('align.caster', {
    label: 'Caster', value: caster, min: 1, max: 7, step: 0.1, unit: '°', spread: 0.5,
    why: `${car.use === 'drift' ? 'Drift: max caster adds self-steer so the wheel catches slides.' : 'More caster adds camber as you turn in and firms up the steering. Faster classes use more.'}${styleNote(sb.caster ? '+0.2° for front bite on turn-in.' : '')}`,
  });

  // ---- anti-roll bars & springs: each axle's share of the weight, scaled ----
  const arbRange = R.arb;
  const pAF = pos(f * use.arb[0] * grip * sb.arbF);
  const pAR = pos(r * use.arb[1] * grip * sk * sb.arbR);
  items['arb.front'] = makeItem('arb.front', {
    label: 'Front ARB', value: at(arbRange, pAF), min: arbRange[0], max: arbRange[1], step: 0.1, spread: 0.08 * (arbRange[1] - arbRange[0]),
    why: `Front carries ${pct(f)}, so it gets ${pct(f)} of the slider, ${gripWhy}.${styleNote(sb.arbF < 1 ? '15% softer for front grip.' : sb.arbF > 1 ? '8% stiffer for a calmer front.' : '')}`,
  });
  items['arb.rear'] = makeItem('arb.rear', {
    label: 'Rear ARB', value: at(arbRange, pAR), min: arbRange[0], max: arbRange[1], step: 0.1, spread: 0.08 * (arbRange[1] - arbRange[0]),
    why: `Rear carries ${pct(r)} of the weight, same method.${staggerWhy}${styleNote(sb.arbR > 1 ? '8% stiffer for a freer rear.' : sb.arbR < 1 ? '12% softer to plant the rear.' : '')}`,
  });

  const pSF = pos(f * use.spring[0] * grip * sb.springF);
  const pSR = pos(r * use.spring[1] * grip * sk * sb.springR);
  const sU = u.spring;
  items['springs.front'] = makeItem('springs.front', {
    label: 'Front springs', value: at(R.springsF, pSF), min: R.springsF[0], max: R.springsF[1], step: 0.1, unit: sU, spread: 0.08 * (R.springsF[1] - R.springsF[0]),
    why: `${pct(f)} front weight → ${pct(pSF)} of the way up the slider, ${gripWhy}.${styleNote(sb.springF < 1 ? '8% softer for front grip.' : '')}`,
  });
  items['springs.rear'] = makeItem('springs.rear', {
    label: 'Rear springs', value: at(R.springsR, pSR), min: R.springsR[0], max: R.springsR[1], step: 0.1, unit: sU, spread: 0.08 * (R.springsR[1] - R.springsR[0]),
    why: `${pct(r)} rear weight → ${pct(pSR)} of the slider.${car.use === 'drag' ? ' Drag: soft rear lets the car squat onto the tyres.' : ''}${staggerWhy}${styleNote(sb.springR < 1 ? '6% softer rear for traction.' : '')}`,
  });

  let hF = use.height[0];
  let hR = use.height[1];
  if (road && car.compound === 'street' && ci <= 1) { hF += 0.1; hR += 0.1; }
  if (road && car.aero !== 'none') { hF -= 0.05; hR -= 0.05; }
  const hWhy = {
    road: 'Low for a low centre of gravity, a little rake (rear higher) for turn-in. Raise it if it bottoms out.',
    drift: 'Mid-low: enough travel for kerbs and weight transfer.',
    rally: 'High: suspension travel for jumps and ruts matters more than centre of gravity.',
    drag: 'Rear lower than the front helps the car squat onto the drive tyres.',
    topspeed: 'As low as it goes to cut drag. Raise it if it bottoms out at speed.',
  }[car.use];
  items['height.front'] = makeItem('height.front', {
    label: 'Front ride height', value: at(R.heightF, clamp(hF, 0, 1)), min: R.heightF[0], max: R.heightF[1], step: 0.1, unit: u.height, spread: 0.1 * (R.heightF[1] - R.heightF[0]), why: hWhy,
  });
  items['height.rear'] = makeItem('height.rear', {
    label: 'Rear ride height', value: at(R.heightR, clamp(hR, 0, 1)), min: R.heightR[0], max: R.heightR[1], step: 0.1, unit: u.height, spread: 0.1 * (R.heightR[1] - R.heightR[0]), why: hWhy,
  });

  // ---- damping: rebound follows spring stiffness, bump is 50-70% of rebound ----
  const springPosF = posIn(R.springsF, items['springs.front'].value);
  const springPosR = posIn(R.springsR, items['springs.rear'].value);
  const reb = [pos((0.1 + 0.85 * springPosF) * use.reb[0]), pos((0.1 + 0.85 * springPosR) * use.reb[1])];
  const rebF = at(R.rebound, reb[0]);
  const rebR = at(R.rebound, reb[1]);
  const rebSpread = 0.05 * (R.rebound[1] - R.rebound[0]);
  const bumpSpread = 0.05 * (R.bump[1] - R.bump[0]);
  items['damp.reboundF'] = makeItem('damp.reboundF', {
    label: 'Rebound front', value: rebF, min: R.rebound[0], max: R.rebound[1], step: 0.1, spread: rebSpread,
    why: `Tracks the front spring (${pct(springPosF)} up its slider): 10% + 85% of that, ${car.use === 'drag' ? 'trimmed so the nose can lift at launch.' : 'so stiffer springs get more control.'}`,
  });
  items['damp.reboundR'] = makeItem('damp.reboundR', {
    label: 'Rebound rear', value: rebR, min: R.rebound[0], max: R.rebound[1], step: 0.1, spread: rebSpread,
    why: `Tracks the rear spring (${pct(springPosR)} up its slider) the same way.`,
  });
  items['damp.bumpF'] = makeItem('damp.bumpF', {
    label: 'Bump front', value: rebF * use.bump[0], min: R.bump[0], max: R.bump[1], step: 0.1, spread: bumpSpread,
    why: `${pct(use.bump[0])} of front rebound. Bump should always be softer than rebound so the wheel can soak up hits.`,
  });
  items['damp.bumpR'] = makeItem('damp.bumpR', {
    label: 'Bump rear', value: rebR * use.bump[1], min: R.bump[0], max: R.bump[1], step: 0.1, spread: bumpSpread,
    why: `${pct(use.bump[1])} of rear rebound.${car.use === 'rally' ? ' Rally runs softer bump for ruts and landings.' : car.use === 'drag' ? ' Soft rear bump helps it squat at launch.' : ''}`,
  });

  // ---- aero ----
  const aeroFOn = car.aero === 'both' || car.aero === 'front';
  const aeroROn = car.aero === 'both' || car.aero === 'rear';
  let aF;
  let aR;
  if (road) { aF = clamp(0.2 + 0.09 * ci, 0.2, 0.85); aR = aF + 0.06; }
  else [aF, aR] = { drift: [0.35, 0.15], rally: [0.5, 0.6], drag: [0, 0], topspeed: [0, 0] }[car.use];
  const aRBase = aR;
  aR = clamp(aR + sb.aeroR, 0, 1);
  // JS safety: from S1 up on road, the rear wing never drops below the front wing's slider position.
  if (road && ci >= 4 && aeroFOn) aR = Math.max(aR, Math.min(aRBase, aF));
  const aeroWhy = road ? `Faster classes need more downforce: ${pct(aF)} of the slider for ${car.piClass}, rear a little higher for stability.`
    : { drift: 'Drift: some front bite, a light rear so it slides.', rally: 'Rally: moderate downforce for jumps and fast sweepers.', drag: 'Drag: minimum downforce for the least drag.', topspeed: 'Top speed: minimum downforce for the least drag.' }[car.use];
  items['aero.front'] = aeroFOn
    ? makeItem('aero.front', { label: 'Front downforce', value: at(R.aeroF, aF), min: R.aeroF[0], max: R.aeroF[1], step: 1, unit: u.aero, spread: 0.1 * (R.aeroF[1] - R.aeroF[0]), why: aeroWhy })
    : naItem('aero.front', 'Front downforce', 'Not adjustable on this car.');
  items['aero.rear'] = aeroROn
    ? makeItem('aero.rear', {
      label: 'Rear downforce', value: at(R.aeroR, aR), min: R.aeroR[0], max: R.aeroR[1], step: 1, unit: u.aero, spread: 0.1 * (R.aeroR[1] - R.aeroR[0]),
      why: `${pct(aR)} of the slider.${aeroFOn ? '' : ' Only the rear adjusts, so it carries the balance on its own.'}${styleNote(sb.aeroR < 0 ? '8% lower for a freer rear.' : sb.aeroR > 0 ? '8% higher for a planted rear.' : '')}`,
    })
    : naItem('aero.rear', 'Rear downforce', 'Not adjustable on this car.');

  // ---- brakes ----
  let bal = clamp(50 + (f - 0.5) * 40, 44, 60);
  if (car.use === 'drift') bal -= 4;
  if (car.use === 'drag') bal = 50;
  else bal += sb.brake;
  items['brake.balance'] = makeItem('brake.balance', {
    label: 'Brake balance (front)', value: bal, min: 0, max: 100, step: 1, unit: '%', spread: 2,
    why: `${car.use === 'drag' ? 'Drag: barely used, so leave it neutral.' : `Follows the weight: ${pct(f)} front → about ${Math.round(clamp(50 + (f - 0.5) * 40, 44, 60))}% front.${car.use === 'drift' ? ' Drift: 4% rearward helps it rotate into a slide.' : ''}`}${styleNote(sb.brake < 0 ? '1% rearward for rotation on entry.' : sb.brake > 0 ? '1% forward for stability.' : '')}`,
  });
  const press = { road: 100 + (ci >= 5 ? 10 : 0) + (car.compound === 'slick' ? 5 : 0), drift: 90, rally: 95, drag: 100, topspeed: 100 }[car.use];
  items['brake.pressure'] = makeItem('brake.pressure', {
    label: 'Brake pressure', value: press, min: 50, max: 200, step: 1, unit: '%', spread: 10,
    why: road ? 'Around 100%. Go up if you never lock a wheel, down if you lock them often.' : car.use === 'rally' ? 'A bit lower: loose surfaces lock wheels easily.' : car.use === 'drift' ? 'Lower: smooth, modulated braking to adjust the angle.' : 'Neutral: brakes hardly matter here.',
  });

  // ---- differential ----
  const diffItem = (key, label, value, why, spread = 10) => makeItem(key, { label, value, min: 0, max: 100, step: 1, unit: '%', spread, why });
  const accelNote = styleNote(sb.accel > 0 ? `+${dt === 'FWD' ? sb.accelFWD : sb.accel}% for rotation on power.` : sb.accel < 0 ? `${dt === 'FWD' ? sb.accelFWD : sb.accel}% for a calmer exit.` : '');
  if (dt === 'RWD') {
    let [ac, de] = DIFF.RWD[car.use];
    const tame = road && pw > 350 ? -6 : 0;
    const tq = road && tpt && tpt > 450 ? -4 : 0;
    ac += tame + tq + sb.accel;
    if (road && style === 'js') ac = Math.min(ac, 75);
    items['diff.rearAccel'] = diffItem('diff.rearAccel', 'Rear accel', ac, `${car.use === 'drift' ? 'Drift: fully locked so both rear wheels spin together.' : car.use === 'drag' ? 'Drag: locked for a straight launch.' : 'More lock = more rotation and traction on exit, but snappier.'}${tame ? ` ${Math.round(pw)} hp/t: 6% less to keep it from snapping.` : ''}${tq ? ' Big torque: 4% less.' : ''}${accelNote}`);
    items['diff.rearDecel'] = diffItem('diff.rearDecel', 'Rear decel', de, 'Lock off-throttle. Low lets the car rotate on entry, high steadies it.');
  } else if (dt === 'FWD') {
    let [ac, de] = DIFF.FWD[car.use];
    ac += sb.accelFWD;
    items['diff.frontAccel'] = diffItem('diff.frontAccel', 'Front accel', ac, `${car.use === 'drag' ? 'Drag: locked for a straight launch.' : 'Keep it lowish on FWD: too much lock pushes the nose wide and tugs at the wheel.'}${accelNote}`);
    items['diff.frontDecel'] = diffItem('diff.frontDecel', 'Front decel', de, 'Low decel lets the car turn in on a lifted throttle.');
    if (car.use === 'drift') notes.push('FWD cars can\'t really drift. These numbers just make it as playful as it gets.');
  } else {
    let [fa, fd] = DIFF.AWD_F[car.use];
    let [ra, rd] = DIFF.AWD_R[car.use];
    let centre = DIFF.CENTRE[car.use];
    ra += sb.accel;
    centre += sb.centre;
    items['diff.frontAccel'] = diffItem('diff.frontAccel', 'Front accel', fa, 'Low on the front so the nose still turns under power.');
    items['diff.frontDecel'] = diffItem('diff.frontDecel', 'Front decel', fd, 'Near zero for a free front on entry.');
    items['diff.rearAccel'] = diffItem('diff.rearAccel', 'Rear accel', ra, `The rear does the rotating on an AWD car.${accelNote}`);
    items['diff.rearDecel'] = diffItem('diff.rearDecel', 'Rear decel', rd, 'Moderate: steady on the brakes but still turns in.');
    items['diff.centre'] = diffItem('diff.centre', 'Centre balance (rear)', centre, `${DIFF.CENTRE[car.use]}% to the rear for ${USES.find((x) => x.id === car.use).label.toLowerCase()}: rear-biased AWD rotates like RWD but still pulls out of corners.${styleNote(sb.centre > 0 ? '+5% to the rear.' : sb.centre < 0 ? '5% back toward the front.' : '')}`, 5);
  }
  for (const k of ['diff.frontAccel', 'diff.frontDecel', 'diff.rearAccel', 'diff.rearDecel', 'diff.centre']) {
    if (!items[k]) delete items[k];
  }

  // ---- notes ----
  if (car.use === 'rally' && ['slick', 'semi', 'drag'].includes(car.compound)) notes.push('Track tyres on dirt will be a handful. Rally tyres suit this use.');
  if (car.use === 'drag' && car.compound !== 'drag') notes.push('Drag tyres would make a big difference off the line.');
  if (car.use === 'road' && ci >= 5 && car.aero === 'none') notes.push(`${car.piClass} class without adjustable aero: consider a race wing if the build allows.`);
  if (car.use === 'drift' && dt === 'AWD') notes.push('AWD drift: the centre balance is pushed hard to the rear so it can slide.');
  if (!styled && style !== 'balanced') notes.push(`${car.use === 'drag' ? 'Drag' : 'Top speed'} is a straight-line job, so the style bias is not applied.`);
  notes.push('Pressures are cold. Check hot pressures in telemetry after a few laps.');
  notes.push('These are starting points, not answers. Drive it, then use Track feel to refine.');

  const sections = SECTIONS.map((s) => ({ ...s, keys: s.keys.filter((k) => items[k]) })).filter((s) => s.keys.length);
  return {
    style, units: car.units, items, sections, gearing, notes,
    meta: { kg: Math.round(kg), pw: Math.round(pw), frontPct: car.frontPct, stagger: Number(stagger.toFixed(2)), styled },
  };
}

// ---------- track feel ----------

export const FEELS = [
  { id: 'entry-understeer', label: 'Understeer on entry', hint: 'Nose runs wide as you turn in', fix: 'Front ARB 8% of the slider softer, decel diff -8%, brake balance 2% rearward.' },
  { id: 'exit-understeer', label: 'Understeer on exit', hint: 'Pushes wide when you get back on power', fix: 'Front ARB 4% softer and rear ARB 5% stiffer. RWD +6% accel, FWD -6% accel, AWD +5% centre to the rear.' },
  { id: 'entry-oversteer', label: 'Oversteer on entry', hint: 'Rear steps out on the brakes or lift', fix: 'Decel diff +8%, brake balance 2% forward, rear ARB 6% softer.' },
  { id: 'exit-oversteer', label: 'Oversteer on exit', hint: 'Rear steps out on power', fix: 'Accel diff -8% (AWD also 5% centre forward), rear ARB 8% softer, rear springs 5% softer. FWD: rear ARB softer, more rear toe-in.' },
  { id: 'bumpy', label: 'Bouncy over bumps', hint: 'Skips, floats or bottoms out', fix: 'Springs 8% softer, bump -1, rebound +0.5, ride height up 8% of the slider.' },
  { id: 'traction', label: "Won't put power down", hint: 'Wheelspin out of slow corners', fix: 'Drive-axle ARB 8% and springs 5% softer, accel diff -8% (FWD +8%), final drive 0.10 longer, drive tyres 0.5 psi lower.' },
  { id: 'high-speed', label: 'Twitchy at high speed', hint: 'Nervous in fast corners and on straights', fix: 'Rear downforce +10% of the slider, rear toe-in +0.1°, rebound +1, rear ARB 4% softer.' },
];

const span = (it) => it.max - it.min;

/** Apply one feel fix to a tune. Returns { tune, changes, notes } and never mutates the input. */
export function applyFeel(tune, feelId, drivetrain) {
  const feel = FEELS.find((x) => x.id === feelId);
  if (!feel) throw new Error(`Unknown feel: ${feelId}`);
  const next = structuredClone(tune);
  const changes = [];
  const notes = [];
  const metric = tune.units === 'metric';
  const dt = drivetrain;
  const driveAxle = dt === 'FWD' ? 'front' : 'rear';
  const accelKey = dt === 'FWD' ? 'diff.frontAccel' : 'diff.rearAccel';
  const decelKey = dt === 'FWD' ? 'diff.frontDecel' : 'diff.rearDecel';

  const nudge = (key, delta, mode = 'abs') => {
    const it = next.items[key];
    if (!it) return;
    if (it.na) { notes.push(`${it.label} isn't adjustable on this car.`); return; }
    const d = mode === 'range' ? delta * span(it) : delta;
    const moved = refit(it, it.value + d);
    if (moved.value === it.value) { notes.push(`${it.label} is already at its ${d > 0 ? 'max' : 'min'}.`); return; }
    next.items[key] = moved;
    changes.push({ key, label: it.label, from: it.value, to: moved.value, text: `${formatValue(it)} → ${formatValue(moved)}` });
  };
  const psi = (v) => (metric ? Number((v / TO_IMPERIAL.pressure).toFixed(2)) : v);

  switch (feelId) {
    case 'entry-understeer':
      nudge('arb.front', -0.08, 'range');
      nudge(decelKey, -8);
      nudge('brake.balance', -2);
      break;
    case 'exit-understeer':
      nudge('arb.front', -0.04, 'range');
      nudge('arb.rear', 0.05, 'range');
      if (dt === 'RWD') nudge('diff.rearAccel', 6);
      if (dt === 'FWD') nudge('diff.frontAccel', -6);
      if (dt === 'AWD') nudge('diff.centre', 5);
      break;
    case 'entry-oversteer':
      nudge(decelKey, 8);
      nudge('brake.balance', 2);
      nudge('arb.rear', -0.06, 'range');
      break;
    case 'exit-oversteer':
      if (dt !== 'FWD') nudge('diff.rearAccel', -8);
      if (dt === 'AWD') nudge('diff.centre', -5);
      nudge('arb.rear', -0.08, 'range');
      if (dt === 'FWD') nudge('align.toeR', -0.1);
      else nudge('springs.rear', -0.05, 'range');
      break;
    case 'bumpy':
      nudge('springs.front', -0.08, 'range');
      nudge('springs.rear', -0.08, 'range');
      nudge('damp.bumpF', -1);
      nudge('damp.bumpR', -1);
      nudge('damp.reboundF', 0.5);
      nudge('damp.reboundR', 0.5);
      nudge('height.front', 0.08, 'range');
      nudge('height.rear', 0.08, 'range');
      break;
    case 'traction':
      nudge(`arb.${driveAxle}`, -0.08, 'range');
      nudge(`springs.${driveAxle}`, -0.05, 'range');
      nudge(accelKey, dt === 'FWD' ? 8 : -8);
      nudge('gearing.final', -0.1);
      nudge(`tyres.${driveAxle}`, -psi(0.5));
      break;
    case 'high-speed':
      if (next.items['aero.rear']?.na) notes.push('No adjustable rear aero: a rear wing is the best fix for high-speed nerves.');
      else nudge('aero.rear', 0.1, 'range');
      nudge('align.toeR', -0.1);
      nudge('damp.reboundF', 1);
      nudge('damp.reboundR', 1);
      nudge('arb.rear', -0.04, 'range');
      break;
    default:
      break;
  }
  // Keep the damping rule honest: bump never ends up stiffer than rebound.
  for (const axle of ['F', 'R']) {
    const bump = next.items[`damp.bump${axle}`];
    const reb = next.items[`damp.rebound${axle}`];
    if (bump && reb && bump.value > reb.value) {
      const moved = refit(bump, reb.value);
      changes.push({ key: bump.key, label: bump.label, from: bump.value, to: moved.value, text: `${formatValue(bump)} → ${formatValue(moved)}` });
      next.items[bump.key] = moved;
    }
  }
  return { tune: next, changes, notes, feel };
}

/** Normalise the car, compute the tune and replay feel fixes in order. Throws on bad input. */
export function tuneFor(carInput, style = 'js', feels = []) {
  const { car, error } = normaliseCar(carInput);
  if (error) throw Object.assign(new Error(error), { status: 400 });
  let tune = computeTune(car, style);
  const log = [];
  for (const id of feels) {
    const out = applyFeel(tune, id, car.drivetrain);
    tune = out.tune;
    log.push({ id, label: out.feel.label, changes: out.changes, notes: out.notes });
  }
  return { car, tune, log };
}
