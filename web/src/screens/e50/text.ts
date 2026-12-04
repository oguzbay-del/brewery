export type E50Locale = 'tr' | 'en';

export function e50Locale(): E50Locale {
  return document.documentElement.lang.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

const text = {
  en: {
    title: 'Lot traceability report',
    description: 'Find the containers that hold a stock lot.',
    search: 'Lot code',
    clear: 'Clear',
    table: 'Containers of the lot',
    direction: 'Status',
    reference: 'Container',
    quantity: 'Volume',
    date: 'Filled',
    statusFilled: 'Filled',
    statusOut: 'Out',
    summaryLabel: 'Lot',
    volumeUnit: 'L',
    loading: 'Loading…',
    promptTitle: 'Enter a lot code to see its containers.',
    notFoundTitle: 'No lot has this code.',
    emptyTitle: 'No container holds this lot.',
    errorTitle: 'The report could not be loaded.',
    forbiddenTitle: 'You do not have permission to see this report.',
    retry: 'Try again',
  },
  tr: {
    title: 'Lot izlenebilirlik raporu',
    description: 'Bir stok lotunu içeren kapları bulun.',
    search: 'Lot kodu',
    clear: 'Temizle',
    table: 'Lotun kapları',
    direction: 'Durum',
    reference: 'Kap',
    quantity: 'Hacim',
    date: 'Dolum',
    statusFilled: 'Dolu',
    statusOut: 'Çıkışta',
    summaryLabel: 'Lot',
    volumeUnit: 'L',
    loading: 'Yükleniyor…',
    promptTitle: 'Kapları görmek için bir lot kodu girin.',
    notFoundTitle: 'Bu koda sahip lot yok.',
    emptyTitle: 'Bu lotu içeren kap yok.',
    errorTitle: 'Rapor yüklenemedi.',
    forbiddenTitle: 'Bu raporu görme yetkiniz yok.',
    retry: 'Tekrar dene',
  },
};

export type E50Text = (typeof text)['en'];

export function e50Text(locale: E50Locale = e50Locale()): E50Text {
  return text[locale];
}
