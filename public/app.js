// JS SPEC // TUNE - browser app. No framework, no build step.
// Everything is built with createElement/textContent. There is no innerHTML anywhere, so
// nothing you type (car names, notes, Matsumi data) can ever be read as markup.
//
// Imports are relative, so the page works from any folder: http://127.0.0.1:4181/ (local
// edition) or https://tune.jsspec.uk/ (web edition, a static copy built into site/).
import {
  CLASSES, COMPOUNDS, USES, ASPIRATIONS, AERO_OPTIONS, STYLES, FEELS, UNITS, RANGE_KEYS, CAR_DEFAULTS, TO_IMPERIAL,
  defaultRanges, convertRanges, tuneFor, formatValue,
} from './lib/tune.mjs';
import { exportText, tuneSnapshot, carFromLink, withoutLinkCar, shareLink } from './lib/builds.mjs';
import { MAX_IMPORT_BYTES, importSummary } from './lib/transfer.mjs';
import { SHORTCUTS, shortcutAction } from './lib/shortcuts.mjs';
// Local or web edition: where builds are saved, and the few things that differ.
import { edition } from './edition.js';

const { storage } = edition;

// ---------- state ----------

const DRAFT_KEY = 'js-spec-tune:draft';
const freshCar = (units = 'metric') => ({ ...CAR_DEFAULTS, units, weight: units === 'imperial' ? 3086 : 1400, ranges: defaultRanges(units) });
const freshMeta = () => ({ name: '', linkedTime: '', notes: '' });

const DRAWERS_KEY = 'js-spec-tune:drawers';
/** Which drawers were open last time. The first visit starts with the first one open. */
function loadDrawers() {
  try {
    const ids = JSON.parse(localStorage.getItem(DRAWERS_KEY) ?? 'null');
    if (Array.isArray(ids)) return new Set(ids.filter((id) => typeof id === 'string'));
  } catch { /* storage blocked or a bad value: start fresh */ }
  return new Set(['tyres']);
}
function saveDrawers() {
  try { localStorage.setItem(DRAWERS_KEY, JSON.stringify([...state.drawers])); } catch { /* fine */ }
}

const state = {
  car: freshCar(),
  style: 'js',
  feels: [],
  loadedId: null,
  meta: freshMeta(),
  saved: null, // tuneSnapshot() of the tune as last loaded or saved; '' when it isn't saved anywhere
  result: null,
  error: null,
  carOpen: false, // the car's form is showing (true) or just its summary
  drawers: loadDrawers(), // ids of the open drawers, remembered in this browser
  highlight: new Map(), // key -> previous value text, for the latest feel fix
  builds: [],
  where: '', // where the builds are saved, in words
  storageProblem: '', // a message from storage (blocked, damaged...), shown in the garage
  matsumi: { available: false, cars: [] },
  buildsQ: '',
};

const VIEWS = {
  tune: { title: 'Tune a car', render: renderTune },
  builds: { title: 'Saved builds', render: renderBuilds },
  method: { title: 'How it works', render: renderMethod },
};

// ---------- helpers ----------

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const SVG = 'http://www.w3.org/2000/svg';
const label = (list, id) => list.find((x) => x.id === id)?.label ?? id;

// ---------- unsaved changes ----------

const snapshotOf = (s) => tuneSnapshot({ car: s.car, style: s.style, feels: s.feels, meta: s.meta });
const snapshotOfBuild = (b) => tuneSnapshot({ car: b.car, style: b.style, feels: b.feels ?? [], meta: { name: b.name, linkedTime: b.linkedTime ?? '', notes: b.notes ?? '' } });
const freshSnapshot = (units) => tuneSnapshot({ car: freshCar(units), style: 'js', feels: [], meta: freshMeta() });
/** The tune on screen now counts as saved (just loaded, saved, or started fresh). */
function markSaved() { state.saved = snapshotOf(state); }
/** True when the tune on screen differs from the one last loaded or saved. */
const isDirty = () => state.saved !== snapshotOf(state);

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : String(kid));
  }
  return el;
}

function icon(id) {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('class', 'ico');
  s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS(SVG, 'use');
  u.setAttribute('href', `#i-${id}`);
  s.append(u);
  return s;
}

const fromTemplate = (id) => $(`#${id}`).content.cloneNode(true);

/** Save text as a file through a temporary link. (No network: the file is made in the page.) */
function downloadFile(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let toastTimer;
function toast(msg, bad = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.toggle('bad', bad);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), bad ? 5000 : 2600);
}

// Browser storage is a convenience only: it keeps your unsaved tune across a reload.
function saveDraft() {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ car: state.car, style: state.style, feels: state.feels, loadedId: state.loadedId, meta: state.meta, saved: state.saved }));
  } catch { /* private window or storage blocked: fine */ }
}
function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null');
    if (!d || typeof d !== 'object' || !d.car || typeof d.car !== 'object') return;
    const units = d.car.units === 'imperial' ? 'imperial' : 'metric';
    state.car = { ...freshCar(units), ...d.car, units, ranges: { ...defaultRanges(units), ...(d.car.ranges ?? {}) } };
    state.style = STYLES.some((s) => s.id === d.style) ? d.style : 'js';
    state.feels = Array.isArray(d.feels) ? d.feels.filter((f) => FEELS.some((x) => x.id === f)) : [];
    state.loadedId = typeof d.loadedId === 'string' ? d.loadedId : null;
    state.meta = { ...freshMeta(), ...(d.meta ?? {}) };
    state.saved = typeof d.saved === 'string' ? d.saved : null;
  } catch { /* ignore a bad draft */ }
}

