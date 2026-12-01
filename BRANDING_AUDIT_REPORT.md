# MjengoSmart Rebranding Audit Report

**Prepared:** 2026-11-21
**Current Brand:** ContractorProof
**New Brand:** MjengoSmart
**Status:** Audit & Preparation Phase Only — No Changes Made

---

## 1. Frontend Architecture

### 1.1 Framework & Libraries

| Component | Version | Notes |
|-----------|---------|-------|
| React | 18.3.1 | Core UI framework |
| Vite | 6.3.6 | Build tool & dev server |
| TypeScript | 5.9.2 | Type safety |
| React Router | 6.30.1 | Client-side routing |
| Tailwind CSS | 3.4.17 | Utility-first styling |
| i18next | 26.4.2 | Internationalization (en, sw) |
| Lucide React | 1.48.0 | Icon library |
| Vitest | 3.2.4 | Unit/integration testing |
| ESLint | 9.36.0 | Linting |

### 1.2 Application Entry Points

| File | Purpose |
|------|---------|
| `frontend/index.html` | HTML entry, browser title, font preload |
| `frontend/src/main.tsx` | React root bootstrap |
| `frontend/src/app/App.tsx` | Providers + Router wrapper |
| `frontend/src/app/router.tsx` | Route definitions (297 lines) |
| `frontend/src/styles/index.css` | Global styles, CSS variables, base typography |

### 1.3 Routing & Layout Architecture

**Route Structure:**
- **Public Routes** (`PublicLayout`): `/`, `/login`, `/verify`, `/invitations/:token`, `/unauthorized`, 404
- **Protected Routes** (`AppShell` + `ProtectedRoute`): All authenticated paths
- **Role-Gated Routes**: `RoleGate` components restrict by role (CONTRACTOR, CLIENT, ADMIN, AUDITOR, PROCUREMENT_OFFICER, CONSULTANT_ENGINEER)

**Layout Components:**
- `AppShell` — Main authenticated layout (sidebar + header + main content)
- `PublicLayout` — Public pages header + content
- `Sidebar` — Desktop navigation (lg+), shows brand + RoleAwareNav
- `Header` — Sticky top bar, brand text, notifications, language selector, user menu
- `MobileNav` — Drawer navigation for mobile, mirrors sidebar
- `PageContainer` — Max-width wrapper for content

### 1.4 Design System & Component Structure

**Core UI Components** (`frontend/src/components/ui/`):
- `Button`, `Card`, `PageHeader`, `PageContainer`, `Section`, `Panel`, `DataTable`, `Field`, `CopyButton`, `StatusBadge`

**Feedback Components** (`frontend/src/components/feedback/`):
- `LoadingState`, `ErrorState`, `EmptyState`

**Navigation Components** (`frontend/src/components/navigation/`):
- `RoleAwareNav` — Role-filtered primary navigation
- `navConfig.ts` — Navigation definitions + page titles
- `PageContext`, `Breadcrumbs`, `RecordChain`

**Feature Components** — Organized by domain under `frontend/src/features/<domain>/components/`

---

## 2. Current Branding Footprint

### 2.1 Brand Name: "ContractorProof" — All Locations

