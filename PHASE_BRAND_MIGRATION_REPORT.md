# MjengoSmart Brand Migration — Final Report

Branch: `feat/brand-migration`
Last commit: `3ef2fb6` (not pushed; remote publishing left to you)

## 1. Summary of what changed, by commit

| Commit | Summary |
|---|---|
| `6a7ce9b` | feat(brand): add MjengoSmart logo and favicon assets from brand pack |
| `db37bca` | feat(brand): migrate design tokens to MjengoSmart palette |
| `426c2e6` | feat(brand): switch typography to Poppins headings and Source Sans 3 body |
| `dfb056a` | feat(brand): render approved logo assets in BrandLogo |
| `5c6ff36` | feat(brand): update English tagline to Build Smarter Together |
| `8c314fb` | feat(brand): optimise referenced images to WebP |
| `3ef2fb6` | feat(brand): rename user-facing ContractorProof text to MjengoSmart |

Scope: frontend application only. No backend, Prisma/migrations, Solidity contract, docker-compose service names, package.json `name` fields, DATABASE_URL defaults, or lockfiles were touched. No PWA/service-worker, dark mode, new routes, or new features were added.

## 2. Files changed, grouped by step

**Step 1 — Brand assets**
- `frontend/public/logo.svg`, `logo-symbol.svg`, `logo-stacked.svg` (full colour)
- `frontend/public/logo-horizontal-white.svg`, `logo-symbol-white.svg`, `logo-stacked-white.svg` (dark-background variants)
- `frontend/public/favicon.ico`, `favicon.svg`, `icon-16/32/48/192/512.png`, `apple-touch-icon.png`, `site.webmanifest` (`display: "browser"`)
- `branding/README.md` (merged pack notes in; existing `approved-logo-concept.pdf` kept)

**Step 2 — Design tokens**
- `frontend/src/styles/index.css` — `--ms-*` block repointed to brand pack values; aliases `--ms-navy: var(--ms-deep)`, `--ms-gold: var(--ms-accent)`; new tokens added (`--ms-deep`, `--ms-accent`, `--ms-primary-bright`, `--ms-primary-light`, `--ms-accent-ink`, `--ms-mint`, `--ms-muted`, font/radius/focus tokens); `--cp-*` legacy block left in place
- `frontend/tailwind.config.js` — added `ms` keys `deep`, `accent`, `accent-ink`, `primary-bright`, `primary-light`, `mint`, `muted` (existing keys kept)
- `frontend/src/pages/landing-page.css` — `--lp-accent`, `--lp-navy`, `--lp-gold` pointed at new tokens
- ~40 component files — hard-coded `#0f3d3a` (ContractorProof teal) replaced with `ms-primary` token classes

**Step 3 — Typography**
- `frontend/index.html` — Google Fonts link now loads Poppins 600/700 + Source Sans 3 400/600 (`display=swap`); Source Serif 4 removed; `theme-color` → `#0B3B2B`
- `frontend/src/styles/index.css` — `h1`-`h4`/`.font-serif` → `var(--ms-font-heading)`; `body` → `var(--ms-font-body)` (fallbacks kept)
- `frontend/tailwind.config.js` — added `heading`/`body` font families

**Step 4 — Logo in the UI**
- `frontend/src/components/brand/BrandLogo.tsx` — added `white` prop (white SVG on dark backgrounds); explicit `aspectRatio` on logo images (no layout shift); horizontal lockup falls back to the icon mark when it would render narrower than 120 px; `aria-label="MjengoSmart"` and decorative `alt=""` preserved

**Step 5 — Tagline**
- `frontend/index.html` — title/meta/og/twitter tagline → "Build Smarter Together"
- `frontend/src/i18n/locales/en/common.json` — `common.tagline` → "Build Smarter Together"
- `sw/common.json` — intentionally left unchanged (needs native Kiswahili review); key parity preserved

**Step 6 — Images**
- `frontend/src/pages/LandingPage.tsx`, `frontend/src/pages/landing-page.css` — references updated
- `frontend/public/images/` — `contractor-discovery.webp` (168 KB), `project-execution.webp` (120 KB), `site-evidence.webp` (67 KB), `hero-construction-site.webp` (208 KB, resized 2000→1600 px) replacing 4 originals (3 PNGs + 2000 W hero); unreferenced `Pasted image (2).png` (10.2 MB) left in place per rules

**Step 7 — User-facing naming**
- `README.md` — heading + description now MjengoSmart
- `frontend/src/features/contractors/api/contractorsApi.ts` — stale comment now "MjengoSmart fields"
- `docs/API.md`, `docs/PROJECT_STATUS.md`, `docs/FRONTEND_STATUS.md`, `docs/PROJECT_SPECIFICATION.md`, `docs/architecture/system-overview.md` — product name references updated; `ContractorProofRegistry` (Solidity contract) left intact

**Step 8 — Placeholder routes**
- No code change: `/variations`, `/audit`, `/settings` do not appear in `navConfig.ts` `APP_NAV` for any role, so nothing to mark/hide; routes remain (render `PlaceholderPage`) but are not navigable

## 3. Every old-palette occurrence found and what was done

