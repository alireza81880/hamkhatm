# ICONS.md — هم‌نوا icon set

## Origin
The request asked for a bespoke icon set for the app built with the `draw-icons` skill, plus a fitting app icon.
The visual language comes from the product UI: rounded glass cards (`--radius-md: 14px`, `--radius-lg: 18px`), Vazirmatn semi-bold labels, RTL Persian layout, and a calm green (light: fox-orange) accent. The result is a rounded geometric line set with true circular arcs, friendly without being cartoonish.

## Rules (viewBox units)
- **Canvas:** `viewBox="0 0 24 24"`, root `width="24" height="24"`.
- **Live area:** `3 → 21` (18px), optical circles drawn slightly larger than squares.
- **View:** straight on (no projection).
- **Construction:** stroked paths; one closed outline per body shape.
- **Weight:** uniform `stroke-width="1.8"` on every icon.
- **Ends and corners:** `stroke-linecap="round"`, `stroke-linejoin="round"`.
- **Line quality:** exact geometry (straight lines and true `A`/`a` circular arcs); no wobble.
- **Tones and layers:** one tone — `currentColor` only. No secondary tones, no opacity tricks, no gradients inside icons.
- **Surface:** plain.
- **Negative space:** real gaps and separate pieces; no masks, clipPaths, filters or patterns (IDs repeat when the same icon renders twice).
- **Detail and proportion:** 1–4 elements per icon; enough to read at 11–24px.
- **Body fillability:** every icon root is `fill="none"`. Closed body shapes carry **no** `fill` attribute, so a CSS `fill` on the icon fills only the body. Open lines, strokes and detail lines carry `fill="none"`. Solid accents (dots, beads, flower center) carry `fill="currentColor" stroke="none"`.
- **Signature:** round caps + 1.8 stroke + geometric keyshapes, with a consistent ~1.5 unit breathing gap between pieces.
- **Modifiers:** none. The active bottom-nav tab uses the same drawing with `fill` turned on (CSS `.ui-icon--filled`).

## Sizes
- Shown at 11–24px across the app (nav 22px, headers 18–20px, pills 11–14px, empty states 24–40px).
- All icons share one 24-unit canvas and one drawing; the smallest display size is 11px, where the 1.8 stroke stays ≥1 px and every gap stays ≥1.2 units.
- Size is applied as CSS width/height on the wrapper (`.ui-icon`), never by overriding `stroke-width`.

## Decisions
- The `settings` object is a 3-slider control rather than a toothed gear: at 18px the sliders stay crisp and match the rounded UI better.
- `book` is an open book (two pages + spine) to read as the Quran / khatm, not a generic notebook.
- `hands` is a pair of palms pressed in prayer, used as the «آمین» mark on the niyat wall.
- `radio` keeps a solid center dot plus two radio arcs for the live «هم‌ذکری» room.
- `scroll` is a rounded document with text lines (used for کارنامه، مرور معنوی and گواهی).
- `footprint` is kept for future use even though no current screen references it.
- The app icon (`public/app-icon.svg`, `public/favicon.svg`, and `BrandMark.svelte`) is a squircle with a 30-tick-inspired completion ring, a four-point spark and three beads: a khatm ring with the "هم‌نوا" collective voice at its center.

## Files
- `src/icons/<object>.svg` — one file per icon, named after the object.
- `src/components/Icon.svelte` — loads `src/icons/*.svg` as raw markup (Vite `import.meta.glob` with `?raw`) and renders it inline so `currentColor` and CSS `fill` work.
- `public/app-icon.svg` / `public/favicon.svg` — static app icon for the manifest and browser tab.
- `src/components/BrandMark.svelte` — theme-aware inline version of the app icon.

## Icon list (40)
`arrow-down`, `arrow-left`, `arrow-right`, `beads`, `bell`, `book`, `calendar`, `candle`, `check`, `clock`, `compass`, `copy`, `flag`, `flower`, `footprint`, `gift`, `globe`, `grid`, `hands`, `heart`, `home`, `link`, `lock`, `moon`, `pause`, `play`, `plus`, `radio`, `refresh`, `scroll`, `search`, `settings`, `share`, `sparkles`, `star`, `sun`, `trash`, `user`, `users`, `x`.

## Neighbors
When adding an icon, render it beside `home`, `book` and `sparkles` (24px and 18px, light and dark) and match their visual weight.
