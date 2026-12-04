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
  if (typeof code !== 'string') return null;
  if (!Object.prototype.hasOwnProperty.call(CURRENCY_METADATA, code)) return null;
  return CURRENCY_METADATA[code];
}
