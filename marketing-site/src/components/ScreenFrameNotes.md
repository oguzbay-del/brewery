# Screen frame rules (WP-08)

Short note for people who add a new product screen or a new page that shows one.
Read this before you write markup or CSS for a capture.

## One source of truth

- `src/data/productScreens.ts` holds the key, the width, the height, the EN title and caption,
  and the TR title and caption.
- `src/data/screenFrames.ts` reads that file and gives every component the same values:
  - `screenTitle(key, lang)` — title, also used as the `alt` text.
  - `screenCaption(key, lang)` — the one sentence under the image.
  - `screenSize(key)` — width and height for the `<img>` attributes.
  - `screenFile(key)` — the image path without the site base URL.
  - `screenSrc(key, base)` — the image path and the full-size link target.
  - `isWideScreen(key)` — true when the capture is wider than `wideScreenThreshold`.
  - `screenFrame[lang]` — concept chip, Turkish interface chip, scroll hint, full-size
    link, and the gallery eyebrow, title, intro note and "more screens" label.
- `placements` in `productScreens.ts` maps a page key to the screen keys that page shows.
=======

Do not copy a title, a caption or a size into a page component or into a tour step.
Copy drifts. A capture must show one title and one caption on every page in both languages.

## Language

All captures show the Turkish interface (owner decision, #465). Keep the same capture in
the EN and the TR page. Every frame must show both chips: "Concept" and "Turkish interface"
("Konsept", "Türkçe arayüz"). Do not draw an English screen.

## Sizes

- Always set `width` and `height` on the `<img>` from `screenSize(key)`. This keeps the
  layout stable and stops a second size for one key.
- Never declare a second width or height in a component or a page CSS file.

## Wide screens

A wide capture is not legible when it is fitted into a column.

- Show it at a readable width inside a scroll region: `overflow-x: auto`.
- Give the region `tabindex="0"`, `role="region"` and an accessible name (the screen title).
- Render the scroll hint only for wide screens and link it with `aria-describedby`.
- Do not shrink the image to fit. Do not crop a wide screen.

## Cropped screens

- A crop is allowed only on a card frame, and it must be a conscious cut.
- Keep the decision area in view with `object-position`, then fade the bottom 48px into the
  frame colour. The full image stays one link away ("Open full size").
- The caption under the image always comes from the screen register, so the text never
  describes numbers that are not in the capture.

## Frame markup checklist

1. Concept chip.
2. Turkish interface chip.
3. Scroll hint for wide screens only, with an id used by `aria-describedby`.
4. Scroll region for wide screens, otherwise a plain crop.
5. `<img>` with `width`, `height`, `alt` (the screen title), `loading="lazy"`, `decoding="async"`.
6. Full-size link with `aria-label` from `screenFrame[lang].openFullLabel(title)`.
7. `<figcaption>` with the screen title and the screen caption.

## Copy rules

- Numbered markers stay on real sequences only. Batch steps are a sequence. Feature cards are not.
- Do not state a number in page copy unless it exists in `src/data/*.ts` or the capture itself.
- Keep EN and TR parity: every label you add goes into `screenFrame.en` and `screenFrame.tr`.
