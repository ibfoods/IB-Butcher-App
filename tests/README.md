# Tests (not part of the build)

Regression tests for the item picker, labels and the department (Butcher / Seafood) logic.
They are not run by `npm run build` and add nothing to the deployed app.

Run from the repo root:

    npm install --no-save vitest@2 jsdom @testing-library/react@14
    npx vitest run tests

- `seafood.test.jsx` — picker, labels and helpers. Includes a check that the butcher-only
  flow renders the same HTML as `ItemPickerBeforeDepartments.jsx` (the picker as it was on
  `main` at `7e8e104`, before departments).
- `app.test.jsx` — renders the whole app against a fake database: Orders, New order, Reports,
  Admin with Seafood on at one store, off at another, and with a database that has no
  department columns at all.
- `seafood.json` — the seafood menu as loaded by `sql/2026-12-01_seafood_menu.sql`.
- `fetchAll.test.js` — reading every row past the API's 1,000-row cap, including rows added or
  removed mid-read.
- `customerLink.test.js` — linking a new order to its customer when another counter just created them.
- `labelTrack.test.js` — label print tracking rules: add-ons, quantity / note / pickup changes,
  removed items, cancelled and deleted orders, reprints, per-counter tracking.
  `app.test.jsx` also runs the Orders screen with the `label_prints` table present and absent.
