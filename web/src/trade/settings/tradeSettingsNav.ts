import type { TradeSettingsLocale } from './texts';

/**
 * The navigation label of the trade settings. The shell text catalog holds the key
 * `ui.trade.settings.title`; this module holds the two texts of that key so that the label
 * stays with the feature.
 */
export const TRADE_SETTINGS_NAV_LABEL: Record<TradeSettingsLocale, string> = {
  tr: 'Ticaret ayarları',
  en: 'Trade settings',
};

/** The navigation label of the trade settings in one locale. */
export function tradeSettingsNavLabel(locale: TradeSettingsLocale): string {
  return TRADE_SETTINGS_NAV_LABEL[locale];
}
