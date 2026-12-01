import { resolveLocale } from '../../i18n/catalog';

export interface WaterProfileText {
  title: string;
  source: string;
  target: string;
  loading: string;
  loadError: string;
  empty: string;
  retry: string;
  denied: string;
  readOnly: string;
  stale: string;
  changeWorkspace: string;
  name: string;
  kind: string;
  calcium: string;
  magnesium: string;
  sodium: string;
  chloride: string;
  sulfate: string;
  bicarbonate: string;
  alkalinity: string;
  ph: string;
  sourceDocument: string;
  notes: string;
  create: string;
  edit: string;
  cancel: string;
  save: string;
  select: string;
  validation: string;
  invalidValues: string;
  staleSave: string;
  conflict: string;
  error: string;
  saved: string;
}

const en: WaterProfileText = {
  title: 'Water profiles',
  source: 'Source',
  target: 'Target',
  loading: 'Loading water profiles.',
  loadError: 'Water profiles could not be loaded.',
  empty: 'No water profiles.',
  retry: 'Retry',
  denied: 'You do not have permission to access water profiles.',
  readOnly: 'Water profiles are read-only in this workspace.',
  stale: 'The workspace changed. Reload before continuing.',
  changeWorkspace: 'Change workspace',
  name: 'Name',
  kind: 'Profile type',
  calcium: 'Calcium (mg/L)',
  magnesium: 'Magnesium (mg/L)',
  sodium: 'Sodium (mg/L)',
  chloride: 'Chloride (mg/L)',
  sulfate: 'Sulfate (mg/L)',
  bicarbonate: 'Bicarbonate (mg/L)',
  alkalinity: 'Alkalinity (mg/L)',
  ph: 'pH',
  sourceDocument: 'Source document ID',
  notes: 'Notes',
  create: 'Create profile',
  edit: 'Edit',
  cancel: 'Cancel',
  save: 'Save',
  select: 'Use profile',
  validation: 'Check the profile values.',
  invalidValues: 'Name is required and numeric values must be valid.',
  staleSave: 'The profile changed. Reload and try again.',
  conflict: 'The request conflicts with an existing state.',
  error: 'The profile could not be saved.',
  saved: 'Water profile saved.',
};

const tr: WaterProfileText = {
  title: 'Su profilleri',
  source: 'Kaynak',
  target: 'Hedef',
  loading: 'Su profilleri yükleniyor.',
  loadError: 'Su profilleri yüklenemedi.',
  empty: 'Su profili yok.',
  retry: 'Tekrar dene',
  denied: 'Su profillerine erişim izniniz yok.',
  readOnly: 'Bu çalışma alanında su profilleri salt okunur.',
  stale: 'Çalışma alanı değişti. Devam etmek için yeniden yükleyin.',
  changeWorkspace: 'Çalışma alanını değiştir',
  name: 'Ad',
  kind: 'Profil türü',
  calcium: 'Kalsiyum (mg/L)',
  magnesium: 'Magnesium (mg/L)',
  sodium: 'Sodyum (mg/L)',
  chloride: 'Klorür (mg/L)',
  sulfate: 'Sülfat (mg/L)',
  bicarbonate: 'Bikarbonat (mg/L)',
  alkalinity: 'Alkalinite (mg/L)',
  ph: 'pH',
  sourceDocument: 'Kaynak belge kimliği',
  notes: 'Notlar',
  create: 'Profil oluştur',
  edit: 'Düzenle',
  cancel: 'İptal',
  save: 'Kaydet',
  select: 'Profili kullan',
  validation: 'Profil değerlerini kontrol edin.',
  invalidValues: 'Ad zorunludur; sayısal değerler geçerli olmalıdır.',
  staleSave: 'Profil değişti. Yeniden yükleyip tekrar deneyin.',
  conflict: 'İstek mevcut durumla çakışıyor.',
  error: 'Su profili kaydedilemedi.',
  saved: 'Su profili kaydedildi.',
};

export function waterProfileText(): WaterProfileText {
  return resolveLocale() === 'tr' ? tr : en;
}
