import { resolveLocale } from '../../i18n/catalog';

const text = {
  en: {
    title: 'How it was calculated',
    description: 'View the results and their source for this recipe version.',
    loading: 'Loading calculation details…',
    empty: 'No calculation details are available for this recipe version.',
    failed: 'Calculation details could not be loaded.',
    forbidden: 'You do not have permission to view these calculation details.',
    retry: 'Try again',
  },
  tr: {
    title: 'Nasıl hesaplandı?',
    description: 'Bu tarif sürümüne ait sonuçları ve kaynaklarını görün.',
    loading: 'Hesaplama ayrıntıları yükleniyor…',
    empty: 'Bu tarif sürümüne ait hesaplama ayrıntısı yok.',
    failed: 'Hesaplama ayrıntıları yüklenemedi.',
    forbidden: 'Bu hesaplama ayrıntılarını görme yetkiniz yok.',
    retry: 'Tekrar dene',
  },
};

export function e51Text(locale = resolveLocale()) {
  return text[locale];
}
