import assert from 'node:assert/strict';
import test from 'node:test';
import { CURRENCY_METADATA, SUPPORTED_CURRENCIES } from '../../src/calculations/currency-metadata.mjs';
import { calculateShipmentLine, validateShipmentLine } from '../../src/calculations/shipment-calculator.mjs';

const validInput = (overrides = {}) => ({
  quantity: '25',
  quantityUnit: 'piece',
  quantityScale: 0,
  unitPrice: '12.345',
  currency: 'USD',
  unitsPerCarton: '10',
  cartonsPerPallet: 2,
  unitNetWeight: '1.2',
  packagingWeight: '0.3',
  weightUnit: 'kg',
  ...overrides,
});

function valueFor(overrides) {
  const result = calculateShipmentLine(validInput(overrides));
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  return result.value;
}

test('calculates exact line value, weights, partial carton, and partial pallet', () => {
  assert.deepEqual(valueFor({}), {
    quantity: '25',
    quantityUnit: 'piece',
    currency: 'USD',
    currencyMinorDigits: 2,
    lineTotal: '308.63',
    totalNetWeight: '30.000',
    totalGrossWeight: '30.900',
    weightUnit: 'kg',
    fullCartonCount: '2',
    finalPartialCartonQuantity: '5',
    totalCartonCount: '3',
    fullPalletCount: '1',
    remainingCartons: '1',
    totalPalletCount: '2',
  });
});

test('keeps exact carton and pallet boundaries without phantom remainders', () => {
  const result = valueFor({ quantity: '20', cartonsPerPallet: 2 });
  assert.equal(result.fullCartonCount, '2');
  assert.equal(result.finalPartialCartonQuantity, '0');
  assert.equal(result.totalCartonCount, '2');
  assert.equal(result.fullPalletCount, '1');
  assert.equal(result.remainingCartons, '0');
  assert.equal(result.totalPalletCount, '1');
});

test('supports fractional measured quantities and fractional carton capacity', () => {
  const result = valueFor({
    quantity: '0.75', quantityScale: 3, quantityUnit: 'kg', unitsPerCarton: '1',
    unitPrice: '2', unitNetWeight: '1', packagingWeight: '0.1',
  });
  assert.equal(result.fullCartonCount, '0');
  assert.equal(result.finalPartialCartonQuantity, '0.75');
  assert.equal(result.totalCartonCount, '1');
  assert.equal(result.totalNetWeight, '0.750');
  assert.equal(result.totalGrossWeight, '0.850');
});

test('allows free samples and zero tare/weight', () => {
  const result = valueFor({ quantity: '1', unitPrice: '0', unitNetWeight: '0', packagingWeight: '0' });
  assert.equal(result.lineTotal, '0.00');
  assert.equal(result.totalNetWeight, '0.000');
  assert.equal(result.totalGrossWeight, '0.000');
});

test('uses currency metadata and round-half-up at the minor-unit boundary', () => {
  assert.equal(valueFor({ quantity: '1', unitPrice: '1.005', currency: 'USD' }).lineTotal, '1.01');
  assert.equal(valueFor({ quantity: '1', unitPrice: '1.5', currency: 'IRR' }).lineTotal, '2');
  assert.equal(valueFor({ quantity: '1', unitPrice: '1.234', currency: 'KZT' }).lineTotal, '1.23');
  assert.deepEqual(SUPPORTED_CURRENCIES, ['USD', 'EUR', 'KZT', 'IRR', 'AED', 'CNY']);
  assert.deepEqual(Object.fromEntries(Object.entries(CURRENCY_METADATA).map(([code, item]) => [code, item.minorDigits])), {
    USD: 2, EUR: 2, KZT: 2, IRR: 0, AED: 2, CNY: 2,
  });
});

test('rejects inherited Object-property currency names with structured errors', () => {
  for (const currency of ['toString', 'constructor']) {
    let result;
    assert.doesNotThrow(() => {
      result = calculateShipmentLine(validInput({ currency }));
    });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((error) =>
      error.field === 'currency' && error.code === 'unsupported_currency'
    ));
  }
});

test('does not infer quantity from a total and requires explicit quantity', () => {
  const result = calculateShipmentLine({ ...validInput(), quantity: undefined, total: '308.63' });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.field === 'quantity' && error.code === 'invalid_decimal'));
});

test('returns structured errors for invalid values without partial output', () => {
  const result = calculateShipmentLine(validInput({
    quantity: '-1', unitPrice: '-2', currency: 'ABC', unitsPerCarton: '0',
    cartonsPerPallet: 0, weightUnit: 'stone',
  }));
  assert.equal(result.ok, false);
  assert.equal('value' in result, false);
  assert.deepEqual(result.errors.map(({ field }) => field), [
    'quantity', 'unitPrice', 'currency', 'unitsPerCarton', 'cartonsPerPallet', 'weightUnit',
  ]);
  assert.ok(result.errors.every(({ code, message }) => typeof code === 'string' && typeof message === 'string'));
});

