# GRISTORA icon set (WP-06)

Plain SVG icon files. They are copied from the Lucide project, not installed as a package.
See `LICENSE-lucide.txt` in this folder for the licence text and the pinned upstream release.

## How to add one icon

1. Copy the SVG file from the pinned Lucide release into this folder.
2. Normalise the file. Every file must follow all five rules below.
3. Add the file name to `ICON_NAMES` in `src/data/icons.ts`.
4. Map it to a feature or a module in the same file.
5. Run `node --test scripts/icons.test.mjs`.

## Normalisation rules

1. `viewBox="0 0 24 24"`.
2. `fill="none"`.
3. `stroke="currentColor"`, so an icon takes the colour of the text around it.
4. `stroke-width="1.5"`.
5. No `width` and no `height` attribute. `src/components/ui/Icon.astro` sets the size.
   The two sizes are 20px inline and 24px in a card (DS v2 §7).

`scripts/icons.test.mjs` checks these rules on every file.

## Usage

`src/components/ui/Icon.astro` reads the file and inlines it, so `currentColor` works.
Icons are decorative by default. They get `aria-hidden="true"`. Pass a `label` prop only when
the icon carries the meaning on its own.

```astro
---
import Icon from "../components/ui/Icon.astro";
---
<Icon name="check" size={20} />
```

The files also stay usable as normal images, for example `<img src="/icons/check.svg">`.
Astro copies this folder into the build output, so `LICENSE-lucide.txt` ships with them.
An image copy has no text context, so `currentColor` resolves to the default colour
(black). Use the component wherever the icon colour matters.
