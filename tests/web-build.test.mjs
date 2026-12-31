// npm run build:web: the static site for GitHub Pages, and the preview server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { exportText, normaliseBuild } from '../lib/builds.mjs';
import { buildSite, swapBlock, siteAddress, cspHash, localRefsOf, importsOf, CSP } from '../scripts/build-web.mjs';
import { createPreviewServer, resolveInside } from '../scripts/preview-web.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = (t) => fs.mkdtemp(path.join(os.tmpdir(), 'tune-site-')).then((dir) => { t.after(() => fs.rm(dir, { recursive: true, force: true })); return dir; });
const read = (dir, f) => fs.readFile(path.join(dir, ...f.split('/')), 'utf8');

async function listFiles(dir, prefix = '') {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (e.isDirectory()) out.push(...await listFiles(path.join(dir, e.name), `${prefix}${e.name}/`));
    else out.push(`${prefix}${e.name}`);
  }
  return out.sort();
}

const EXPECTED_FILES = [
  '404.html', 'CNAME', 'app.css', 'app.js', 'apple-touch-icon.png', 'edition.js', 'favicon.svg',
  'fonts/LICENCE.txt', 'fonts/archivo-narrow-500.woff2', 'fonts/archivo-narrow-600.woff2', 'fonts/archivo-narrow-700.woff2', 'index.html',
  'lib/builds.mjs', 'lib/garage.mjs', 'lib/shortcuts.mjs', 'lib/storage-browser.mjs', 'lib/transfer.mjs', 'lib/tune.mjs', 'og-image.png',
];

