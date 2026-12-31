import type { Locale } from '../../i18n/catalog';

export interface BellText {
  title: string;
  unread: (count: string) => string;
  empty: string;
  error: string;
  viewAll: string;
}

const texts: Record<Locale, BellText> = {
  en: {
    title: 'Notifications',
    unread: (count) => `Notifications, ${count} unread`,
    empty: 'No current notifications.',
    error: 'Notifications could not be loaded.',
    viewAll: 'Open all notifications',
  },
  tr: {
    title: 'Bildirimler',
    unread: (count) => `Bildirimler, ${count} okunmamış`,
    empty: 'Güncel bildirim yok.',
    error: 'Bildirimler yüklenemedi.',
    viewAll: 'Tüm bildirimleri aç',
  },
};

export function bellText(locale: Locale): BellText {
  return texts[locale];
}
