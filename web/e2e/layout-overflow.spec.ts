import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Browser proof of "Yerleşim ve taşma" (tasarim-sistemi/README.md, #1879): each main screen in
// Turkish at 768 px and at 1280 px with 150% and 200% zoom. The API stub makes its answers from
// the OpenAPI file, with long Turkish text. LAYOUT_SHOTS=<folder> keeps a picture of each screen.

interface Schema {
  $ref?: string;
  type?: string | string[];
  format?: string;
  enum?: unknown[];
  const?: unknown;
  properties?: Record<string, Schema>;
  additionalProperties?: Schema | boolean;
  items?: Schema;
  allOf?: Schema[];
  anyOf?: Schema[];
  oneOf?: Schema[];
  minimum?: number;
  maximum?: number;
}

interface Spec {
  paths: Record<
    string,
    Record<
      string,
      {
        responses?: Record<
          string,
          { content?: Record<string, { schema: Schema; example?: unknown }> }
        >;
      }
    >
  >;
  components: { schemas: Record<string, Schema> };
}

const spec = JSON.parse(
  readFileSync(new URL('../../sozlesme/openapi/openapi.json', import.meta.url), 'utf8'),
) as Spec;

const id = '12345678-1234-4234-8234-123456789abc';
const longName = 'Kışlık İsli Buğday Birası Özel Fermantasyon Denemesi';

function sample(schema: Schema, key: string, depth: number): unknown {
  if (schema.$ref) {
    const target = spec.components.schemas[schema.$ref.split('/').pop() ?? ''];
    return target ? sample(target, key, depth) : null;
  }
  if (schema.const !== undefined) return schema.const;
  if (schema.enum) return schema.enum.find((value) => value !== null);
  if (schema.allOf) {
    return Object.assign(
      {},
      ...schema.allOf.map((part) => sample(part, key, depth) as object),
    ) as object;
  }
  const union = schema.oneOf ?? schema.anyOf;
  if (union) {
    const first = union.find((part) => part.type !== 'null');
    return first ? sample(first, key, depth) : null;
  }
  const type = Array.isArray(schema.type)
    ? schema.type.find((value) => value !== 'null')
    : (schema.type ?? (schema.properties ? 'object' : undefined));
  switch (type) {
    case 'object': {
      if (depth > 5) return {};
      return Object.fromEntries(
        Object.entries(schema.properties ?? {}).map(([name, value]) => [
          name,
          sample(value, name, depth + 1),
        ]),
      );
    }
    case 'array':
      if (depth > 5 || !schema.items) return [];
      return [sample(schema.items, key, depth + 1), sample(schema.items, key, depth + 1)];
    case 'integer':
    case 'number': {
      const value = key === 'version' || key === 'number' ? 3 : 1234.5;
      const high = schema.maximum ?? value;
      const low = schema.minimum ?? 0;
      const bounded = Math.max(low, Math.min(high, value));
      return type === 'integer' ? Math.round(bounded) : bounded;
    }
    case 'boolean':
      return false;
    case 'string':
      if (schema.format === 'uuid' || /(^|_)id$/.test(key)) return id;
      if (schema.format === 'date-time' || /_at$/.test(key)) return '2026-12-01T08:00:00Z';
      if (schema.format === 'date' || /_(date|on)$/.test(key)) return '2026-12-01';
      if (key === 'timezone') return 'Europe/Istanbul';
      if (key === 'currency') return 'USD';
      if (/code|serial|sku|number/.test(key)) return 'LOT-2026-000123-KIŞ';
      return longName;
    default:
      return null;
  }
}

const operations = Object.entries(spec.paths).map(([path, methods]) => ({
  pattern: new RegExp(`^${path.replaceAll(/\{[^}]+\}/g, '[^/]+')}$`),
  fixed: path.replaceAll(/\{[^}]+\}/g, '').length,
  methods,
}));
operations.sort((first, second) => second.fixed - first.fixed);

const permissions = [
  'batch.record',
  'billing.manage',
  'container.status',
  'recipe.approve',
  'recipe.edit',
  'reports.export',
  'users.manage',
  'workspace.manage',
];

