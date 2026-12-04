import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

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

test('baseline contains the six existing document templates', () => {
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

test('baseline calculation formulas are present in the application source', () => {
  assert.match(html, /n\('total'\)\s*\/\s*n\('price'\)/);
  assert.match(html, /Math\.ceil\(units\/n\('perCarton'\)\)/);
  assert.match(html, /Math\.ceil\(ct\/n\('perPallet'\)\)/);
});

test('baseline form persistence uses the tdocs LocalStorage key', () => {
  assert.match(html, /localStorage\.getItem\('tdocs'\)/);
  assert.match(html, /localStorage\.setItem\('tdocs'/);
  assert.match(html, /localStorage\.removeItem\('tdocs'\)/);
});

test('baseline PWA worker precaches app assets and has an offline document fallback', () => {
  assert.match(worker, /const C='exportyar-v1'/);
  assert.match(worker, /'\.\/index\.html'/);
  assert.match(worker, /caches\.match\('\.\/index\.html'\)/);
  assert.match(html, /serviceWorker\.register\('sw\.js'\)/);
});
