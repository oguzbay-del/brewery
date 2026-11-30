import { resolveLocale } from '../i18n/catalog';

const tr = {
  title: 'Araçlar',
  subtitle: 'Hesaplamalar sunucuda yapılır; bu ekran yalnızca API sonuçlarını gösterir.',
  loading: 'Yükleniyor…',
  noWorkspace: 'Araçları kullanmak için bir çalışma alanı seçin.',
  error: 'Çalışma alanı yüklenemedi',
  tabsLabel: 'Araç grupları',
  unitsNote: 'Girdi birimleri SI olarak gönderilir; ekranda birim dönüşümü yapılmaz.',
  submit: 'Hesapla',
  submitting: 'Hesaplanıyor…',
  resultTitle: 'Sonuç',
  resultEmpty: 'Henüz sonuç yok.',
  errorTitle: 'Hesaplama başarısız oldu.',
  requiredField: 'Bu alan zorunludur.',
  invalidNumber: 'Geçerli bir sayı girin.',
  fieldInvalid: 'Bu alan geçersiz.',
  groups: {
    refractometer: 'Refraktometre',
    carbonation: 'Karbonasyon',
    dilution: 'Seyreltme',
    converter: 'Dönüştürücü',
  },
  tools: {
    'refractometer-unfermented': 'Fermantasyonsuz refraktometre',
    'refractometer-fermenting': 'Fermantasyon halinde refraktometre',
    carbonation: 'Karbonasyon',
    dilution: 'Seyreltme',
    'gravity-convert': 'Yoğunluk dönüştürme',
    'hydrometer-correct': 'Hidrometre düzeltme',
    alcohol: 'Alkol',
  },
  fields: {
    brix: 'Brix',
    original_gravity: 'Başlangıç yoğunluğu',
    final_gravity: 'Son yoğunluk',
    temperature_c: 'Sıcaklık',
    pressure_kpa: 'Basınç',
    current_gravity: 'Mevcut yoğunluk',
    current_volume_l: 'Mevcut hacim',
    target_gravity: 'Hedef yoğunluk',
    value: 'Değer',
    from: 'Kaynak birim',
    to: 'Hedef birim',
    reading: 'Okuma',
    calibration_temperature_c: 'Kalibrasyon sıcaklığı',
  },
  units: {
    brix: '°Bx',
    gravity: 'SG',
    celsius: '°C',
    kilopascal: 'kPa',
    liter: 'L',
    plato: '°P',
  },
};

const en: typeof tr = {
  title: 'Tools',
  subtitle: 'Calculations run on the server; this screen only displays API results.',
  loading: 'Loading…',
  noWorkspace: 'Select a workspace to use the tools.',
  error: 'The workspace could not be loaded',
  tabsLabel: 'Tool groups',
  unitsNote: 'Inputs are sent in SI units; unit conversion is not performed in the browser.',
  submit: 'Calculate',
  submitting: 'Calculating…',
  resultTitle: 'Result',
  resultEmpty: 'No result yet.',
  errorTitle: 'The calculation failed.',
  requiredField: 'This field is required.',
  invalidNumber: 'Enter a valid number.',
  fieldInvalid: 'This field is invalid.',
  groups: {
    refractometer: 'Refractometer',
    carbonation: 'Carbonation',
    dilution: 'Dilution',
    converter: 'Converter',
  },
  tools: {
    'refractometer-unfermented': 'Unfermented refractometer',
    'refractometer-fermenting': 'Fermenting refractometer',
    carbonation: 'Carbonation',
    dilution: 'Dilution',
    'gravity-convert': 'Gravity conversion',
    'hydrometer-correct': 'Hydrometer correction',
    alcohol: 'Alcohol',
  },
  fields: {
    brix: 'Brix',
    original_gravity: 'Original gravity',
    final_gravity: 'Final gravity',
    temperature_c: 'Temperature',
    pressure_kpa: 'Pressure',
    current_gravity: 'Current gravity',
    current_volume_l: 'Current volume',
    target_gravity: 'Target gravity',
    value: 'Value',
    from: 'Source unit',
    to: 'Target unit',
    reading: 'Reading',
    calibration_temperature_c: 'Calibration temperature',
  },
  units: {
    brix: '°Bx',
    gravity: 'SG',
    celsius: '°C',
    kilopascal: 'kPa',
    liter: 'L',
    plato: '°P',
  },
};

export const messages = { tr, en };

export type Locale = keyof typeof messages;
export type Messages = typeof tr;

export function getMessages(): Messages {
  const raw = String(resolveLocale()).toLowerCase();
  const locale: Locale = raw.startsWith('en') ? 'en' : 'tr';
  return messages[locale];
}