#### Frontend (TypeScript/TSX)
| File | Line(s) | Context |
|------|---------|---------|
| `frontend/index.html` | 6 | `<title>ContractorProof</title>` |
| `frontend/src/components/layout/Header.tsx` | 49 | Header brand text |
| `frontend/src/components/layout/Sidebar.tsx` | 13 | Sidebar brand text |
| `frontend/src/components/layout/MobileNav.tsx` | 52 | Mobile drawer brand text |
| `frontend/src/components/layout/PublicLayout.tsx` | 15 | Public pages brand text |
| `frontend/src/components/ui/PageHeader.tsx` | 29 | Page header brand label (used on ALL authenticated pages) |
| `frontend/src/pages/LandingPage.tsx` | 326, 383, 392, 442, 483, 540, 706, 726 | 8 occurrences in hero, sections, CTA, footer |
| `frontend/src/pages/LoginPage.tsx` | 80, 84 | ShieldCheck icon + heading (no explicit text but brand implied) |
| `frontend/src/pages/DashboardPage.tsx` | 53, 57 | Error messages |
| `frontend/src/pages/NotFoundPage.tsx` | 21 | Description text |
| `frontend/src/pages/PublicVerificationPage.tsx` | 80, 97 | Description + Card title |
| `frontend/src/features/contractors/components/ContractorDiscoveryForm.tsx` | Multiple | Search placeholder, error messages, helper text |
| `frontend/src/features/contractors/components/ContractorSummary.tsx` | — | "ContractorProof record" label |
| `frontend/src/features/contractors/components/SelectContractorPanel.tsx` | — | Assignment description |
| `frontend/src/features/contractors/pages/ContractorPassportPage.tsx` | — | "ContractorProof account" label, Card description |
| `frontend/src/features/verification/components/PublicVerificationResult.tsx` | — | Description text |
| `frontend/src/features/verification/components/BlockchainProof.tsx` | — | Blockchain explanation |
| `frontend/src/features/milestones/pages/MilestoneReviewPage.tsx` | — | Blockchain explanation |
| `frontend/src/features/invitations/pages/InvitationPage.tsx` | Multiple | "Go to ContractorProof", "Create ContractorProof Account" |

#### Internationalization (i18n)
| File | Keys |
|------|------|
| `frontend/src/i18n/locales/en/common.json` | `common.appName`, `common.tagline`, `landing.ctaLede` |
| `frontend/src/i18n/locales/sw/common.json` | `common.appName`, `common.tagline`, `landing.ctaLede` |

#### Backend
| File | Line(s) | Context |
|------|---------|---------|
| `backend/src/services/notifications/templates.ts` | 25, 34, 45, 48, 65, 67 | Email HTML/Text templates (6 occurrences) |
| `backend/src/services/project-notification.service.ts` | 89, 90 | Push notification text |
| `backend/src/services/ops/operational-status.service.ts` | — | Health check service name |
| `backend/src/controllers/health.controller.ts` | — | Health endpoint response: `"contractorproof-api"` |
| `backend/src/server.ts` | 9 | Startup log message |
| `backend/src/config/env.ts` | — | Default DATABASE_URL contains `contractorproof` |

#### Infrastructure & Config
| File | Context |
|------|---------|
| `docker-compose.yml` | Container name, DB user/pass/db: `contractorproof` |
| `.env.example` | DATABASE_URL with `contractorproof` credentials |
| `frontend/src/utils/session.ts` | `localStorage` key: `contractorproof_token` |
| `docs/architecture/authentication-model.md` | Documents the token key |
| `package.json` (root & backend) | `name`/`description` fields |
| `README.md` | Project title |

#### Blockchain
| File | Context |
|------|---------|
| `contracts/contracts/ContractorProofRegistry.sol` | Smart contract name |
| `backend/src/blockchain/registry.abi.ts` | ABI reference |

### 2.2 Logos, Icons, Favicons, Splash Screens

**Current State:**
- **No favicon.ico** in `frontend/public/`
- **No manifest.json** (no PWA support)
- **No splash screens**
- **Brand mark**: `ShieldCheck` (Lucide icon) used consistently in:
  - Sidebar, Header, MobileNav, PublicLayout, LandingPage, LoginPage, PageHeader
- **Hero image**: `frontend/public/images/hero-construction-site-2000w.webp` (construction site photo)
- **Section images**: 4 "Pasted image*.png" files in `frontend/public/images/`

### 2.3 Authentication Branding
- **LoginPage**: ShieldCheck icon, "Sign in" / "Create account", role selection
- **PublicVerificationPage**: "ContractorProof Verification" card title
- **InvitationPage**: "Create ContractorProof Account" page header
- **Token storage**: `localStorage.setItem("contractorproof_token", ...)`

