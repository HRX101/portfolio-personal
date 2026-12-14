# Coding Overview

A deep, HLD-to-LLD walkthrough of this portfolio: what it is, how it is wired,
why the pieces are shaped the way they are, and what each module does. It is
meant to be read top-down (architecture first) and then used as a lookup table
(file-by-file) when changing code.

---

## 1. What This Is

A single-page personal portfolio for Hrithik Paul (software engineer, AI/LLM
engineer). The core experience is a **scroll-driven 3D ride** on a stylized
motorcycle ("Speed T4") down a neon night road, passing seven landmarks that map
one-to-one to the résumé sections. Every station's content is also available as
a **complete, semantic 2D site** that shares the same data and owns the
document scroll.

Design goals:

- **Content-complete.** The 2D fallback is not a stub — it carries every station,
  every project, every publication, all socials, and a working résumé download.
- **Never blank.** No WebGL, reduced motion, low-end device, or a 3D crash all
  resolve to something usable.
- **Cheap where it can be.** The 2D path must not download a byte of three.js.
- **Smooth under load.** Continuous values (scroll, ride position, station
  fade) live outside React; React only sees low-frequency snapshots.
- **Accessible.** Landmarks, a single `h1`, keyboard navigation, visible focus,
  live regions for async feedback, 44px touch targets, AA contrast.

Stack: Vite 8 (Rolldown), React 19, TypeScript (strict, `verbatimModuleSyntax`),
Three.js `0.186`, React Three Fiber `9.8`, drei `10.7`, postprocessing `6.39`,
Lenis `1.3`, Tailwind CSS 4 (via `@tailwindcss/vite`), lucide-react icons.
No backend, no SSR, no database. Static hosting only.

---

## 2. High-Level Architecture

```
                       index.html  (#seo-boot static HTML)
                            │
                       src/main.tsx  (createRoot + StrictMode)
                            │
                     components/App.tsx  ── owns mode ──┐
                       │                 │              │
        lazy(── Experience3D)     lazy(── Site2D)   ErrorBoundary
        (three / R3F / drei)      (no three at all)
                       │
        Canvas + Scene (R3F) + UI shell (Nav, Overlay,
        MiniMap, ProgressBar, Loader, PerfPrompt…)
```

Key architectural decisions:

1. **App owns the mode.** `App.tsx` decides `'3d' | '2d'` once via
   `useCapabilities` (with `?mode=` and `?quality=` overrides) and hands
   `mode` + `setMode` down as props. There is exactly one capabilities instance.
2. **The renderer is lazy.** `App` never imports three; it imports
   `Experience3D` through `React.lazy`. The 2D module and everything reachable
   from it stay free of `three`, `@react-three/*`, and `src/lib/track`.
3. **Two scroll owners, never both at once.** 3D mode runs Lenis and a long
   DOM "runway" of station cards; 2D mode is a normal document with native
   scroll. `App` locks scroll while a loader is up.
4. **Data is the spine.** `src/data/content.ts` is the single source of copy and
   the `STATIONS` array is canonical for nav, minimap, overlay, 2D, and tests.
5. **Quality is one table.** `src/config/quality.ts` decides what renders at
   `LOW | MEDIUM | HIGH`; disabled effects *return `null`* rather than rendering
   hidden-but-running.

### Module boundary (the rule that silently breaks the bundle)

Anything reachable from `App` or `Site2D` must be three-free. That means:

- `hooks/*` are entry-reachable, so they may not import three. Scroll/ride math
  that both modes need lives in `lib/rideMath.ts` (pure math, no three).
- The 3D ride driver (`components/canvas/useRideDriver.ts`) is *inside* the lazy
  canvas chunk, which is why it can touch `lib/track.ts`.
- `lib/track.ts` may import three (it builds a Catmull-Rom spline) and
  re-exports the pure ride math for canvas consumers.
- `scripts/bundle-guard.mjs` proves the boundary from `dist/.vite/manifest.json`
  after a build.

---

## 3. Runtime Flow

### Boot

1. `index.html` ships static SEO content in `#seo-boot` (title, meta, `og:*`,
   a `<noscript>` summary). It is real HTML, so crawlers and
   `?mode=2d` (no JS) both work.
2. `scripts/seo.mjs` regenerates `public/` SEO files and (via `--inject dist`)
   patches the built `index.html` from `src/config/site.ts` + content.
