import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './geometry';

test.use({ viewport: { width: 800, height: 600 } });

const BASE_CSS = `
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }

  html,
  body {
    margin: 0;
    padding: 0;
  }

  body {
    font-family: sans-serif;
    font-size: 14px;
  }

  .item {
    width: 50px;
    height: 10px;
    background: #ccc;
  }

  .data-table {
    border-collapse: collapse;
    margin: 20px;
  }

  .data-table td {
    padding: 0;
  }
`;

const fixture = (body: string): string => `<!doctype html>
<html>
  <head>
    <style>${BASE_CSS}</style>
  </head>
  <body>${body}</body>
</html>`;

test('returns no findings for a clean layout', async ({ page }) => {
  await page.setContent(
    fixture(`
      <main id="main" class="main-column">
        <h1>Title</h1>
        <p>Body text</p>
        <button id="action">Action</button>
      </main>
    `),
  );

  const report = await collectGeometryFindings(page);

  expect(report.findings).toEqual([]);
});

test('ignores ancestor and descendant interactive pairs', async ({ page }) => {
  await page.setContent(
    fixture(`
      <div
        id="parent"
        role="button"
        tabindex="0"
        style="width: 120px; height: 40px; background: #eee;"
      >
        <a id="child" href="#">Child</a>
      </div>
    `),
  );

  const report = await collectGeometryFindings(page);

  expect(report.findings).toEqual([]);
});

test('reports independent interactive overlaps', async ({ page }) => {
  await page.setContent(
    fixture(`
      <button
        id="left"
        style="position: absolute; left: 20px; top: 20px; width: 80px; height: 40px;"
      >
        Left
      </button>
      <button
        id="right"
        style="position: absolute; left: 60px; top: 20px; width: 80px; height: 40px;"
      >
        Right
      </button>
    `),
  );

  const report = await collectGeometryFindings(page);
  const overlapFindings = report.findings.filter(
    (finding) => finding.category === 'interactive-overlap',
  );

  expect(overlapFindings).toHaveLength(1);
  expect(overlapFindings[0]?.element?.id).toBe('left');
  expect(overlapFindings[0]?.relatedElements?.[0]?.id).toBe('right');
  expect(overlapFindings[0]?.overlapArea).toBeGreaterThan(0);
});

test('ignores hidden elements during overlap detection', async ({ page }) => {
  await page.setContent(
    fixture(`
      <button
        id="visible"
        style="position: absolute; left: 20px; top: 20px; width: 80px; height: 40px;"
      >
        Visible
      </button>
      <button
        id="display-none"
        style="display: none; position: absolute; left: 20px; top: 20px; width: 80px; height: 40px;"
      >
        Hidden
      </button>
      <button
        id="visibility-hidden"
        style="visibility: hidden; position: absolute; left: 20px; top: 20px; width: 80px; height: 40px;"
      >
        Hidden
      </button>
    `),
  );

  const report = await collectGeometryFindings(page);

  expect(report.findings).toEqual([]);
});

test('allows documented overlay contexts', async ({ page }) => {
  await page.setContent(
    fixture(`
      <button
        id="base-dialog"
        style="position: absolute; left: 20px; top: 20px; width: 60px; height: 30px;"
      >
        Base dialog
      </button>
      <div role="dialog" style="position: absolute; left: 20px; top: 20px;">
        <button id="dialog-action" style="width: 60px; height: 30px;">Dialog</button>
      </div>

      <button
        id="base-menu"
        style="position: absolute; left: 100px; top: 20px; width: 60px; height: 30px;"
      >
        Base menu
      </button>
      <div role="menu" style="position: absolute; left: 100px; top: 20px;">
        <button id="menu-action" style="width: 60px; height: 30px;">Menu</button>
      </div>

      <button
        id="base-listbox"
        style="position: absolute; left: 180px; top: 20px; width: 60px; height: 30px;"
      >
        Base listbox
      </button>
      <div role="listbox" style="position: absolute; left: 180px; top: 20px;">
        <button id="listbox-action" style="width: 60px; height: 30px;">Listbox</button>
      </div>

      <button
        id="base-overlay"
        style="position: absolute; left: 260px; top: 20px; width: 60px; height: 30px;"
      >
        Base overlay
      </button>
      <div data-overlay style="position: absolute; left: 260px; top: 20px;">
        <button id="overlay-action" style="width: 60px; height: 30px;">Overlay</button>
      </div>

      <button
        id="base-sticky"
        style="position: absolute; left: 340px; top: 20px; width: 60px; height: 30px;"
      >
        Base sticky
      </button>
      <div style="position: absolute; left: 340px; top: 20px; width: 60px; height: 30px;">
        <div data-sticky style="position: sticky; top: 0;">
          <button id="sticky-action" style="width: 60px; height: 30px;">Sticky</button>
        </div>
      </div>
    `),
  );

  const report = await collectGeometryFindings(page);

  expect(report.findings).toEqual([]);
});

