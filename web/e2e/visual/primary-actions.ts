import type { Page } from '@playwright/test';

/**
 * Names of the visible primary buttons when a layer shows more than one. The page is one layer and
 * each dialog is one layer, because an open dialog makes the page behind it inert.
 */
export async function extraPrimaryActions(page: Page): Promise<string[]> {
  return page.locator('[data-variant="primary"]').evaluateAll((elements) => {
    const layers = new Map<Element | null, string[]>();
    for (const element of elements) {
      const box = element.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1 || element.closest('[inert]')) continue;
      const layer = element.closest('[role="dialog"], [role="alertdialog"]');
      const name = (element.textContent ?? '').replace(/\s+/g, ' ').trim();
      layers.set(layer, [...(layers.get(layer) ?? []), name]);
    }
    return [...layers.values()].filter((names) => names.length > 1).flat();
  });
}
