import { resolveLocale } from '../../i18n/catalog';

export type E12Locale = 'tr' | 'en';

export function e12Locale(): E12Locale {
  return resolveLocale();
}

const text = {
  en: {
    title: 'Water and mash pH',
    description: 'Pick a source water, add salts and acid, then calculate on the server.',
    profile: 'Source water',
    salts: 'Salts',
    acids: 'Acids',
    calculate: 'Calculate',
    results: 'Results',
    matchLabel: 'Profile match',
    volume: 'volume',
    concentration: 'concentration',
    gramsUnit: 'g',
    mlUnit: 'ml',
    percentUnit: '%',
    waterPh: 'Source water pH',
    estimatedPh: 'Estimated mash pH',
    adjustedPh: 'Adjusted mash pH',
    gristPh: 'Grist pH',
    alkalinity: 'Alkalinity',
    hardness: 'Hardness',
    residualAlkalinity: 'Residual alkalinity',
    sulfateChlorideRatio: 'Sulfate to chloride ratio',
    ppm: 'ppm',
    loading: 'Loading…',
    emptyTitle: 'No water profiles yet',
    emptyBody: 'Add a water profile to start.',
    errorTitle: 'The water data could not be loaded.',
    forbiddenTitle: 'You do not have permission to see water profiles.',
    retry: 'Try again',
    calcErrorTitle: 'The calculation failed.',
    calcForbiddenTitle: 'You do not have permission to calculate.',
    warningBwModel: 'This pH model is not validated against measured mash pH.',
    warningChalk: 'Chalk dissolves poorly. Its effect can be overstated.',
    salt: {
      gypsum: 'Gypsum',
      table_salt: 'Table salt',
      epsom: 'Epsom salt',
      calcium_chloride: 'Calcium chloride',
      baking_soda: 'Baking soda',
      chalk: 'Chalk',
      magnesium_chloride: 'Magnesium chloride',
    },
    acid: {
      lactic: 'Lactic acid',
      phosphoric: 'Phosphoric acid',
      citric: 'Citric acid',
    },
  },
  tr: {
    title: 'Su ve mash pH',
    description: 'Kaynak suyu seçin, tuz ve asit ekleyin, hesabı sunucuda yapın.',
    profile: 'Kaynak su',
    salts: 'Tuzlar',
    acids: 'Asitler',
    calculate: 'Hesapla',
    results: 'Sonuçlar',
    matchLabel: 'Profil eşleşmesi',
    volume: 'hacim',
    concentration: 'derişim',
    gramsUnit: 'g',
    mlUnit: 'ml',
    percentUnit: '%',
    waterPh: 'Kaynak su pH',
    estimatedPh: 'Tahmini mash pH',
    adjustedPh: 'Düzeltilmiş mash pH',
    gristPh: 'Tahıl pH',
    alkalinity: 'Alkalinite',
    hardness: 'Sertlik',
    residualAlkalinity: 'Artık alkalinite',
    sulfateChlorideRatio: 'Sülfat/klorür oranı',
    ppm: 'ppm',
    loading: 'Yükleniyor…',
    emptyTitle: 'Henüz su profili yok',
    emptyBody: 'Başlamak için bir su profili ekleyin.',
    errorTitle: 'Su verileri yüklenemedi.',
    forbiddenTitle: 'Su profillerini görme yetkiniz yok.',
    retry: 'Tekrar dene',
    calcErrorTitle: 'Hesaplama başarısız oldu.',
    calcForbiddenTitle: 'Hesaplama yetkiniz yok.',
    warningBwModel: 'Bu pH modeli ölçülen mash pH ile doğrulanmamıştır.',
    warningChalk: 'Tebeşir az çözünür. Etkisi olduğundan büyük görünebilir.',
    salt: {
      gypsum: 'Alçı taşı (jips)',
      table_salt: 'Sofra tuzu',
      epsom: 'Epsom tuzu',
      calcium_chloride: 'Kalsiyum klorür',
      baking_soda: 'Kabartma tozu',
      chalk: 'Tebeşir',
      magnesium_chloride: 'Magnezyum klorür',
    },
    acid: {
      lactic: 'Laktik asit',
      phosphoric: 'Fosforik asit',
      citric: 'Sitrik asit',
    },
  },
};

export type E12Text = (typeof text)['en'];

export function e12Text(locale: E12Locale = e12Locale()): E12Text {
  return text[locale];
}
