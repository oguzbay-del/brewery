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
  inProgress: string;
  idempotencyConflict: string;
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
  denied: 'You do not have permission to view water profiles.',
  readOnly: 'Water profiles are read-only in this workspace.',
  stale: 'The workspace changed. Reload the profiles.',
  changeWorkspace: 'Choose another workspace',
  name: 'Profile name',
  kind: 'Profile kind',
  calcium: 'Calcium (mg/L)',
  magnesium: 'Magnesium (mg/L)',
  sodium: 'Sodium (mg/L)',
  chloride: 'Chloride (mg/L)',
  sulfate: 'Sulfate (mg/L)',
  bicarbonate: 'Bicarbonate (mg/L)',
  alkalinity: 'Alkalinity (mg/L)',
  ph: 'pH',
  sourceDocument: 'Source document',
  notes: 'Notes',
  create: 'Create profile',
  edit: 'Edit',
  cancel: 'Cancel',
  save: 'Save profile',
  select: 'Select',
  validation: 'Check the profile values.',
  invalidValues: 'Enter valid values.',
  staleSave: 'The profile changed. Reload it before saving.',
  conflict: 'The profile could not be saved because another update completed.',
  inProgress: 'A request for this profile is still in progress.',
  idempotencyConflict: 'The retry does not match the first request.',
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
  denied: 'Su profillerini görüntüleme izniniz yok.',
  readOnly: 'Bu çalışma alanında su profilleri salt okunur.',
  stale: 'Çalışma alanı değişti. Profilleri yeniden yükleyin.',
  changeWorkspace: 'Başka çalışma alanı seçin',
  name: 'Profil adı',
  kind: 'Profil türü',
  calcium: 'Kalsiyum (mg/L)',
  magnesium: 'Magnezyum (mg/L)',
  sodium: 'Sodyum (mg/L)',
  chloride: 'Klorür (mg/L)',
  sulfate: 'Sülfat (mg/L)',
  bicarbonate: 'Bikarbonat (mg/L)',
  alkalinity: 'Alkalinite (mg/L)',
  ph: 'pH',
  sourceDocument: 'Kaynak belge',
  notes: 'Notlar',
  create: 'Profil oluştur',
  edit: 'Düzenle',
  cancel: 'İptal',
  save: 'Profili kaydet',
  select: 'Seç',
  validation: 'Profil değerlerini kontrol edin.',
  invalidValues: 'Geçerli değerler girin.',
  staleSave: 'Profil değişti. Kaydetmeden önce yeniden yükleyin.',
  conflict: 'Başka bir güncelleme tamamlandığı için profil kaydedilemedi.',
  inProgress: 'Bu profil için bir istek sürüyor.',
  idempotencyConflict: 'Tekrar denemesi ilk istekle aynı değil.',
  error: 'Profil kaydedilemedi.',
  saved: 'Su profili kaydedildi.',
};

export function waterProfileText(): WaterProfileText {
  return resolveLocale() === 'tr' ? tr : en;
}