test('reports horizontal document overflow and element out of viewport', async ({ page }) => {
  await page.setContent(
    fixture(`
      <div id="wide" style="width: 900px; height: 20px; background: #ddd;"></div>
    `),
  );

  const report = await collectGeometryFindings(page);
  const categories = report.findings.map((finding) => finding.category);

  expect(categories).toContain('document-horizontal-overflow');
  expect(
    report.findings.some(
      (finding) => finding.category === 'element-out-of-viewport' && finding.element?.id === 'wide',
    ),
  ).toBe(true);
});

test('does not treat vertical document scrolling as horizontal overflow', async ({ page }) => {
  await page.setContent(
    fixture(`
      <div id="tall" style="width: 100px; height: 1200px; background: #ddd;"></div>
    `),
  );

  const report = await collectGeometryFindings(page);

  expect(report.findings).toEqual([]);
});

test('reports clipped text', async ({ page }) => {
  await page.setContent(
    fixture(`
      <div
        id="clip"
        style="width: 80px; height: 20px; overflow: hidden; white-space: nowrap;"
      >
        A very long line of text
      </div>
    `),
  );

  const report = await collectGeometryFindings(page);
  const clippingFindings = report.findings.filter((finding) => finding.category === 'clipping');

  expect(clippingFindings).toHaveLength(1);
  expect(clippingFindings[0]?.element?.id).toBe('clip');
});

test('ignores intentional scroll regions for clipping', async ({ page }) => {
  await page.setContent(
    fixture(`
      <div
        id="scroll"
        data-scroll-region
        style="width: 80px; height: 20px; overflow: hidden; white-space: nowrap;"
      >
        A very long line of text
      </div>
    `),
  );

  const report = await collectGeometryFindings(page);
  const clippingFindings = report.findings.filter((finding) => finding.category === 'clipping');

  expect(clippingFindings).toEqual([]);
});

test('ignores ellipsis with an accessible full name', async ({ page }) => {
  await page.setContent(
    fixture(`
      <div
        id="named-ellipsis"
        aria-label="A very long line of text"
        style="width: 80px; height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;"
      >
        A very long line of text
      </div>
      <div
        id="unnamed-ellipsis"
        style="width: 80px; height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;"
      >
        A very long line of text
      </div>
    `),
  );

  const report = await collectGeometryFindings(page);
  const clippingFindings = report.findings.filter((finding) => finding.category === 'clipping');

  expect(clippingFindings).toHaveLength(1);
  expect(clippingFindings[0]?.element?.id).toBe('unnamed-ellipsis');
});

test('enforces alignment group tolerance at one CSS pixel', async ({ page }) => {
  await page.setContent(
    fixture(`
      <div id="main" class="main-column">
        <div class="item" style="margin-left: 20px;"></div>
        <div class="item" style="margin-left: 21px;"></div>
      </div>

      <table id="data-table" class="data-table">
        <tbody>
          <tr>
            <td>A</td>
            <td>B</td>
          </tr>
          <tr>
            <td>C</td>
            <td>D</td>
          </tr>
        </tbody>
      </table>
    `),
  );

  const report = await collectGeometryFindings(page, {
    alignmentGroups: [
      { name: 'main-column', selector: '#main > .item', edge: 'left' },
      { name: 'table', selector: '#data-table td:first-child', edge: 'left' },
    ],
  });

  expect(report.findings).toEqual([]);
});

test('reports alignment drift beyond one CSS pixel', async ({ page }) => {
  await page.setContent(
    fixture(`
      <div id="main" class="main-column">
        <div class="item" style="margin-left: 20px;"></div>
        <div class="item" style="margin-left: 22px;"></div>
      </div>

      <table id="data-table" class="data-table">
        <tbody>
          <tr>
            <td>A</td>
            <td>B</td>
          </tr>
          <tr>
            <td>C</td>
            <td>D</td>
          </tr>
        </tbody>
      </table>
    `),
  );

  const report = await collectGeometryFindings(page, {
    alignmentGroups: [
      { name: 'main-column', selector: '#main > .item', edge: 'left' },
      { name: 'table', selector: '#data-table td:first-child', edge: 'left' },
    ],
  });
  const alignmentFindings = report.findings.filter((finding) => finding.category === 'alignment');

  expect(alignmentFindings).toHaveLength(1);
  expect(alignmentFindings[0]).toMatchObject({
    group: 'main-column',
    deltaPx: 2,
  });
});
