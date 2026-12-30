import type { FeatureModule } from "./features";

/**
 * WP-06 icon set.
 *
 * The icon files live in `public/icons/`. They are copies of the pinned Lucide
 * release, normalised once (see `public/icons/README.md`). This file holds the
 * name list and the one-to-one mapping: one icon per feature, one icon per
 * module (DS v2 sections 6 and 7).
 *
 * Icons are language neutral, so there is no Turkish twin of this file. EN and
 * TR pages read the same mapping.
 */

/** Every icon file in `public/icons/`, without the `.svg` extension. */
export const ICON_NAMES = [
  "activity",
  "arrow-left-right",
  "arrow-right",
  "arrow-up-right",
  "bar-chart-3",
  "badge-check",
  "book-open",
  "bot",
  "boxes",
  "calculator",
  "calendar-days",
  "check",
  "chevron-down",
  "droplets",
  "external-link",
  "factory",
  "flask-conical",
  "gauge",
  "landmark",
  "layers",
  "link",
  "lock-keyhole",
  "package",
  "pie-chart",
  "plus",
  "radio",
  "shield-check",
  "timer",
  "user-check",
  "users",
  "wifi",
  "workflow",
] as const;

export type IconName = (typeof ICON_NAMES)[number];

/** One icon per feature page. Keys are the feature slugs. */
export const featureIcons: Record<string, IconName> = {
  "recipe-design": "book-open",
  "brewing-calculations": "calculator",
  "water-mash-yeast": "droplets",
  "brew-day": "timer",
  "fermentation-monitoring": "activity",
  "equipment-calibration": "gauge",
  "planning-scheduling": "calendar-days",
  "inventory-costing": "package",
  "production-management": "factory",
  "quality-laboratory": "flask-conical",
  "packaging-compliance": "shield-check",
  "team-notifications": "users",
  "connected-devices": "wifi",
  "connect-your-ai-agent": "bot",
  "imports-exports-tools": "arrow-left-right",
  "platform-security-data": "lock-keyhole",
  "analytics-reports": "bar-chart-3",
};

/** One icon per module card. Keys are the module ids. */
export const moduleIcons: Record<FeatureModule, IconName> = {
  core: "layers",
  devices: "radio",
  stock: "boxes",
  production: "workflow",
  quality: "badge-check",
  "cost-reports": "pie-chart",
  "tax-compliance": "landmark",
  team: "user-check",
  connections: "link",
};

/** Icons used by the shared interface, not tied to a feature or a module. */
export const interfaceIcons: Record<
  "next" | "open" | "confirm" | "add" | "expand",
  IconName
> = {
  next: "arrow-right",
  open: "arrow-up-right",
  confirm: "check",
  add: "plus",
  expand: "chevron-down",
};

/** Icon name for a feature slug. Throws so a missing mapping fails the build. */
export function featureIcon(slug: string): IconName {
  const name = featureIcons[slug];
  if (!name) throw new Error(`icons.ts: no icon mapped for feature "${slug}"`);
  return name;
}

/** Icon name for a module id. */
export function moduleIcon(id: FeatureModule): IconName {
  const name = moduleIcons[id];
  if (!name) throw new Error(`icons.ts: no icon mapped for module "${id}"`);
  return name;
}
