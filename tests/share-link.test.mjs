// Share link: a link that opens a tune (car, style and feel tweaks) for someone else, built in the
// page by shareLink() and read back by carFromLink(), the same ?car= reader Garage Draft uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { shareLink, carFromLink, withoutLinkCar, MAX_FEELS } from '../lib/builds.mjs';
import { defaultRanges, tuneFor, FEELS } from '../lib/tune.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://tune.jsspec.uk/';
const CAR = {
  name: 'Alfa Romeo Giulia QV', units: 'metric', weight: 1585, frontPct: 54, powerHp: 560, drivetrain: 'RWD',
  piClass: 'S1', compound: 'semi', aero: 'both', aspiration: 'turbo', use: 'road', tyreWidthF: 255, tyreWidthR: 285,
};
const read = (rel) => fs.readFile(path.join(ROOT, rel), 'utf8');
/** Open a link the way the page does: only its query string reaches carFromLink(). */
const open = (url) => carFromLink(new URL(url).search);

test('share link: opening it gives back the same car, style, feel tweaks and tune', () => {
  const feels = ['entry-understeer', 'bumpy', 'entry-understeer'];
  const { url, error } = shareLink(SITE, { car: CAR, style: 'stable', feels });
  assert.equal(error, undefined);
  assert.ok(url.startsWith(`${SITE}?car=`), url);
  assert.ok(url.endsWith('#tune'), 'it opens on the Tune page');
  const got = open(url);
  assert.equal(got.style, 'stable');
  assert.deepEqual(got.feels, feels, 'every tweak, in the order it was applied (repeats included)');
  for (const [k, v] of Object.entries(CAR)) assert.deepEqual(got.car[k], v, k);
  assert.deepEqual(tuneFor(got.car, got.style, got.feels).tune, tuneFor(CAR, 'stable', feels).tune, 'the same tune on the other end');
});

test('share link: the form\'s own values (strings, blanks) work, in imperial too', () => {
  const ranges = Object.fromEntries(Object.entries(defaultRanges('imperial')).map(([k, v]) => [k, v.map(String)]));
  const fromForm = { ...CAR, units: 'imperial', weight: '3495', frontPct: '54', powerHp: '560', torque: '', tyreWidthF: '', tyreWidthR: '', stockFinal: '3.5', aspiration: '', ranges };
  const { url } = shareLink(SITE, { car: fromForm, style: 'js', feels: [] });
  const got = open(url);
  assert.equal(got.car.units, 'imperial');
  assert.equal(got.car.weight, 3495);
  assert.equal(got.car.tyreWidthF, null);
  assert.deepEqual(got.car.ranges, defaultRanges('imperial'));
  assert.deepEqual(got.feels, []);
  assert.doesNotMatch(url, /feels=/, 'no feel tweaks, no feels parameter');
});

test('share link: never carries the build name, linked time or notes', () => {
  const build = { name: 'My secret build', car: CAR, style: 'js', feels: [], linkedTime: '2:19.990', notes: 'Private note about Maple Valley', tune: { anything: true }, id: 'abc123' };
  const { url } = shareLink(SITE, build);
  const text = decodeURIComponent(url.replace(/\+/g, ' '));
  for (const secret of ['My secret build', '2:19.990', 'Private note', 'Maple Valley', 'abc123', 'linkedTime', 'notes', 'tune":']) {
    assert.ok(!text.includes(secret), `the link leaves out ${secret}`);
  }
  assert.match(text, /Alfa Romeo Giulia QV/, 'the car itself is in it');
});

test('share link: kept short - blank optional numbers and default slider ranges are left out', () => {
  const { url } = shareLink(SITE, { car: { ...CAR, tyreWidthF: null, tyreWidthR: '', aspiration: '' }, style: 'js', feels: [] });
  const car = JSON.parse(new URL(url).searchParams.get('car'));
  for (const k of ['tyreWidthF', 'tyreWidthR', 'aspiration', 'torque', 'ranges']) assert.equal(k in car, false, k);

  const custom = { ...defaultRanges('metric'), arb: [5, 50], final: [2.5, 5.5] };
  const withRanges = JSON.parse(new URL(shareLink(SITE, { car: { ...CAR, ranges: custom }, style: 'js', feels: [] }).url).searchParams.get('car'));
  assert.deepEqual(withRanges.ranges, { arb: [5, 50], final: [2.5, 5.5] }, 'only the ranges you changed');
  assert.deepEqual(open(shareLink(SITE, { car: { ...CAR, ranges: custom }, style: 'js', feels: [] }).url).car.ranges, custom);

  // Even a long name and every slider changed fits easily under a typical chat-app limit.
  const allCustom = Object.fromEntries(Object.entries(defaultRanges('metric')).map(([k, [lo, hi]]) => [k, [lo + 0.5, hi - 0.5]]));
  const big = shareLink(SITE, { car: { ...CAR, name: 'x'.repeat(120), ranges: allCustom }, style: 'balanced', feels: Array(MAX_FEELS).fill('traction') });
  assert.ok(big.url.length < 2000, `${big.url.length} characters`);
  assert.equal(open(big.url).feels.length, MAX_FEELS);
});