3. `src/main.tsx` throws a clear error if `#root` is missing, then mounts
   `<App />` in `StrictMode`.

### Mode selection (in `App`)

```
useCapabilities()  ─┬─ no WebGL            → 2d
                    ├─ prefers-reduced-motion → 2d
                    ├─ low-end + save-data  → 2d
                    ├─ stored 2D preference → 2d
                    ├─ ?mode=2d|3d           → force
                    └─ otherwise             → 3d
```

`?mode=2d` is CSS/HTML-safe even with JS off because `#seo-boot` renders the
summary. `?quality=low|medium|high` overrides the resolved quality table.

### 3D path

```
App → lazy(Experience3D)
        └─ <Canvas frameloop="demand" dpr=…>
             └─ <Scene quality>
                  useRideDriver()          ← the only frame pump for the ride
                  RideInvalidator          ← pumps invalidate() from scroll
                  Atmosphere / Terrain / Environment / Props / Track / Landmarks
                  Bike + BikeWorldEffects
                  CameraRig                (only writer of the camera)
                  Effects (bloom/CA/vignette)
                  RenderStatsProbe (DEV)
             PerfGovernor                  ← FPS-driven quality step-down
             Loader / Nav / Overlay / MiniMap / ProgressBar / PerfPrompt
```

- **`frameloop="demand"`**: frames render only when something calls
  `invalidate()`. `RideInvalidator` subscribes to scroll; the ride driver pumps
  while the damped position is still settling.
- **Continuous state** (scroll progress, damped track `t`, speed, station fade)
  lives in module stores/refs read inside `useFrame`. React receives only a
  ~20 fps snapshot of the active station.
- **`Loader`** gates the ride: `loading → leaving → intro → done`, honors
  `INTRO.minLoaderMs`, fades over 520ms, and is skippable. The intro plays once
  per session (`sessionStorage`, wrapped in try/catch).

### 2D path

```
App → lazy(Site2D)
        └─ <ScrollProgress/> (shared aria bar)
           <Nav2D/> + <main> seven sections + <Footer2D/>
```

`Site2D` switches on `STATIONS[i].id` and renders the matching
`renderStationBody` branch using the UI section components. It imports no
three; it reuses the same UI pieces as the 3D overlay (Hero, About, …).

---

## 4. Data Layer (`src/data/content.ts`)

Everything user-facing is here. Components never hard-code copy.

- **Discriminated station types**: `StationId` = `hero | about | experience |
  freelance | research | achievements | contact`; each station has a distinct
  TypeScript interface (`HeroStation`, `AboutStation`, `ExperienceStation`,
  `FreelanceStation`, `ResearchStation`, `AchievementsStation`,
  `ContactStation`). `getStationContent(id)` narrows safely.
- **Canonical order**: `STATIONS` and `STATION_IDS`. Nav, minimap markers,
  overlay sections, the 2D page, and the ride math all derive station order from
  this array. Adding a station means: add data, add a dock in
  `src/config/scene.ts`, add an Overlay section, and add a `renderStationBody`
  branch in `Site2D`.
- **Shared bits**: `IDENTITY` (name, title, location, …), `SITE_CHROME` (UI
  labels/actions/badges, résumé href), `SocialLink` with
  `icon: 'linkedin' | 'github' | 'scholar' | 'mail'`.
- **Honesty rule**: unconfirmed values are literal `TODO(owner):` strings, not
  invented claims. The freelance card shows a dev-only badge for placeholders.

Ride/dock geometry is derived, not duplicated: `STATIONS.length` drives
`SEGMENT_COUNT` and `STATION_SCROLL` in `lib/rideMath.ts`.

---

## 5. Scroll & Ride Model

### `hooks/useScrollProgress.ts` (entry-reachable, three-free)

The single scroll bus for both modes.

- Owns the Lenis instance in 3D mode (native scroll otherwise), coalesces updates
  in `requestAnimationFrame`, and publishes a `RideState`:
  `{ progress, t, speed, speedFactor, station }`.
- `subscribeScroll(fn)`, `getRide()`, `scrollToStation(id)`,
  `scrollToTop()`, `setScrollLocked(bool)`, `useAnchorScroll`,
  `useKeyDrive`.
- `STATION_SCROLL = STATIONS.map((_, i) => i / (STATIONS.length - 1))` — the
  page fraction where each station lives.
- `nearestStation(progress)` + `STATION_MAGNET` snap the idle stop to a station.
- Exports `RIDE_LAMBDA` (used by the canvas driver) so the smoothing constant
  lives with the bus.
