import { resolveLocale } from '../../i18n/catalog';

export interface FermentationProfileText {
  title: string;
  subtitle: string;
  loading: string;
  error: string;
  readDenied: string;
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
  retrySave: string;
  saveError: string;
  stale: string;
  reloadLatest: string;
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
  readDenied: 'You do not have permission to view fermentation profiles.',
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
  retrySave: 'Retry save',
  saveError: 'The profile could not be saved. Your changes are still here.',
  stale: 'The profile changed elsewhere. Reload it before you save.',
  reloadLatest: 'Reload latest profile',
  denied: 'You do not have permission to change fermentation profiles.',
  writeUnavailable: 'Profile changes are unavailable in this workspace.',
  invalid: 'Enter a profile name and valid values for every step.',
  saved: 'Profile saved.',
};

const tr: FermentationProfileText = {
  title: 'Fermantasyon profilleri',
  subtitle: 'Bir fermantasyon profili için sıralı sıcaklık adımlarını düzenleyin.',
  loading: 'Fermantasyon profilleri yükleniyor.',
  error: 'Fermantasyon profilleri yüklenemedi.',
  readDenied: 'Fermantasyon profillerini görüntüleme izniniz yok.',
  retry: 'Tekrar dene',
  empty: 'Fermantasyon profili yok.',
  create: 'Profil oluştur',
  edit: 'Düzenle',
  select: 'Seç',
  selected: 'Seçili',
  profileName: 'Profil adı',
  notes: 'Notlar',
  steps: 'Sıcaklık adımları',
  stepName: 'Adım adı',
  temperature: 'Sıcaklık (°C)',
  duration: 'Süre (dakika)',
  ramp: 'Geçiş (dakika)',
  addStep: 'Adım ekle',
  removeStep: 'Adımı sil',
  moveUp: 'Adımı yukarı taşı',
  moveDown: 'Adımı aşağı taşı',
  save: 'Profili kaydet',
  cancel: 'İptal',
  saving: 'Profil kaydediliyor.',
  retrySave: 'Kaydı tekrar dene',
  saveError: 'Profil kaydedilemedi. Değişiklikleriniz korunuyor.',
  stale: 'Profil başka bir yerde değişti. Kaydetmeden önce yeniden yükleyin.',
  reloadLatest: 'Güncel profili yeniden yükle',
  denied: 'Fermantasyon profillerini değiştirme izniniz yok.',
  writeUnavailable: 'Bu çalışma alanında profil değişiklikleri kullanılamıyor.',
  invalid: 'Bir profil adı ve her adım için geçerli değerler girin.',
  saved: 'Profil kaydedildi.',
};

export function fermentationProfileText(): FermentationProfileText {
  return resolveLocale() === 'tr' ? tr : en;
}
