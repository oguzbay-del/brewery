# WP-31 — Visual acceptance and performance budget

## Goal

Close the DS v2 uplift with one repeatable final QA pass.
This work adds no product claim and no new dependency.
It records the acceptance flow, the performance budget, and the evidence that the PR must contain.

## Required checks

Run these commands from `marketing-site/`:

| Step | Command | Required result |
|---|---|---|
| Type check | `npm run check` | Exit 0 |
| Production build | `npm run build` | Exit 0 |
| Site validation | `npm run validate:site` | Exit 0 |
| Script tests | `npm run test:scripts` | Exit 0 |
| Browser tests | `npm run test:browser` | Exit 0 |
| Build payload budget | `node scripts/performance-budget.mjs` | Exit 0 |

`node scripts/final-qa.mjs` runs the five required npm checks in order.
`node scripts/final-qa.mjs --dry-run` prints the plan without running commands.
`node scripts/final-qa.mjs "astro build" "script tests"` runs only the named steps.
The valid step names are `astro check`, `astro build`, `validate site`, `script tests`, and `browser tests`.

Do not change a protected Playwright screenshot baseline in this work.
Capture before and after screenshots, and attach them to the PR.

## Performance budget

Use the stricter value when `scripts/check-build-payload.mjs` and this table disagree.

| Area | Budget | Check |
|---|---|---|
| One HTML file (raw) | <= 160 KB | `scripts/performance-budget.mjs` |
| One CSS file (raw) | <= 160 KB | `scripts/performance-budget.mjs` |
| One JS file (raw) | <= 80 KB | `scripts/performance-budget.mjs` |
| One image file | <= 600 KB | `scripts/performance-budget.mjs` |
| One font file | <= 200 KB | `scripts/performance-budget.mjs` |
| Total `dist/` output | <= 40 MB | `scripts/performance-budget.mjs` |
| Initial JS (gzip) | <= 30 KB per route | Build payload gate |
| Initial CSS (gzip) | <= 60 KB per route | Build payload gate |
| LCP on mobile lab run | <= 2.5 s | Browser test evidence |
| CLS | <= 0.1 | Browser test evidence |
| INP | <= 200 ms | Browser test evidence |

If a budget fails, reduce the payload.
Do not raise a budget to make a PR pass.

## Visual acceptance matrix

Check every route in `sitemap.xml` and every route in `tests/browser/site-routes.js`.
Check EN and TR for each changed route.
Check 390 px, 768 px, and 1440 px width for each changed route.

For each route and width, confirm:

- The page has one H1 and a logical H2/H3 order.
- Text does not clip, overlap, or break a word without a reason.
- The page has no horizontal scroll.
- The smallest text is 12 px or larger.
- Headings use the display font.
- Serif type appears only inside `<em>` or a short quote.
- A keyboard user can see focus on every control.
- `prefers-reduced-motion` removes the reveal motion.
- `forced-colors` keeps content readable.
- Decorative images use `alt=""`.
- EN and TR layouts use the same sections and the same order.
- The page does not show a claim that is not in `src/data/*.ts`.

Take before and after screenshots for EN and TR at 390, 768, and 1440 px.
Attach the screenshots to the PR.

## Acceptance checklist

- [ ] `npm run check` passes.
- [ ] `npm run build` passes.
- [ ] `npm run validate:site` passes.
- [ ] `npm run test:scripts` passes.
- [ ] `npm run test:browser` passes.
- [ ] `node scripts/performance-budget.mjs` passes.
- [ ] EN and TR parity is checked on every changed route.
- [ ] 390, 768, and 1440 px screenshots are attached for EN and TR.
- [ ] No protected screenshot baseline is changed.
- [ ] No new claim, price, date, logo, metric, or integration is added.
- [ ] The PR body has a `## Plan` section and this checklist.

## PR body template

```md
## Plan

- Run the final QA command chain.
- Check the build payload budget.
- Check EN and TR parity on changed routes.
- Capture before and after screenshots at 390, 768, and 1440 px.
- Attach evidence and tick the WP-31 acceptance checklist.

## Acceptance

- [ ] `npm run check` passes.
- [ ] `npm run build` passes.
- [ ] `npm run validate:site` passes.
- [ ] `npm run test:scripts` passes.
- [ ] `npm run test:browser` passes.
- [ ] `node scripts/performance-budget.mjs` passes.
- [ ] EN and TR parity is checked on every changed route.
- [ ] 390, 768, and 1440 px screenshots are attached for EN and TR.
- [ ] No protected screenshot baseline is changed.
- [ ] No new claim, price, date, logo, metric, or integration is added.
- [ ] The PR body has a `## Plan` section and this checklist.
```