- **Never imports three.** This is what lets `App` import it unconditionally.

### `lib/rideMath.ts` (pure math, no three)

- `SEGMENT_COUNT = STATIONS.length - 1`, `STATION_SCROLL`, `STATION_TRACK_T`.
- `trackTAtProgress(progress)` / `progressAtTrackT(t)` — the monotonic map
  between page fraction and spline parameter.
- `applyStationMagnet` — small dwell window so a stop "sticks" at a station.
- Pure, exhaustive, and unit-testable in Vitest's `node` environment.

### `lib/track.ts` (imports three, re-exports ride math)

- Builds `curve = new THREE.CatmullRomCurve3(TRACK_POINTS, false, 'centripetal', 0.5)`
  from `config/scene.ts`; `TRACK_LENGTH = curve.getLength()`.
- `createTrackPose` / `sampleTrack` — position + look-along tangent for the bike
  and camera; `roadCenterZAtX`.
- Re-exports `rideMath` symbols so canvas code imports one module.

### `lib/easing.ts`

`clamp`, `lerp`, `invLerp`, `smoothstep`, `window`, and frame-rate-independent
`damp(current, target, lambda, dt)`. `DWELL = 0.16` and private `RAMP = 0.18`
define the station ease plateau.

### `components/canvas/useRideDriver.ts` (canvas-only)

The per-frame pump, called first in `Scene`:

```
targetT = trackTAtProgress(progress)
t       = damp(t, targetT, RIDE_LAMBDA=4, dt)
speed   = (t - prevT) / dt * TRACK_LENGTH
speedFactor = |speed| / MAX_SPEED
invalidate() while |t - targetT| > epsilon
```

It writes the shared ride refs (read by CameraRig, Bike, effects, UI) and keeps
frames coming only while settling — the heart of the demand loop.

---

## 6. Station Activity Model

Two stores split continuous (per-frame) from discrete (React) state.

- **`hooks/useActiveStationStore.ts`** (no React import): per-frame
  visibility/fade computed from `progress` with `VISIBLE_HALF_WIDTH = 0.03`,
  `FADE_WIDTH = 0.03`, and `ACTIVE_HYSTERESIS` to stop flicker at boundaries.
  API: `onStationFrame`, `readActiveStation`, `getStationSnapshot`,
  `subscribeActiveStation`, `startStationTicker`.
- **`hooks/useActiveStation.tsx`**: wraps the store in
  `useSyncExternalStore` (`ActiveStationProvider`, `useActiveStation` →
  `{ activeId, activeIndex }`), so React components (Nav, MiniMap, ProgressBar)
  re-render only when the discrete active station changes.

DOM-side consumers write directly, not via React state: `StationSection` writes
opacity/transform, `ProgressBar` writes CSS vars, `MiniMap` writes SVG
attributes and skips identical values.

---

## 7. Rendering Pipeline (3D)

### Scene graph (`components/canvas/Scene.tsx`)

Renders `Atmosphere`, `Terrain`, `Environment`, `Props`, `Track`, `Landmarks`,
`Bike`, `BikeWorldEffects`, `CameraRig`, `Effects`, `RenderStatsProbe`, with
quality flowing in as a prop. *(Note: an older comment says the Canvas lives in
`App.tsx`; it actually lives in `Experience3D.tsx`.)*

### Track & bike

- **`Track.tsx`**: road ribbon sampled from the spline (`TRACK_RIBBON_SAMPLES`),
  width `TRACK_WIDTH`, `side = tangent × UP`, `v` across width for the
  center stripe / edge glow. Geometry built once (module singleton).
- **`Bike.tsx`**: places the motorcycle on the spline; `MAX_LEAN = 20°`,
  `STEER_GAIN = 0.04`, `MAX_STEER = 17°`, plus a subtle bob. Pose lives in
  module scope; `createMotorcycle`/`updateMotorcycle`/`disposeMotorcycle` in
  `lib/motorcycle.ts` build and animate the procedural Speed T4.
- **`BikeEffects.tsx`**:
  - **Trail** — 48-point ring buffer ribbon (`TRAIL.width = 0.55`).
  - **Dust** — pooled `Points` (220) behind the rear wheel.
  - **Headlight** — additive cone + bulb + point light.
  - **Camera kick** — writes `lib/cameraKick.ts` (`shakeX/Y/roll`, `fovOffset`).
  Scaled by `speedFactor` and gated by quality.

