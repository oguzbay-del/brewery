// Thin public entry point for social card building.
// Keep one source of truth: layout in og-card-layout.mjs, route rules in og-routes.mjs.
import { CARD } from "./og-card-layout.mjs";

export { buildOgCardSvg, layoutTitle, CARD, COLORS, FONTS } from "./og-card-layout.mjs";
export { isCapabilityRoute } from "./og-routes.mjs";

export const CARD_WIDTH = CARD.width;
export const CARD_HEIGHT = CARD.height;
