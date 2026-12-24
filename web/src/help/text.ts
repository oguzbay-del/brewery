import { resolveLocale } from '../i18n/catalog';

export type TipId = 'water-mash-ph' | 'calibration-measurement' | 'import-matches';

interface TipText {
  title: string;
  close: string;
  tips: Record<TipId, string>;
}

const text: Record<'tr' | 'en', TipText> = {
  en: {
    title: 'Tip',
    close: 'Got it',
    tips: {
      'water-mash-ph':
        'Source water is the water you brew with. Pick it first, then add salts and acid to move the mash pH toward your target.',
      'calibration-measurement':
        'Take both values from the same wort. If you measured the volume hot, select “Measured hot”. Enter the extract as a temperature-corrected value.',
      'import-matches':
        'Check the ingredient matches before you apply. “Change” lets you pick another library record or keep the values of the file.',
    },
  },
  tr: {
    title: 'İpucu',
    close: 'Anladım',
    tips: {
      'water-mash-ph':
        'Kaynak su, demlemede kullandığın sudur. Önce onu seç, sonra tuz ve asit ekleyerek mash pH değerini hedefine yaklaştır.',
      'calibration-measurement':
        'İki değeri de aynı şerbetten al. Hacmi sıcakken ölçtüysen “Sıcakken ölçüldü”yü işaretle. Ekstraktı sıcaklığa göre düzeltilmiş değer olarak gir.',
      'import-matches':
        'Uygulamadan önce malzeme eşleşmelerini kontrol et. “Değiştir” ile kütüphaneden başka kayıt seçebilir veya dosyadaki değerleri kullanabilirsin.',
    },
  },
};

export function tipText(locale: 'tr' | 'en' = resolveLocale()): TipText {
  return text[locale];
}
