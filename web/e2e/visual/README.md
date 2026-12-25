# Web visual report

Run `npm run e2e:visual` to report geometry and axe findings for the Kit gallery and the current product routes. The command runs Chromium and Playwright WebKit in report mode.

The gallery report covers the seven UIQ-10 viewports and the 320 px and 640 px reflow widths in Turkish. The gallery has no English text, so its report records the Turkish locale only.

The product route report covers E11 (`pane-rl`) and E15 (`pane-bs`) on the routed `/batches` screen. It tests Home and Business workspace fixtures against the existing GET batch list and summary endpoints. These labels identify test fixture profiles; they do not represent a mode field from the API. The fixtures use the Batch fields from OpenAPI and the summary shape returned by the server.

The route matrix covers seven viewports and both reflow widths, in the four themes and both locales. Geometry and axe run on the list and summary screens in Chromium and Playwright WebKit. Each cell has a JSON report. A screenshot is attached when a geometry or axe finding exists.

The route-state report captures loading, empty, error, permission, module-off, and read-only states for E11. It captures loading, error, permission, and read-only states for E15. The report attaches its E01–E64 coverage index. A missing route is `missing` with a reason; a report does not mean that a screen is complete. E37 is not applicable to web because it is an Apple Watch screen.

`screen-report.spec.ts` opens each other routed screen from the table in `screens/` (one file for each area). Each case uses a real route, mock answers that are checked against the OpenAPI response schemas, and a readiness check of its own. A request without a mock answer fails the case. It covers the ready state in each applicable mode, and the empty and error states where the screen has them, in Turkish and English. The ready state runs in Chromium at 400, 768 and 1280 px, light and dark. The empty and error states (Chromium only) and the ready state in WebKit run at 400 px light and 1280 px dark. This matrix is smaller than the E11/E15 matrix, to keep the added run time of the job below 10 minutes. Each case attaches `screen-findings.json` with geometry, axe and 44 px tap target findings; findings do not fail the run. A screen without a web route stays `missing` with a reason.

The screenshot suite captures the Kit gallery and E11/E15 at 1366×1024 and 820×1180 in light and dark themes. The gallery capture uses Turkish. The route capture uses English and both workspace fixtures. The suite does not create or update baselines. Set `UIQ_VISUAL_COMPARE=1` only when the approved baseline files are available. Do not run `--update-snapshots` in a normal report run.

Playwright stores the HTML report in `playwright-report/`. CI installs the browsers. Do not run `playwright install` from a repository script.
