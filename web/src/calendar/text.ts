import { resolveLocale } from '../i18n/catalog';

export interface CalendarText {
  title: string;
  loading: string;
  error: string;
  empty: string;
  retry: string;
  from: string;
  to: string;
  planTitle: string;
  recipeVersion: string;
  readyDate: string;
  plan: string;
  brewDate: string;
  fermentationDays: string;
  conditioningDays: string;
}

const en: CalendarText = {
  title: 'Calendar',
  loading: 'Loading calendar.',
  error: 'Calendar could not be loaded.',
  empty: 'No calendar entries.',
  retry: 'Retry',
  from: 'From',
  to: 'To',
  planTitle: 'Backward plan',
  recipeVersion: 'Recipe version ID',
  readyDate: 'Ready date',
  plan: 'Plan',
  brewDate: 'Brew date',
  fermentationDays: 'Fermentation days',
  conditioningDays: 'Conditioning days',
};

const tr: CalendarText = {
  title: 'Takvim',
  loading: 'Takvim yukleniyor.',
  error: 'Takvim yuklenemedi.',
  empty: 'Takvim kaydı yok.',
  retry: 'Tekrar dene',
  from: 'Baslangic',
  to: 'Bitis',
  planTitle: 'Geriye plan',
  recipeVersion: 'Tarif surum kimligi',
  readyDate: 'Hazir olma tarihi',
  plan: 'Planla',
  brewDate: 'Demleme tarihi',
  fermentationDays: 'Fermentasyon gunu',
  conditioningDays: 'Olgunlasma gunu',
};

export function calendarText(): CalendarText {
  return resolveLocale() === 'tr' ? tr : en;
}
