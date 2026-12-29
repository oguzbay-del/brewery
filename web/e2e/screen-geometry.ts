import type { Page } from '@playwright/test';
import { collectGeometryFindings as collect, type GeometryReport } from './visual/geometry';

/**
 * Geometry of an app screen. React Aria keeps an off-screen native select for form autofill
 * behind each Kit SelectField (the shell header has two). The collector reads it as a visible
 * control, so take it out of the layout first. The visible trigger is still checked.
 */
export async function collectGeometryFindings(page: Page): Promise<GeometryReport> {
  await page.addStyleTag({
    content: '[data-testid="hidden-select-container"] { display: none !important; }',
  });
  return collect(page);
}
