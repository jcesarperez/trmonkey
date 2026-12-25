# AGENTS.md

## Project conventions

- TRMonkey is a free, minimalist trend-tracking PWA. Prioritize a simple, easily iterable prototype.
- Stack: React, TypeScript, Vite, Tailwind CSS, vite-plugin-pwa, Lightweight Charts, Dexie and Vitest.
- Write source code, comments, commit messages and documentation in English. Localize UI strings in English and Spanish.
- Keep market data access and trend/strategy calculations independent of React. The initial strategy uses SMA 10/50/200 and five trend levels; buy/hold/sell signals are defined separately.
- Read `README.md` for the product scope and the relevant [GitHub issue](https://github.com/jcesarperez/trmonkey/issues) for feature requirements and acceptance criteria.
- Do not commit credentials or personal data. Keep dependencies, infrastructure and changes small.

## Repository structure

```text
.
├── .github/workflows/
│   ├── ci.yml          # Test and build develop and pull requests
│   └── pages.yml       # Build and deploy main to GitHub Pages
├── public/             # Static assets, including PWA icons
├── src/
│   ├── main.tsx        # React entry point and initial settings
│   ├── App.tsx         # Application shell and localized UI
│   ├── App.test.tsx    # Vitest smoke tests
│   ├── styles.css      # Tailwind import and theme styles
│   ├── theme.ts        # Theme selection, persistence and document metadata
│   └── vite-env.d.ts   # Vite type declarations
├── index.html          # Vite HTML entry point
├── package.json        # Dependencies, version and npm scripts
├── package-lock.json   # Locked dependencies
├── tsconfig.json       # TypeScript configuration
├── vite.config.ts      # Vite, Tailwind and PWA configuration
├── README.md           # User guide and development overview
├── CHANGELOG.md        # User-facing changes by release
└── AGENTS.md           # Repository conventions and workflows
```

Add feature modules under `src/` as they are needed. Separate the UI, instrument data/persistence, and analytical logic by responsibility. Existing tests are colocated with the code they cover. `node_modules/`, `dist/` and `coverage/` are generated or local directories excluded from Git.

## Development and verification

Use Node.js 22, matching the CI environment, and npm. Run commands from the repository root.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install the exact dependencies from `package-lock.json`. |
| `npm run dev` | Start the Vite development server. |
| `npm test` | Run the Vitest suite once. |
| `npm run build` | Type-check and create the production PWA in `dist/`. |
| `npm run preview` | Serve the generated build locally after building. |

Before integrating a change, run `npm test` and `npm run build`, and resolve failures caused by that change. Keep analytical tests deterministic by using representative price-history fixtures.

For every UI change, start the app locally with `npm run dev` and use the integrated browser to exercise the affected flow from its normal entry point. Check desktop and mobile layouts, both themes and applicable translations. Use `?demo` for simulated data where appropriate. Report what you verified and any checks you could not complete.

Before pushing an implementation change to `develop` (directly or through a pull request), start the local development server, verify that it responds, and provide the user with a working local URL (for example, `http://localhost:5173/`) and the test and build results. Leave the server running for the user's review. Wait for the user's explicit approval before pushing or integrating the change into `develop`.

### Eulerpool quota and test data

- Eulerpool is the active provider. Its personal free plan allows 100 API requests per UTC day and 1,000 per month. TRMonkey conservatively reserves one credit per attempted HTTP request, including searches, metadata, history and split lookups. A connected app reload validates the key and loads the saved list, so repeated reloads consume credits.
- Prefer deterministic Vitest fixtures, mocked HTTP responses and the local `?demo` entry point for UI, formatting, contracts, regressions and responsive checks. Do not query Eulerpool merely to rediscover an already documented response or revalidate an unrelated interface change.
- Use [Eulerpool API examples](docs/eulerpool-api-examples.md) and existing provider fixtures before making live requests. When a live check reveals a new schema or edge case, record a minimal anonymized response shape and add a synthetic regression fixture. Never include API keys, authorization headers containing secrets, portfolio details or full historical market datasets in committed examples or logs.
- Reserve live verification for new endpoints, authentication/CORS, freshness, actual coverage and other behavior that cannot be established locally. Test a small representative set, reuse available results, avoid repeated connected-page reloads and stop live probes when the provider rate limits the account. Respect its daily and monthly resets; continue independent work with fixtures.

The production PWA uses a relative base path (`./`) for GitHub Pages. Keep asset paths, manifest scope and service-worker behavior compatible with that deployment.

## Trunk-based development

- `develop` is the integration trunk. Integrate small, tested increments frequently.
- Use short-lived branches when a change needs isolation. Open pull requests against `develop` and integrate them promptly after validation.
- `main` is the release branch. Promote stable, tested versions from `develop` only when releasing.
- CI runs `npm ci`, `npm test` and `npm run build` on pushes to `develop` and pull requests targeting `develop` or `main`.
- Check the working tree before committing, include only task-related changes and use descriptive commit messages.

## Releases

When releasing a new version:

1. Update `develop` and choose the next semantic version (`X.Y.Z`; patch, minor or major according to the changes). Use `npm version <patch|minor|major> --no-git-tag-version` to update `package.json` and `package-lock.json` together.
2. Add a dated entry at the top of `CHANGELOG.md` with the user-facing changes since the previous tag. Check that the README matches the release. Run `npm test` and `npm run build`, share the local review URL and results, and obtain explicit approval before pushing the release commit to `develop`. Verify that CI passes for that exact commit.
3. Promote the tested `develop` commit to `main`. With both branches synchronized locally, use `git switch main`, `git pull --ff-only origin main` and `git merge --ff-only develop`. If the branches have diverged, resolve the discrepancy before promotion.
4. Tag the release commit on `main` as `vX.Y.Z` using the version in `package.json`. Push `main` and the specific tag to `origin`.
5. Verify the GitHub Pages workflow succeeds for the tagged commit. Open [TRMonkey](https://jcesarperez.github.io/trmonkey/) in a fresh browser profile and check the welcome screen and demo without consuming provider credits.
6. Copy the matching changelog entry into a temporary notes file. Publish the GitHub release with `gh release create vX.Y.Z --verify-tag --title "TRMonkey vX.Y.Z" --notes-file <path>`. Share the app and release links and return to `develop`.