function recompute() {
  try {
    state.result = tuneFor(state.car, state.style, state.feels);
    state.error = null;
  } catch (err) {
    state.error = err.message;
  }
}

function currentBuildName() {
  return state.meta.name || state.car.name || 'Untitled build';
}

function updateChrome() {
  $('#nav-count').textContent = String(state.builds.length);
  const top = $('#top-summary');
  top.replaceChildren();
  const c = state.result?.car;
  if (c) top.append(h('b', { text: c.name || 'Untitled car' }), ` · ${c.piClass} ${c.drivetrain} · ${label(STYLES, state.style)}`);
  const unsaved = $('[data-slot="unsaved"]');
  if (unsaved) unsaved.hidden = !isDirty();
}

// ---------- routing ----------

function currentView() {
  const v = location.hash.slice(1);
  return VIEWS[v] ? v : 'tune';
}

function render() {
  const view = currentView();
  $$('.nav-item').forEach((a) => {
    const on = a.dataset.view === view;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.title = `${VIEWS[view].title} · JS SPEC // TUNE`;
  VIEWS[view].render($('#view'));
  updateChrome();
}

window.addEventListener('hashchange', () => { render(); $('#view').focus({ preventScroll: true }); window.scrollTo(0, 0); });

// ---------- tune page ----------

function renderTune(root) {
  root.replaceChildren(fromTemplate('tpl-tune'));
  const form = $('#car-form', root);

  // Fill the option lists from the shared constants.
  $('#class-seg', root).append(...CLASSES.map((c) => h('label', {}, h('input', { type: 'radio', name: 'piClass', value: c }), h('span', { text: c }))));
  const shortUse = { road: 'Road', drift: 'Drift', rally: 'Rally', drag: 'Drag', topspeed: 'Top speed' };
  $('#use-seg', root).append(...USES.map((u) => h('label', { title: u.label }, h('input', { type: 'radio', name: 'use', value: u.id }), h('span', { text: shortUse[u.id] }))));
  $('#f-compound', root).append(...COMPOUNDS.map((c) => h('option', { value: c.id, text: c.label })));
  $('#f-aero', root).append(...AERO_OPTIONS.map((a) => h('option', { value: a.id, text: a.label })));
  $('#f-aspiration', root).append(...ASPIRATIONS.map((a) => h('option', { value: a.id, text: a.label })));
  buildRangeTable($('#range-table', root));
  buildMatsumiList(root);

  // Style picker
  $('#style-pick', root).append(...STYLES.map((s) => h('label', { class: 'style-opt' },
    h('input', { type: 'radio', name: 'style', value: s.id, checked: s.id === state.style }),
    h('span', { class: 'style-card', title: s.tagline }, h('strong', { text: s.label })))));
  $('#style-pick', root).addEventListener('change', (e) => {
    state.style = e.target.value;
    state.highlight.clear();
    renderBias();
    refreshOutput();
  });

  // Track feel buttons
  $('#feel-grid', root).append(...FEELS.map((f) => h('button', { class: 'feel-btn', type: 'button', 'data-feel': f.id, title: `${f.hint}. Fix: ${f.fix}` },
    f.label, h('span', { class: 'count', 'data-count': f.id }))));
  $('#feel-grid', root).addEventListener('click', (e) => {
    const btn = e.target.closest('[data-feel]');
    if (btn) applyFeelClick(btn.dataset.feel);
  });

  fillForm(form);
  showCarForm(state.carOpen || !state.car.name);
  form.addEventListener('input', (e) => onFormInput(form, e));
  form.addEventListener('submit', (e) => e.preventDefault());

  renderBias();
  refreshOutput();
}

// The tune page's buttons. #view outlives every redraw, so this listener is added once, here,
// not in renderTune: added there, it piled up, and one click on Undo took off several fixes.
$('#view').addEventListener('click', (e) => {
  if (currentView() !== 'tune') return;
  const act = e.target.closest('[data-act]')?.dataset.act;
  const front = e.target.closest('[data-drawer]');
  if (front) toggleDrawer(front.dataset.drawer);
  if (act === 'drawers') toggleAllDrawers();
  if (act === 'car') { showCarForm($('#car-form').hidden); if (state.carOpen) $('#f-name').focus(); }
  if (act === 'new') newTune();
  if (act === 'export') openExport(currentBuildForExport());
  if (act === 'share') openShare({ name: currentBuildName(), car: state.car, style: state.style, feels: state.feels });
  if (act === 'reset-ranges') {
    state.car.ranges = defaultRanges(state.car.units);
    fillForm($('#car-form'));
    refreshOutput();
    toast('Slider ranges reset to the defaults.');
  }
  if (act === 'undo-feel' && state.feels.length) {
    state.feels.pop();
    state.highlight.clear();
    refreshOutput();
  }
  if (act === 'clear-feels' && state.feels.length) {
    state.feels = [];
    state.highlight.clear();
    refreshOutput();
  }
});

/** Show the car's form, or just its summary. */
function showCarForm(open) {
  state.carOpen = open;
  $('#car-form').hidden = !open;
  $('#car-card').classList.toggle('editing', open); // the form shows the same numbers
  const btn = $('.car-toggle');
  btn.textContent = open ? 'Done' : 'Change the car';
  btn.setAttribute('aria-expanded', String(open));
}

// ---------- the drawers ----------

/** Open or shut drawers in place, without redrawing them, so they slide. */
function syncDrawers() {
  for (const el of $$('.drawer')) {
    const open = state.drawers.has(el.dataset.section);
    el.classList.toggle('open', open);
    $('.front', el).setAttribute('aria-expanded', String(open));
    $('.foam-wrap', el).inert = !open;
  }
  const all = $('[data-act="drawers"]');
  if (all) all.textContent = allOpen() ? 'Shut all' : 'Open all';
}
const sectionIds = () => state.result?.tune.sections.map((x) => x.id) ?? [];
const allOpen = () => sectionIds().every((id) => state.drawers.has(id));
function toggleDrawer(id) {
  if (state.drawers.has(id)) state.drawers.delete(id); else state.drawers.add(id);
  saveDrawers();
  syncDrawers();
}
function toggleAllDrawers() {
  state.drawers = new Set(allOpen() ? [] : sectionIds());
  saveDrawers();
  syncDrawers();
}

function buildRangeTable(el) {
  el.append(h('span', { class: 'rh', text: 'Slider' }), h('span', { class: 'rh', text: 'Min' }), h('span', { class: 'rh', text: 'Max' }));
  for (const r of RANGE_KEYS) {
    const id = `r-${r.key}`;
    el.append(
      h('label', { for: `${id}-min` }, r.label, h('small', { 'data-range-unit': r.kind ?? '' })),
      h('input', { id: `${id}-min`, name: `${id}-min`, type: 'number', inputmode: 'decimal', step: r.step, 'aria-label': `${r.label} minimum` }),
      h('input', { id: `${id}-max`, name: `${id}-max`, type: 'number', inputmode: 'decimal', step: r.step, 'aria-label': `${r.label} maximum` }),
    );
  }
}

function buildMatsumiList(root) {
  const list = $('#matsumi-cars', root);
  const hint = $('#matsumi-hint', root);
  const m = state.matsumi;
  list.replaceChildren(...m.cars.map((c) => h('option', { value: c.car })));
  hint.className = '';
  hint.textContent = m.available
    ? `${m.cars.length} car${m.cars.length === 1 ? '' : 's'} from your Matsumi board. Picking one fills its class and drivetrain.`
    : edition.text.noMatsumi;
}

function setRadio(form, name, value) {
  const el = $$(`input[name="${name}"]`, form).find((i) => i.value === value);
  if (el) el.checked = true;
}

function fillForm(form) {
  const c = state.car;
  for (const k of ['name', 'weight', 'frontPct', 'powerHp', 'torque', 'tyreWidthF', 'tyreWidthR', 'stockFinal', 'compound', 'aero', 'aspiration']) {
    form.elements[k].value = c[k] ?? '';
  }
  for (const k of ['units', 'drivetrain', 'piClass', 'use']) setRadio(form, k, c[k]);
  for (const r of RANGE_KEYS) {
    const pair = c.ranges?.[r.key] ?? defaultRanges(c.units)[r.key];
    form.elements[`r-${r.key}-min`].value = pair[0];
    form.elements[`r-${r.key}-max`].value = pair[1];
  }
  updateUnitLabels(form);
  const loaded = $('[data-slot="loaded"]');
  if (loaded) loaded.textContent = state.loadedId ? `Editing "${currentBuildName()}"` : 'New tune';
}

function updateUnitLabels(form) {
  const u = UNITS[state.car.units];
  $$('[data-unit]', form).forEach((el) => { el.textContent = u[el.dataset.unit]; });
  $$('[data-range-unit]', form).forEach((el) => { el.textContent = el.dataset.rangeUnit ? u[el.dataset.rangeUnit] : ''; });
}

function readForm(form) {
  const el = form.elements;
  const radio = (name) => $(`input[name="${name}"]:checked`, form)?.value ?? '';
  const ranges = {};
  for (const r of RANGE_KEYS) ranges[r.key] = [el[`r-${r.key}-min`].value, el[`r-${r.key}-max`].value];
  return {
    name: el.name.value, units: radio('units') || 'metric', weight: el.weight.value, frontPct: el.frontPct.value, powerHp: el.powerHp.value,
    torque: el.torque.value, drivetrain: radio('drivetrain'), piClass: radio('piClass'), use: radio('use'), compound: el.compound.value,
    tyreWidthF: el.tyreWidthF.value, tyreWidthR: el.tyreWidthR.value, aero: el.aero.value, aspiration: el.aspiration.value,
    stockFinal: el.stockFinal.value, ranges,
  };
}

let lastMatsumiFill = '';
function onFormInput(form, e) {
  // Switching units converts the numbers you've typed so nothing has to be re-entered.
  if (e.target.name === 'units' && e.target.value !== state.car.units) {
    const from = state.car.units;
    const to = e.target.value;
    const cur = readForm(form);
    const f = to === 'imperial' ? TO_IMPERIAL.weight : 1 / TO_IMPERIAL.weight;
    const tq = to === 'imperial' ? TO_IMPERIAL.torque : 1 / TO_IMPERIAL.torque;
    const w = Number(cur.weight);
    const t = Number(cur.torque);
    let ranges;
    try { ranges = convertRanges(Object.fromEntries(Object.entries(cur.ranges).map(([k, v]) => [k, v.map(Number)])), from, to); } catch { ranges = defaultRanges(to); }
    state.car = { ...cur, units: to, weight: w ? Math.round(w * f) : cur.weight, torque: t ? Math.round(t * tq) : cur.torque, ranges };
    fillForm(form);
    state.highlight.clear();
    refreshOutput();
    return;
  }
  state.car = readForm(form);

  // A car picked from the Matsumi board fills its class and drivetrain.
  if (e.target.name === 'name') {
    const hit = state.matsumi.cars.find((c) => c.car.toLowerCase() === state.car.name.trim().toLowerCase());
    const hint = $('#matsumi-hint', form);
    if (hit && hit.car !== lastMatsumiFill) {
      lastMatsumiFill = hit.car;
      if (hit.class) setRadio(form, 'piClass', hit.class);
      if (hit.drivetrain) setRadio(form, 'drivetrain', hit.drivetrain);
      state.car = readForm(form);
      const bits = [hit.class && `${hit.class} class`, hit.pi && `PI ${hit.pi}`, hit.drivetrain].filter(Boolean);
      hint.className = 'ok';
      hint.textContent = bits.length ? `From your Matsumi board: ${bits.join(' · ')}.` : 'On your Matsumi board (no class or drivetrain saved there).';
    } else if (!hit && lastMatsumiFill) {
      lastMatsumiFill = '';
      buildMatsumiList(form.closest('#view'));
    }
  }
  state.highlight.clear();
  refreshOutput();
}

function newTune() {
  if (isDirty() && !confirm('Start a fresh tune? Unsaved changes to this one will be lost.')) return;
  state.car = freshCar(state.car.units);
  state.style = 'js';
  state.feels = [];
  state.loadedId = null;
  state.meta = freshMeta();
  state.highlight.clear();
  state.carOpen = true;
  markSaved();
  render();
  $('#f-name')?.focus();
}

function applyFeelClick(id) {
  if (state.error || !state.result) { toast('Fix the car details first.', true); return; }
  state.feels.push(id);
  recompute();
  const entry = state.result.log.at(-1);
  // A fix opens the drawers it changed, so you see what moved.
  for (const s of state.result.tune.sections) if (entry.changes.some((c) => s.keys.includes(c.key))) state.drawers.add(s.id);
  saveDrawers();
  state.highlight = new Map(entry.changes.map((c) => [c.key, state.result.tune.items[c.key] ? formatValue(state.result.tune.items[c.key], c.from) : '']));
  refreshOutput({ recomputed: true });
  toast(entry.changes.length ? `${entry.label}: ${entry.changes.length} change${entry.changes.length === 1 ? '' : 's'}.` : `${entry.label}: everything is already at its limit.`);
}

function renderBias() {
  const el = $('#bias');
  if (!el) return;
  const s = STYLES.find((x) => x.id === state.style);
  const [first, ...rest] = s.tagline.split('. ');
  // Only real nodes: replaceChildren() would show a null as the word "null" (Balanced and Stable
  // have no limits line).
  el.replaceChildren(...[
    h('div', {}, h('blockquote', {}, rest.length ? [`${first}. `, h('span', { text: rest.join('. ') })] : h('span', { text: s.tagline })), h('p', { text: s.blurb })),
    h('ul', {}, s.changes.map((c) => h('li', { text: c }))),
    s.limits ? h('p', { class: 'limits', text: s.limits }) : null,
  ].filter(Boolean));
}

function refreshOutput({ recomputed = false } = {}) {
  if (!recomputed) recompute();
  saveDraft();
  updateChrome();
  const err = $('#tune-error');
  if (!err) return;
  err.replaceChildren();
  if (state.error) err.append(h('div', { class: 'form-error' }, icon('alert'), h('span', { text: `${state.error} The tune below is from the last valid numbers.` })));
  $('#sections').classList.toggle('dim', !!state.error);
  if (state.error && $('#car-form').hidden) showCarForm(true); // what needs fixing is in there
  if (!state.result) return;
  const { car, tune, log } = state.result;

  // The car, at a glance
  const u = UNITS[car.units];
  const drives = { FWD: 'Front wheels', RWD: 'Rear wheels', AWD: 'All four' };
  const fact = (name, value) => [h('dt', { text: name }), h('dd', { text: value })];
  $('#summary').replaceChildren(
    h('h1', { text: car.name || 'Your car' }),
    h('dl', { class: 'car-facts' },
      fact('Weight', `${car.weight.toLocaleString('en-GB')} ${u.weight}`),
      fact('On the front', `${car.frontPct}%`),
      fact('Power', `${car.powerHp.toLocaleString('en-GB')} hp`),
      fact('Power to weight', `${tune.meta.pw} hp/tonne`),
      fact('Drives', drives[car.drivetrain] ?? car.drivetrain),
      fact('Class', car.piClass),
      fact('For', label(USES, car.use)),
      fact('Style', label(STYLES, state.style))));

  // Sections, in the game's menu order
  const subs = { tyres: 'Cold pressures.', gearing: 'Relative to the stock final drive.', alignment: 'Toe: + is out, − is in.', arb: 'Roll stiffness.', springs: 'Spring rate and ride height.', damping: 'Rebound is always stiffer than bump.', aero: 'Downforce.', brakes: 'Balance is the share on the front.', diff: car.drivetrain === 'AWD' ? 'Centre is the share to the rear.' : `${car.drivetrain} differential.` };
  const focused = document.activeElement?.dataset?.drawer;
  $('#sections').replaceChildren(...tune.sections.map((s) => {
    const items = s.keys.map((k) => tune.items[k]);
    const set = items.filter((it) => !it.na);
    const changed = s.keys.filter((k) => state.highlight.has(k)).length;
    return h('section', { class: 'drawer', 'data-section': s.id, 'aria-labelledby': `sec-${s.id}` },
      h('h3', { class: 'front-wrap' }, h('button', { class: 'front', type: 'button', 'data-drawer': s.id, 'aria-controls': `foam-${s.id}` },
        h('span', { class: 'front-name', id: `sec-${s.id}`, text: s.title }),
        h('span', { class: 'handle', 'aria-hidden': 'true' }),
        changed ? h('span', { class: 'front-changed', text: `${changed} changed` }) : null,
        h('span', { class: 'front-values', text: set.length ? `${set.slice(0, 2).map((it) => formatValue(it)).join(', ')}${set.length > 2 ? `, +${set.length - 2}` : ''}` : 'Nothing to set' }),
        h('span', { class: 'chev', 'aria-hidden': 'true' }))),
      h('div', { class: 'foam-wrap', id: `foam-${s.id}` }, h('div', { class: 'foam' },
        h('p', { class: 'foam-note', text: subs[s.id] }),
        h('div', { class: 'slots' }, items.map(tuneRow)),
        s.id === 'gearing' ? h('ol', { class: 'guide', 'aria-label': 'Spreading the gears' }, tune.gearing.map((g) => h('li', { text: g }))) : null)));
  }));
  syncDrawers();
  if (focused) $(`[data-drawer="${focused}"]`)?.focus({ preventScroll: true });

  // Feel log + counts
  $$('[data-count]').forEach((el) => {
    const n = state.feels.filter((f) => f === el.dataset.count).length;
    el.textContent = n ? `×${n}` : '';
  });
  $('[data-act="undo-feel"]').disabled = !state.feels.length;
  $('[data-act="clear-feels"]').disabled = !state.feels.length;
  $('#feel-log').replaceChildren(...log.map((entry, i) => h('div', { class: `log-entry${i === log.length - 1 ? ' latest' : ''}` },
    h('header', {}, h('span', { class: 'n', text: String(i + 1) }), entry.label, h('span', { class: 'muted', text: entry.changes.length ? `${entry.changes.length} change${entry.changes.length === 1 ? '' : 's'}` : 'no change' })),
    h('p', { class: 'fix', text: FEELS.find((f) => f.id === entry.id)?.fix ?? '' }),
    entry.changes.length ? h('ul', { class: 'change-list' }, entry.changes.map((c) => h('li', {}, `${c.label} `, h('b', { text: c.text })))) : null,
    entry.notes.length ? h('p', { class: 'note', text: entry.notes.join(' ') }) : null,
  )).reverse());

  // Notes
  $('#notes').replaceChildren(h('h2', { text: 'Notes' }), h('ul', {}, tune.notes.map((n) => h('li', {}, icon('flag'), h('span', { text: n })))));
}

function tuneRow(it) {
  if (it.na) {
    return h('div', { class: 'trow na' },
      h('div', { class: 'trow-top' }, h('span', { class: 'trow-label', text: it.label }), h('span', { class: 'trow-value', text: 'n/a' })),
      h('p', { class: 'why', text: it.why }));
  }
  const was = state.highlight.get(it.key);
  const unit = it.unit && it.unit !== '°' && it.unit !== '%' ? it.unit : '';
  const shown = formatValue(it).replace(unit ? ` ${unit}` : '', '');
  const fmt = (v) => formatValue(it, v).replace(unit ? ` ${unit}` : '', '');
  const p = (v) => `${(((v - it.min) / (it.max - it.min)) * 100).toFixed(2)}%`;
  const meter = h('div', { class: 'meter', role: 'img', 'aria-label': `${shown} on a slider from ${fmt(it.min)} to ${fmt(it.max)}; try ${fmt(it.lo)} to ${fmt(it.hi)}` }, h('span', { class: 'win' }), h('span', { class: 'mark' }));
  meter.style.setProperty('--lo', p(it.lo));
  meter.style.setProperty('--hi', p(it.hi));
  meter.style.setProperty('--v', p(it.value));
  return h('div', { class: `trow${was !== undefined ? ' changed' : ''}` },
    h('div', { class: 'trow-top' },
      h('span', { class: 'trow-label', text: it.label }),
      h('span', { class: 'trow-value' }, was !== undefined ? h('span', { class: 'was', text: `was ${was.replace(unit ? ` ${unit}` : '', '')}` }) : null, shown, unit ? h('small', { text: unit }) : null)),
    meter,
    h('div', { class: 'trow-meta' }, h('span', {}, 'try ', h('b', { text: `${fmt(it.lo)} – ${fmt(it.hi)}` })), h('span', { text: `${fmt(it.min)} … ${fmt(it.max)}` })),
    h('p', { class: 'why', text: it.why }));
}

// ---------- save / export ----------

function currentBuildForExport() {
  if (!state.result) return null;
  return { name: currentBuildName(), car: state.result.car, style: state.style, feels: state.feels, linkedTime: state.meta.linkedTime, notes: state.meta.notes, tune: state.result.tune };
}

function openSave() {
  if (currentView() !== 'tune') location.hash = 'tune';
  if (state.error || !state.result) { toast(state.error ? `Fix this first: ${state.error}` : 'Nothing to save yet.', true); return; }
  const dlg = $('#save-dialog');
  const form = $('#save-form');
  form.elements.name.value = state.meta.name || state.car.name || '';
  form.elements.linkedTime.value = state.meta.linkedTime;
  form.elements.notes.value = state.meta.notes;
  const loaded = state.loadedId && state.builds.some((b) => b.id === state.loadedId);
  $('#save-update').hidden = !loaded;
  $('#save-title').textContent = loaded ? 'Save build' : 'Save new build';
  $('#save-error').hidden = true;
  dlg.showModal();
  form.elements.name.select();
}

$('#top-save').addEventListener('click', openSave);

$('#save-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const mode = e.submitter?.value === 'update' ? 'update' : 'new';
  state.meta = { name: form.elements.name.value.trim(), linkedTime: form.elements.linkedTime.value.trim(), notes: form.elements.notes.value.trim() };
  const body = { name: currentBuildName(), car: state.car, style: state.style, feels: state.feels, linkedTime: state.meta.linkedTime, notes: state.meta.notes };
  const buttons = $$('button[type=submit]', form);
  buttons.forEach((b) => { b.disabled = true; });
  try {
    const build = mode === 'update' ? await storage.update(state.loadedId, body) : await storage.add(body);
    state.loadedId = build.id;
    state.meta.name = build.name;
    markSaved();
    await refreshBuilds();
    $('#save-dialog').close();
    saveDraft();
    render();
    toast(mode === 'update' ? `Updated "${build.name}".` : `Saved "${build.name}".`);
  } catch (err) {
    const box = $('#save-error');
    box.replaceChildren(icon('alert'), h('span', { text: err.message }));
    box.hidden = false;
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
});

let exportCurrent = null;
function openExport(build) {
  if (!build) { toast('Nothing to export yet.', true); return; }
  exportCurrent = build;
  $('#export-text').textContent = exportText(build, { timeLabel: edition.text.timeLabel });
  $('#export-dialog').showModal();
}

/** Copy the text in the export box. If the browser won't allow it, select it for Ctrl+C instead. */
async function copyExportText() {
  const text = $('#export-text').textContent;
  try {
    await navigator.clipboard.writeText(text);
    toast('Tune copied. Paste it wherever you keep your notes.');
  } catch {
    const range = document.createRange();
    range.selectNodeContents($('#export-text'));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    toast('Selected. Press Ctrl+C to copy.');
  }
}

$('#export-copy').addEventListener('click', copyExportText);

/** The C shortcut: the same text as Copy as text, straight to the clipboard. */
async function copyCurrentTune() {
  const build = currentBuildForExport();
  if (!build) { toast('Nothing to copy yet.', true); return; }
  try {
    await navigator.clipboard.writeText(exportText(build, { timeLabel: edition.text.timeLabel }));
    toast('Tune copied as text. Paste it wherever you keep your notes.');
  } catch {
    // The browser won't share its clipboard: show the text box instead, with the text selected.
    openExport(build);
    copyExportText();
  }
}

$('#export-download').addEventListener('click', () => {
  const name = String(exportCurrent?.name ?? 'build').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'build';
  downloadFile(`tune-${name}.txt`, $('#export-text').textContent, 'text/plain;charset=utf-8');
});

// ---------- share a tune as a link ----------

/** "Alfa Romeo Giulia QV · Stable + 2 feel tweaks": what a link carries, in words. */
function shareSummary({ car, style, feels = [] }) {
  const n = feels.length;
  return `${String(car?.name ?? '').trim() || 'Untitled car'} · ${label(STYLES, style)}${n ? ` + ${n} feel tweak${n === 1 ? '' : 's'}` : ''}`;
}

/**
 * Show a link that opens this tune (the tune on screen, or a saved build) for someone else.
 * The link is made in the page from lib/builds.mjs shareLink(): nothing is uploaded.
 */
function openShare(build) {
  const { url, error } = shareLink(edition.shareBase ?? location.href, build);
  if (error) { toast(error, true); return; }
  $('#share-url').value = url;
  $('#share-what').textContent = shareSummary(build);
  $('#share-send').hidden = typeof navigator.share !== 'function';
  $('#share-dialog').showModal();
  $('#share-url').select();
}

$('#share-copy').addEventListener('click', async () => {
  const input = $('#share-url');
  try {
    await navigator.clipboard.writeText(input.value);
    toast('Link copied. Send it to whoever you like.');
  } catch {
    input.focus();
    input.select();
    toast('Selected. Press Ctrl+C to copy.');
  }
});

$('#share-send').addEventListener('click', async () => {
  try {
    await navigator.share({ title: 'JS SPEC // TUNE', text: `A tune for the ${$('#share-what').textContent}`, url: $('#share-url').value });
  } catch (err) {
    if (err?.name !== 'AbortError') toast("Couldn't hand the link to another app. Copy it instead.", true);
  }
});

for (const dlg of $$('dialog')) {
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target === dlg) dlg.close();
  });
}