### Camera (`components/canvas/CameraRig.tsx`)

The **only** module that writes the camera. Selects a rig by track `t`
(`CAMERA_RIGS`, blended over `CAMERA_BLEND`), or `FALLBACK_RIG` when
nameplate/quality demands it. Damped `lookTarget`, intro start glide, and camera
kick folded in. Uses zero-allocation scratch vectors so `useFrame` doesn't
allocate.

### World (`components/canvas/World/*` + `lib/*`)

- **`lib/noise.ts`**: deterministic `mulberry32` PRNG, `hash2`, `valueNoise2`,
  fBm (`fbm2`). Same seed → same world.
- **`lib/world.ts`**: corridor distance field baked from `CORRIDOR_SAMPLES` into
  a uniform `CELL = 20` grid (3×3 query), `terrainHeightAt`, prop placement
  generators, `LANDMARK_ANCHORS`.
- **`Terrain.tsx`**: a single displaced `PlaneGeometry` (sized from
  `TERRAIN`), colored by a low/mid/high vertex ramp, `flatShading`, one draw
  call. `segments`/`octaves` shrink with quality.
- **`Props.tsx`**: merged two-cone trees, merged lamp pole + head (so few draw
  calls), placed deterministically; `liveWorldTint` for time-of-day mood.
- **`Environment.tsx`**: three merged mountain rings
  (`radius 210/300/390`), star points driven by `liveStarOpacity`.
- **`Atmosphere.tsx`**: an inverted sky sphere with a custom shader
  (`SKY_VERTEX`/`SKY_FRAGMENT`) doing a zenith→mid→horizon gradient that blends
  into fog below the horizon; driven by `sampleAtmosphere`.

### Sky & lighting follow real Kolkata time

- **`lib/timeOfDay.ts`**: `KOLKATA_UTC_OFFSET_MINUTES = 5*60+30`, cached
  `getKolkataDayFraction()`.
- **`lib/atmosphere.ts`**: `ATMOSPHERE_KEYS` interpolated by `sampleAtmosphere`
  into a reused `atmosphereSample` singleton (sky colors, fog color/near/far,
  moon color/intensity, hemisphere, world tint, star opacity). `liveStarOpacity`
  / `liveWorldTint` read the current values.

### Post-processing (`components/canvas/Effects.tsx`)

`Bloom → ChromaticAberration → Vignette`. When bloom is disabled at a quality
tier the component **returns `null`** — no composer, no render target, no hidden
cost. Tuned from `config/effects.ts` (`EMISSIVE` and magnitudes).

### Landmarks (`components/canvas/Landmarks/*`)

One bespoke mesh per station (`HeroGate`, `StationSign`, `SkillConstellation`,
`TowerCluster`, `Workshop`, `ResearchDome`, `Podium`, `FinishGate`), each docked
at its `LANDMARK_ANCHORS` point and wired to its station's `t`/fade so animation
is gated to when the camera is near. `StationSign` uses a `CanvasTexture` for the
label.

---

## 8. Intro, Camera Kick & Audio

- **`lib/intro.ts`**: intro state machine `{ active, progress, remaining, done }`
  with `start`, `tickIntro`, `finishIntro`, `introEase`, `isIntroActive`.
  `CameraRig` consumes it for the opening glide.
- **`lib/cameraKick.ts`**: `{ fovOffset, shakeX, shakeY, shakeRoll }` +
  `resetCameraKick`. An effects channel so speed/landing feedback can nudge the
  camera without competing with the rig.
- **`lib/audio.ts`**: off by default; no `AudioContext` until a user gesture.
  Two detuned oscillators → drone gain/filter; filtered white noise → wind gain;
  into a master. API: `soundAvailable`, `soundPreference`, `setSoundEnabled`,
  `disposeSound`, `useSoundRide`. `SoundToggle` is the UI.

---

## 9. Quality, Performance & Resilience

### One quality table (`src/config/quality.ts`)

`QUALITY_LEVELS_TABLE` maps each tier to render/world/effect settings; aliases
`RENDER_PRESETS` and `WORLD_COMPLEXITY` keep older imports working.
`LOW` drops effects, reduces terrain segments/octaves, prop density, and star
count; `HIGH` adds bloom. `useQuality` resolves tier from capabilities +
`?quality=` + runtime overrides (`setQualityOverride`, `cycleQuality`,
`useQualityLevel`) and freezes to a reduced-motion-safe variant.

