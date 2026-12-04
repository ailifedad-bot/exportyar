/**
 * Supported ISO 4217 currencies for shipment line calculations.
 * Minor digits are explicit; do not infer them from locale/runtime defaults.
 */
export const CURRENCY_METADATA = Object.freeze({
  USD: Object.freeze({ code: 'USD', minorDigits: 2 }),
  EUR: Object.freeze({ code: 'EUR', minorDigits: 2 }),
  KZT: Object.freeze({ code: 'KZT', minorDigits: 2 }),
  IRR: Object.freeze({ code: 'IRR', minorDigits: 0 }),
  AED: Object.freeze({ code: 'AED', minorDigits: 2 }),
  CNY: Object.freeze({ code: 'CNY', minorDigits: 2 }),
});

export const SUPPORTED_CURRENCIES = Object.freeze(Object.keys(CURRENCY_METADATA));

export function getCurrencyMetadata(code) {
  return typeof code === 'string' ? CURRENCY_METADATA[code] ?? null : null;
}