// ---------- builds page ----------

async function refreshBuilds() {
  const { builds, where, problem } = await storage.list();
  state.builds = builds;
  state.where = where;
  // A storage problem stays on show for the rest of the visit, even once it is dealt with.
  if (problem) state.storageProblem = problem;
}

function renderBuilds(root) {
  root.replaceChildren(fromTemplate('tpl-builds'));
  $('[data-slot="count"]', root).textContent = String(state.builds.length);
  $('[data-slot="saved-to"]', root).textContent = edition.text.savedTo;
  $('#data-file', root).textContent = state.where;
  if (state.storageProblem) {
    $('#storage-problem', root).replaceChildren(h('div', { class: 'form-error' }, icon('alert'), h('span', { text: state.storageProblem })));
  }
  if (storage.canTransfer) setUpTransfer(root);
  const search = $('#build-search', root);
  search.value = state.buildsQ;
  search.addEventListener('input', () => { state.buildsQ = search.value; fillBuilds(); });
  fillBuilds();
}

function fillBuilds() {
  const list = $('#build-list');
  if (!list) return;
  const q = state.buildsQ.trim().toLowerCase();
  const rows = state.builds
    .filter((b) => !q || `${b.name} ${b.car?.name} ${b.car?.piClass} ${b.car?.drivetrain} ${b.linkedTime} ${b.notes} ${label(STYLES, b.style)}`.toLowerCase().includes(q))
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  if (!rows.length) {
    const searching = state.builds.length > 0;
    list.replaceChildren(h('div', { class: 'panel empty' },
      h('strong', { text: searching ? `Nothing matches "${state.buildsQ.trim()}"` : 'No saved builds yet' }),
      searching ? 'Try another word, or clear the search to see every build.' : 'Tune a car, then hit Save build. It lands here.',
      searching
        ? h('div', {}, h('button', { class: 'ghost-btn', type: 'button', 'data-act': 'clear-search', onclick: clearBuildSearch }, icon('x'), 'Clear search'))
        : h('div', {}, h('a', { class: 'action-btn', href: '#tune' }, icon('sliders'), 'Tune a car'))));
    return;
  }
  list.replaceChildren(...rows.map(buildCard));
}

