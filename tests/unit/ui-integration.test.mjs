import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = resolve(import.meta.dirname, '../..');
const html = await readFile(join(root, 'index.html'), 'utf8');
const sw = await readFile(join(root, 'sw.js'), 'utf8');

test('Exportyar UI loads the pure shipment calculation module as an ES module', async () => {
  const match = html.match(/<script type="module">([\\s\\S]*?)<\\/script>/);
  assert.ok(match, 'module script must exist');
  assert.match(match[1], /import \\{ calculateShipmentLine \\} from '\\.\\/src\\/calculations\\/shipment-calculator\\.mjs'/);

  const dir = await mkdtemp(join(tmpdir(), 'exportyar-ui-'));
  const scriptPath = join(dir, 'index-script.mjs');
  try {
    await writeFile(scriptPath, match[1]);
    const checked = spawnSync(process.execPath, ['--check', scriptPath], { encoding: 'utf8' });
    assert.equal(checked.status, 0, checked.stderr || checked.stdout);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('UI collects explicit quantity, currency, weight, carton and pallet inputs', () => {
  for (const id of ['quantity', 'quantityUnit', 'currency', 'unitW', 'weightUnit', 'perCarton', 'packagingWeight', 'perPallet']) {
    assert.match(html, new RegExp(\`\\\\['\${id}'\`), \`missing UI field: \${id}\`);
  }
  assert.match(html, /calculateShipmentLine\\(\\{/);
  assert.match(html, /lineTotal/);
  assert.match(html, /totalNetWeight/);
  assert.match(html, /totalGrossWeight/);
  assert.doesNotMatch(html, /parseFloat|n\\('total'\\)\\s*\\/\\s*n\\('price'\\)/);
});

test('service worker precaches calculation modules and uses a fresh cache version', () => {
  assert.match(sw, /exportyar-v2/);
  assert.match(sw, /src\\/calculations\\/shipment-calculator\\.mjs/);
  assert.match(sw, /src\\/calculations\\/currency-metadata\\.mjs/);
});
