# Web visual report

Run `npm run e2e:visual` to report geometry and axe findings for the Kit gallery and the current product routes. The command runs Chromium and Playwright WebKit in report mode.

The gallery overflow report also checks 390×844 and 320×568 phone viewports. These are overflow-only checks and capture no screenshots.

The gallery report covers the seven UIQ-10 viewports and the 320 px and 640 px reflow widths in Turkish. The gallery has no English text, so its report records the Turkish locale only.

The product route report covers E11 (`pane-rl`) and E15 (`pane-bs`) on the routed `/batches` screen. It tests Home and Business workspace fixtures against the existing GET batch list and summary endpoints. These labels identify test fixture profiles; they do not represent a mode field from the API. The fixtures use the Batch fields from OpenAPI and the summary shape returned by the server.

The route matrix covers seven viewports and both reflow widths, in the four themes and both locales. Geometry and axe run on the list and summary screens in Chromium and Playwright WebKit. Each cell has a JSON report. A screenshot is attached when a geometry or axe finding exists.

The route-state report captures loading, empty, error, permission, module-off, and read-only states for E11. It captures loading, error, permission, and read-only states for E15. The report attaches its E01–E64 coverage index. Each row has these fields: `screenKey`, `conceptPanel`, `applicableModes`, `platform` (`web`), `apiStatus`, `status`, `evidence` and `evidenceLink`. `apiStatus` is `connected` (the screen calls an existing endpoint), `unmapped` (the API dependency is not mapped or not connected) or `not-applicable`. `evidenceLink` is a repository path, or `null` when no evidence exists. A screen without a route has the status `gap`; a report does not mean that a screen is complete. E37 is not applicable to web because it is an Apple Watch screen.

The screenshot suite captures the Kit gallery and E11/E15 at 1366×1024 and 820×1180 in light and dark themes. The gallery capture uses Turkish. The route capture uses English and both workspace fixtures. The suite does not create or update baselines. Set `UIQ_VISUAL_COMPARE=1` only when the approved baseline files are available. Do not run `--update-snapshots` in a normal report run.

Playwright stores the HTML report in `playwright-report/`. CI installs the browsers. Do not run `playwright install` from a repository script.

After an opt-in Chromium run, package the per-cell JSON and named PNG artifacts with:

```sh
node e2e/visual/package-artifacts.mjs --browser chromium --webkit-status unavailable
```

The command reads `test-results/` and writes a self-contained
`test-results/uiq10c-portable-chromium/summary.json`,
`test-results/uiq10c-portable-chromium/manifest.json`, plus `reports/` and
`screenshots/`.
It does not create visual baselines. WebKit must be marked `unavailable` unless the
lockfile browser was actually run; the script never infers a WebKit result.