const overrides: Record<string, unknown> = {
  '/v1/me/session': {
    session: { csrf_token: 'token' },
    user: { id },
    workspaces: [{ id, name: longName, mode: 'business', role: 'owner', permissions }],
  },
  '/v1/meta': {
    modules: ['core', 'production', 'stock', 'team'].map((module) => ({
      id: module,
      enabled: true,
      read_only: false,
    })),
  },
};

/** An example of the OpenAPI file, with the test ids and long names. */
function stretch(value: unknown, key: string): unknown {
  if (Array.isArray(value)) return value.map((item) => stretch(item, key));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [name, stretch(item, name)]),
    );
  }
  if (typeof value !== 'string') return value;
  if (/(^|_)id$/.test(key)) return id;
  return /(^|_)name$|^title$/.test(key) ? longName : value;
}

function answer(path: string): unknown {
  if (path in overrides) return overrides[path];
  const operation = operations.find((candidate) => candidate.pattern.test(path));
  const content = operation?.methods['get']?.responses?.['200']?.content?.['application/json'];
  if (!content) return undefined;
  const body =
    content.example !== undefined ? stretch(content.example, '') : sample(content.schema, '', 0);
  if (body && typeof body === 'object' && 'next_cursor' in body) {
    return { ...body, next_cursor: null };
  }
  return body;
}

async function stub(page: Page) {
  await page.addInitScript(() => {
    // about:blank between two routes has no storage.
    if (location.protocol !== 'about:') localStorage.setItem('demleme.locale', 'tr');
  });
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const body =
      request.method() === 'GET' ? answer(new URL(request.url()).pathname) : (undefined as unknown);
    return body === undefined
      ? route.fulfill({ status: 404, json: { code: 'not_found' } })
      : route.fulfill({ json: body, headers: { etag: '"1"' } });
  });
}

const groups: Record<string, string[]> = {
  'home and settings': [
    '/',
    '/settings',
    '/settings/data',
    '/settings/account-deletion',
    '/settings/connected-apps',
    '/settings/alert-rules',
    '/settings/equipment',
    '/settings/devices',
    '/settings/package-types',
    '/settings/subscription',
    '/settings/invite',
    '/settings/audit',
    '/settings/notifications',
    '/settings/security',
    '/signin',
    `/invite/${id}`,
    `/oauth/consent/${id}`,
    '/access/invitations',
    '/help',
    '/notifications',
    '/search',
    '/today',
    '/today/layout',
    '/approvals',
  ],
  recipes: [
    '/recipes',
    '/recipes/new',
    '/recipes/new/alternative',
    `/recipes/compare?versionId=${id}&otherVersionId=${id}`,
    `/recipes/${id}`,
    `/recipes/${id}/start-batch`,
    `/recipes/${id}/scale`,
    `/recipes/${id}/water`,
    `/recipes/${id}/explanation`,
    `/recipes/${id}/boil`,
    `/recipes/${id}/calculation`,
    '/recipes/mash',
    '/import',
    '/tools',
    `/style-guides/compare?bjcpGuideId=${id}&baGuideId=${id}`,
    '/fermentation-profiles',
    '/ingredients/new',
    '/water-reports',
  ],
  'batches, production and stock': [
    '/batches',
    `/batches/${id}/fermentation`,
    `/batches/${id}/quality`,
    `/batches/${id}/paper`,
    `/batches/${id}/deviations`,
    '/calendar',
    '/stock',
    '/stock/inventory',
    '/stock/receiving',
    '/stock/trace',
    `/lots/${id}/traceability?name=LOT-2026-000123`,
    '/containers',
    `/containers/${id}/label`,
    '/production',
    '/production/tank-tour',
    '/production/cip',
    '/operator',
    '/vessels/moves',
    `/vessels/${id}`,
    '/yeast',
    '/reports',
    '/calibration',
  ],
};

const variants = [
  { name: '768', width: 768, height: 1024, scale: 1 },
  { name: '1280-zoom150', width: 853, height: 600, scale: 1.5 },
  { name: '1280-zoom200', width: 640, height: 400, scale: 2 },
] as const;

