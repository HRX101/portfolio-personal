# AGENTS.md

Vite 8 + React 19 + TypeScript single-page portfolio: a Three.js scroll ride with a
content-complete 2D fallback. `README.md` has the full architecture/feature detail;
this file lists commands and invariants an agent can easily break.

## Commands

- Requires Node `^20.19.0 || >=22.12.0` (see `engines`); use `npm` (lockfile is npm).
- `npm run dev` — dev server.
- `npm run verify` — the CI gate: `typecheck -> lint -> build` (does not run tests). Run before finishing.
- `npm run test` — Vitest unit tests (`node` environment, not jsdom).
  - Single file: `npx vitest run tests/capabilities.test.ts`
  - Single test: `npx vitest run tests/capabilities.test.ts -t "name"`
- `npm run test:e2e` — runs `scripts/smoke.mjs`, `fallback.mjs`, `phase4.mjs`, `phase6.mjs`.
  It does **not** include `phase5.mjs`; run `node scripts/phase5.mjs` separately.
- Acceptance scripts (`smoke`, `fallback`, `phase*`, `capture`, `inspect`, `verify-world`, `leak-check`)
  start their own Vite dev server on fixed `strictPort` ports `4188–4195`. Stop any running dev
  server and do not run them concurrently, or they fail on port-in-use.
- `npm run build` runs `prebuild`/`postbuild` SEO scripts that write `public/` and patch `dist/`.
  Run a build **before** `npm run bundle:guard` / `npm run analyze` (they read `dist/`).
- `npm run resume` — regenerates `public/resume.pdf` from `src/data/content.ts` via Playwright Chromium.
- Pre-commit hook only runs `lint-staged` (eslint `--fix` + prettier on staged files); full
  typecheck/build/tests are manual or CI.
- Format: `npm run format` / `format:check` (Prettier: single quotes, 100 cols, trailing commas).

## Invariants that silently break the app

- **2D/3D import boundary.** Anything reachable from `App`/`Site2D` in 2D mode must not import
  `three`, `@react-three/*`, or `src/lib/track`; use `src/lib/rideMath` for three-free math.
  `npm run build && npm run bundle:guard` proves it from `dist/.vite/manifest.json`. This is why
  `vite.config.ts` sets `modulePreload: false` and the `react`/`three`/`r3f` manual chunks exist —
  don't "simplify" them.
- **`App.tsx` owns the mode.** Pass mode/`setMode` down as props; never create a second
  `useCapabilities`/`setMode` instance (a past bug: its override was invisible to the router).
- **Continuous values stay out of React state.** Scroll/ride values live in mutable refs read by
  R3F; React only receives a ~20 fps snapshot.
- **`STATIONS` order in `src/data/content.ts` is canonical** for nav, minimap, overlay, 2D, and
  tests. Adding a station also requires its dock in `src/config/scene.ts`, an Overlay section, and
  a `renderStationBody` branch in `components/fallback/Site2D.tsx` (2D is content-complete).
- **All copy lives in `src/data/content.ts`** — no user-facing strings in components. SEO comes from
  `src/config/site.ts`; after content edits rebuild so `public/` SEO files regenerate, and keep
  `index.html`'s `#seo-boot` summary block in sync.
- **Quality is one table** (`src/config/quality.ts`). Disabled effects must return `null`, not render
  hidden-but-running.
- `vitest` runs in `node` with no jsdom; tests stub `window`/`localStorage` manually
  (see `tests/capabilities.test.ts`). Don't assume a DOM is present.
- TypeScript is strict with `verbatimModuleSyntax`; use `import type` / inline type imports
  (eslint enforces `consistent-type-imports`).

## Environment / local gotchas

- Env vars are optional (`.env.example`): `VITE_SITE_URL` drives canonical/OG/sitemap URLs;
  `VITE_ANALYTICS_*` unset means analytics is fully inert. Never commit `.env.local`.
- Acceptance scripts need Playwright's Chromium (`npx playwright install chromium`) — there is no
  `playwright.config.ts`; the scripts drive Chromium directly.
- `public/resume.pdf` is a generated artifact; rerun `npm run resume` after editing `content.ts`.
- A phantom `bike.glb` 404 in dev is expected — the bike is procedural and a fallback covers it.
- Debug overlay is dev-only (`D` key; `?mode=2d|3d`, `?quality=low|medium|high`), which is why
  acceptance scripts target the dev server rather than `vite preview`.
