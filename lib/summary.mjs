// A few counts about your saved builds, for JS SPEC // HUB's live widget (GET /api/summary).
// Read-only, and only ever counts and the latest build's name: never notes, linked times or
// tune values. Local edition only: the website has no server, so nothing there asks for it.

const MAX_LABEL = 24;
const MAX_VALUE = 16;
const MAX_HEADLINE = 80;

const clip = (s, max) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

function shortDate(iso, now) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const opts = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString('en-GB', opts);
}

/** The hub's summary for a list of saved builds. `now` is only there for tests. */
export function summarise(builds, { now = new Date() } = {}) {
  const list = (Array.isArray(builds) ? builds : []).filter((b) => b && typeof b === 'object');
  const n = list.length;
  const cars = new Set(list.map((b) => String(b.car?.name ?? '').trim().toLowerCase()).filter(Boolean));
  const timed = list.filter((b) => String(b.linkedTime ?? '').trim()).length;
  const latest = list.reduce((best, b) => (String(b.updatedAt ?? '') > String(best?.updatedAt ?? '') ? b : best), null);

  let headline = 'No saved builds yet';
  if (latest) {
    const count = `${n} build${n === 1 ? '' : 's'}`;
    const spec = [latest.car?.piClass, latest.car?.drivetrain].filter((x) => typeof x === 'string' && x).join(' ');
    const tail = spec ? ` (${spec})` : '';
    const lead = `${count} · latest: `;
    headline = `${lead}${clip(latest.name || latest.car?.name || 'Untitled build', MAX_HEADLINE - lead.length - tail.length)}${tail}`;
  }

  const items = [
    ['Builds', n],
    ['Cars', cars.size],
    ['With a time', timed],
    ['Latest', latest ? shortDate(latest.updatedAt, now) || '—' : '—'],
  ].map(([label, value]) => ({ label: clip(label, MAX_LABEL), value: clip(value, MAX_VALUE) }));

  return { app: 'js-spec-tune', builds: n, headline: clip(headline, MAX_HEADLINE), items };
}
