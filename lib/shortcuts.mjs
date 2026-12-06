// Keyboard shortcuts (browser). Pure: it only decides which action a key press asks for, so it
// can be tested without a page. public/app.js does the action, and builds the ? help list from
// SHORTCUTS, so the list can't drift from what the keys really do.

/** Every shortcut, in the order the help list shows them. `keys` are KeyboardEvent.key values. */
export const SHORTCUTS = [
  { keys: ['/'], show: '/', action: 'search', label: 'Search your saved builds' },
  { keys: ['n', 'N'], show: 'N', action: 'new', label: 'Start a new tune (asks first if this one has unsaved changes)' },
  { keys: ['c', 'C'], show: 'C', action: 'copy', label: 'Copy the tune on screen as text' },
  { keys: ['?'], show: '?', action: 'help', label: 'Show these shortcuts' },
];

const BY_KEY = new Map(SHORTCUTS.flatMap((s) => s.keys.map((k) => [k, s.action])));

// Inputs you don't type text into, so a shortcut still works while one has focus (as in GARAGE).
const NOT_TEXT = new Set(['radio', 'checkbox']);

/** True when key presses on this element are typing: a text box, a list or anything contenteditable. */
export function isTyping(target) {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = String(target.tagName ?? '').toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return !NOT_TEXT.has(String(target.type ?? 'text').toLowerCase());
  return false;
}

/**
 * The action a key press asks for ('search', 'new', 'copy' or 'help'), or null for none.
 * Nothing fires while you type, with Ctrl, Alt or Meta held, on a held-down repeat, or while a
 * dialog (save, export, help) is open.
 */
export function shortcutAction(e, { dialogOpen = false } = {}) {
  if (!e || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return null;
  if (dialogOpen || isTyping(e.target)) return null;
  return BY_KEY.get(e.key) ?? null;
}
