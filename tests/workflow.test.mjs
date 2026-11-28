// The GitHub Pages workflow. YAML is checked as text (no dependencies), so these are guard rails
// against accidental edits, not a full parse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the Pages workflow: tests then build on Node 22, official actions, least privilege', async () => {
  const yml = (await fs.readFile(path.join(ROOT, '.github', 'workflows', 'pages.yml'), 'utf8')).replace(/\r\n/g, '\n');
  assert.match(yml, /\npermissions:\n {2}contents: read\n/, 'the default token only reads');
  assert.match(yml, /\n {4}permissions:\n {6}pages: write\n {6}id-token: write\n/, 'only the deploy job can publish');
  assert.equal(yml.match(/pages: write/g).length, 1);
  assert.match(yml, /concurrency:\n {2}group: pages\n/);
  assert.match(yml, /push:\n {4}branches: \[main\]\n {2}workflow_dispatch:/);
  assert.match(yml, /node-version: 22\n/);
  const uses = [...yml.matchAll(/uses: ([\w/-]+)@(\S+)/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(uses.map(([name]) => name), ['actions/checkout', 'actions/setup-node', 'actions/upload-pages-artifact', 'actions/deploy-pages']);
  for (const [name, version] of uses) assert.match(version, /^v\d+$/, `${name} is pinned to a major version`);
  assert.ok(yml.indexOf('npm test') < yml.indexOf('npm run build:web'), 'a failing test stops the deploy');
  assert.match(yml, /path: site\n/);
});