test('share link: the address it starts from keeps its folder, not its old query or page', () => {
  const { url } = shareLink('https://example.github.io/js-spec-tune/?car=old&x=1#builds', { car: CAR, style: 'js', feels: [] });
  const u = new URL(url);
  assert.equal(`${u.origin}${u.pathname}`, 'https://example.github.io/js-spec-tune/');
  assert.deepEqual([...u.searchParams.keys()], ['car', 'style']);
  assert.equal(u.hash, '#tune');
  assert.ok(open(url).car);
});

test('share link: a tune that can\'t be shared says why, in a sentence', () => {
  assert.match(shareLink(SITE, { car: { ...CAR, weight: 90 }, style: 'js' }).error, /^Fix this first: Weight should be/);
  assert.match(shareLink(SITE, { car: CAR, style: 'wild' }).error, /style/);
  assert.match(shareLink(SITE, { car: CAR, style: 'js', feels: ['made-up'] }).error, /feel tweaks/);
  assert.match(shareLink(SITE, { car: CAR, style: 'js', feels: Array(MAX_FEELS + 1).fill('bumpy') }).error, /feel tweaks/);
  assert.match(shareLink('not a url', { car: CAR, style: 'js' }).error, /address/);
  assert.match(shareLink(SITE).error, /^Fix this first/);
});