test('build: exactly the right files, and nothing private', async (t) => {
  const out = await tmp(t);
  const { files, customDomain } = await buildSite({ out });
  assert.deepEqual(files, EXPECTED_FILES);
  assert.deepEqual(await listFiles(out), EXPECTED_FILES, 'nothing else on disk either');
  assert.equal(customDomain, 'tune.jsspec.uk');
  assert.equal(await read(out, 'CNAME'), 'tune.jsspec.uk\n');

  // The web edition's storage, not the server's.
  assert.equal(await read(out, 'edition.js'), await fs.readFile(path.join(ROOT, 'public', 'edition-web.js'), 'utf8'));
  // Nothing that only makes sense (or is only safe) on your PC.
  for (const f of files.filter((n) => !/\.(png|woff2)$|^fonts\/LICENCE\.txt$/.test(n))) {
    const text = await read(out, f);
    assert.doesNotMatch(text, /[A-Z]:\\Users\\|\/Users\/|\/home\//i, `${f}: no local paths`);
    assert.doesNotMatch(text, /ts\.net|tailscale/i, `${f}: no tailnet details`);
    assert.doesNotMatch(text, /[\w.+-]+@[\w-]+\.[\w.]+/, `${f}: no email addresses`);
    assert.doesNotMatch(text, /['"`]\/api\//, `${f}: no calls to the local server's API`);
  }
});

test('build: index.html has the CSP first, no inline code, and relative paths', async (t) => {
  const out = await tmp(t);
  await buildSite({ out });
  const html = await read(out, 'index.html');

  // The CSP meta must come before anything that loads, or it doesn't cover it.
  const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
  const cspAt = head.indexOf('http-equiv="Content-Security-Policy"');
  assert.ok(cspAt > 0);
  assert.ok(cspAt < head.indexOf('<link') && cspAt < head.indexOf('<script'));
  assert.ok(head.indexOf('<meta charset') < cspAt, 'charset still first');
  assert.equal(html.match(/http-equiv="Content-Security-Policy"/g).length, 1);
  assert.ok(html.includes(`content="${CSP}"`));

  // As strict as the server's header (stricter, in fact), and nothing a meta tag can't do.
  assert.match(CSP, /default-src 'none'/);
  assert.match(CSP, /script-src 'self'(;|$)/);
  assert.match(CSP, /style-src 'self'(;|$)/);
  assert.match(CSP, /font-src 'self'(;|$)/);
  assert.match(CSP, /connect-src 'none'/);
  assert.match(CSP, /base-uri 'none'/);
  assert.doesNotMatch(CSP, /unsafe-|frame-ancestors|report-uri|sandbox|\*/);

  // No inline scripts, inline styles or inline event handlers for the CSP to object to.
  for (const tag of html.match(/<script\b[^>]*>/g)) assert.match(tag, /\ssrc="/, `inline script: ${tag}`);
  assert.doesNotMatch(html, /<style\b/);
  assert.doesNotMatch(html, /\sstyle="/);
  assert.doesNotMatch(html, /\son[a-z]+="/i);

  // Relative paths, so it works under any address.
  const refs = localRefsOf(html);
  assert.ok(refs.includes('app.js') && refs.includes('app.css') && refs.includes('favicon.svg'));
  for (const r of refs) assert.doesNotMatch(r, /^\//, `${r} should be relative`);
  for (const f of ['app.js', 'edition.js', 'lib/storage-browser.mjs', 'lib/transfer.mjs', 'lib/garage.mjs', 'lib/builds.mjs']) {
    for (const spec of importsOf(await read(out, f))) assert.match(spec, /^\.\.?\//, `${f} imports ${spec}`);
  }

  // The edition blocks were swapped and every placeholder filled.
  assert.doesNotMatch(html, /edition:|\{\{[A-Z0-9_]+\}\}/);
  assert.match(html, /IN YOUR BROWSER/);
  assert.doesNotMatch(html, /LOCAL ONLY/);
});

test('build: title, description, canonical, social cards, icons and footer', async (t) => {
  const out = await tmp(t);
  await buildSite({ out });
  const html = await read(out, 'index.html');
  const meta = (attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1];

  assert.match(html, /<title>JS SPEC \/\/ TUNE · [^<]+<\/title>/);
  assert.equal(html.match(/<title>/g).length, 1);
  assert.ok(meta('name', 'description').length > 80);
  assert.match(html, /<link rel="canonical" href="https:\/\/tune\.jsspec\.uk\/" \/>/);
  assert.equal(meta('property', 'og:url'), 'https://tune.jsspec.uk/');
  assert.equal(meta('property', 'og:image'), 'https://tune.jsspec.uk/og-image.png');
  assert.equal(meta('name', 'twitter:card'), 'summary_large_image');
  assert.equal(meta('name', 'twitter:image'), 'https://tune.jsspec.uk/og-image.png');
  assert.ok(meta('property', 'og:image:alt') && meta('name', 'twitter:image:alt'));
  assert.equal(meta('name', 'referrer'), 'no-referrer');
  assert.match(html, /rel="icon" type="image\/svg\+xml" href="favicon.svg"/);
  assert.match(html, /rel="apple-touch-icon" href="apple-touch-icon.png"/);

  // The preview image is the size the tags promise.
  const png = await fs.readFile(path.join(out, 'og-image.png'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);

  // Footer: "Part of the JS Spec family · by Jessplayz2021 · source on GitHub".
  const footer = html.match(/<footer[\s\S]*?<\/footer>/)[0];
  assert.match(footer.replace(/<[^>]+>/g, ''), /Part of the JS Spec family · by Jessplayz2021 · source on GitHub/);
  assert.match(footer, /href="https:\/\/jsspec\.uk"/);
  assert.match(footer, /href="https:\/\/github\.com\/Jessplayz2021\/js-spec-tune"/);

  // No tracking: no third-party scripts, pixels or analytics anywhere.
  assert.doesNotMatch(html, /analytics|gtag|googletagmanager|plausible|umami|<iframe|<img/i);
});

test('build: the 404 page allows only its own style, by hash', async (t) => {
  const out = await tmp(t);
  await buildSite({ out });
  const page = await read(out, '404.html');
  const style = page.match(/<style>([\s\S]*?)<\/style>/)[1];
  const csp = page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.ok(csp.includes(`style-src '${cspHash(style)}'`));
  assert.doesNotMatch(csp, /unsafe-|script-src/);
  assert.doesNotMatch(page, /<script/);
  assert.match(page, /href="\/">Open the calculator/);
  assert.match(page, /name="robots" content="noindex"/);
});

test('build: another address (a project page) gets matching paths and no CNAME', async (t) => {
  const out = await tmp(t);
  const { files, customDomain } = await buildSite({ out, siteUrl: 'https://someone.github.io/js-spec-tune/' });
  assert.equal(customDomain, null);
  assert.ok(!files.includes('CNAME'));
  assert.match(await read(out, 'index.html'), /rel="canonical" href="https:\/\/someone\.github\.io\/js-spec-tune\/"/);
  assert.match(await read(out, '404.html'), /href="\/js-spec-tune\/favicon\.svg"[\s\S]*href="\/js-spec-tune\/">Open/);
  assert.deepEqual(siteAddress('https://tune.example.com/'), { url: 'https://tune.example.com/', sitePath: '/', customDomain: 'tune.example.com' });
});

test('build: refuses bad settings and broken templates', async (t) => {
  assert.throws(() => siteAddress('http://tune.jsspec.uk/'), /https/);
  assert.equal(siteAddress('https://tune.jsspec.uk').url, 'https://tune.jsspec.uk/', 'a bare domain is its root');
  assert.throws(() => siteAddress('https://someone.github.io/js-spec-tune'), /end with a \//);
  assert.throws(() => siteAddress('https://tune.jsspec.uk/?x=1'), /no \?query/);
  assert.throws(() => siteAddress('not a url'), /isn't a valid address/);
  await assert.rejects(buildSite({ out: ROOT }), /contains the project/);
  await assert.rejects(buildSite({ out: path.dirname(ROOT) }), /contains the project/);

  assert.throws(() => swapBlock('<p>no markers</p>', 'head', 'x'), /exactly one <!-- edition:head --> block, found 0/);
  const twice = '<!-- edition:a --><!-- /edition:a --><!-- edition:a --><!-- /edition:a -->';
  assert.throws(() => swapBlock(twice, 'a', 'x'), /found 2/);
  assert.equal(swapBlock('<a>\n  <!-- edition:x note -->\n  old\n  <!-- /edition:x -->\n</a>', 'x', '  new\n'), '<a>\n  new\n</a>');
  const out = await tmp(t);
  assert.ok((await buildSite({ out })).files.length > 0);
});

test('the web edition has no Matsumi wording; the local edition keeps it', async (t) => {
  const out = await tmp(t);
  await buildSite({ out });
  // Load the edition exactly as the site ships it (edition.js next to lib/).
  await fs.writeFile(path.join(out, 'package.json'), '{ "type": "module" }');
  const { edition } = await import(pathToFileURL(path.join(out, 'edition.js')).href);
  for (const [key, value] of Object.entries(edition.text)) {
    assert.doesNotMatch(typeof value === 'function' ? value('x') : value, /matsumi/i, `web text.${key}`);
  }
  assert.equal(edition.loadMatsumiCars, null);

  const CAR = { name: 'Golf R', weight: 1500, frontPct: 60, powerHp: 315, drivetrain: 'AWD', piClass: 'A' };
  const { build } = normaliseBuild({ name: 'Golf', car: CAR, style: 'js', feels: [], linkedTime: '1:23.456' });
  const web = exportText(build, { timeLabel: edition.text.timeLabel });
  assert.doesNotMatch(web, /matsumi/i);
  assert.match(web, /^Lap time   1:23\.456$/m, 'lined up with the other labels');
  assert.match(exportText(build), /^Matsumi    1:23\.456$/m, 'the local edition\'s sheet is unchanged');

  // app.js takes the garage card's and the save box's words from the edition, not hard-coded.
  const app = await read(out, 'app.js');
  assert.match(app, /edition\.text\.timeLabel/);
  assert.match(app, /\[data-slot="time-field"\]'\)\.textContent = edition\.text\.timeField/);
  assert.match(await read(out, 'index.html'), /<span data-slot="time-field">/);
  const local = await fs.readFile(path.join(ROOT, 'public', 'edition.js'), 'utf8');
  assert.match(local, /timeField: 'LINKED MATSUMI TIME'/);
  assert.match(local, /timeLabel: 'Matsumi'/);
});

test('after an import redraws the garage, keyboard focus goes back to the Import button', async () => {
  const app = (await fs.readFile(path.join(ROOT, 'public', 'app.js'), 'utf8')).replace(/\r\n/g, '\n');
  const handler = app.slice(app.indexOf("file.addEventListener('change'"), app.indexOf('// ---------- method page'));
  assert.ok(handler.length > 0);
  const rendered = handler.indexOf('render();');
  assert.ok(rendered > 0, 'the import redraws the garage');
  assert.ok(handler.indexOf(`$('[data-act="import-builds"]')?.focus();`) > rendered, 'and then refocuses Import');
});

test('the local edition still serves its own (unchanged) page', async () => {
  const html = await fs.readFile(path.join(ROOT, 'public', 'index.html'), 'utf8');
  assert.match(html, /LOCAL ONLY/);
  assert.doesNotMatch(html, /http-equiv/, 'the local server sends its CSP as a real header');
  for (const name of ['head', 'sidebar', 'footer']) assert.equal(html.match(new RegExp(`<!-- edition:${name}\\b`, 'g')).length, 1);
});

// ---------- preview server ----------

test('preview server: serves site/ like GitHub Pages would, and nothing outside it', async (t) => {
  const out = await tmp(t);
  await buildSite({ out });
  const server = createPreviewServer(out);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type'), /text\/html/);
  assert.equal(home.headers.get('content-security-policy'), null, 'no CSP header: the meta tag must do the job');
  assert.match(await home.text(), /IN YOUR BROWSER/);
  assert.match((await fetch(`${base}/lib/tune.mjs`)).headers.get('content-type'), /javascript/);

  const missing = await fetch(`${base}/no/such/page`);
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /WRONG TURN/);
  assert.equal((await fetch(`${base}/%2e%2e/%2e%2e/package.json`)).status, 404);
  assert.equal((await fetch(`${base}/`, { method: 'POST' })).status, 405);

  assert.equal(resolveInside(out, '/../package.json'), path.join(out, 'package.json'), 'climbing out is clamped to the root');
  assert.equal(resolveInside(out, '/%E0%A4%A'), null, 'bad encoding');
  assert.equal(resolveInside(out, '/a%00b'), null, 'NUL byte');
});

