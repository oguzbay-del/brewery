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
        'Measure the volume and the extract of the same wort at the same time. If the wort was hot, select “Measured hot”.',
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
        'Hacmi ve ekstraktı aynı şıradan, aynı anda ölç. Şıra sıcaksa “Sıcakken ölçüldü”yü işaretle.',
      'import-matches':
        'Uygulamadan önce malzeme eşleşmelerini kontrol et. “Değiştir” ile kütüphaneden başka kayıt seçebilir veya dosyadaki değerleri kullanabilirsin.',
    },
  },
};

export function tipText(locale: 'tr' | 'en' = resolveLocale()): TipText {
  return text[locale];
}