test('link reader: style and feels are checked like everything else in the link', () => {
  const car = encodeURIComponent(JSON.stringify(CAR));
  assert.deepEqual(carFromLink(`?car=${car}`).style, 'js', 'no style: JS Spec, as before');
  assert.deepEqual(carFromLink(`?car=${car}`).feels, [], 'no feels: none, as before');
  assert.equal(carFromLink(`?car=${car}&style=`).style, 'js', 'an empty style is the default too');
  assert.equal(carFromLink(`?car=${car}&style=balanced`).style, 'balanced');
  assert.deepEqual(carFromLink(`?car=${car}&feels=traction,high-speed`).feels, ['traction', 'high-speed']);
  assert.match(carFromLink(`?car=${car}&style=<script>`).error, /style in that link/);
  assert.match(carFromLink(`?car=${car}&feels=traction,nope`).error, /feel tweak in that link/);
  assert.match(carFromLink(`?car=${car}&feels=traction,,bumpy`).error, /feel tweak in that link/);
  assert.match(carFromLink(`?car=${car}&feels=${Array(MAX_FEELS + 1).fill('bumpy').join(',')}`).error, /more than 40/);
  assert.match(carFromLink(`?car=${car}&feels=${'x'.repeat(10_000)}`).error, /too long/);
  // A bad car still wins: it's reported first.
  assert.match(carFromLink(`?car=%7Bnope&style=balanced`).error, /couldn't be read/);
  // Every real feel id fits the reader's length cap, even 40 of the longest.
  const longest = FEELS.map((f) => f.id).sort((a, b) => b.length - a.length)[0];
  assert.equal(carFromLink(`?car=${car}&feels=${Array(MAX_FEELS).fill(longest).join(',')}`).feels.length, MAX_FEELS);
});

test('link reader: tidying the address drops the car, style and feels only', () => {
  assert.equal(withoutLinkCar('?car=%7B%7D&style=stable&feels=bumpy'), '');
  assert.equal(withoutLinkCar('?from=garage&car=%7B%7D&style=js&feels=bumpy&b=2'), '?from=garage&b=2');
});

test('the page: Share link on the tune and on every saved build, through one dialog', async () => {
  const [app, html] = await Promise.all([read('public/app.js'), read('public/index.html')]);
  assert.match(html, /data-act="share"[^>]*>.*Share link<\/button>/, 'a Share link button on the tune page');
  assert.match(html, /<dialog class="dialog" id="share-dialog" aria-labelledby="share-title" aria-describedby="share-about">/);
  assert.match(html, /<input id="share-url"[^>]*readonly/, 'the link is shown read-only, so it can be selected and copied by hand');
  assert.match(html, /id="share-send" hidden/, 'Send… stays hidden unless the browser can share');
  assert.match(html, /name, lap time and notes aren't in it/, 'the dialog says what stays private');
  assert.match(app, /if \(act === 'share'\) openShare\(\{ name: currentBuildName\(\), car: state\.car, style: state\.style, feels: state\.feels \}\)/);
  assert.match(app, /onclick: \(\) => openShare\(b\), 'aria-label': `Share a link to \$\{name\}`/, 'each saved build has a Link button with a full name');
  const fn = app.slice(app.indexOf('function openShare('), app.indexOf('\n}', app.indexOf('function openShare(')));
  assert.match(fn, /shareLink\(edition\.shareBase \?\? location\.href, build\)/);
  assert.match(fn, /toast\(error, true\)/);
  assert.match(fn, /typeof navigator\.share !== 'function'/);
  assert.doesNotMatch(app, /\.(?:innerHTML|outerHTML)\s*=|insertAdjacentHTML/, 'still no HTML from strings anywhere');
  assert.doesNotMatch(app, /fetch\(/, 'sharing never sends anything anywhere');
});

test('the page: a shared link opens with its style and feel tweaks', async () => {
  const app = await read('public/app.js');
  const body = app.slice(app.indexOf('function openCarFromLink('), app.indexOf('\n}', app.indexOf('function openCarFromLink(')));
  assert.match(body, /state\.style = found\.style;/);
  assert.match(body, /state\.feels = \[\.\.\.found\.feels\];/);
  assert.match(body, /markSaved\(\)/, 'opening a shared tune is not an unsaved change of yours');
});

test('editions: the local app\'s links open the public site; the website\'s open itself', async () => {
  // 127.0.0.1 only works on this PC, so a link from the local app points at the public site.
  const [localSrc, webSrc] = await Promise.all([read('public/edition.js'), read('public/edition-web.js')]);
  assert.match(localSrc, /shareBase: 'https:\/\/tune\.jsspec\.uk\/',/);
  assert.match(webSrc, /shareBase: null,/);
  for (const src of [localSrc, webSrc]) assert.match(src, /shareWhere: /);
});

test('polish: the nav keeps its names at every width, and an empty search can be cleared', async () => {
  const [css, app, html] = await Promise.all([read('public/app.css'), read('public/app.js'), read('public/index.html')]);
  const links = [...html.matchAll(/<a class="nav-item"[^>]*>([^<]*)/g)].map((m) => m[1].trim());
  assert.deepEqual(links, ['Tune a car', 'Saved builds', 'How it works'], 'every link is named in words, never by an icon alone');
  assert.doesNotMatch(css, /\.nav(?:-item)?\b[^{}]*\{[^}]*(?:display:\s*none|visibility:\s*hidden|clip-path|font-size:\s*0)/, 'and nothing hides the words on a phone');
  assert.match(app, /'data-act': 'clear-search', onclick: clearBuildSearch/);
  const fn = app.slice(app.indexOf('function clearBuildSearch('), app.indexOf('\n}', app.indexOf('function clearBuildSearch(')));
  assert.match(fn, /state\.buildsQ = ''/);
  assert.match(fn, /search\.focus\(\)/, 'focus goes back to the search box');
});

test('polish: the style notes never show the word "null" (Balanced and Stable have no limits line)', async () => {
  const app = await read('public/app.js');
  const { STYLES } = await import('../lib/tune.mjs');
  assert.ok(STYLES.some((s) => !s.limits), 'a style with no limits line exists, so this matters');
  const fn = app.slice(app.indexOf('function renderBias('), app.indexOf('\n}', app.indexOf('function renderBias(')));
  // replaceChildren() turns a null argument into the text "null"; h() skips nulls, replaceChildren doesn't.
  assert.match(fn, /el\.replaceChildren\(\.\.\.\[[\s\S]*\]\.filter\(Boolean\)\)/);
});
