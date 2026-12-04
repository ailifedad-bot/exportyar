# Shipment calculation rules

This document defines the first independent shipment-line calculation contract. It does not change or describe the legacy UI's behavior. The engine is pure JavaScript: it does not use DOM APIs, HTML, LocalStorage, Supabase, network calls, or locale-dependent parsing.

## Inputs

`calculateShipmentLine(input)` accepts an object with:

| Field | Type and rule |
|---|---|
| `quantity` | Canonical non-negative decimal string; must be greater than zero; at most 3 fractional digits by default. |
| `quantityScale` | Optional integer from 0 through 3. Defaults to 3 and sets the allowed fractional quantity precision for this product. |
| `quantityUnit` | Non-empty label up to 32 characters, such as `piece`, `kg`, or `litre`. The engine treats it as a label and does not convert it. |
| `unitPrice` | Canonical non-negative decimal string; zero is allowed for free samples; maximum 6 fractional digits. |
| `currency` | One of USD, EUR, KZT, IRR, AED, CNY. No conversion is performed. |
| `unitsPerCarton` | Positive decimal string with at most 3 fractional digits, expressed in the same quantity unit as `quantity`. |
| `cartonsPerPallet` | Positive safe integer. Pallet capacity is carton count only; no weight/volume limit is calculated. |
| `unitNetWeight` | Non-negative decimal string with at most 6 fractional digits, per quantity unit. |
| `packagingWeight` | Non-negative decimal string with at most 6 fractional digits, tare per carton. Applied once to every carton, including a partial final carton. |
| `weightUnit` | One of `kg`, `g`, `lb`. Unit net and packaging weights must use the same selected unit; conversion is not performed. |

Decimal strings must use canonical notation: digits with an optional `.` and fractional digits, e.g. `1250`, `0.75`, `12.345`. Signs, commas, spaces, and exponent notation are rejected. Zero is written `0`, not an empty string. Numeric values are not accepted for decimal fields, to avoid ambiguous floating-point input.

Input integer parts are limited to 18 digits and decimal strings to 32 characters. Calculated counts are returned as decimal strings so large exact counts do not lose precision when converted to JavaScript `Number`.

## Currency metadata

Currency precision is explicit in `src/calculations/currency-metadata.mjs`:

| Code | Minor digits |
|---|---:|
| USD | 2 |
| EUR | 2 |
| KZT | 2 |
| IRR | 0 |
| AED | 2 |
| CNY | 2 |

No exchange rate or currency conversion is included. Updating this table requires review and corresponding tests.

## Rules and output

The result has `{ ok: true, value }` or `{ ok: false, errors }`. Each error contains `field`, stable `code`, and human-readable `message`. Invalid input produces no partial calculated value.

- **Line total:** explicit quantity × unit price. Uses BigInt fixed-point arithmetic and rounds the exact product once to the currency's minor digits using round half up. Zero-price lines return zero.
- **Total net weight:** quantity × unit net weight. No intermediate rounding; output is rounded half up to 3 decimal places in the selected weight unit.
- **Full cartons:** integer quotient of quantity divided by `unitsPerCarton`.
- **Final partial carton quantity:** exact remainder after full cartons, represented in the quantity unit. It is `0` when the quantity divides evenly.
- **Total cartons:** full cartons plus one if the remainder is non-zero.
- **Full pallets:** integer quotient of total cartons divided by `cartonsPerPallet`.
- **Remaining cartons:** exact remainder after full pallets; zero when cartons divide evenly.
- **Total pallets:** full pallets plus one if any cartons remain.
- **Total gross weight:** total net weight plus `totalCartonCount × packagingWeight`. A partial carton incurs full per-carton packaging tare. Pallet tare, dunnage, securing materials, and weight/volume pallet limits are not included.
- **Count outputs:** full/total carton and pallet counts and remaining cartons are base-10 strings, preserving exact integers beyond JavaScript's safe integer range.

All decimal calculations use fixed-point BigInt values. There is no implicit unit conversion or locale parsing. Values are rounded only at the documented output boundary.

## Validation and edge cases

The engine rejects malformed/empty values, negative values, zero quantity, zero carton capacity, zero cartons-per-pallet, unsupported currency or weight unit, excessive decimal precision, invalid quantity scale, and excessive integer input length. Zero unit price, zero unit net weight, and zero packaging tare are allowed. Quantity units are labels only: callers must ensure capacity and weight semantics are consistent.

Supported quantity precision is configurable from 0 to 3 fractional digits. Carton capacity has at most 3 fractional digits; monetary input has at most 6; weight inputs have at most 6. Weight outputs are fixed to 3 fractional digits. Currency output precision follows the currency metadata.

## Example

Input:

```js
{
  quantity: '25',
  quantityUnit: 'piece',
  quantityScale: 0,
  unitPrice: '12.345',
  currency: 'USD',
  unitsPerCarton: '10',
  cartonsPerPallet: 2,
  unitNetWeight: '1.2',
  packagingWeight: '0.3',
  weightUnit: 'kg'
}
```

Expected value:

```js
{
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
  totalPalletCount: '2'
}
```

The exact product is 308.625; half-up rounding produces USD 308.63. Carton capacity is 10, yielding two full cartons and five units in a final partial carton. Gross weight includes tare for all three cartons.

## Deferred business rules

- Whether particular product categories permit fractional quantities.
- Whether packaging tare should be proportional for a partial carton rather than full per-carton tare (current approved rule applies full tare).
- Pallet tare, volume, maximum gross weight, mixed package types, and palletization constraints.
- Cross-unit conversions or mixed weight units (not supported).
- Product-specific quantity unit validation and conversion tables.
- Tax, freight, insurance premium, and multi-line invoice total behavior.
- Currency conversion and exchange-rate source (not supported).

These rules require explicit business approval before broadening the engine contract.
