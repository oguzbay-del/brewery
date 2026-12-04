export type E47Locale = 'tr' | 'en';

export function e47Locale(): E47Locale {
  return document.documentElement.lang.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

const text = {
  en: {
    title: 'Recipe scaling',
    description: 'Preview the recipe at another size. The server does the calculation.',
    mode: 'Scale by',
    factorMode: 'Factor',
    volumeMode: 'Batch volume',
    factor: 'Factor',
    volume: 'Batch volume',
    volumeUnit: 'L',
    preview: 'Preview',
    table: 'Scaled ingredients',
    name: 'Ingredient',
    original: 'Original',
    scaled: 'Scaled',
    summary: 'Scaled batch volume',
    emptyTitle: 'This recipe has no ingredients.',
    loading: 'Loading…',
    errorTitle: 'The recipe could not be loaded.',
    forbiddenTitle: 'You do not have permission to scale this recipe.',
    retry: 'Try again',
    valueRequired: 'Enter a value greater than zero.',
    previewError: 'The preview failed. Try again.',
    previewForbidden: 'You do not have permission to scale this recipe.',
    previewRange: 'The server rejected this value.',
    unitKg: 'kg',
  },
  tr: {
    title: 'Tarif ölçekleme',
    description: 'Tarifi başka bir boyutta önizleyin. Hesabı sunucu yapar.',
    mode: 'Ölçekleme yöntemi',
    factorMode: 'Çarpan',
    volumeMode: 'Parti hacmi',
    factor: 'Çarpan',
    volume: 'Parti hacmi',
    volumeUnit: 'L',
    preview: 'Önizle',
    table: 'Ölçeklenmiş malzemeler',
    name: 'Malzeme',
    original: 'Özgün',
    scaled: 'Ölçeklenmiş',
    summary: 'Ölçeklenmiş parti hacmi',
    emptyTitle: 'Bu tarifte malzeme yok.',
    loading: 'Yükleniyor…',
    errorTitle: 'Tarif yüklenemedi.',
    forbiddenTitle: 'Bu tarifi ölçekleme yetkiniz yok.',
    retry: 'Tekrar dene',
    valueRequired: 'Sıfırdan büyük bir değer girin.',
    previewError: 'Önizleme başarısız oldu. Tekrar deneyin.',
    previewForbidden: 'Bu tarifi ölçekleme yetkiniz yok.',
    previewRange: 'Sunucu bu değeri reddetti.',
    unitKg: 'kg',
  },
};

export type E47Text = (typeof text)['en'];

export function e47Text(locale: E47Locale = e47Locale()): E47Text {
  return text[locale];
}
