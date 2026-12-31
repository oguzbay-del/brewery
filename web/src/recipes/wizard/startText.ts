import type { Locale } from '../../i18n/catalog';

interface StartText {
  copy: string;
  import: string;
  copyTitle: string;
  search: string;
  loading: string;
  loadError: string;
  none: string;
  copyNamed: (name: string) => string;
  copyName: (name: string) => string;
  copying: string;
  copyFailed: string;
  more: string;
}

const texts: Record<Locale, StartText> = {
  en: {
    copy: 'Start from an existing recipe',
    import: 'Import a recipe file',
    copyTitle: 'Copy an existing recipe',
    search: 'Search by name',
    loading: 'Loading recipes…',
    loadError: 'Could not load the recipes',
    none: 'No recipes found',
    copyNamed: (name) => `Copy ${name}`,
    copyName: (name) => `${name} (copy)`,
    copying: 'Making the copy…',
    copyFailed: 'Could not copy the recipe',
    more: 'Load more',
  },
  tr: {
    copy: 'Mevcut bir tariften başla',
    import: 'Tarif dosyası içe aktar',
    copyTitle: 'Mevcut bir tarifi kopyala',
    search: 'Ada göre ara',
    loading: 'Tarifler yükleniyor…',
    loadError: 'Tarifler yüklenemedi',
    none: 'Tarif bulunamadı',
    copyNamed: (name) => `${name} tarifini kopyala`,
    copyName: (name) => `${name} (kopya)`,
    copying: 'Kopya oluşturuluyor…',
    copyFailed: 'Tarif kopyalanamadı',
    more: 'Daha fazla yükle',
  },
};

export const startText = (locale: Locale): StartText => texts[locale];
