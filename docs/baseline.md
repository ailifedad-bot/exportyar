# Exportyar baseline

## Baseline reference

- Repository: `ailifedad-bot/exportyar`
- Branch used for Phase 0: `phase-0/baseline-safe-testing`
- Original baseline commit (the `main` HEAD used to create the branch): `d5e63a731b8a21308333e34ee182a903ac9c1d45`
- Baseline scope: the repository tree at that commit, before Phase 0 documentation and tests.

This document records observed repository behavior. It is not a legal or operational certification of generated export documents. The browser application was inspected from source; the added tests are static source checks and do not simulate browser behavior.

## Existing repository and features

At the baseline commit, the project is a small static, Persian-language web application. Its core application, embedded CSS, JavaScript, form generation, calculations, and document rendering are in `index.html`. The repository also contains `manifest.json`, `sw.js`, two PNG icons, `README.md`, and `.github/workflows/deploy.yml`. There is no backend, database, build tool, package manifest, or existing automated test suite in the baseline tree.

Observed UI capabilities include a Persian RTL form, shipment and party fields, product/packing/weight/price fields, a calculation summary, tabs for documents, print current/print all actions, and a clear-form action. The layout includes responsive grid rules and print styles. These are source-level observations, not cross-browser UI test results.

## Current document templates

`index.html` defines six document renderers:

1. Proforma Invoice
2. Commercial Invoice
3. Packing List
4. Bill of Lading (Sea)
5. Certificate of Origin
6. Cargo Insurance Certificate

The user can display a document and print the current document or all documents. Templates are generated from the same form state. This baseline does not verify that any template meets the requirements of a customs authority, carrier, insurer, bank, or other issuing body. In particular, B/L, origin, and insurance outputs should be treated as drafts/informational templates unless issuing authority and supporting data are independently verified.

## Existing calculations

The calculation function in `index.html` derives:

- `units` as `total / price` when price is positive; otherwise zero.
- `ct` (cartons) as the ceiling of `units / perCarton` when `perCarton` is positive; otherwise zero.
- `pl` (pallets) as the ceiling of `ct / perPallet` when `perPallet` is positive; otherwise zero.
- The displayed insurance amount from invoice total and the entered insurance percentage (the calculation is shown in the application source).

The invoice template displays the entered total and price. The calculation implementation does not establish a canonical unit quantity from a dedicated quantity field. The source also exposes unit, net, and gross weight inputs, but does not calculate a weight reconciliation from those fields. The calculation rules are therefore a record of current behavior, not a statement that the resulting values are appropriate for a shipment.

### Business decisions required before changing calculation behavior

- **Fractional or integer quantity:** Are products countable only as whole units, or can a shipment contain fractional quantities?
- **Unit of measurement:** Which unit is used for quantity (piece, kg, litre, etc.)? Can a shipment contain different units across items?
- **Carton capacity / partial carton:** Is `perCarton` a maximum count of units per carton? How should the final partially filled carton be represented and displayed?
- **Pallet capacity / mixed packages:** Is `perPallet` a count limit, a weight/volume limit, or both? Can cartons or package types be mixed on a pallet? How are partial pallets represented?
- **Net and gross weight:** Is unit weight per product or package? Which packaging tare contributes to gross weight? Are pallet tare and other packing materials included? What units and precision are allowed?
- **Currency precision and rounding:** Which currencies are supported, what minor-unit precision applies, and how should line totals and invoice totals be rounded? The current document labels monetary values USD and formats amounts to two decimal places; it does not define a currency policy or decimal-safe accounting rules.

These decisions should be agreed and documented before any production calculation logic is altered.

## LocalStorage behavior

The application reads and writes a single browser `localStorage` key named `tdocs`. Form values are saved on input and restored when the page loads. The clear-form button attempts to remove that key and reloads the page. Writes and removal are guarded against storage errors, but the initial `JSON.parse` is not protected against malformed stored JSON. Data is local to the browser profile/device; the baseline has no account, remote synchronization, organization separation, or explicit expiration. Anyone with access to the same browser profile may be able to access the stored data.

## PWA and offline behavior

`manifest.json` identifies the application as Persian (`fa`) and RTL, uses standalone display, points to `./index.html`, and references the 192 px and 512 px icons. `index.html` registers `sw.js` on page load when the browser supports service workers.

`sw.js` precaches `./`, `./index.html`, `./manifest.json`, and both icons under cache `exportyar-v1`. It calls `skipWaiting()` during installation and claims clients during activation. For GET requests, it first searches caches, otherwise fetches and attempts to cache the response; on network failure it falls back to the cached `./index.html`. This describes source behavior only; it is not an offline-browser test. The worker does not define a documented synchronization mechanism for locally stored form data.

## GitHub Pages deployment

At the baseline, `.github/workflows/deploy.yml` runs for pushes to `main` and on `workflow_dispatch`. It grants `contents: read`, `pages: write`, and `id-token: write`; checks out the repository with `actions/checkout@v4`; configures Pages with `actions/configure-pages@v5`; uploads `.` using `actions/upload-pages-artifact@v3`; and deploys with `actions/deploy-pages@v4` to the `github-pages` environment. The workflow file is unchanged by Phase 0. No deployment was run as part of this phase.

## Minimal testing proposal

Use the Node.js built-in test runner (`node:test`) and assertions (`node:assert/strict`), with no dependencies, build system, or changes to production code. From the repository root, run:

```sh
node --test tests/*.test.mjs
```

The initial tests in `tests/baseline.test.mjs` are deliberately limited to static source assertions: the presence of the RTL/PWA setup, current document template names, current calculation expressions, LocalStorage key usage, and service-worker precache/fallback patterns. These checks can detect accidental changes to the recorded baseline assumptions. They do **not** execute the application, validate the correctness of business rules, test rendered output, prove offline operation, or replace browser-based and unit tests that should be added in later approved phases.

## Restore or inspect the original baseline

The original baseline commit is `d5e63a731b8a21308333e34ee182a903ac9c1d45`. To inspect it without moving or modifying a shared branch:

```sh
git fetch origin
git switch --detach d5e63a731b8a21308333e34ee182a903ac9c1d45
```

To start a separate working branch from that exact baseline:

```sh
git switch -c recovery/exportyar-baseline d5e63a731b8a21308333e34ee182a903ac9c1d45
```

Returning the Phase 0 branch itself to that commit with `git reset --hard` discards its later commits and uncommitted changes. Back up any work first, and do not force-push a shared branch without explicit approval. For a shared branch, prefer a reviewed revert of the Phase 0 commit instead of rewriting history.
