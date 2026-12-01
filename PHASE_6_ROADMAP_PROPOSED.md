# Phase 6 — Proposed Release-Readiness Roadmap

**Status:** Proposed for review. Nothing implemented. Approve before work begins.

## Objective
Release-readiness: harden branding, PWA/service worker, test suite, build, deploy, and operations so MjengoSmart can ship.

## Workstreams

### 6.1 Brand assets (unblocks BrandLogo auto-activation)
- Add `frontend/public/logo.svg` and `frontend/public/logo-symbol.svg` (approved logo + symbol).
- BrandLogo (`useLogoExists`) will auto-activate them with the existing fallback; no component changes needed.
- Add `favicon.svg`/`favicon.ico` and update `index.html` icons if not present.

### 6.2 PWA / service worker (not started per instruction)
- Register service worker (`sw.ts`) for offline shell + asset caching.
- `manifest.json`: name/short_name MjengoSmart, start_url, theme-color, icons.
- Register in `index.html` / `main.tsx`; update `index.html` theme-color/meta as needed.
- Versioned cache invalidation strategy; offline fallback page.

### 6.3 Test suite stabilization (blocker: full suite times out >120s)
- Fix/trim `dashboard.test.tsx` (3 pre-existing failures: "Open Project" link from mock data).
- Investigate full `vitest run` timeout; split or speed up slow tests; add CI time budget.
- Add tests for `RouteTitle` (navigation + language switch) and `BrandLogo` logo/symbol activation.
- Backend test flakiness review (out of scope for this pass; assess separately).

### 6.4 Build & quality gates
- `tsc -b` and `vite build` currently pass; add them to CI with `--mode production`.
- ESLint clean; add pre-commit hook (lint + typecheck + targeted tests).
- Bundle-size budget (main chunk ~1.18MB; consider manualChunks code-splitting).

### 6.5 Release & operations
- Backend health endpoint (`service: "contractorproof-api"`) — keep as internal identifier unless ops requests a rename.
- Docker compose / `.env.example` defaults (`contractorproof` DB/user) — align with deployment naming or keep for local dev.
- Environment validation (required env vars at startup).
- Health/readiness probes; logging; error tracking.

### 6.6 Remaining branding long-tail
- Non-customer-facing identifiers (`contractorproof_token`, `contractorproof-language`, package names, contract name, README title) — leave as-is unless a formal rebrand migration is approved (internal/historical/compatible).

## Suggested sequence
1. Brand assets → verify BrandLogo activates.
2. Test suite stabilization (unblocks confident release).
3. PWA/service worker.
4. CI gates + bundle budget.
5. Release candidate + deploy smoke test.

## Decision requested
Approve Phase 6 scope and sequence before implementation begins.
