import { expect, test } from '@playwright/test';
import { ROUTE_REPORT_ENV, attachJsonReport } from './route-fixtures';
import { SCREEN_COVERAGE } from './screen-coverage';
import { SCREENS } from './screens';
import {
  FULL_CELLS,
  ONE_PRIMARY_RULE,
  SHORT_CELLS,
  buildCases,
  expectScreen,
  installScreenMocks,
  reportCells,
} from './screens/harness';

/**
 * Table-driven report of the routed product screens (#802). Each case opens a real route with
 * contract-valid mock data in one locale, proves that the screen is open, and then reports
 * geometry, axe and 44 px tap targets. Ready states in Chromium: 400, 768 and 1280 px in the
 * light and dark themes. Empty and error states, and WebKit (ready states only): 400 px light and
 * 1280 px dark.
 * A request without a mock answer, a mock outside the contract or a screen that is not ready
 * fails the test. More than one primary action also fails it. Other findings do not.
 */
const CASES = buildCases(SCREENS);
/** E11 and E15 have their own report (`route-report.spec.ts`). */
const OWN_REPORT = ['E11', 'E15'];

test.describe('product screen report', () => {
  if (process.env[ROUTE_REPORT_ENV] !== '1') return;

  test.setTimeout(60_000);
  test.use({ reducedMotion: 'reduce', deviceScaleFactor: 1 });
  test.describe.configure({ mode: 'parallel' });

  test('covers each screen that the coverage index marks as reported', () => {
    const opened = new Set([...OWN_REPORT, ...SCREENS.map((screen) => screen.key)]);
    expect([...opened].sort()).toEqual(
      SCREEN_COVERAGE.filter((entry) => entry.status === 'reported').map(
        (entry) => entry.screenKey,
      ),
    );
  });

  for (const current of CASES) {
    for (const locale of ['tr', 'en'] as const) {
      test(`${current.id}__${locale}`, async ({ page, browserName }, testInfo) => {
        const webkit = browserName === 'webkit';
        test.skip(webkit && current.state !== 'ready', 'WebKit opens the ready states only.');
        const cells = current.state === 'ready' && !webkit ? FULL_CELLS : SHORT_CELLS;
        await page.clock.setFixedTime(new Date('2026-11-30T09:00:00.000Z'));
        await page.addInitScript(
          (value) => window.localStorage.setItem('demleme.locale', value),
          locale,
        );
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
        await page.setViewportSize({ width: 1280, height: 900 });
        const mock = await installScreenMocks(page, current);
        await page.goto(`/#${current.screen.hash}`);
        await current.screen.open?.(page, locale);
        await expectScreen(page, current, locale);

        const findings = await reportCells(page, testInfo, cells);
        // The job log is the record that a session without the artifacts can read.
        for (const { rule, element, cells: seen } of findings) {
          console.log(
            `[finding] ${current.screen.key} ${current.state} ${locale} ${browserName} ${rule} | ${element} | ${seen.join(' ')}`,
          );
        }
        await attachJsonReport(testInfo, 'screen-findings.json', {
          screen: current.screen.key,
          state: current.state,
          mode: current.mode,
          locale,
          findings,
        });

        expect(
          findings.filter((finding) => finding.rule === ONE_PRIMARY_RULE),
          'more than one primary action',
        ).toEqual([]);
        expect(mock.unmatched, 'requests without a mock answer').toEqual([]);
        expect(mock.violations, 'mock answers outside the contract').toEqual([]);
        if (current.state === 'error') {
          expect(mock.requests).toContain(current.screen.error?.request);
        }
      });
    }
  }
});
