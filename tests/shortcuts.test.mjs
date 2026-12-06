// Keyboard shortcuts: lib/shortcuts.mjs decides which action a key press asks for, and when keys
// are left alone (typing, Ctrl/Alt/Meta, an open dialog). public/app.js does the action.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SHORTCUTS, shortcutAction, isTyping } from '../lib/shortcuts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BODY = { tagName: 'BODY', isContentEditable: false };
const press = (key, over = {}) => ({ key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, repeat: false, target: BODY, ...over });
const KEYS = { '/': 'search', n: 'new', N: 'new', c: 'copy', C: 'copy', '?': 'help' };

test('shortcuts: each key asks for its action', () => {
  for (const [key, action] of Object.entries(KEYS)) assert.equal(shortcutAction(press(key)), action, key);
  // Shift is fine: on most keyboards ? is Shift+/, and Shift+N is just N.
  assert.equal(shortcutAction(press('?', { shiftKey: true })), 'help');
  assert.equal(shortcutAction(press('N', { shiftKey: true })), 'new');
});

test('shortcuts: any other key does nothing', () => {
  for (const key of ['x', 'Enter', 'Escape', ' ', 'Tab', 'F1', '1', 'constructor', 'toString', '__proto__', '', undefined]) {
    assert.equal(shortcutAction(press(key)), null, String(key));
  }
});

test('shortcuts: never with Ctrl, Alt or Meta held (Ctrl+C still copies, Ctrl+N still opens a window)', () => {
  for (const key of Object.keys(KEYS)) {
    for (const mod of ['ctrlKey', 'altKey', 'metaKey']) assert.equal(shortcutAction(press(key, { [mod]: true })), null, `${mod} + ${key}`);
  }
});

test('shortcuts: never while typing in a box, a list or anything contenteditable', () => {
  const typing = [
    { tagName: 'INPUT', type: 'text' }, { tagName: 'INPUT', type: 'search' }, { tagName: 'INPUT', type: 'number' },
    { tagName: 'INPUT' }, { tagName: 'input', type: 'TEXT' }, { tagName: 'TEXTAREA' }, { tagName: 'textarea' }, { tagName: 'SELECT' },
    { tagName: 'DIV', isContentEditable: true }, { tagName: 'P', isContentEditable: true },
  ];
  for (const target of typing) {
    assert.equal(isTyping(target), true, JSON.stringify(target));
    for (const key of Object.keys(KEYS)) assert.equal(shortcutAction(press(key, { target })), null, `${key} in ${JSON.stringify(target)}`);
  }
});

test('shortcuts: still work on buttons, links, the page itself, and radios or checkboxes (as in GARAGE)', () => {
  for (const target of [BODY, { tagName: 'BUTTON' }, { tagName: 'A' }, { tagName: 'MAIN' }, { tagName: 'INPUT', type: 'radio' }, { tagName: 'INPUT', type: 'checkbox' }, null, undefined]) {
    assert.equal(isTyping(target), false, JSON.stringify(target));
    assert.equal(shortcutAction(press('N', { target })), 'new', JSON.stringify(target));
  }
});

test('shortcuts: never while a dialog is open, or on a held-down repeat', () => {
  for (const key of Object.keys(KEYS)) {
    assert.equal(shortcutAction(press(key), { dialogOpen: true }), null, `${key} with a dialog open`);
    assert.equal(shortcutAction(press(key, { repeat: true })), null, `${key} held down`);
  }
  assert.equal(shortcutAction(press('C'), { dialogOpen: false }), 'copy');
  assert.equal(shortcutAction(null), null);
  assert.equal(shortcutAction(undefined), null);
});

test('shortcuts: the help list covers every key, once each', () => {
  const keys = SHORTCUTS.flatMap((s) => s.keys);
  assert.equal(new Set(keys).size, keys.length, 'no key does two things');
  assert.deepEqual(new Set(SHORTCUTS.map((s) => s.action)), new Set(Object.values(KEYS)));
  for (const s of SHORTCUTS) {
    assert.ok(s.keys.includes(s.show), `${s.action} shows one of its own keys`);
    assert.ok(s.label.length > 5, `${s.action} has a label`);
    for (const k of s.keys) assert.equal(shortcutAction(press(k)), s.action, k);
  }
});

test('shortcuts: the page wires them up safely', async () => {
  const app = await fs.readFile(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const html = await fs.readFile(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const fn = (name) => {
    const start = app.indexOf(`function ${name}(`);
    assert.ok(start >= 0, name);
    return app.slice(start, app.indexOf('\n}', start));
  };
  // One keydown listener, deciding through shortcutAction with the open-dialog check.
  assert.equal(app.match(/document\.addEventListener\('keydown'/g)?.length, 1);
  assert.match(app, /shortcutAction\(e, \{ dialogOpen: !!\$\('dialog\[open\]'\) \}\)/);
  // N goes through newTune(), which asks before throwing away unsaved changes.
  const run = fn('runShortcut');
  assert.match(run, /action === 'new'\) onView\('tune', newTune\)/);
  assert.doesNotMatch(run, /freshCar|markSaved|state\./, 'the shortcut never resets the tune itself');
  assert.match(fn('newTune'), /isDirty\(\) && !confirm\(/);
  // C copies the same text as Copy as text.
  assert.match(run, /action === 'copy'\) copyCurrentTune\(\)/);
  assert.match(fn('copyCurrentTune'), /exportText\(build, \{ timeLabel: edition\.text\.timeLabel \}\)/);
  assert.match(fn('copyCurrentTune'), /currentBuildForExport\(\)/);
  // / focuses the build search; ? opens the help list, which is built from SHORTCUTS.
  assert.match(run, /\$\('#build-search'\)\?\.focus\(\)/);
  assert.match(run, /\$\('#keys-dialog'\)\.showModal\(\)/);
  assert.match(app, /\$\('#keys-list'\)\.append\(\.\.\.SHORTCUTS\.map\(/);
  assert.match(html, /<dialog class="dialog" id="keys-dialog" aria-labelledby="keys-title">/);
  assert.match(html, /<ul class="rules keys-list" id="keys-list"><\/ul>/);
  assert.match(html, /id="build-search"/);
});