/** Clear search: every build shows again, and keyboard focus goes back to the search box. */
function clearBuildSearch() {
  state.buildsQ = '';
  const search = $('#build-search');
  if (search) { search.value = ''; search.focus(); }
  fillBuilds();
}

function buildCard(b) {
  const c = b.car;
  const it = (k) => b.tune?.items?.[k];
  const val = (k) => (it(k) ? formatValue(it(k)) : '—');
  const accel = c.drivetrain === 'FWD' ? 'diff.frontAccel' : 'diff.rearAccel';
  const updated = b.updatedAt ? new Date(b.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const name = b.name;
  return h('article', { class: `panel build-card${b.id === state.loadedId ? ' current' : ''}` },
    h('div', { class: 'build-head' },
      h('div', {}, h('h3', { text: name }), h('small', { text: c.name || 'Unnamed car' })),
      h('span', { class: 'class-chip', text: c.piClass })),
    h('div', { class: 'build-tags' },
      h('span', { class: 'tag', text: c.drivetrain }),
      h('span', { class: 'tag', text: label(USES, c.use) }),
      h('span', { class: 'tag', text: label(STYLES, b.style) }),
      b.feels?.length ? h('span', { class: 'tag', text: `${b.feels.length} feel tweak${b.feels.length === 1 ? '' : 's'}` }) : null,
      b.id === state.loadedId ? h('span', { class: 'tag hot', text: 'Open now' }) : null),
    h('div', { class: 'build-stats' },
      h('div', {}, h('span', { text: 'Anti-roll F/R' }), h('b', { text: `${val('arb.front')} / ${val('arb.rear')}` })),
      h('div', {}, h('span', { text: 'Final drive' }), h('b', { text: val('gearing.final') })),
      h('div', {}, h('span', { text: 'Diff accel' }), h('b', { text: val(accel) })),
      h('div', {}, h('span', { text: 'Front tyres' }), h('b', { text: val('tyres.front') }))),
    b.linkedTime ? h('div', { class: 'build-time' }, icon('clock'), edition.text.timeLabel, h('b', { text: b.linkedTime })) : null,
    b.notes ? h('p', { class: 'build-notes', text: b.notes }) : null,
    h('div', { class: 'build-actions' },
      h('button', { class: 'action-btn', type: 'button', onclick: () => loadBuild(b), 'aria-label': `Load ${name}` }, icon('open'), 'Load'),
      h('button', { class: 'ghost-btn', type: 'button', onclick: () => duplicateBuild(b), 'aria-label': `Duplicate ${name}` }, icon('dup'), 'Duplicate'),
      h('button', { class: 'ghost-btn', type: 'button', onclick: () => openExport(b), 'aria-label': `Export ${name} as text` }, icon('copy'), 'Text'),
      h('button', { class: 'ghost-btn', type: 'button', onclick: () => openShare(b), 'aria-label': `Share a link to ${name}` }, icon('link'), 'Link'),
      h('span', { class: 'grow' }),
      h('button', { class: 'icon-btn', type: 'button', onclick: () => deleteBuild(b), 'aria-label': `Delete ${name}`, title: 'Delete' }, icon('trash'))),
    h('div', { class: 'build-foot', text: `Updated ${updated}` }));
}

function loadBuild(b) {
  if (isDirty() && !confirm(`Load "${b.name}"? Your current tune's unsaved changes will be lost.`)) return;
  const units = b.car.units === 'imperial' ? 'imperial' : 'metric';
  state.car = { ...freshCar(units), ...structuredClone(b.car) };
  state.style = b.style;
  state.feels = [...(b.feels ?? [])];
  state.loadedId = b.id;
  state.meta = { name: b.name, linkedTime: b.linkedTime ?? '', notes: b.notes ?? '' };
  state.carOpen = false;
  state.highlight.clear();
  markSaved();
  recompute();
  saveDraft();
  location.hash = 'tune';
  if (currentView() === 'tune') render();
  toast(`Loaded "${b.name}".`);
}

async function duplicateBuild(b) {
  try {
    const build = await storage.duplicate(b.id);
    await refreshBuilds();
    render();
    toast(`Made "${build.name}".`);
  } catch (err) {
    toast(err.message, true);
  }
}

async function deleteBuild(b) {
  if (!confirm(`Delete "${b.name}"? ${edition.text.deleteWarning}`)) return;
  try {
    await storage.remove(b.id);
    // The tune on screen was that build: now it isn't saved anywhere.
    if (state.loadedId === b.id) { state.loadedId = null; state.saved = ''; saveDraft(); }
    await refreshBuilds();
    render();
    toast(`Deleted "${b.name}".`);
  } catch (err) {
    toast(err.message, true);
  }
}

// Export / Import (only for storage that offers it: the web edition).
function setUpTransfer(root) {
  const file = $('#import-file', root);
  $('#transfer', root).hidden = false;
  $('[data-act="export-builds"]', root).addEventListener('click', async () => {
    try {
      const { filename, text } = await storage.exportBuilds();
      downloadFile(filename, text, 'application/json');
      toast(`Exported ${state.builds.length} build${state.builds.length === 1 ? '' : 's'} to ${filename}.`);
    } catch (err) {
      toast(err.message, true);
    }
  });
  $('[data-act="import-builds"]', root).addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const picked = file.files?.[0];
    file.value = ''; // so picking the same file again still fires 'change'
    if (!picked) return;
    // Check the size before reading anything: an import file is untrusted.
    if (picked.size > MAX_IMPORT_BYTES) { toast(`That file is too big to import (${MAX_IMPORT_BYTES / 1024 / 1024} MB max).`, true); return; }
    try {
      const report = await storage.importBuilds(await picked.text());
      await refreshBuilds();
      render();
      // render() replaced the garage, Import button included. Put keyboard focus back on the
      // new one, so you don't land at the top of the page after every import.
      $('[data-act="import-builds"]')?.focus();
      toast(importSummary(report), !report.added && report.skipped.length > 0);
    } catch (err) {
      toast(err.message, true);
    }
  });
}