### `PerfGovernor` (`components/canvas/PerfGovernor.tsx`)

- Wraps drei `<PerformanceMonitor>` with a rolling average over
  `PERF_WINDOW_SECONDS`.
- **One-way step-down** per session when FPS stays under `PERF_STEP_FPS`;
  recovery only after a longer clean window (`PERF_RECOVERY_FPS`).
- Offers 2D via `PERF_OFFER_2D_FPS` → `getOffer2D()` (polled by `PerfPrompt`),
  and handles WebGL context loss. `App` decides whether to switch.
- Dev helpers: `devGetAvgFps`, `devGetPerfFactor`.

### `useCapabilities` / `useIsLowEnd` / `lib/capabilities.ts`

Detect GPU/cores/memory/mobile, WebGL support, and software renderers
(`/swiftshader|llvmpipe|…/`) to pick a tier and whether to force 2D.
Constants: `TIER_CORES_THRESHOLD = 4`, `TIER_MEMORY_THRESHOLD = 4`,
`MOBILE_WIDTH = 900`, `MOBILE_DPR_CAP = 1.25`,
`TOUCH_TARGET_MIN = 44`. `parseModeOverride` / `parseQualityOverride` read the
URL.

### Resilience

- **`components/ErrorBoundary.tsx`**: catches 3D crashes and renders a
  retry fallback (`fallback(retry)`, `label`), so a bad frame never blanks the
  page.
- **`RenderStatsProbe`** (DEV): overrides `renderer.info.reset()` to report
  *cumulative* draw calls; also exposes `LANDMARK_ANCHORS` projection helpers.
- **Loader** guarantees a visible minimum and is skippable; scroll is locked
  until the ride is ready.

---

## 10. UI Shell (3D) & 2D Site

### 3D UI shell (`components/ui/*`)

- **`Overlay.tsx`**: `fixed inset-0 pointer-events-none`, a tall "runway"
  (`(SEGMENT_COUNT + 1) * innerHeight`) of `StationSection`s; recomputed on
  resize/orientationchange.
- **`StationSection.tsx`**: always mounted; opacity/transform are written
  directly from ride frames; inactive cards keep text for screen readers but
  remove links/buttons from tab order.
- **`Nav.tsx`**: top nav with `href="#station-x"` + `useAnchorScroll`;
  toggles 3D↔2D (`Monitor`/`Smartphone`) and hosts `SoundToggle`.
- **`MiniMap.tsx`**: SVG road with station markers; writes attributes directly,
  skips identical writes while parked, `stroke-dasharray`+`pathLength=1` for the
  progress line; `scrollToStation` on click.
- **`ProgressBar.tsx`**: writes `--ride-progress` and `--hero-cue` CSS vars;
  `aria-valuenow` updates only on integer change.
- **`Loader.tsx`**, **`PerfPrompt.tsx`**, **`SoundToggle.tsx`**,
  **`DebugOverlay.tsx`** (DEV keys `1-7`, `L/M/H`, `0`, `C`, `D`),
  **`MicroInteractions.tsx`** (cursor glow, magnetic buttons, card tilt via
  `translate`/`rotate`), **`ScrollProgress.tsx`** (shared aria bar).
- **`vars.ts`** (`CssVars` typed CSS custom properties), **`icons.tsx`**
  (social registry; Scholar→`BookOpen` since lucide has no brand mark).

### Section components (`components/ui/sections/*`)

Rendered by both the 3D overlay and the 2D page, so copy/layout never diverges.

