import { resolveLocale } from '../i18n/catalog';

export interface EquipmentText {
  title: string;
  subtitle: string;
  wizardTitle: string;
  openWizard: string;
  loading: string;
  error: string;
  empty: string;
  retry: string;
  defaultLabel: string;
  batchVolume: string;
  kettleVolume: string;
  efficiency: string;
  method: string;
  name: string;
  allGrain: string;
  biab: string;
  extract: string;
  create: string;
  cancel: string;
  created: string;
  close: string;
  invalidFields: string;
  fieldInvalid: string;
}

const en: EquipmentText = {
  title: 'Equipment',
  subtitle: 'Manage brew house profiles.',
  wizardTitle: 'New equipment',
  openWizard: 'Create with wizard',
  loading: 'Loading equipment.',
  error: 'Equipment could not be loaded.',
  empty: 'No equipment profiles.',
  retry: 'Retry',
  defaultLabel: 'Default',
  batchVolume: 'Batch volume (L)',
  kettleVolume: 'Kettle volume (L)',
  efficiency: 'Efficiency (%)',
  method: 'Method',
  name: 'Name',
  allGrain: 'All grain',
  biab: 'BIAB',
  extract: 'Extract',
  create: 'Create equipment',
  cancel: 'Cancel',
  created: 'Equipment created.',
  close: 'Close',
  invalidFields: 'Enter valid values for the required fields.',
  fieldInvalid: 'Please enter a valid value.',
};

const tr: EquipmentText = {
  title: 'Ekipman',
  subtitle: 'Demleme ekipmanı profillerini yönetin.',
  wizardTitle: 'Yeni ekipman',
  openWizard: 'Sihirbazla oluştur',
  loading: 'Ekipmanlar yükleniyor.',
  error: 'Ekipmanlar yüklenemedi.',
  empty: 'Ekipman profili yok.',
  retry: 'Tekrar dene',
  defaultLabel: 'Varsayılan',
  batchVolume: 'Parti hacmi (L)',
  kettleVolume: 'Kazanın hacmi (L)',
  efficiency: 'Verim (%)',
  method: 'Yöntem',
  name: 'Ad',
  allGrain: 'Tam tahıl',
  biab: 'BIAB',
  extract: 'Ekstrakt',
  create: 'Ekipman oluştur',
  cancel: 'İptal',
  created: 'Ekipman oluşturuldu.',
  close: 'Kapat',
  invalidFields: 'Zorunlu alanlar için geçerli değerler girin.',
  fieldInvalid: 'Lütfen geçerli bir değer girin.',
};

export function equipmentText(): EquipmentText {
  return resolveLocale() === 'tr' ? tr : en;
}
