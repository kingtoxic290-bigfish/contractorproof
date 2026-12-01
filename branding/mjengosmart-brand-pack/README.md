# MjengoSmart brand pack

## Logo (logo/)
- Horizontal, stacked and icon-only, each in full colour and white (white versions are for dark backgrounds such as #0B3B2B).
- SVG is the master format. PNG exports are 1024 px wide.
- Wordmark is outlined from Poppins Bold, so no font install is needed. Replace with the original font if it differs.
- Keep clear space around the logo equal to the height of the window square x 3. Drop the tagline (use the icon) below 120 px wide.

## Favicons (favicons/)
favicon.ico (16/32/48), favicon.svg, icon-16/32/48/192/512.png, apple-touch-icon.png (180, white background), site.webmanifest.
In <head>:
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/favicon.ico" sizes="48x48">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">
  <meta name="theme-color" content="#0B3B2B">

## Tokens (tokens/)
mjengosmart-tokens.css replaces the --ms-* block in frontend/src/styles/index.css.
Migration map:  --ms-navy #142C3B -> --ms-deep #0B3B2B | --ms-primary #168B83 -> #087A55 | --ms-gold #D5A84B -> --ms-accent #F5A912
Old names (--ms-navy, --ms-gold) can be kept as aliases during migration:  --ms-navy: var(--ms-deep); --ms-gold: var(--ms-accent);

## Contrast rules (WCAG)
- Green text under 18px: use #087A55 (5.35:1 on white). #0A8F63 is 4.1:1, so large text and icons only.
- Amber #F5A912 is 2:1 on white: never as text. Use as a fill with #0B3B2B text on top.

## Tagline
Logo carries "Build Smarter Together". Update frontend/index.html and the en/sw locale files that still say "Build Smarter. Deliver Better."
