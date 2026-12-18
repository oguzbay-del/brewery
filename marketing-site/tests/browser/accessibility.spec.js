import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";

const routes = [
  "/",
  "/tr/",
  "/homebrewers/",
  "/breweries/",
  "/how-it-works/",
  "/technical-principles/",
  "/faq/",
  "/pricing/",
  "/get-started/",
  "/compare/",
  "/features/",
  "/features/recipe-design/",
  "/contact/",
  "/legal/",
  "/tr/contact/",
  "/tr/legal/",
  "/404.html",
  "/tr/404.html",
];
const viewports = [
  { name: "desktop", width: 1440 },
  { name: "mobile", width: 390 },
];

for (const route of routes) {
  for (const viewport of viewports) {
    test(`WCAG 2.2 AA automated audit: ${route} at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: 900 });
      await page.goto(route, { waitUntil: "domcontentloaded" });

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();

      const violations = results.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        nodes: violation.nodes.map((node) => ({
          target: node.target,
          summary: node.failureSummary,
        })),
      }));
      expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
    });
  }
}

test("keyboard users can reach the skip link and main content", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.keyboard.press("Tab");
  await expect(page.locator(".skip-link")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main-content$/);
});

test("mobile navigation can be opened with the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const menu = page.locator(".mobile-menu");
  await menu.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(menu).toHaveAttribute("open", "");
  await expect(menu.locator("nav")).toBeVisible();
});

test("FAQ disclosure can be opened with the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/faq/", { waitUntil: "domcontentloaded" });
  const firstDetails = page.locator(".audience-faq-item").first();
  const firstSummary = firstDetails.locator("summary");
  await firstSummary.focus();
  await page.keyboard.press("Enter");
  await expect(firstDetails).toHaveAttribute("open", "");
});

for (const route of ["/", "/homebrewers/", "/breweries/"]) {
  test(`narrow desktop layout proxy (720px) remains usable on ${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 720, height: 900 });
    // Measure after stylesheets load: images carry intrinsic width/height (CLS), so pre-CSS layout is wider.
    await page.goto(route, { waitUntil: "load" });
    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
    }));
    expect(dimensions.document).toBeLessThanOrEqual(720);
    expect(dimensions.body).toBeLessThanOrEqual(720);
  });
}


for (const route of ["/homebrewers/", "/breweries/", "/how-it-works/"]) {
  test(`scrollable table region has a visible keyboard focus indicator on ${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(route, { waitUntil: "domcontentloaded" });
    let foundRegion = false;
    let focusStyle = null;
    for (let index = 0; index < 40; index += 1) {
      await page.keyboard.press("Tab");
      const focused = await page.evaluate(() => {
        const element = document.activeElement;
        const style = getComputedStyle(element);
        return {
          isRegion: element?.classList?.contains("role-table-wrap") ?? false,
          outlineStyle: style.outlineStyle,
          outlineWidth: style.outlineWidth,
        };
      });
      if (focused.isRegion) {
        foundRegion = true;
        focusStyle = focused;
        break;
      }
    }
    expect(foundRegion, `Keyboard can reach the scrollable table on ${route}`).toBeTruthy();
    expect(focusStyle.outlineStyle).toBe("solid");
    expect(Number.parseFloat(focusStyle.outlineWidth)).toBeGreaterThanOrEqual(3);
  });
}

test("reduced-motion preference disables smooth scrolling", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const scrollBehavior = await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
  expect(scrollBehavior).toBe("auto");
});

for (const { route, regionName, caption } of [
  {
    route: "/technical-principles/",
    regionName: "Scrollable equipment calibration record diagram",
    caption: "Swipe or scroll to inspect the example record model",
  },
  {
    route: "/tr/technical-principles/",
    regionName: "Kaydırılabilir ekipman kalibrasyon kaydı diyagramı",
    caption: "Örnek kayıt modelini incelemek için kaydırın",
  },
]) {
  test(`calibration diagram keeps its figure and scrolls with the keyboard on ${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(route, { waitUntil: "domcontentloaded" });

    const region = page.getByRole("region", { name: regionName });
    const figure = page.getByRole("figure").filter({ has: region });
    await expect(figure.locator(":scope > figcaption")).toHaveText(caption);
    await expect(region.getByRole("img")).toBeVisible();
    await expect(region).toHaveAttribute("tabindex", "0");

    await region.focus();
    await expect(region).toBeFocused();
    await expect(region).toHaveCSS("outline-style", "solid");

    await page.keyboard.press("ArrowRight");
    await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  });
}