| Old value | Where found | Action |
|---|---|---|
| `#168B83` (old teal) | `index.css` `--ms-primary`; `landing-page.css` `--lp-accent` | → `#087A55` (`--ms-primary`); `--lp-accent: var(--ms-primary)` |
| `#142C3B` (old navy) | `index.css` `--ms-navy`; `landing-page.css` `--lp-navy` | → `var(--ms-deep)` (`#0B3B2B`) |
| `#D5A84B` (old gold) | `index.css` `--ms-gold`; `landing-page.css` `--lp-gold` (unused) | → `var(--ms-accent)` (`#F5A912`) |
| `#F3F5F7` (old bg) | `index.css` `--ms-bg`; `--lp-paper` (same value) | kept as token (`--ms-bg`); same value, no contrast impact |
| `#0f3d3a` (legacy teal) | ~60 occurrences across ~40 components (`bg-`, `text-`, `border-`, `outline-`, `file:bg-`) | → `ms-primary` token classes |
| `hover:bg-[#0d3331]` | 9 component files (button hover on old teal buttons) | LEFT — not in the fix list; causes a slight hue shift on hover; reported |
| `outline-teal-800` | focus indicators on several buttons | LEFT — functional focus indicator, not brand colour |

Built CSS check: new tokens present (`#0B3B2B`, `#087A55`, `#0A8F63`, `#14AA72`, `#F5A912`); old hex `#168B83`/`#142C3B`/`#D5A84B` = 0; `#0f3d3a` appears once only inside the kept legacy `--cp-primary` declaration.

## 4. Remaining "ContractorProof" occurrences and rename safety

**Renamed (user-facing, done):** README.md title/description, product docs (`API.md`, `PROJECT_STATUS.md`, `FRONTEND_STATUS.md`, `PROJECT_SPECIFICATION.md`, `architecture/system-overview.md`), `contractorsApi.ts` comment.

**Not renamed — excluded by scope rules:** backend code/package names, `docker-compose.yml` service names, `package.json` `name` fields, `DATABASE_URL` defaults, the Solidity contract `ContractorProofRegistry.sol` + its deploy/test scripts and TypeChain artifacts.

**Left intentionally (internal/test/historical):**
- Frontend test files asserting mocked backend "ContractorProof contractor" data (tied to excluded backend; changing them would break tests)
- Docs phase reports, integration contracts, agent/QA reports (historical records of the migration)
- `branding/approved-logo-concept.pdf` (mentions "formerly ContractorProof"), `BRANDING_AUDIT_REPORT.md` (historical)
- `backend/.env` (not touched — secrets rule)

## 5. Contrast problems found or fixed

| Component | Old colour | New colour | Contrast note |
|---|---|---|---|
| Small green text / links / buttons | `#168B83` teal | `#087A55` (`--ms-primary`) | 5.35:1 on white per pack — fixed |
| Logo green | `#0A8F63` | restricted to large text/icons/fills | 4.1:1 — not used for <18px text |
| Amber accents | `#D5A84B` | `#F5A912` fill only, with `#0B3B2B` text | 2:1 on white — never text |
| Landing `--lp-accent` text | `#168B83` | `var(--ms-primary)` | passes on white — fixed |
| Button hover | `#0d3331` | left | slight hue shift on hover; no dark token |
| Focus outlines | `outline-teal-800` | left | functional indicator |

## 6. Verification results

- `tsc -b` (frontend): PASS
- `vite build` (production): PASS (1,179 KB JS / 52 KB CSS; chunk-size warning only)
- `eslint` on changed brand files: 0 errors (full-suite 846 problems are pre-existing, mostly test `no-explicit-any`)
- `vitest run` (full suite): **64 failed / 480 passed** — identical to the pre-existing Phase 6A baseline; **zero new failures introduced** by the brand changes
- Pages served by dev server (`/`, `/login`, `/verify`): HTTP 200 (server ready in ~892 ms). No headless browser available, so no visual/pixel inspection was performed — I do not claim visual checks.
- Locale parity: `en` and `sw` key sets remain identical (`true`); Swahili tagline left for native review

## 7. Items needing your decision

1. **Kiswahili tagline** — `sw/common.json` tagline left as-is ("Jenga kwa Busara. Fanikisha kwa Ubora."); needs native Kiswahili review before publishing.
2. **Self-hosting fonts** — currently loaded from Google Fonts; self-hosting is a follow-up (not done).
3. **Package renames** — `package.json` `name` fields left per scope rules; decide whether to rename.
4. **Unreferenced image** — `frontend/public/images/Pasted image (2).png` (10.2 MB) left in place per rules; you may delete it.
5. **Dark background for white logo** — the `white` BrandLogo prop exists, but no dark sidebar/footer uses `--ms-deep` yet; decide if you want one.

## 8. Anything that did not match this brief

- `LoginPage` keeps the icon-only symbol mark (compact card) rather than the horizontal logo — a judgment call under "following how the component already chooses sizes."
- The legacy `--cp-*` token block remains in `index.css` as required by the scope rules.
- No PWA/service worker, dark mode, new routes, or new copy was added (all out of scope).

Branch: `feat/brand-migration` | Last commit: `3ef2fb6` (not pushed)
