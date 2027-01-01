import { resolveLocale, translate, type TextParams } from '../../i18n/catalog';
import { formatDay } from '../../i18n/dates';
import type { Notification } from './api';
import { isTradeNotice } from './tradeNotices';

/** Server text keys that the web catalog holds under `ui.`. */
const CATALOG_KEYS: Record<string, string> = {
  'notification.alert.threshold': 'ui.notification.alert.threshold',
};

export function catalogNotificationText(item: Notification): string {
  const locale = resolveLocale();
  if (isTradeNotice(item)) return tradeNoticeText(item, locale);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const params = Object.fromEntries(
    Object.entries(item.params as unknown as TextParams).map(([name, value]) => [
      name,
      typeof value === 'number' ? number.format(value) : value,
    ]),
  );
  return translate(CATALOG_KEYS[item.text_key] ?? item.text_key, locale, params);
}

/** The alert, then the number, the name and the day of the record. */
function tradeNoticeText(item: Notification, locale: ReturnType<typeof resolveLocale>): string {
  const { number, name, date, count, days } = item.params as unknown as Record<string, unknown>;
  const details = [
    number,
    name,
    typeof date === 'string' ? formatDay(date, locale) : null,
    typeof count === 'number' && typeof days === 'number'
      ? translate('ui.notification.keg_count', locale, { count, days })
      : null,
  ].filter((part) => typeof part === 'string' && part !== '');
  const title = translate(`ui.${item.text_key}`, locale);
  return details.length > 0 ? `${title}: ${details.join(' · ')}` : title;
}
