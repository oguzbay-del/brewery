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
  chooseRecipe: string;
  recipesLoading: string;
  recipesEmpty: string;
  recipesError: string;
  approvedVersion: (recipe: string) => string;
  draftVersion: (recipe: string) => string;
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
  recipeVersion: 'Recipe',
  chooseRecipe: 'Choose a recipe',
  recipesLoading: 'Loading recipes.',
  recipesEmpty: 'No recipes.',
  recipesError: 'Recipes could not be loaded.',
  approvedVersion: (recipe) => `${recipe} (approved)`,
  draftVersion: (recipe) => `${recipe} (draft)`,
  readyDate: 'Ready date',
  plan: 'Plan',
  brewDate: 'Brew date',
  fermentationDays: 'Fermentation days',
  conditioningDays: 'Conditioning days',
};

const tr: CalendarText = {
  title: 'Takvim',
  loading: 'Takvim yükleniyor.',
  error: 'Takvim yüklenemedi.',
  empty: 'Takvim kaydı yok.',
  retry: 'Tekrar dene',
  from: 'Başlangıç',
  to: 'Bitiş',
  planTitle: 'Geriye plan',
  recipeVersion: 'Tarif',
  chooseRecipe: 'Tarif seç',
  recipesLoading: 'Tarifler yükleniyor.',
  recipesEmpty: 'Tarif yok.',
  recipesError: 'Tarifler yüklenemedi.',
  approvedVersion: (recipe) => `${recipe} (onaylı)`,
  draftVersion: (recipe) => `${recipe} (taslak)`,
  readyDate: 'Hazır olma tarihi',
  plan: 'Planla',
  brewDate: 'Demleme tarihi',
  fermentationDays: 'Fermantasyon günü',
  conditioningDays: 'Olgunlaşma günü',
};

export function calendarText(): CalendarText {
  return resolveLocale() === 'tr' ? tr : en;
}