### 2.4 Navigation, Sidebar, Dashboards, Headers
- **Sidebar**: "ContractorProof" + "Verification workspace" tagline
- **Header**: "ContractorProof" (small caps) + page title
- **MobileNav**: "ContractorProof" + "Verification workspace"
- **PublicLayout**: "ContractorProof" + "Evidence verification · Blockchain integrity layer"
- **PageHeader** (every authenticated page): "ContractorProof" label above page title
- **Dashboard**: Role-specific titles ("Contractor Work Dashboard", "Project Management Dashboard", etc.)

### 2.5 Email Templates & Generated Documents
- **Email templates** (`backend/src/services/notifications/templates.ts`):
  - HTML wrapper with `<title>ContractorProof</title>`
  - Header: `<h1>ContractorProof</h1>`
  - Footer: "ContractorProof · Secure Construction Verification"
  - 13 notification types (invitation, evidence, milestone, project completion)
- **Project notifications**: "Open ContractorProof to view details"
- **No PDF generation** currently implemented in backend (only browser preview for PDF evidence)

---

## 3. Design System

### 3.1 Colour Tokens (CSS Variables)

**Defined in** `frontend/src/styles/index.css:5-25`:

```css
:root {
  --cp-bg: #f5f3ef;           /* Stone/cream background */
  --cp-surface: #ffffff;      /* White cards */
  --cp-surface-alt: #f8f7f4;  /* Alternate surface */
  --cp-border: #d6d0c8;       /* Border */
  --cp-border-strong: #b8b0a6;
  --cp-text: #1f2933;         /* Primary text */
  --cp-text-soft: #52606d;    /* Muted text */
  --cp-primary: #0f3d3a;      /* PRIMARY BRAND COLOUR (dark teal) */
  --cp-primary-soft: #dfeceb; /* Primary 10% */
  --cp-success: #166534;      /* Green */
  --cp-success-soft: #dcfce7;
  --cp-warning: #92400e;      /* Amber */
  --cp-warning-soft: #fef3c7;
  --cp-error: #991b1b;        /* Red */
  --cp-error-soft: #fee2e2;
  --cp-info: #1d4ed8;         /* Blue */
  --cp-info-soft: #dbeafe;
}
```

**Tailwind Mapping** (`frontend/tailwind.config.js`):
- All `cp.*` colors map to the CSS variables above
- Used throughout components as `bg-cp-primary`, `text-cp-primary`, `border-cp-border`, etc.

**Hardcoded Colour Usage** (bypassing design tokens):
- `#0f3d3a` appears **100+ times** directly in component files (buttons, links, focus rings, borders)
- Landing page has its own CSS variables (`--lp-navy`, `--lp-accent`, etc.) in `landing-page.css`

### 3.2 Typography

| Role | Font Stack |
|------|------------|
| Sans (UI) | `"Source Sans 3", "Segoe UI", system-ui, -apple-system, sans-serif` |
| Serif (Headings) | `Georgia, "Times New Roman", serif` |
| Mono (Code/Hashes) | `ui-monospace, "SFMono-Regular", "Cascadia Mono", Consolas, "Liberation Mono", monospace` |

**Configuration:**
- `index.html:10-12` — Google Fonts preload for Source Sans 3 + Source Serif 4
- `tailwind.config.js` — `fontFamily.sans` and `fontFamily.serif`
- `index.css:36-62` — Base styles applying font families

### 3.3 Theme Management

**Current State:**
- **Light mode only** — No dark mode implementation
- No `prefers-color-scheme` media queries for theme switching
- No theme context/provider
- All colours defined for light appearance

**Landing Page** has independent colour scheme (`landing-page.css:14-29`) with navy/dark hero sections.

### 3.4 Reusable UI Components & Styling Conventions

| Component | Styling Approach |
|-----------|------------------|
| Button | Variants: `primary`, `secondary`, `ghost`, `outline` — uses `cp-primary` / `#0f3d3a` |
| Card | White surface, stone border, rounded-lg |
| PageHeader | Brand label + serif h1 + description + actions |
| StatusBadge | Tone-based (positive/negative/neutral/info) with semantic colours |
| DataTable | Responsive, sortable, selectable |
| Form Fields | Consistent focus ring: `focus-visible:outline-[#0f3d3a]` |
| Focus Treatment | Global `:focus-visible { outline: 2px solid var(--cp-primary); }` |

