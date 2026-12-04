import { getCurrencyMetadata } from './currency-metadata.mjs';

const MAX_INTEGER_DIGITS = 18;
const MAX_INPUT_LENGTH = 32;
const MAX_QUANTITY_SCALE = 3;
const MAX_MEASUREMENT_SCALE = 6;
const OUTPUT_WEIGHT_SCALE = 3;
const WEIGHT_UNITS = new Set(['kg', 'g', 'lb']);
const DECIMAL_PATTERN = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;

function addError(errors, field, code, message) {
  errors.push({ field, code, message });
}

function readDecimal(value, field, maxScale, errors, { positive = false } = {}) {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_INPUT_LENGTH || !DECIMAL_PATTERN.test(value)) {
    addError(errors, field, 'invalid_decimal', 'Enter a non-negative decimal using digits and an optional decimal point.');
    return null;
  }

  const [whole, fraction = ''] = value.split('.');
  if (whole.length > MAX_INTEGER_DIGITS) {
    addError(errors, field, 'value_too_large', `Integer part must not exceed ${MAX_INTEGER_DIGITS} digits.`);
    return null;
  }
  if (fraction.length > maxScale) {
    addError(errors, field, 'precision_exceeded', `At most ${maxScale} fractional digits are supported.`);
    return null;
  }

  const scale = fraction.length;
  const units = BigInt(`${whole}${fraction}`);
  if (positive && units === 0n) {
    addError(errors, field, 'must_be_positive', 'Value must be greater than zero.');
    return null;
  }
  return { units, scale };
}

function readPositiveInteger(value, field, errors) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    addError(errors, field, 'must_be_positive_integer', 'Value must be a positive safe integer.');
    return null;
  }
  return BigInt(value);
}

function pow10(scale) {
  return 10n ** BigInt(scale);
}

function align(decimal, scale) {
  return decimal.units * pow10(scale - decimal.scale);
}

function divideToScale(numerator, denominator, scale) {
  const numeratorScaled = numerator.units * pow10(scale);
  const denominatorScaled = denominator.units * pow10(denominator.scale);
  const numeratorAtDenominatorScale = numeratorScaled * pow10(denominator.scale);
  const quotient = numeratorAtDenominatorScale / (denominatorScaled * pow10(scale));
  const remainder = numeratorAtDenominatorScale % (denominatorScaled * pow10(scale));
  return { quotient, remainder, scale };
}

function roundHalfUp(numerator, denominator) {
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  return quotient + (remainder * 2n >= denominator ? 1n : 0n);
}

function formatFixed(units, scale) {
  const negative = units < 0n;
  const absolute = negative ? -units : units;
  const factor = pow10(scale);
  const whole = absolute / factor;
  if (scale === 0) return `${negative ? '-' : ''}${whole}`;
  const fraction = (absolute % factor).toString().padStart(scale, '0');
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

function formatTrimmed(units, scale) {
  let result = formatFixed(units, scale);
  if (result.includes('.')) result = result.replace(/0+$/, '').replace(/\.$/, '');
  return result;
}

function multiply(left, right) {
  return { units: left.units * right.units, scale: left.scale + right.scale };
}

function roundDecimalToScale(decimal, targetScale) {
  if (decimal.scale <= targetScale) {
    return decimal.units * pow10(targetScale - decimal.scale);
  }
  return roundHalfUp(decimal.units, pow10(decimal.scale - targetScale));
}

function validateInput(input) {
  const errors = [];
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return { errors: [{ field: 'input', code: 'invalid_object', message: 'Input must be an object.' }] };
  }

  const quantityScale = input.quantityScale === undefined ? MAX_QUANTITY_SCALE : input.quantityScale;
  if (!Number.isInteger(quantityScale) || quantityScale < 0 || quantityScale > MAX_QUANTITY_SCALE) {
    addError(errors, 'quantityScale', 'invalid_scale', `Quantity scale must be an integer from 0 to ${MAX_QUANTITY_SCALE}.`);
  }

  const quantity = readDecimal(input.quantity, 'quantity', Number.isInteger(quantityScale) ? quantityScale : MAX_QUANTITY_SCALE, errors, { positive: true });
  const unitPrice = readDecimal(input.unitPrice, 'unitPrice', MAX_MEASUREMENT_SCALE, errors);

  if (typeof input.quantityUnit !== 'string' || input.quantityUnit.trim() === '' || input.quantityUnit.length > 32) {
    addError(errors, 'quantityUnit', 'invalid_unit', 'Quantity unit must be a non-empty label of at most 32 characters.');
  }

  const currency = getCurrencyMetadata(input.currency);
  if (!currency) {
    addError(errors, 'currency', 'unsupported_currency', 'Currency must be one of USD, EUR, KZT, IRR, AED, or CNY.');
  }

  const unitsPerCarton = readDecimal(input.unitsPerCarton, 'unitsPerCarton', MAX_QUANTITY_SCALE, errors, { positive: true });
  const cartonsPerPallet = readPositiveInteger(input.cartonsPerPallet, 'cartonsPerPallet', errors);
  const unitNetWeight = readDecimal(input.unitNetWeight, 'unitNetWeight', MAX_MEASUREMENT_SCALE, errors);
  const packagingWeight = readDecimal(input.packagingWeight, 'packagingWeight', MAX_MEASUREMENT_SCALE, errors);

  if (typeof input.weightUnit !== 'string' || !WEIGHT_UNITS.has(input.weightUnit)) {
    addError(errors, 'weightUnit', 'unsupported_weight_unit', 'Weight unit must be kg, g, or lb.');
  }

  return {
    errors,
    values: { quantity, unitPrice, quantityScale, currency, unitsPerCarton, cartonsPerPallet, unitNetWeight, packagingWeight },
  };
}

