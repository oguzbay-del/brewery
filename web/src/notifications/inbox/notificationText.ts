import { resolveLocale, translate, type TextParams } from '../../i18n/catalog';
import type { Notification } from './api';

/** Server text keys that the web catalog holds under `ui.`. */
const CATALOG_KEYS: Record<string, string> = {
  'notification.alert.threshold': 'ui.notification.alert.threshold',
};

export function catalogNotificationText(item: Notification): string {
  const locale = resolveLocale();
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const params = Object.fromEntries(
    Object.entries(item.params as unknown as TextParams).map(([name, value]) => [
      name,
      typeof value === 'number' ? number.format(value) : value,
    ]),
  );
  return translate(CATALOG_KEYS[item.text_key] ?? item.text_key, locale, params);
}
