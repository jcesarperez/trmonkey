# TRMonkey

Free trend-tracking PWA (Hello World prototype).

## Quick start

- `npm ci`
- `npm run dev`
- `npm run build`
- `npm test`

## Stack

React · TypeScript · Vite · Tailwind CSS · vite-plugin-pwa · Lightweight Charts · IndexedDB (Dexie) · Vitest.

## Planned strategy

10-, 50- and 200-session simple moving averages. Five trend levels: strongly bullish, bullish, neutral, bearish and strongly bearish. Pending implementation.

## Languages

English and Spanish. The initial language follows the browser and can be changed in the app.

## Git

- `develop`: trunk, frequent integration and short-lived branches.
- `main`: stable releases promoted from `develop` and published to GitHub Pages.

## CI/CD

- CI on pushes to `develop` and PRs targeting `develop` or `main`.
- CD from `main`: tests, build and deployment to GitHub Pages.
- Releases tagged `vX.Y.Z` on `main`.
