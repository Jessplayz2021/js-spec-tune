// npm run build:web
//
// Builds the WEB edition into site/: a folder of plain static files that GitHub Pages (or any
// static host) can serve. Nothing is compiled or bundled. The files are copied as they are,
// apart from three differences from the local edition:
//   1. public/edition-web.js is shipped as edition.js, so saved builds go to localStorage and
//      there is no Matsumi. (app.js just imports './edition.js' and uses what it gets.)
//   2. index.html gets the web <head> (CSP, title, link previews), sidebar note and footer from
//      site-assets/, swapped in between its <!-- edition:NAME --> ... <!-- /edition:NAME -->
//      markers.
//   3. CNAME (the custom domain), 404.html and the preview images are added.
//
// Only the files listed in FILES are copied. That is a safety feature: private things (data/,
// config.local.json, lib/matsumi.mjs, the server) can't reach the website by accident.
// SITE_URL=https://example.github.io/js-spec-tune/ npm run build:web builds for another address.

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const DEFAULT_SITE_URL = 'https://tune.jsspec.uk/';
export const REPO_URL = 'https://github.com/Jessplayz2021/js-spec-tune';
const DESCRIPTION = "Free starting tunes for Forza-style racing games. Put in your car's numbers and get every setting in menu order, with a range to try and the reason behind it. Runs in your browser: no account, no tracking.";
const IMAGE_ALT = "JS SPEC // TUNE: a car's numbers on the left, and its starting tune in the drawers of a grey tool chest, with the open drawer in orange.";

/** Every file on the website: site path -> source path in this repo (plus index.html, 404.html, CNAME). */
export const FILES = {
  'app.js': 'public/app.js',
  'app.css': 'public/app.css',
  'favicon.svg': 'public/favicon.svg',
  'edition.js': 'public/edition-web.js',
  'lib/tune.mjs': 'lib/tune.mjs',
  'lib/builds.mjs': 'lib/builds.mjs',
  'lib/garage.mjs': 'lib/garage.mjs',
  'lib/transfer.mjs': 'lib/transfer.mjs',
  'lib/storage-browser.mjs': 'lib/storage-browser.mjs',
  'lib/shortcuts.mjs': 'lib/shortcuts.mjs',
  'fonts/archivo-narrow-500.woff2': 'public/fonts/archivo-narrow-500.woff2',
  'fonts/archivo-narrow-600.woff2': 'public/fonts/archivo-narrow-600.woff2',
  'fonts/archivo-narrow-700.woff2': 'public/fonts/archivo-narrow-700.woff2',
  'fonts/LICENCE.txt': 'public/fonts/LICENCE.txt',
  'og-image.png': 'site-assets/og-image.png',
  'apple-touch-icon.png': 'site-assets/apple-touch-icon.png',
};

/**
 * The page's Content-Security-Policy. It follows the local server's header, but:
 *   - it is stricter where it can be: default-src 'none' blocks anything not listed, and the
 *     web edition never fetches anything, so connect-src is 'none' and img-src needs no data:;
 *   - frame-ancestors is left out because browsers ignore it in a <meta> tag (and say so in the
 *     console). Only a real header could set it, and GitHub Pages can't send headers.
 * There is no 'unsafe-inline' anywhere: every script and style is a file from this site.
 */
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