test('validates precision, scale, canonical notation, and weight units', () => {
  assert.equal(validateShipmentLine(validInput({ quantity: '1.2345', quantityScale: 3 })).ok, false);
  assert.equal(validateShipmentLine(validInput({ quantity: '1e3' })).ok, false);
  assert.equal(validateShipmentLine(validInput({ quantity: '1,000' })).ok, false);
  assert.equal(validateShipmentLine(validInput({ quantityScale: 4 })).ok, false);
  assert.equal(validateShipmentLine(validInput({ weightUnit: 'tons' })).ok, false);
  assert.equal(validateShipmentLine(validInput({ unitPrice: '1.1234567' })).ok, false);
});

test('rejects zero/negative capacities and zero quantity but accepts zero price', () => {
  for (const overrides of [
    { quantity: '0' },
    { quantity: '-0.1' },
    { unitsPerCarton: '0' },
    { cartonsPerPallet: -1 },
    { unitPrice: '-0.01' },
  ]) {
    assert.equal(validateShipmentLine(validInput(overrides)).ok, false);
  }
  assert.equal(validateShipmentLine(validInput({ unitPrice: '0' })).ok, true);
});

test('preserves exact large values using BigInt and string package counts', () => {
  const result = valueFor({
    quantity: '999999999999999999', quantityScale: 0,
    unitsPerCarton: '1', cartonsPerPallet: 1,
    unitPrice: '999999999999999999.999999',
    unitNetWeight: '0', packagingWeight: '0',
  });
  assert.equal(result.fullCartonCount, '999999999999999999');
  assert.equal(result.totalPalletCount, '999999999999999999');
  assert.equal(result.lineTotal, '999999999999999998999999000000000000.00');
});

test('rejects malformed input object and excessively large input values', () => {
  assert.deepEqual(calculateShipmentLine(null), {
    ok: false,
    errors: [{ field: 'input', code: 'invalid_object', message: 'Input must be an object.' }],
  });
  assert.equal(validateShipmentLine(validInput({ quantity: '1'.repeat(19) })).ok, false);
});

test('handles a genuinely fractional carton capacity and exact remainder', () => {
  const result = valueFor({
    quantity: '2.5', quantityScale: 3, quantityUnit: 'kg',
    unitsPerCarton: '0.75', cartonsPerPallet: 3,
    unitPrice: '1', unitNetWeight: '1', packagingWeight: '0.1',
  });
  assert.equal(result.fullCartonCount, '3');
  assert.equal(result.finalPartialCartonQuantity, '0.25');
  assert.equal(result.totalCartonCount, '4');
  assert.equal(result.fullPalletCount, '1');
  assert.equal(result.remainingCartons, '1');
  assert.equal(result.totalPalletCount, '2');
  assert.equal(result.totalGrossWeight, '2.900');
});

test('rejects negative and malformed net-weight and packaging-weight inputs', () => {
  for (const field of ['unitNetWeight', 'packagingWeight']) {
    for (const invalid of ['-0.1', '1e2', '1,5', '']) {
      const result = validateShipmentLine(validInput({ [field]: invalid }));
      assert.equal(result.ok, false, field + ': ' + invalid);
      assert.ok(result.errors.some((error) =>
        error.field === field && error.code === 'invalid_decimal'
      ));
    }
  }
});

test('rounds net and gross weights half up only at the three-decimal output boundary', () => {
  const halfway = valueFor({
    quantity: '1', unitNetWeight: '1.2345', packagingWeight: '0',
  });
  assert.equal(halfway.totalNetWeight, '1.235');
  assert.equal(halfway.totalGrossWeight, '1.235');

  const belowHalfway = valueFor({
    quantity: '1', unitNetWeight: '1.2344', packagingWeight: '0',
  });
  assert.equal(belowHalfway.totalNetWeight, '1.234');
  assert.equal(belowHalfway.totalGrossWeight, '1.234');
});

test('formats every supported currency with its configured minor-unit precision', () => {
  const expected = {
    USD: { digits: 2, total: '1.01' },
    EUR: { digits: 2, total: '1.01' },
    KZT: { digits: 2, total: '1.01' },
    IRR: { digits: 0, total: '1' },
    AED: { digits: 2, total: '1.01' },
    CNY: { digits: 2, total: '1.01' },
  };
  for (const [currency, expectation] of Object.entries(expected)) {
    const result = valueFor({ quantity: '1', unitPrice: '1.005', currency });
    assert.equal(result.currencyMinorDigits, expectation.digits, currency);
    assert.equal(result.lineTotal, expectation.total, currency);
  }
});

test('accepts the documented 18-digit integer boundary and rejects overlong decimal input', () => {
  const atBoundary = validateShipmentLine(validInput({
    quantity: '999999999999999999', quantityScale: 0,
  }));
  assert.equal(atBoundary.ok, true, JSON.stringify(atBoundary.errors));

  const overlong = validateShipmentLine(validInput({
    unitPrice: '0.' + '1'.repeat(31),
  }));
  assert.equal(overlong.ok, false);
  assert.ok(overlong.errors.some((error) =>
    error.field === 'unitPrice' && error.code === 'invalid_decimal'
  ));
});