---

## 4. Asset Management

### 4.1 Current Asset Locations

| Asset Type | Location | Files |
|------------|----------|-------|
| Hero image | `frontend/public/images/hero-construction-site-2000w.webp` | 1 WebP (321 KB) |
| Section photos | `frontend/public/images/Pasted image*.png` | 4 PNG files |
| Favicon | **MISSING** | — |
| Manifest | **MISSING** | — |
| Fonts | Google Fonts (Source Sans 3, Source Serif 4) | Preloaded in index.html |

### 4.2 Recommended Locations for MjengoSmart Assets

| Asset | Recommended Path | Format | Specifications |
|-------|------------------|--------|----------------|
| Primary logo (horizontal) | `frontend/public/images/logo-mjengosmart-horizontal.svg` | SVG (preferred) / PNG | From PDF page 3 — architectural M + building |
| Logo mark (icon only) | `frontend/public/images/logo-mjengosmart-mark.svg` | SVG | Extracted M symbol for favicon/app icon |
| Favicon | `frontend/public/favicon.ico` | ICO | 16×16, 32×32, 48×48 |
| Favicon PNG | `frontend/public/favicon-32x32.png`, `favicon-16x16.png` | PNG | For modern browsers |
| Apple touch icon | `frontend/public/apple-touch-icon.png` | PNG | 180×180 |
| Manifest | `frontend/public/manifest.json` | JSON | PWA manifest |
| Splash screens | `frontend/public/images/splash-*.png` | PNG | If PWA enabled |

### 4.3 Image Optimization & Loading

- **Hero image**: Pre-optimized WebP derivative (2000px wide, 321 KB)
- **Section images**: Lazy-loaded via `loading="lazy"` in `LandingPage.tsx:252`
- **No build-time image optimization** (Vite handles static assets as-is)
- **No responsive image variants** (srcset/picture)
- **Object-fit: cover** with fixed heights for section figures

---

## 5. Technical Dependencies

### 5.1 Application Metadata & Browser Title

| Location | Current Value | Update Required |
|----------|---------------|-----------------|
| `frontend/index.html:6` | `<title>ContractorProof</title>` | Yes — dynamic via router |
| `frontend/src/components/ui/PageHeader.tsx:29` | `"ContractorProof"` label | Yes — all pages |
| `frontend/src/components/navigation/navConfig.ts:66` | Fallback: `"common.appName"` | Yes — i18n key |

### 5.2 PWA Configuration

**Not implemented.** Missing:
- `manifest.json`
- Service worker
- `apple-touch-icon.png`
- `favicon.ico`
- Theme color meta tags

### 5.3 Favicon Configuration

**None present.** Browser will show default generic icon.

### 5.4 PDF & Report Branding Dependencies

| Component | Status | Branding Impact |
|-----------|--------|-----------------|
| Evidence preview | Browser native (PDF.js) | None |
| Email templates | HTML emails with "ContractorProof" | **High** — 6 occurrences in templates |
| Report generation | Not implemented | N/A |
| Blockchain verification | Public page shows "ContractorProof Verification" | **Medium** |

### 5.5 Backend References Requiring Updates

| File | Reference | Type |
|------|-----------|------|
| `backend/src/services/notifications/templates.ts` | 6× "ContractorProof" in email HTML/text | **High** |
| `backend/src/services/project-notification.service.ts` | 2× "Open ContractorProof to view details" | **High** |
| `backend/src/services/ops/operational-status.service.ts` | Service name | **Medium** |
| `backend/src/controllers/health.controller.ts` | `"contractorproof-api"` in health response | **Medium** |
| `backend/src/server.ts` | Startup log | **Low** |
| `backend/src/config/env.ts` | Default DATABASE_URL | **Low** (infrastructure) |
| `docker-compose.yml` | Container, DB user/pass/db names | **Low** (infrastructure) |
| `.env.example` | DATABASE_URL example | **Low** (documentation) |
| `contracts/contracts/ContractorProofRegistry.sol` | Contract name | **Medium** (immutable once deployed) |