// ---------- method page ----------

function renderMethod(root) {
  root.replaceChildren(fromTemplate('tpl-method'));
  $('#style-compare', root).append(...STYLES.map((s) => h('article', { class: s.id },
    h('h3', { text: s.label }), h('p', { text: `${s.tagline} ${s.blurb}` }), h('ul', {}, s.changes.map((c) => h('li', { text: c }))),
    s.limits ? h('p', { class: 'small m-0 muted', text: s.limits }) : null)));
  $('#feel-rules', root).append(...FEELS.map((f) => h('li', {}, h('b', { text: f.label }), h('span', { text: f.fix }))));
}

// ---------- a car from a link ----------

/**
 * Another app (JS SPEC // GARAGE DRAFT) can open Tune with a car filled in:
 * ?car=<URI-encoded JSON>#tune. A Share link adds the style and feel tweaks (&style=&feels=).
 * Read once at startup, then taken out of the address so a reload or a bookmark doesn't open it
 * again. Asks first if the tune on screen has unsaved changes.
 */
function openCarFromLink() {
  const found = carFromLink(location.search);
  if (!found) return;
  history.replaceState(history.state, '', `${location.pathname}${withoutLinkCar(location.search)}${found.car ? '#tune' : location.hash}`);
  if (found.error) { toast(found.error, true); return; }
  const name = found.car.name || 'the car';
  if (isDirty() && !confirm(`Open "${name}" from the link? Your current tune's unsaved changes will be lost.`)) {
    toast(`Kept your current tune. "${name}" from the link wasn't opened.`);
    render();
    return;
  }
  state.car = { ...freshCar(found.car.units), ...found.car };
  state.style = found.style;
  state.feels = [...found.feels];
  state.carOpen = false;
  state.loadedId = null;
  state.meta = freshMeta();
  state.highlight.clear();
  markSaved(); // opening it isn't a change of yours; editing it is
  render();
  toast(`Opened ${shareSummary(found)} from a link. Save it to keep it.`);
}

