# E02 target adjust: screenshot evidence (issue #1834)

**Result: the four defects of the first run are corrected. The target adjust panel passes the visual check.**

## Run

- Code that was tested: commit `df30be35`, on `main` 9035664b. This hash changes if the commit is rebased.
- Date: 2026-12-23. Browser: preinstalled Chromium (`/opt/pw-browsers/chromium`).
- Command, from `web/`:

  ```sh
  CI=1 PLAYWRIGHT_JSON_OUTPUT_NAME=<tmp>/report.json npx playwright test \
    e2e/target-adjust.acceptance.spec.ts --trace off --reporter=list,json --output=<tmp>/out
  ```

- Result: 36 passed, 0 failed (32 preview cases, 4 save and permission cases).
- The PNG files are the attachments from the JSON report. A script decoded them.
- Each PNG was then reduced to a palette of 256 colours, without dither. The pixel sizes did not change. Colours can differ a little from the original.

## Files

`e02-<mode>-<locale>-<theme>-<viewport>.png`

- mode: `home`, `business`
- locale: `en`, `tr`
- theme: `light`, `dark`, `contrast`, `contrast-dark`
- viewport: `desktop` (1366 x 1024), `ipad` (820 x 1180, browser width only, not an iPad)

Each image shows the full page. There are 32 images.

## Limits of this evidence

- The HTTP answers are fixtures in the spec. No live server and no calculation engine ran.
- The images prove the layout and the text for these fixture values only.
- They do not prove the server contract, real amounts, Safari, or a real iPad.
- The browser locale was English for all cases, also for the `tr` cases.
- The geometry check and the axe check pass. The axe check covers only `.target-adjust`.

## Visual findings

All 32 images were examined on contact sheets. One image was also examined at full size.

Corrected after the first run (2026-12-22):

1. The export control shows the "BeerXML" label, and the selected option is clear.
2. The `tr` images show a decimal comma in the panel ("0,02 kg", "1,060").
3. The OG value has three decimals ("1.060").
4. "Publish" and "Send for review" have dark text on the light amber fill.

Open points outside the panel (they do not block this issue):

- The draft editor shows "0.02" with a point in the `tr` images.
- The four recipe links use the browser default blue. The contrast is low in the dark themes.
- `tr` pages use two terms: "Mayalanabilirler" and "Fermente edilebilirler".
- `en` pages use "Colour" in the panel and "Color (SRM)" in the draft editor.
- Difference from concept `pane-ed`: the page shows the panel inline below the draft form. It has no style gauges in the inspector.

Not found: clipped or overlapping text, a wrong theme, untranslated panel text, raw text keys.
