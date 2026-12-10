// Which edition of Tune this page is. This file is the WEB edition (https://tune.jsspec.uk).
//
// `npm run build:web` copies it to site/edition.js, in place of public/edition.js (the local
// edition). See public/edition.js for what each field means.
//
// Differences from the local edition:
//   - Saved builds live in this browser's localStorage, with Export/Import to move them.
//   - No Matsumi car suggestions: that reads a file on your PC, and a website can't (and
//     shouldn't) do that. So the linked time is just a "lap time" note here.

import { createBrowserStorage } from './lib/storage-browser.mjs';

export const edition = {
  id: 'web',
  storage: createBrowserStorage(),
  loadMatsumiCars: null,
  shareBase: null, // links open this site, wherever it's hosted
  text: {
    noMatsumi: 'Type any name.',
    timeField: 'LAP TIME',
    timeLabel: 'Lap time',
    savedTo: 'Saved in',
    shareWhere: 'It opens this site in their browser: nothing to install, no account.',
    deleteWarning: "This can't be undone. (Export your builds now and then to keep a backup.)",
    unreachable: (message) => `Tune couldn't start: ${message}`,
  },
};