// ---------- keyboard ----------

// lib/shortcuts.mjs decides what a key asks for (and stays quiet while you type); this does it.
/** Run `then` on page `view`, going there first if needed (after the hashchange redraw). */
function onView(view, then) {
  if (currentView() === view) { then(); return; }
  window.addEventListener('hashchange', then, { once: true });
  location.hash = view;
}

function runShortcut(action) {
  if (action === 'search') onView('builds', () => $('#build-search')?.focus());
  // Always through newTune(), so unsaved changes are asked about, never thrown away.
  if (action === 'new') onView('tune', newTune);
  if (action === 'copy') copyCurrentTune();
  if (action === 'help') $('#keys-dialog').showModal();
}

document.addEventListener('keydown', (e) => {
  const action = shortcutAction(e, { dialogOpen: !!$('dialog[open]') });
  if (!action) return;
  e.preventDefault();
  runShortcut(action);
});

// The ? help list comes from the same table the keys use.
$('#keys-list').append(...SHORTCUTS.map((s) => h('li', {}, h('b', {}, h('kbd', { text: s.show })), h('span', { text: s.label }))));

// ---------- boot ----------

// The save box is not a template, so its one edition-specific label is set once here.
$('[data-slot="time-field"]').textContent = edition.text.timeField;
$('[data-slot="share-where"]').textContent = edition.text.shareWhere;

// The skip link jumps to the page content without changing the #hash (which picks the page).
$('.skip-link').addEventListener('click', (e) => { e.preventDefault(); $('#view').focus(); });

(async () => {
  loadDraft();
  recompute();
  const noMatsumi = { available: false, cars: [] };
  try {
    const [, matsumi] = await Promise.all([refreshBuilds(), edition.loadMatsumiCars ? edition.loadMatsumiCars().catch(() => noMatsumi) : noMatsumi]);
    state.matsumi = matsumi;
    const open = state.loadedId ? state.builds.find((b) => b.id === state.loadedId) : null;
    if (state.loadedId && !open) { state.loadedId = null; state.saved = ''; }
    // A draft from before Tune kept a snapshot: compare with the build it came from, or a fresh tune.
    if (state.saved === null) state.saved = open ? snapshotOfBuild(open) : freshSnapshot(state.car.units);
    render();
    if (state.storageProblem) toast(state.storageProblem, true);
    openCarFromLink();
  } catch (err) {
    $('#view').replaceChildren(h('div', { class: 'form-error' }, icon('alert'), h('span', { text: edition.text.unreachable(err.message) })));
  }
})();

