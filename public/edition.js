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
//   text               the few sentences that differ. timeField and timeLabel name the
//                      optional linked lap time a build can carry (save box, garage card and
//                      text export).

import { createApiStorage, apiRequest } from './lib/storage-api.mjs';

export const edition = {
  id: 'local',
  storage: createApiStorage(),
  loadMatsumiCars: () => apiRequest('/api/matsumi/cars'),
  text: {
    noMatsumi: 'Type any name. (No Matsumi board found to pick from.)',
    timeField: 'LINKED MATSUMI TIME',
    timeLabel: 'Matsumi',
    savedTo: 'Saved to',
    deleteWarning: "This can't be undone (a daily backup is kept in data/backups).",
    unreachable: (message) => `Couldn't reach the Tune server: ${message}. Is START-TUNE.bat still running?`,
  },
};
