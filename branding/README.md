# MjengoSmart — Approved Logo Concept

This folder holds the approved brand mark for **MjengoSmart** (formerly ContractorProof).

## Status

The logo concept is **approved**. The PDF in this folder (`approved-logo-concept.pdf`) is the signed-off design reference. The vector assets derived from it still need to be exported and placed in the frontend so `BrandLogo` renders them instead of its fallback placeholder.

## Expected frontend assets

`BrandLogo` (`frontend/src/components/brand/BrandLogo.tsx`) looks for two SVG assets at app root:

| Asset | Path | Used by variant |
|---|---|---|
| Horizontal logo | `frontend/public/logo.svg` | `horizontal` (default) |
| Symbol mark | `frontend/public/logo-symbol.svg` | `symbol` |

When either file loads, `BrandLogo` auto-switches from its built-in `ShieldCheck` fallback to the real mark (see `useLogoExists` in BrandLogo.tsx). Until the SVG files are added, the fallback renders reliably, so no UI is broken.

## Supported variants & sizes

`BrandLogo` accepts:

- `variant`: `"horizontal"` \| `"symbol"` \| `"text-only"`
- `size`: `"sm"` \| `"md"` \| `"lg"` \| `"xl"`
- `showTagline`: boolean
- `ariaLabel`: string (default `"MjengoSmart"`)

## Accessibility

- Logo image uses `alt=""` and `aria-hidden="true"` (decorative; the adjacent app-name text supplies the accessible name).
- Fallback placeholder is `aria-hidden="true"`.
- Wrapper carries `aria-label` so the brand is announced to assistive technology.

## How to activate

Export the approved mark from `approved-logo-concept.pdf` as:

1. `frontend/public/logo.svg` — horizontal lockup (mark + wordmark)
2. `frontend/public/logo-symbol.svg` — symbol-only mark

Drop both into `frontend/public/`, then `BrandLogo` will render them automatically across `horizontal`, `symbol`, and `text-only` variants at all supported sizes. No code change is required.

---

## Brand pack assets (mjengosmart-brand-pack)

The approved brand pack lives in `branding/mjengosmart-brand-pack/` and has already been installed into `frontend/public/`:

### Logo (`logo/`)
- Horizontal, stacked and icon-only, each in full colour and white (white versions are for dark backgrounds such as `#0B3B2B`).
- SVG is the master format. PNG exports are 1024 px wide.
- Wordmark is outlined from Poppins Bold, so no font install is needed.
- Keep clear space around the logo equal to the height of the window square x 3. Drop the tagline (use the icon) below 120 px wide.

### Favicons (`favicons/`)
`favicon.ico` (16/32/48), `favicon.svg`, `icon-16/32/48/192/512.png`, `apple-touch-icon.png` (180, white background), `site.webmanifest`.
Installed to `frontend/public/`. `site.webmanifest` uses `"display": "browser"` because the app has no service worker.

### Tokens (`tokens/`)
`mjengosmart-tokens.css` replaces the `--ms-*` block in `frontend/src/styles/index.css`.
Migration map: `--ms-navy #142C3B -> --ms-deep #0B3B2B | --ms-primary #168B83 -> #087A55 | --ms-gold #D5A84B -> --ms-accent #F5A912`
Old names (`--ms-navy`, `--ms-gold`) are kept as aliases during migration: `--ms-navy: var(--ms-deep); --ms-gold: var(--ms-accent);`.

### Contrast rules (WCAG)
- Green text under 18px: use `#087A55` (5.35:1 on white). `#0A8F63` is 4.1:1, so large text and icons only.
- Amber `#F5A912` is 2:1 on white: never as text. Use as a fill with `#0B3B2B` text on top.

### Tagline
Logo carries "Build Smarter Together". `frontend/index.html` and `en/common.json` use "Build Smarter Together"; `sw/common.json` is left as-is and needs native Kiswahili review (locale key parity preserved).