- **`HeroSection`**: the only `h1` (letter-split for reveal, `aria-hidden`
  duplicate + `sr-only` real name so AT doesn't spell it); résumé download and
  contact CTA; a scroll cue that jumps to the next station.
- **`AboutSection`**: full bio paragraphs + `SkillTiles`.
- **`ExperienceSection`**: timeline of roles; long roles collapse to
  `COLLAPSED_COUNT = 2` projects behind an `aria-expanded` toggle (avoids nested
  scroll that would fight the single scroll driver).
- **`FreelanceSection`**: client work grid of `ProjectCard`s (side projects
  intentionally excluded).
- **`ResearchSection`**: publications; venue/year only when present (no invented
  "—" or guessed year); optional DOI link; Scholar CTA.
- **`AchievementsSection`**: awards, community, plus compact education and
  languages blocks.
- **`ContactSection`**: email `mailto`, copy-to-clipboard with async API + honest
  failure state (live region toast via `TOAST_MS = 1800`), socials, and a
  "ride again" button (wrapped so the click event isn't mistaken for the
  `instant` arg).
- **`ProjectCard`**: title, optional lazy image, description, role, tags,
  optional link; dev-only placeholder badge when `import.meta.env.DEV`.
- **`SkillTiles`**: one flat chip cloud as a `toolbar` with **roving tabindex**
  (one tab stop, arrows/Home/End move focus), per-chip accessible name
  `"Name — Group: detail"`, live-region readout, `data-skill-row` for
  row-scoped ripple CSS.

### 2D site (`components/fallback/*`)

- **`Site2D.tsx`**: the semantic page — shared `ScrollProgress`, `Nav2D`,
  seven `<section>`s from `STATIONS`, `Footer2D`. `renderStationBody(id)` maps
  each station to its section component. No three, ever.
- **`Nav2D.tsx`**, **`Footer2D.tsx`**: standard in-page nav + footer.
- **`Site2D.css`**: 2D-only styling (scoped so it never leaks into 3D).

---

## 11. Analytics, SEO & Assets

- **`lib/analytics.ts`**: privacy-respecting; no cookies/fingerprinting, honors
  DNT, `sendBeacon`/`fetch keepalive`. `trackPageView`, `trackModeChoice`;
  endpoint `VITE_ANALYTICS_ENDPOINT`, site `VITE_ANALYTICS_SITE` (fallback
  hostname). Inert when unset.
- **`config/site.ts`**: `SITE_URL` from `VITE_SITE_URL` (fallback
  `https://hrithikpaul.dev`, normalized); `SITE` metadata (title, description,
  `locale: en_IN`, `themeColor`/`backgroundColor: #04050d`, OG image 1200×630,
  links).
- **`scripts/seo.mjs`** regenerates `public/` SEO files (robots, sitemap, OG) and
  injects into `dist/index.html` in `postbuild`. **`resume.mjs`** renders
  `public/resume.pdf` from content via Playwright Chromium.
  **`brand-assets.mjs`**, **`check-links.mjs`** round out assets/links.

---

## 12. Tooling & Verification

- **`npm run verify`** = `typecheck → lint → build` (the CI gate).
- **`npm run test`** = Vitest (`node` env, no jsdom; tests stub `window`/
  `localStorage` manually).
- **`npm run test:e2e`** = `smoke.mjs`, `fallback.mjs`, `phase4.mjs`,
  `phase6.mjs` — each spins its own Vite dev server on fixed ports `4188–4195`
  (stop any dev server first; they're not concurrent-safe). Scripts drive
  Playwright's Chromium directly (no `playwright.config.ts`).
  - `smoke.mjs` — boot + real wheel input (debug overlay is DEV-gated, so it's
    a dev server, not preview).
  - `fallback.mjs` — forced-2D acceptance.
  - `phase4.mjs` — content layer: one card at a time, no phone number, nav/
    minimap jumps.
  - `phase6.mjs` — 2D downloads **zero** three bytes, full content, landmarks,
    mode switching both ways, reduced-motion → 2D.
  - Plus `phase5.mjs`, `verify-world.mjs`, `leak-check.mjs`, `inspect.mjs`,
    `capture.mjs`.
- **`npm run build && npm run bundle:guard`** proves the 2D/3D import boundary
  and the 2D first-load budget (~150 KB gz) from the manifest. This is why
  `vite.config.ts` sets `modulePreload: false` and keeps the react/three/r3f
  manual chunks — don't "simplify" them.
- **`npm run resume`** regenerates the PDF after content edits.
- Pre-commit runs `lint-staged` (eslint `--fix` + prettier) only; full
  typecheck/build/tests are manual/CI.

---

## 13. File-by-File Reference

### Entry & routing
| File | Responsibility |
| --- | --- |
| `src/main.tsx` | `createRoot`, `StrictMode`, throws if `#root` missing. |
| `src/components/App.tsx` | Owns mode; lazy 3D/2D; capabilities/quality/analytics; `ErrorBoundary`; `disposeSound`. |
| `src/components/Experience3D.tsx` | Only three/R3F importer; `Canvas` (`frameloop="demand"`, `MOBILE_DPR_CAP`), composes Scene + UI + governor. |
| `src/components/ErrorBoundary.tsx` | Class boundary; `getDerivedStateFromError`/`componentDidCatch`; `retry`. |

### Config
| File | Responsibility |
| --- | --- |
| `src/config/quality.ts` | `QUALITY_LEVELS_TABLE`, tier → render/world/effect settings. |
| `src/config/scene.ts` | Colors, lighting, `TRACK_POINTS`, camera rigs, landmark/prop/bike settings. |
| `src/config/effects.ts` | Effect magnitudes (`EMISSIVE`, bloom/CA/vignette params). |
| `src/config/site.ts` | `SITE_URL` normalization + `SITE` metadata. |

### Data
| File | Responsibility |
| --- | --- |
| `src/data/content.ts` | All copy, station types & `STATIONS`, `IDENTITY`, `SITE_CHROME`, `getStationContent`, `STATION_IDS`. |

### Hooks (entry-reachable, three-free)
| File | Responsibility |
| --- | --- |
| `src/hooks/useScrollProgress.ts` | Lenis bus, `RideState`, anchors/keys, scroll lock, `RIDE_LAMBDA`. |
| `src/hooks/useActiveStationStore.ts` | Per-frame station visibility/hysteresis (no React). |
| `src/hooks/useActiveStation.tsx` | `useSyncExternalStore` context over the store. |
| `src/hooks/useCapabilities.ts` | `detectCapabilities`, overrides, `useCapabilities`. |
| `src/hooks/useQuality.ts` | Resolve tier, runtime overrides, reduced-motion variants. |
| `src/hooks/useIsLowEnd.ts` | Device tier + software-renderer detection (`useDeviceProfile`). |
| `src/hooks/useReducedMotion.ts` | `prefers-reduced-motion` subscription. |

### Lib (pure / three-free unless noted)
| File | Responsibility |
| --- | --- |
| `src/lib/rideMath.ts` | Scroll↔track mapping, magnet, `SEGMENT_COUNT`, `STATION_SCROLL`. |
| `src/lib/track.ts` | **Three**: spline, `TRACK_LENGTH`, pose sampling; re-exports ride math. |
| `src/lib/easing.ts` | `clamp/lerp/invLerp/smoothstep/window/damp`, `DWELL`/`RAMP`. |
| `src/lib/capabilities.ts` | Detection + thresholds (cores/memory/mobile/DPR). |
| `src/lib/noise.ts` | `mulberry32`, `hash2`, `valueNoise2`, `fbm2`. |
| `src/lib/world.ts` | Corridor field, `terrainHeightAt`, placements, `LANDMARK_ANCHORS`. |
| `src/lib/atmosphere.ts` | `ATMOSPHERE_KEYS`, `sampleAtmosphere`, `liveStarOpacity`, `liveWorldTint`. |
| `src/lib/timeOfDay.ts` | Kolkata IST day fraction (cached). |
| `src/lib/intro.ts` | Intro state machine + easing. |
| `src/lib/cameraKick.ts` | Camera effect channel (`shakeX/Y/roll`, `fovOffset`). |
| `src/lib/motorcycle.ts` | Procedural Speed T4 build/update/dispose/reskin. |
| `src/lib/audio.ts` | Gesture-gated drone + wind; preference + teardown. |
| `src/lib/analytics.ts` | DNT-aware `trackPageView`/`trackModeChoice`. |
| `src/lib/minimap.ts` | 160×100 projection, `minimapPointAtT`, `minimapStationPoint`. |
| `src/lib/renderStats.ts` | Shared render stats object for the probe/overlay. |

### Canvas (lazy chunk)
| File | Responsibility |
| --- | --- |
| `src/components/canvas/Scene.tsx` | Scene graph; `useRideDriver()` first; quality prop. |
| `src/components/canvas/useRideDriver.ts` | Damped `t`, `speed`, `speedFactor`, demand-loop pump. |
| `src/components/canvas/RideInvalidator.tsx` | Pumps `invalidate()` from scroll (native backstop). |
| `src/components/canvas/CameraRig.tsx` | Sole camera writer; rigs/blend/fallback; intro; kick; zero-alloc. |
| `src/components/canvas/Bike.tsx` | Bike placement/lean/steer/bob; mounts effects. |
| `src/components/canvas/BikeEffects.tsx` | Trail, dust, headlight, camera kick. |
| `src/components/canvas/Effects.tsx` | Bloom→CA→Vignette; `null` when off. |
| `src/components/canvas/Track.tsx` | Road ribbon geometry/UVs (singleton). |
| `src/components/canvas/PerfGovernor.tsx` | FPS step-down/recovery, 2D offer, context loss. |
| `src/components/canvas/RenderStatsProbe.tsx` | DEV cumulative draw-call probe + anchor helpers. |
| `src/components/canvas/World/Atmosphere.tsx` | Sky-dome shader gradient + fog blend. |
| `src/components/canvas/World/Environment.tsx` | Merged mountain rings + stars. |
| `src/components/canvas/World/Terrain.tsx` | Single displaced plane, vertex ramp, flat shading. |
| `src/components/canvas/World/Props.tsx` | Merged trees/lamps, deterministic placement. |
| `src/components/canvas/Landmarks/*` | One landmark per station (`index.tsx`, `Landmark.tsx`, gate/sign/constellation/tower/workshop/dome/podium/finish). |

### UI shell & sections
| File | Responsibility |
| --- | --- |
| `src/components/ui/Overlay.tsx` | Runway of `StationSection`s sized to viewport. |
| `src/components/ui/StationSection.tsx` | Direct opacity/transform writes; focus management. |
| `src/components/ui/Nav.tsx` | Anchor nav, 3D↔2D toggle, `SoundToggle`. |
| `src/components/ui/MiniMap.tsx` | SVG minimap; direct attribute writes; click-to-jump. |
| `src/components/ui/ProgressBar.tsx` | CSS-var progress + `aria-valuenow`. |
| `src/components/ui/Loader.tsx` | Load/intro/done phases; min duration; skip. |
| `src/components/ui/PerfPrompt.tsx` | Polls `getOffer2D`; reports to `App`. |
| `src/components/ui/SoundToggle.tsx` | Lazy sound preference toggle. |
| `src/components/ui/DebugOverlay.tsx` | DEV keys `1-7`, `L/M/H`, `0`, `C`, `D`. |
| `src/components/ui/MicroInteractions.tsx` | Cursor glow, magnetic buttons, card tilt. |
| `src/components/ui/ScrollProgress.tsx` | Shared aria progressbar. |
| `src/components/ui/vars.ts` | `CssVars` typed CSS custom props. |
| `src/components/ui/icons.tsx` | Social icon registry (`iconFor`). |
| `src/components/ui/sections/*` | Hero/About/Experience/Freelance/Research/Achievements/Contact + `ProjectCard`/`SkillTiles` (shared by 3D & 2D). |

### 2D fallback
| File | Responsibility |
| --- | --- |
| `src/components/fallback/Site2D.tsx` | Semantic page; `renderStationBody` per station. |
| `src/components/fallback/Site2D.css` | 2D-only styles. |
| `src/components/fallback/Nav2D.tsx` | In-page nav. |
| `src/components/fallback/Footer2D.tsx` | Footer. |

### Root / scripts
| File | Responsibility |
| --- | --- |
| `index.html` | Static `#seo-boot`, meta, favicons, `<noscript>`. |
| `vite.config.ts` | `modulePreload: false`, manual chunks (react/three/r3f). |
| `scripts/bundle-guard.mjs` | Enforces 2D/3D boundary + first-load budget. |
| `scripts/smoke|fallback|phase4|phase5|phase6|verify-world|leak-check|inspect|capture.mjs` | Acceptance harnesses (fixed 4188–4195 ports). |
| `scripts/seo.mjs` | Regenerate/inject SEO. |
| `scripts/resume.mjs` | Render `public/resume.pdf`. |
| `scripts/brand-assets.mjs`, `scripts/check-links.mjs` | Assets + link checks. |

---

## 14. Invariants to Preserve When Editing

- Keep `App`/`Site2D` three-free; put shared math in `lib/rideMath.ts`, canvas-
  only code in `components/canvas/`.
- Only `App` owns mode; no second `useCapabilities`/`setMode`.
- Continuous values stay in refs/stores/CSS vars/SVG attrs, not React state.
- `STATIONS` order is canonical; adding a station requires data + dock + Overlay
  section + `renderStationBody` branch.
- All copy in `content.ts`; SEO from `config/site.ts`; rebuild so `public/`
  regenerates and keep `#seo-boot` in sync.
- Quality decisions come from `config/quality.ts`; disabled effects return
  `null`, never render hidden.
- Use `import type` / inline type imports (`consistent-type-imports`).
- Run `npm run verify` before finishing; run acceptance scripts one at a time.