/** Layout defects of the open page, measured in the browser. */
function measure(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const root = document.documentElement;
    const width = root.clientWidth;
    const name = (element: Element) =>
      `${element.tagName.toLowerCase()}.${element.getAttribute('class') ?? ''} "${(
        element.textContent ?? ''
      )
        .trim()
        .slice(0, 50)}"`;
    const shown = (element: Element) => {
      const box = element.getBoundingClientRect();
      return (
        box.width > 1 &&
        box.height > 1 &&
        element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
        // Visually hidden helpers of React Aria and the skip link.
        !element.closest('[data-testid="hidden-select-container"], [data-a11y-ignore]') &&
        box.bottom > 0
      );
    };
    /** The nearest ancestor that scrolls on the x axis. */
    const scroller = (element: Element) => {
      for (let node = element.parentElement; node && node !== document.body;) {
        const overflow = getComputedStyle(node).overflowX;
        if (overflow === 'auto' || overflow === 'scroll') return node;
        node = node.parentElement;
      }
      return null;
    };

    if (root.scrollWidth > width + 1) {
      const widest = [...document.querySelectorAll('body *')].filter(
        (element) =>
          shown(element) &&
          element.getBoundingClientRect().right > width + 1 &&
          !scroller(element) &&
          ![...element.children].some((child) => child.getBoundingClientRect().right > width + 1),
      );
      found.push(
        `page scrolls sideways by ${root.scrollWidth - width}px: ${widest
          .slice(0, 3)
          .map(name)
          .join(' | ')}`,
      );
    }

    const controls = document.querySelectorAll(
      'button, [role="tab"], [role="radio"], summary, a[href], label, th',
    );
    for (const control of controls) {
      if (!shown(control)) continue;
      const box = control.getBoundingClientRect();
      // The text must stay inside its control.
      const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!node.textContent?.trim() || !parent || !shown(parent)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const spill = [...range.getClientRects()].some(
          (rect) => rect.left < box.left - 2 || rect.right > box.right + 2,
        );
        if (spill) {
          found.push(`text spills out of ${name(control)}`);
          break;
        }
      }
      // No ancestor may cut the control. A scroll container keeps it reachable.
      for (let node: Element | null = control; node && node !== document.body;) {
        const style = getComputedStyle(node);
        if (style.overflowX === 'auto' || style.overflowX === 'scroll') break;
        const own = node.getBoundingClientRect();
        const cuts = style.overflowX === 'hidden' || style.overflowX === 'clip';
        if (
          cuts &&
          ((node === control && node.scrollWidth > node.clientWidth + 1) ||
            box.left < own.left - 1 ||
            box.right > own.right + 1)
        ) {
          found.push(`clipped by ${name(node)}: ${name(control)}`);
          break;
        }
        node = node.parentElement;
      }
    }

    // A closed select cuts a long choice without a sign.
    for (const select of document.querySelectorAll('select')) {
      if (!shown(select)) continue;
      const probe = select.cloneNode(false) as HTMLSelectElement;
      const chosen = select.selectedOptions[0];
      if (!chosen) continue;
      probe.append(chosen.cloneNode(true));
      probe.style.cssText = 'position:absolute;visibility:hidden;width:max-content;min-width:0';
      select.parentElement?.append(probe);
      const need = probe.getBoundingClientRect().width;
      probe.remove();
      // A select that fills its column has no more room; the open list shows the full choice.
      const column = select.parentElement;
      const style = column ? getComputedStyle(column) : null;
      const room =
        column && style
          ? column.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
          : 0;
      const own = select.getBoundingClientRect().width;
      if (need > own + 2 && own < room - 2) {
        found.push(`select cuts its choice: ${name(select)} needs ${Math.round(need)}px`);
      }
    }

    // A table that is wider than its place must scroll in its own container.
    for (const table of document.querySelectorAll('table')) {
      if (!shown(table)) continue;
      const frame = scroller(table);
      const box = (frame ?? table).getBoundingClientRect();
      const place = (frame ?? table).parentElement?.getBoundingClientRect();
      if (box.right > width + 1 || (place && box.right > place.right + 1)) {
        found.push(`table is wider than its place: ${name(table)}`);
      }
    }

    // A column that is too narrow must not break a word between its letters.
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest('option, select, style, script') || !shown(parent)) continue;
      for (const word of (node.textContent ?? '').matchAll(/[^\s\-/·_.@]+/g)) {
        if (word[0].length > 20) continue;
        const range = document.createRange();
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
        if (lines.size > 1) {
          found.push(`word "${word[0]}" breaks inside ${name(parent)}`);
          break;
        }
      }
    }

    // A floating bar must not cover content at the end of the page.
    window.scrollTo(0, root.scrollHeight);
    const content = [...document.querySelectorAll('main *')].filter(
      (element) =>
        shown(element) &&
        [...element.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
        ),
    );
    for (const bar of document.querySelectorAll('body *')) {
      const position = getComputedStyle(bar).position;
      if ((position !== 'fixed' && position !== 'sticky') || !shown(bar)) continue;
      if (bar.closest('table, [role="dialog"]')) continue;
      const a = bar.getBoundingClientRect();
      const covered = content.find((element) => {
        if (bar.contains(element) || element.contains(bar)) return false;
        const b = element.getBoundingClientRect();
        return (
          a.left < b.right - 1 &&
          b.left < a.right - 1 &&
          a.top < b.bottom - 1 &&
          b.top < a.bottom - 1
        );
      });
      if (covered) found.push(`floating ${name(bar)} covers ${name(covered)}`);
    }
    window.scrollTo(0, 0);
    return [...new Set(found)];
  });
}

