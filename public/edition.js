// Which edition of Tune this page is. This file is the LOCAL edition (node server.mjs).
//
// `npm run build:web` ships public/edition-web.js under this same name (site/edition.js), so
// app.js always imports './edition.js' and never asks "am I the web version?". Everything that
// differs between the editions is in one of these two files.
//
// An edition is:
//   storage            where saved builds live. Both kinds have the same async methods:
//                        list()             -> { builds, where, problem }
//                        add(input)         -> the saved build
//                        update(id, input)  -> the saved build
//                        duplicate(id)      -> the new copy
//                        remove(id)         -> the deleted build
//                      and canTransfer: true means it also has
//                        exportBuilds()     -> { filename, text }
//                        importBuilds(text) -> { added, duplicates, skipped }
//                      Errors are thrown as Error objects with a message fit to show you.
//   loadMatsumiCars    () -> { available, cars }, or null when the edition has no Matsumi.
//   shareBase          the page a Share link opens, or null for this page's own address.
//                      The local edition's address (127.0.0.1) only works on this PC, so its
//                      links open the public website instead, where a mate can use them.
//   text               the few sentences that differ. timeField and timeLabel name the
//                      optional linked lap time a build can carry (save box, garage card and
//                      text export).

import { createApiStorage, apiRequest } from './lib/storage-api.mjs';

export const edition = {
  id: 'local',
  storage: createApiStorage(),
  loadMatsumiCars: () => apiRequest('/api/matsumi/cars'),
  shareBase: 'https://tune.jsspec.uk/',
  text: {
    noMatsumi: 'Type any name. (No Matsumi board found to pick from.)',
    timeField: 'LINKED MATSUMI TIME',
    timeLabel: 'Matsumi',
    savedTo: 'Saved to',
    shareWhere: "It opens on tune.jsspec.uk, so they don't need to install anything.",
    deleteWarning: "This can't be undone (a daily backup is kept in data/backups).",
    unreachable: (message) => `Couldn't reach the Tune server: ${message}. Is START-TUNE.bat still running?`,
  },
};
