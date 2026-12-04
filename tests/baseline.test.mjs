import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [html, worker, manifestText] = await Promise.all([
  read('index.html'),
  read('sw.js'),
  read('manifest.json'),
]);
const manifest = JSON.parse(manifestText);

test('baseline page declares Persian RTL and links the PWA manifest', () => {
  assert.match(html, /<html\s+lang="fa"\s+dir="rtl">/);
  assert.match(html, /rel="manifest"\s+href="manifest\.json"/);
  assert.equal(manifest.lang, 'fa');
  assert.equal(manifest.dir, 'rtl');
  assert.equal(manifest.display, 'standalone');
});

test('all six document templates remain available', () => {
  for (const title of [
    'PROFORMA INVOICE',
    'COMMERCIAL INVOICE',
    'PACKING LIST',
    'BILL OF LADING (SEA)',
    'CERTIFICATE OF ORIGIN',
    'CARGO INSURANCE CERTIFICATE',
  ]) {
    assert.ok(html.includes(title), `expected existing template: ${title}`);
  }
});

test('unofficial transport, origin, and insurance documents prominently disclose draft status', () => {
  assert.ok(html.includes('DRAFT – SAMPLE – NOT AN OFFICIAL DOCUMENT'));
  for (const title of ['BILL OF LADING (SEA)', 'CERTIFICATE OF ORIGIN', 'CARGO INSURANCE CERTIFICATE']) {
    const titleAt = html.indexOf(title);
    assert.ok(titleAt > -1);
    assert.ok(html.lastIndexOf('WARN+', titleAt) > -1, `${title} must include the warning`);
  }
  assert.match(html, /No policy number or insurance coverage is generated/);
  assert.match(html, /No certification, chamber or authority review, or official approval/);
});

test('HTML escaping protects user values in display formatting', () => {
  assert.match(html, /const E=value=>String\(value\)\.replace\(\/[&<>"']/);
  assert.match(html, /function N\(value\)\{return E\(grouped\(value\)\)\}/);
  const escapeSource = html.match(/const E=value=>[^;]+;/)?.[0];
  assert.ok(escapeSource, 'HTML escaping function must be present');
  const escape = vm.runInNewContext(`(${escapeSource.slice('const E='.length, -1)})`);
  assert.equal(escape('<img src=x onerror="x"> & فارسی'), '&lt;img src=x onerror=&quot;x&quot;&gt; &amp; فارسی');
});

test('corrupt, inaccessible, and non-object LocalStorage data initializes an empty form state', () => {
  const functionSource = html.match(/function loadState\(\)\{[\s\S]*?\n\}/)?.[0];
  assert.ok(functionSource, 'LocalStorage loading must be isolated and guarded');
  const load = (getItem) => vm.runInNewContext(`(${functionSource})()`, { localStorage: { getItem } });
  assert.deepEqual({ ...load(() => '{broken') }, {});
  assert.deepEqual({ ...load(() => 'null') }, {});
  assert.deepEqual({ ...load(() => '[]') }, {});
  assert.deepEqual({ ...load(() => { throw new Error('storage blocked'); }) }, {});
  assert.deepEqual({ ...load(() => '{"exporter":"Saved name"}') }, { exporter: 'Saved name' });
});

test('form persistence continues using the tdocs LocalStorage key', () => {
  assert.match(html, /localStorage\.getItem\('tdocs'\)/);
  assert.match(html, /localStorage\.setItem\('tdocs'/);
  assert.match(html, /localStorage\.removeItem\('tdocs'\)/);
});

test('PWA worker uses v2 and precaches app assets and calculation modules', () => {
  assert.match(worker, /const C='exportyar-v2'/);
  assert.match(worker, /'\.\/index\.html'/);
  assert.match(worker, /caches\.match\('\.\/index\.html'\)/);
  assert.match(worker, /\.\/src\/calculations\/shipment-calculator\.mjs/);
  assert.match(worker, /\.\/src\/calculations\/currency-metadata\.mjs/);
  assert.match(html, /serviceWorker\.register\('sw\.js'\)/);
});

test('packing labels reflect the selected package type without changing calculation inputs', () => {
  for (const type of ['Carton', 'Bag', 'Drum', 'Pallet', 'Bundle', 'Box', 'Roll', 'Other']) {
    assert.ok(html.includes(`'${type}'`), `missing packaging type: ${type}`);
  }
  assert.match(html, /const pn=E\(pluralPack\(\)\)/);
  assert.match(html, /unitsPerCarton:v\('perCarton'\),cartonsPerPallet:Number\(v\('perPallet'\)\)/);
});