/** Screens whose native controls must be at least 44 px high (`--tap-min`). */
const tapRoutes = new Set([
  '/',
  '/stock',
  '/settings/devices',
  '/settings/equipment',
  '/settings/alert-rules',
  '/settings/package-types',
  '/settings/notifications',
  '/calendar',
  `/recipes/${id}/start-batch`,
  '/calibration',
  '/operator',
  '/ingredients/new',
]);

/** Buttons and fields of the open screen that are lower than a tap target. */
function lowControls(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll(
        'main :is(button, select, textarea, input:not([type="checkbox"], [type="radio"], [type="hidden"]))',
      ),
    ]
      .filter((element) => {
        const box = element.getBoundingClientRect();
        return (
          box.width > 1 &&
          box.height > 1 &&
          box.height < 43.5 &&
          !element.closest('[data-testid="hidden-select-container"]')
        );
      })
      .map(
        (element) =>
          `lower than 44px: ${element.tagName.toLowerCase()} "${(
            element.textContent ||
            (element.getAttribute('type') ?? '')
          )
            .trim()
            .slice(0, 40)}"`,
      ),
  );
}

const shots = process.env['LAYOUT_SHOTS'];

for (const variant of variants) {
  test.describe(variant.name, () => {
    test.use({
      viewport: { width: variant.width, height: variant.height },
      deviceScaleFactor: variant.scale,
    });
    for (const [group, routes] of Object.entries(groups)) {
      test(`${group} fit at ${variant.name}`, async ({ page }) => {
        test.setTimeout(150_000);
        await stub(page);
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        for (const route of routes) {
          await page.goto('about:blank');
          await page.goto(`/#${route}`);
          await expect.soft(page.locator('main h1, main h2').first(), route).toBeVisible();
          await page.waitForLoadState('networkidle');
          const defects = [
            ...(await measure(page)),
            ...(tapRoutes.has(route) ? await lowControls(page) : []),
          ];
          expect.soft(defects, `${route} at ${variant.name}`).toEqual([]);
          expect.soft(errors.splice(0), `${route} page errors`).toEqual([]);
          if (shots) {
            const slug = route.split('?')[0]?.replaceAll(id, 'id').replaceAll('/', '_');
            await page.screenshot({
              path: `${shots}/${variant.name}/${slug || '_'}.png`,
              fullPage: true,
              scale: 'css',
              animations: 'disabled',
            });
          }
        }
      });
    }
  });
}
