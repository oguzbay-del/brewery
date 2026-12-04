export type E53Locale = 'tr' | 'en';

export function e53Locale(): E53Locale {
  return document.documentElement.lang.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

const text = {
  en: {
    title: 'Water analysis report',
    description: 'Enter the values of your water analysis report.',
    name: 'Profile name',
    ions: 'Ions',
    unit: 'mg/L',
    calcium: 'Calcium',
    magnesium: 'Magnesium',
    sodium: 'Sodium',
    chloride: 'Chloride',
    sulfate: 'Sulfate',
    bicarbonate: 'Bicarbonate',
    submit: 'Save',
    saved: 'Saved.',
    nameRequired: 'Enter a name.',
    invalidValue: 'This value is not valid.',
    saveError: 'The report could not be saved.',
    forbiddenTitle: 'You do not have permission to add a water analysis report.',
  },
  tr: {
    title: 'Su analiz raporu girişi',
    description: 'Su analiz raporunuzdaki değerleri girin.',
    name: 'Profil adı',
    ions: 'İyonlar',
    unit: 'mg/L',
    calcium: 'Kalsiyum',
    magnesium: 'Magnezyum',
    sodium: 'Sodyum',
    chloride: 'Klorür',
    sulfate: 'Sülfat',
    bicarbonate: 'Bikarbonat',
    submit: 'Kaydet',
    saved: 'Kaydedildi.',
    nameRequired: 'Bir ad girin.',
    invalidValue: 'Bu değer geçerli değil.',
    saveError: 'Rapor kaydedilemedi.',
    forbiddenTitle: 'Su analiz raporu ekleme yetkiniz yok.',
  },
};

export type E53Text = (typeof text)['en'];

export function e53Text(locale: E53Locale = e53Locale()): E53Text {
  return text[locale];
}
