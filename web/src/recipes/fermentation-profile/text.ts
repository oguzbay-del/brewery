import { resolveLocale } from '../../i18n/catalog';

export interface FermentationProfileText {
  title: string;
  subtitle: string;
  loading: string;
  error: string;
  retry: string;
  empty: string;
  create: string;
  edit: string;
  select: string;
  selected: string;
  profileName: string;
  notes: string;
  steps: string;
  stepName: string;
  temperature: string;
  duration: string;
  ramp: string;
  addStep: string;
  removeStep: string;
  moveUp: string;
  moveDown: string;
  save: string;
  cancel: string;
  saving: string;
  stale: string;
  denied: string;
  writeUnavailable: string;
  invalid: string;
  saved: string;
}

const en: FermentationProfileText = {
  title: 'Fermentation profiles',
  subtitle: 'Edit ordered temperature steps for a fermentation profile.',
  loading: 'Loading fermentation profiles.',
  error: 'Fermentation profiles could not be loaded.',
  retry: 'Retry',
  empty: 'No fermentation profiles.',
  create: 'Create profile',
  edit: 'Edit',
  select: 'Select',
  selected: 'Selected',
  profileName: 'Profile name',
  notes: 'Notes',
  steps: 'Temperature steps',
  stepName: 'Step name',
  temperature: 'Temperature (°C)',
  duration: 'Duration (minutes)',
  ramp: 'Ramp (minutes)',
  addStep: 'Add step',
  removeStep: 'Remove step',
  moveUp: 'Move step up',
  moveDown: 'Move step down',
  save: 'Save profile',
  cancel: 'Cancel',
  saving: 'Saving profile.',
  stale: 'The profile changed elsewhere. Reload it before you save.',
  denied: 'You do not have permission to change fermentation profiles.',
  writeUnavailable: 'Profile changes are unavailable in this workspace.',
  invalid: 'Enter a profile name and valid values for every step.',
  saved: 'Profile saved.',
};

const tr: FermentationProfileText = {
  title: 'Fermantasyon profilleri',
  subtitle: 'Bir fermantasyon profili için sirali sicaklik adimlarini duzenleyin.',
  loading: 'Fermantasyon profilleri yukleniyor.',
  error: 'Fermantasyon profilleri yuklenemedi.',
  retry: 'Tekrar dene',
  empty: 'Fermantasyon profili yok.',
  create: 'Profil olustur',
  edit: 'Duzenle',
  select: 'Sec',
  selected: 'Secili',
  profileName: 'Profil adi',
  notes: 'Notlar',
  steps: 'Sicaklik adimlari',
  stepName: 'Adim adi',
  temperature: 'Sicaklik (°C)',
  duration: 'Sure (dakika)',
  ramp: 'Gecis (dakika)',
  addStep: 'Adim ekle',
  removeStep: 'Adimi sil',
  moveUp: 'Adimi yukari tasi',
  moveDown: 'Adimi asagi tasi',
  save: 'Profili kaydet',
  cancel: 'Iptal',
  saving: 'Profil kaydediliyor.',
  stale: 'Profil baska bir yerde degisti. Kaydetmeden once yeniden yukleyin.',
  denied: 'Fermantasyon profillerini degistirme izniniz yok.',
  writeUnavailable: 'Bu calisma alaninda profil degisiklikleri kullanilamiyor.',
  invalid: 'Bir profil adi ve her adim icin gecerli degerler girin.',
  saved: 'Profil kaydedildi.',
};

export function fermentationProfileText(): FermentationProfileText {
  return resolveLocale() === 'tr' ? tr : en;
}