---

## 6. Implementation Risks & Recommendations

### 6.1 Components Affected by Rebranding (Risk Assessment)

| Risk Level | Components | Count | Notes |
|------------|------------|-------|-------|
| **Critical** | `PageHeader` (used on every authenticated page) | 1 | Single source of truth for page brand label |
| **Critical** | `Header`, `Sidebar`, `MobileNav`, `PublicLayout` | 4 | Shell branding — visible everywhere |
| **Critical** | `LandingPage` | 1 | 8 occurrences, marketing-critical |
| **Critical** | i18n locales (en, sw) | 2 files | All user-facing text |
| **High** | Email templates (`templates.ts`) | 1 file | 6 occurrences, customer-facing |
| **High** | `LoginPage`, `PublicVerificationPage`, `NotFoundPage`, `DashboardPage` | 4 | Auth/public pages |
| **High** | Feature components (ContractorDiscovery, ContractorSummary, ContractorPassport, Verification, BlockchainProof, MilestoneReview, Invitations) | 8+ | Domain-specific brand references |
| **Medium** | Hardcoded `#0f3d3a` colours | 100+ | Must migrate to new palette |
| **Medium** | Landing page CSS variables | 1 file | Independent colour system |
| **Low** | Backend health checks, logs, config | 6+ | Internal/ops only |
| **Low** | Database/infrastructure names | 4 files | Non-user-facing |

### 6.2 Potential Regressions

| Risk | Mitigation |
|------|------------|
| **Colour regression** — `#0f3d3a` hardcoded in 100+ places | Replace via design token migration; add lint rule against hardcoded brand colours |
| **i18n missing keys** — Swahili translations may be incomplete | Verify both locales updated; add CI check for missing keys |
| **Email template breakage** — HTML email rendering fragile | Test emails in multiple clients (Gmail, Outlook, Apple Mail) |
| **Favicon/icon caching** — Browsers cache aggressively | Use cache-busting filenames; set appropriate Cache-Control |
| **Token key change** — `contractorproof_token` in localStorage | Implement migration: read old key, write new key, remove old |
| **Blockchain contract name** — Immutable once deployed | Document as known limitation; new contracts use MjengoSmart naming |
| **Search/SEO** — Landing page content indexed as ContractorProof | Update meta tags, sitemap, structured data |

### 6.3 Recommended Implementation Sequence

#### Phase 1: Design Token Foundation (No Visual Changes)
1. **Add new CSS variables** for MjengoSmart palette alongside existing `--cp-*`
   ```css
   --ms-primary: #168B83;      /* Emerald green */
   --ms-primary-deep: #105C52; /* Deep green */
   --ms-gold: #D5A84B;         /* Gold */
   --ms-navy: #142C3B;         /* Supporting navy */
   --ms-bg: #F3F5F7;           /* Background */
   --ms-surface: #ffffff;
   --ms-text: #1f2933;
   ```
2. **Extend Tailwind config** with `ms.*` colour namespace
3. **Create migration utility** to map `--cp-primary` → `--ms-primary` in components
4. **Add ESLint rule** to flag hardcoded `#0f3d3a` and `#168B83` usage

#### Phase 2: Core Shell Components (High Visibility)
1. Update `PageHeader` brand label → use i18n key `common.appName`
2. Update `Header`, `Sidebar`, `MobileNav`, `PublicLayout` brand text
3. Update `navConfig.ts` fallback title
4. Update `LandingPage` — all 8 occurrences + footer
5. Update `LoginPage` (icon remains ShieldCheck or new mark)
6. Update `PublicVerificationPage`, `NotFoundPage`, `DashboardPage` error messages

#### Phase 3: Internationalization
1. Update `en/common.json` — `appName`, `tagline`, `landing.ctaLede`
2. Update `sw/common.json` — same keys with Swahili translations
3. Verify all feature components use `t('common.appName')` not hardcoded strings

