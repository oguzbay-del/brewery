# Web visual report

Run `npm run e2e:visual` to report geometry and axe findings for the Kit gallery. The product-route matrix is tracked in UIQ-10B and will join this command when that work is merged. The command runs Chromium and Playwright WebKit in report mode.

The gallery report covers the seven UIQ-10 viewports and the 320 px and 640 px reflow widths in Turkish. Each report is a Playwright attachment. A screenshot is attached when a geometry or axe finding exists.

The screenshot suite captures the Kit gallery at 1366×1024 and 820×1180 in light and dark themes. It does not create or update baselines. Set `UIQ_VISUAL_COMPARE=1` only when the approved baseline files are available. Do not run `--update-snapshots` in a normal report run.

Playwright stores the HTML report in `playwright-report/`. CI installs the browsers. Do not run `playwright install` from a repository script.
