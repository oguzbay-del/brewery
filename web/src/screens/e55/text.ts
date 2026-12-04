export type E55Locale = 'tr' | 'en';

export function e55Locale(): E55Locale {
  return document.documentElement.lang.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

const text = {
  en: {
    title: 'Operator view',
    description: 'The open production steps of the day.',
    tasks: 'Steps of the day',
    tasksEmpty: 'No open steps for this day.',
    tanks: 'Tanks',
    tanksEmpty: 'Tank data is not available yet.',
    statusPending: 'Pending',
    statusRunning: 'Running',
    noTime: 'No time',
    loading: 'Loading…',
    errorTitle: 'The steps could not be loaded.',
    forbiddenTitle: 'You do not have permission to see the production steps.',
    retry: 'Try again',
  },
  tr: {
    title: 'Operatör görünümü',
    description: 'Günün açık üretim adımları.',
    tasks: 'Günün adımları',
    tasksEmpty: 'Bu gün için açık adım yok.',
    tanks: 'Tanklar',
    tanksEmpty: 'Tank verisi henüz yok.',
    statusPending: 'Bekliyor',
    statusRunning: 'Sürüyor',
    noTime: 'Saat yok',
    loading: 'Yükleniyor…',
    errorTitle: 'Adımlar yüklenemedi.',
    forbiddenTitle: 'Üretim adımlarını görme yetkiniz yok.',
    retry: 'Tekrar dene',
  },
};

export type E55Text = (typeof text)['en'];

export function e55Text(locale: E55Locale = e55Locale()): E55Text {
  return text[locale];
}