#### Phase 4: Feature Components (Domain-Specific)
1. `ContractorDiscoveryForm`, `ContractorSummary`, `SelectContractorPanel`
2. `ContractorPassportPage` — "ContractorProof account" → "MjengoSmart account"
3. `PublicVerificationResult`, `BlockchainProof`, `MilestoneReviewPage`
4. `InvitationPage` — "Create MjengoSmart Account"
5. Any remaining hardcoded references from grep results

#### Phase 5: Backend & Infrastructure
1. Email templates (`templates.ts`) — all 6 occurrences
2. Project notification service
3. Health check service name (`contractorproof-api` → `mjengosmart-api`)
4. Server startup log
5. Update `.env.example` DATABASE_URL example (optional)
6. Document docker-compose/db names as infrastructure (no change required for function)

#### Phase 6: Assets & PWA
1. Add MjengoSmart logo assets to `frontend/public/images/`
2. Create `favicon.ico`, `favicon-*.png`, `apple-touch-icon.png`
3. Create `manifest.json` with:
   ```json
   {
     "name": "MjengoSmart",
     "short_name": "MjengoSmart",
     "description": "Build Smarter. Deliver Better.",
     "theme_color": "#168B83",
     "background_color": "#F3F5F7",
     "icons": [...]
   }
   ```
4. Add manifest link to `index.html`
5. Update `index.html` title template (dynamic via `PageHeader`)

#### Phase 7: Token Migration & Cleanup
1. Implement `localStorage` key migration: `contractorproof_token` → `mjengosmart_token`
2. Remove old CSS variables (`--cp-*`) after full migration
3. Update documentation files (README, docs/*) — **optional, separate effort**
4. Update blockchain contract naming for future deployments

#### Phase 8: Testing & Verification
1. Run full test suite (`npm run test`)
2. Visual regression check (Storybook or manual)
3. Email template rendering tests
4. i18n completeness check (all keys present in both locales)
5. Accessibility audit (focus rings, contrast with new palette)
6. Cross-browser favicon/icon verification

---

## 7. New Brand Specification Reference

| Property | Value |
|----------|-------|
| **Brand Name** | MjengoSmart (no space) |
| **Tagline** | Build Smarter. Deliver Better. |
| **Primary Green** | #168B83 |
| **Deep Green** | #105C52 |
| **Gold** | #D5A84B |
| **Supporting Navy** | #142C3B |
| **Background** | #F3F5F7 |
| **Logo** | PDF Page 3 — horizontal architectural M integrated with modern building |
| **Typography** | Keep Source Sans 3 / Source Serif 4 (or evaluate new brand fonts) |

---

## 8. Files Summary (Quick Reference)

### Must-Change Files (Priority Order)
1. `frontend/src/components/ui/PageHeader.tsx` — **Central brand label**
2. `frontend/src/components/layout/Header.tsx` — Header brand
3. `frontend/src/components/layout/Sidebar.tsx` — Sidebar brand
4. `frontend/src/components/layout/MobileNav.tsx` — Mobile brand
5. `frontend/src/components/layout/PublicLayout.tsx` — Public brand
6. `frontend/src/pages/LandingPage.tsx` — Marketing page (8 occurrences)
7. `frontend/src/i18n/locales/en/common.json` — English strings
8. `frontend/src/i18n/locales/sw/common.json` — Swahili strings
9. `backend/src/services/notifications/templates.ts` — Email templates
10. `frontend/index.html` — Browser title
11. `frontend/src/utils/session.ts` — Token key
12. `frontend/src/components/navigation/navConfig.ts` — Fallback title

### Colour Migration Targets (100+ occurrences)
- Search pattern: `#0f3d3a` → replace with `var(--ms-primary)` or `ms-primary` Tailwind class
- Landing page: `landing-page.css` variables (`--lp-accent`, `--lp-navy`, etc.)

### Low Priority / Infrastructure
- `docker-compose.yml`, `.env.example` — DB names (cosmetic)
- `backend/src/controllers/health.controller.ts` — Service name
- `backend/src/services/ops/operational-status.service.ts` — Service name
- `contracts/contracts/ContractorProofRegistry.sol` — Immutable, document only

---

**End of Audit Report**