/** The 404 page's CSP: its one inline <style> is allowed by hash, and nothing else runs. */
export const csp404 = (styleHash) => [
  "default-src 'none'",
  `style-src '${styleHash}'`,
  "img-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** 'sha256-...' of a <style> or <script> block's exact text, the way CSP hashes it. */
export const cspHash = (text) => `sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}`;

const escapeAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Fill {{NAME}} placeholders. Every placeholder must have a value, and every value is escaped. */
export function fill(text, values) {
  return text.replace(/\{\{([A-Z0-9_]+)\}\}/g, (whole, key) => {
    if (!Object.hasOwn(values, key)) throw new Error(`No value for ${whole}.`);
    return escapeAttr(values[key]);
  });
}

/** Replace the <!-- edition:NAME --> ... <!-- /edition:NAME --> block (markers included). */
export function swapBlock(html, name, replacement) {
  const re = new RegExp(`[ \\t]*<!-- edition:${name}\\b[^>]*-->[\\s\\S]*?<!-- /edition:${name} -->`, 'g');
  const found = html.match(re)?.length ?? 0;
  if (found !== 1) throw new Error(`public/index.html needs exactly one <!-- edition:${name} --> block, found ${found}.`);
  return html.replace(re, () => replacement.replace(/\s+$/, ''));
}

/** Check the address the site will live at: { url, sitePath ('/' or '/repo/'), customDomain or null }. */
export function siteAddress(siteUrl) {
  let url;
  try {
    url = new URL(siteUrl);
  } catch {
    throw new Error(`SITE_URL "${siteUrl}" isn't a valid address.`);
  }
  if (url.protocol !== 'https:') throw new Error('SITE_URL must start with https://');
  if (!url.pathname.endsWith('/') || url.search || url.hash) throw new Error('SITE_URL must end with a / and have no ?query or #hash.');
  // A CNAME file only makes sense for a custom domain at the root of the site.
  const customDomain = url.pathname === '/' && !url.hostname.endsWith('.github.io') ? url.hostname : null;
  return { url: url.href, sitePath: url.pathname, customDomain };
}

/**
 * What a JS module imports: import ... from '...', import '...', import('...') and
 * export ... from '...'. The lookahead stops names like importSummary or exportFile counting
 * as the keyword. (A simple scan, good enough for this project's own code.)
 */
export function importsOf(code) {
  const specs = new Set();
  for (const m of code.matchAll(/\bimport(?=[\s{*'"(])\s*(?:[\w*{}\s,$]+from\s*)?\(?\s*['"]([^'"]+)['"]/g)) specs.add(m[1]);
  for (const m of code.matchAll(/\bexport(?=[\s{*])\s*[\w*{}\s,$]+from\s*['"]([^'"]+)['"]/g)) specs.add(m[1]);
  return [...specs];
}

/** Local files a page asks for through src= or href= (skips https:, #fragments and the like). */
export function localRefsOf(html) {
  return [...html.matchAll(/\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((r) => !/^(?:[a-z]+:|#|\/\/)/i.test(r));
}

/**
 * Build the site. Returns { out, files, customDomain } where files is the sorted list of every
 * file written. Throws (and the build fails) if anything doesn't add up.
 */
export async function buildSite({ root = ROOT, out = path.join(root, 'site'), siteUrl = DEFAULT_SITE_URL } = {}) {
  const { url, sitePath: base, customDomain } = siteAddress(siteUrl);
  out = path.resolve(out);
  // Never wipe the repo itself (or a folder that contains it) by mistake.
  const fromOut = path.relative(out, path.resolve(root));
  if (fromOut === '' || (!fromOut.startsWith('..') && !path.isAbsolute(fromOut))) throw new Error(`Refusing to build into ${out}: it contains the project.`);

  // Templates are read with \n line endings, so the output (and the 404 style hash) is the same
  // on Windows, where git may check files out with \r\n, as on the Linux machine that deploys.
  const read = async (rel) => (await fs.readFile(path.join(root, rel), 'utf8')).replace(/\r\n/g, '\n');
  const written = new Map(); // site path -> contents (string or Buffer)

  for (const [sitePath, source] of Object.entries(FILES)) {
    written.set(sitePath, await fs.readFile(path.join(root, source)));
  }

  // index.html: the shared page, with the web edition's blocks swapped in.
  const values = { SITE_URL: url, CSP, DESCRIPTION, IMAGE_ALT, REPO_URL };
  let index = await read('public/index.html');
  index = swapBlock(index, 'head', fill(await read('site-assets/head.html'), values));
  index = swapBlock(index, 'sidebar', fill(await read('site-assets/sidebar.html'), values));
  index = swapBlock(index, 'footer', fill(await read('site-assets/footer.html'), values));
  written.set('index.html', index);

  // 404.html: inline styles allowed by their hash, links from the site root (see the comment in the file).
  let notFound = await read('site-assets/404.html');
  const style = notFound.match(/<style>([\s\S]*?)<\/style>/);
  if (!style || notFound.split('<style').length !== 2) throw new Error('site-assets/404.html should have exactly one <style> block (and no "<style" anywhere else, comments included).');
  notFound = fill(notFound, { SITE_PATH: base, CSP_404: csp404(cspHash(style[1])) });
  if (notFound.match(/<style>([\s\S]*?)<\/style>/)[1] !== style[1]) throw new Error('Keep {{placeholders}} out of the 404 <style>: its hash must match.');
  written.set('404.html', notFound);

  if (customDomain) written.set('CNAME', `${customDomain}\n`);

  // Every page and module may only ask for files that are on the site, and by relative path,
  // so the site works at any address. (404.html is the one exception: it starts from the root.)
  for (const [sitePath, body] of written) {
    const refs = sitePath.endsWith('.html') ? localRefsOf(String(body)) : /\.m?js$/.test(sitePath) ? importsOf(String(body)) : [];
    for (const ref of refs) {
      let target;
      if (sitePath === '404.html' && ref.startsWith(base)) {
        target = ref.slice(base.length) || 'index.html';
      } else if (ref.startsWith('./') || ref.startsWith('../') || /^[\w.-]+(?:\/[\w.-]+)*$/.test(ref)) {
        target = path.posix.normalize(path.posix.join(path.posix.dirname(sitePath), ref));
      } else {
        throw new Error(`${sitePath} asks for "${ref}". Only relative paths work on any host.`);
      }
      if (!written.has(target)) throw new Error(`${sitePath} asks for "${ref}", but ${target} isn't in the site. Add it to FILES in scripts/build-web.mjs.`);
    }
  }
  for (const [sitePath, body] of written) {
    if (typeof body === 'string' && /\{\{[A-Z0-9_]+\}\}/.test(body)) throw new Error(`${sitePath} still has a {{placeholder}} in it.`);
  }

  await fs.rm(out, { recursive: true, force: true });
  for (const [sitePath, body] of written) {
    const file = path.join(out, ...sitePath.split('/'));
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, body);
  }
  return { out, files: [...written.keys()].sort(), customDomain };
}

// ---------- run directly ----------

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const { out, files, customDomain } = await buildSite({ siteUrl: process.env.SITE_URL || DEFAULT_SITE_URL });
    console.log(`\n  JS SPEC // TUNE web edition -> ${path.relative(process.cwd(), out) || out}`);
    for (const f of files) {
      const { size } = await fs.stat(path.join(out, ...f.split('/')));
      console.log(`    ${f.padEnd(26)} ${(size / 1024).toFixed(1).padStart(7)} KB`);
    }
    console.log(customDomain ? `  Custom domain: ${customDomain} (CNAME)` : '  No custom domain: no CNAME written.');
    console.log('  Try it: npm run preview:web\n');
  } catch (err) {
    console.error(`\n  Build failed: ${err.message}\n`);
    process.exit(1);
  }
}