/**
 * Validate one shipment line. All numeric input values are canonical decimal
 * strings (no signs, commas, whitespace, or exponent notation), except the
 * integer fields quantityScale and cartonsPerPallet.
 */
export function validateShipmentLine(input) {
  const { errors } = validateInput(input);
  return errors.length === 0 ? { ok: true, errors: [] } : { ok: false, errors };
}

/**
 * Calculate a single shipment line using fixed-point BigInt arithmetic.
 * Quantity and price are explicit; quantity is never inferred from a total.
 */
export function calculateShipmentLine(input) {
  const validated = validateInput(input);
  if (validated.errors.length > 0) return { ok: false, errors: validated.errors };

  const {
    quantity,
    unitPrice,
    quantityScale,
    currency,
    unitsPerCarton,
    cartonsPerPallet,
    unitNetWeight,
    packagingWeight,
  } = validated.values;

  // Currency is applied once to the exact product, using round-half-up.
  const exactLineTotal = multiply(quantity, unitPrice);
  const lineTotalMinorUnits = roundDecimalToScale(exactLineTotal, currency.minorDigits);

  const cartonScale = Math.max(quantity.scale, unitsPerCarton.scale);
  const quantityAtCartonScale = align(quantity, cartonScale);
  const capacityAtCartonScale = align(unitsPerCarton, cartonScale);
  const fullCartonCount = quantityAtCartonScale / capacityAtCartonScale;
  const partialUnits = quantityAtCartonScale % capacityAtCartonScale;
  const totalCartonCount = fullCartonCount + (partialUnits > 0n ? 1n : 0n);

  const fullPalletCount = totalCartonCount / cartonsPerPallet;
  const remainingCartons = totalCartonCount % cartonsPerPallet;
  const totalPalletCount = fullPalletCount + (remainingCartons > 0n ? 1n : 0n);

  const netWeightExact = multiply(quantity, unitNetWeight);
  const netWeightScale = netWeightExact.scale;
  const packagingTotalExact = {
    units: packagingWeight.units * totalCartonCount,
    scale: packagingWeight.scale,
  };
  const grossScale = Math.max(netWeightExact.scale, packagingTotalExact.scale);
  const grossWeightUnits = align(netWeightExact, grossScale) + align(packagingTotalExact, grossScale);

  const partialOutputScale = Math.max(quantityScale, cartonScale);
  const partialQuantityAtOutputScale = partialUnits * pow10(partialOutputScale - cartonScale);
  const netWeightAtOutputScale = roundDecimalToScale(netWeightExact, OUTPUT_WEIGHT_SCALE);
  const grossWeightAtOutputScale = roundDecimalToScale({ units: grossWeightUnits, scale: grossScale }, OUTPUT_WEIGHT_SCALE);

  return {
    ok: true,
    value: {
      quantity: formatFixed(quantity.units, quantity.scale),
      quantityUnit: input.quantityUnit.trim(),
      currency: currency.code,
      currencyMinorDigits: currency.minorDigits,
      lineTotal: formatFixed(lineTotalMinorUnits, currency.minorDigits),
      totalNetWeight: formatFixed(netWeightAtOutputScale, OUTPUT_WEIGHT_SCALE),
      totalGrossWeight: formatFixed(grossWeightAtOutputScale, OUTPUT_WEIGHT_SCALE),
      weightUnit: input.weightUnit,
      fullCartonCount: fullCartonCount.toString(),
      finalPartialCartonQuantity: formatTrimmed(partialQuantityAtOutputScale, partialOutputScale),
      totalCartonCount: totalCartonCount.toString(),
      fullPalletCount: fullPalletCount.toString(),
      remainingCartons: remainingCartons.toString(),
      totalPalletCount: totalPalletCount.toString(),
    },
  };
}
