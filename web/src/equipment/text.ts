import { resolveLocale } from '../i18n/catalog';

export interface EquipmentText {
  title: string;
  subtitle: string;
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
}

const en: EquipmentText = {
  title: 'Equipment',
  subtitle: 'Manage brew house profiles.',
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
};

const tr: EquipmentText = {
  title: 'Ekipman',
  subtitle: 'Demleme ekipmani profillerini yonetin.',
  openWizard: 'Sihrbazla olustur',
  loading: 'Ekipmanlar yukleniyor.',
  error: 'Ekipmanlar yuklenemedi.',
  empty: 'Ekipman profili yok.',
  retry: 'Tekrar dene',
  defaultLabel: 'Varsayilan',
  batchVolume: 'Parti hacmi (L)',
  kettleVolume: 'Kazanin hacmi (L)',
  efficiency: 'Verim (%)',
  method: 'Yontem',
  name: 'Ad',
  allGrain: 'Tam tahil',
  biab: 'BIAB',
  extract: 'Ekstrakt',
  create: 'Ekipman olustur',
  cancel: 'Iptal',
  created: 'Ekipman olusturuldu.',
  close: 'Kapat',
  invalidFields: 'Zorunlu alanlar icin gecerli degerler girin.',
};

export function equipmentText(): EquipmentText {
  return resolveLocale() === 'tr' ? tr : en;
}
