import { resolveLocale, type Locale } from '../../i18n/catalog';

export interface StepEditText {
  add: string;
  addTitle: string;
  name: string;
  nameRequired: string;
  duration: string;
  durationInvalid: string;
  place: string;
  atStart: string;
  after: (step: string) => string;
  save: string;
  saving: string;
  cancel: string;
  added: string;
  order: string;
  orderDone: string;
  moveUp: (step: string) => string;
  moveDown: (step: string) => string;
  moved: (step: string, place: number) => string;
  stale: string;
  closed: string;
  forbidden: string;
  rejected: string;
  error: string;
}

const text: Record<Locale, StepEditText> = {
  en: {
    add: 'Add step',
    addTitle: 'Add a step to this batch',
    name: 'Step name',
    nameRequired: 'Enter a name of at most 200 characters.',
    duration: 'Planned duration (min, optional)',
    durationInvalid: 'Enter a duration above zero, at most 43,200 minutes.',
    place: 'Place in the brew day',
    atStart: 'At the start',
    after: (step) => `After ${step}`,
    save: 'Add',
    saving: 'Saving.',
    cancel: 'Cancel',
    added: 'Not in the plan',
    order: 'Change order',
    orderDone: 'Done',
    moveUp: (step) => `Move ${step} up`,
    moveDown: (step) => `Move ${step} down`,
    moved: (step, place) => `${step} is now step ${place}.`,
    stale: 'The steps changed in the meantime. The list is up to date now; try again.',
    closed: 'The batch is closed. The steps did not change.',
    forbidden: 'You do not have permission to change the steps.',
    rejected: 'The server did not accept these values.',
    error: 'The steps could not be changed. Try again.',
  },
  tr: {
    add: 'Adım ekle',
    addTitle: 'Bu partiye adım ekle',
    name: 'Adımın adı',
    nameRequired: 'En çok 200 karakterlik bir ad girin.',
    duration: 'Planlanan süre (dk, isteğe bağlı)',
    durationInvalid: 'Sıfırdan büyük, en çok 43.200 dakikalık bir süre girin.',
    place: 'Demleme günündeki yeri',
    atStart: 'En başta',
    after: (step) => `Şundan sonra: ${step}`,
    save: 'Ekle',
    saving: 'Kaydediliyor.',
    cancel: 'Vazgeç',
    added: 'Planda yok',
    order: 'Sırayı değiştir',
    orderDone: 'Bitti',
    moveUp: (step) => `Yukarı taşı: ${step}`,
    moveDown: (step) => `Aşağı taşı: ${step}`,
    moved: (step, place) => `${step} artık ${place}. adım.`,
    stale: 'Adımlar bu arada değişti. Liste yenilendi; tekrar deneyin.',
    closed: 'Parti kapalı. Adımlar değişmedi.',
    forbidden: 'Adımları değiştirme yetkiniz yok.',
    rejected: 'Sunucu bu değerleri kabul etmedi.',
    error: 'Adımlar değiştirilemedi. Tekrar deneyin.',
  },
};

export function stepEditText(locale: Locale = resolveLocale()): StepEditText {
  return text[locale];
}
