import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const html = await readFile(join(root, 'index.html'), 'utf8');
const sw = await readFile(join(root, 'sw.js'), 'utf8');

test('Exportyar UI loads the pure shipment calculation module as an ES module', async () => {
  const openingTag = '<script type="module">';
  const start = html.indexOf(openingTag);
  const end = html.indexOf('</script>', start);
  assert.notEqual(start, -1, 'module script must exist');
  assert.notEqual(end, -1, 'module script must close');
  const script = html.slice(start + openingTag.length, end);
  assert.ok(script.includes("import { calculateShipmentLine } from './src/calculations/shipment-calculator.mjs';"));

  const dir = await mkdtemp(join(tmpdir(), 'exportyar-ui-'));
  const scriptPath = join(dir, 'index-script.mjs');
  try {
    await writeFile(scriptPath, script);
    const checked = spawnSync(process.execPath, ['--check', scriptPath], { encoding: 'utf8' });
    assert.equal(checked.status, 0, checked.stderr || checked.stdout);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('UI collects explicit quantity, currency, weight, carton and pallet inputs', () => {
  for (const id of ['quantity', 'quantityUnit', 'currency', 'unitW', 'weightUnit', 'perCarton', 'packagingWeight', 'perPallet']) {
    assert.ok(html.includes("['" + id + "'"), 'missing UI field: ' + id);
  }
  assert.ok(html.includes('calculateShipmentLine({'));
  assert.ok(html.includes('lineTotal'));
  assert.ok(html.includes('totalNetWeight'));
  assert.ok(html.includes('totalGrossWeight'));
  assert.ok(!html.includes('parseFloat'));
  assert.ok(!html.includes("n('total')/n('price')"));
});

test('service worker precaches calculation modules and uses a fresh cache version', () => {
  assert.ok(sw.includes('exportyar-v2'));
  assert.ok(sw.includes('./src/calculations/shipment-calculator.mjs'));
  assert.ok(sw.includes('./src/calculations/currency-metadata.mjs'));
});
