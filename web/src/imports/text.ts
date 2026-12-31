import { resolveLocale } from '../i18n/catalog';
import type { ImportFormat, ImportStatus } from './api';

export type Locale = 'tr' | 'en';

export interface ImportText {
  title: string;
  subtitle: string;
  formatLabel: string;
  fileLabel: string;
  fileHint: string;
  upload: string;
  uploading: string;
  applying: string;
  apply: string;
  applied: string;
  retry: string;
  reset: string;
  done: string;
  doneDetail: string;
  error: string;
  emptyFile: string;
  denied: string;
  previewTitle: string;
  recipes: string;
  noRecipes: string;
  unnamedRecipe: string;
  batchSize: string;
  equipment: string;
  equipmentFromFile: string;
  equipmentHint: string;
  sourceFigures: string;
  unmatchedCount: string;
  unmatchedEmpty: string;
  unknownReason: string;
  lineNumber: string;
  idempotency: string;
  ingredients: string;
  checkCount: string;
  checkNone: string;
  matchLibrary: string;
  matchFirst: string;
  matchChosen: string;
  matchFile: string;
  lineGone: string;
  change: string;
  changeLine: string;
  search: string;
  searching: string;
  searchError: string;
  searchNone: string;
  useFile: string;
  useMatch: string;
  sections: Record<string, string>;
  formats: Record<ImportFormat, string>;
  statuses: Record<ImportStatus, string>;
}

export const text: Record<Locale, ImportText> = {
  tr: {
    title: 'Tarif içe aktarma',
    subtitle:
      'Bir tarif dosyası yükleyin, eşleşmeleri ve uyarıları inceleyin ve içe aktarmayı uygulayın.',
    formatLabel: 'Dosya biçimi',
    fileLabel: 'Tarif dosyası',
    fileHint: 'Dosya sunucuda ayrıştırılır.',
    upload: 'Yükle ve önizle',
    uploading: 'Yükleniyor…',
    applying: 'Uygulanıyor…',
    apply: 'İçe aktarmayı uygula',
    applied: 'Uygulandı',
    retry: 'Yeniden dene',
    reset: 'Yeni dosya',
    done: 'İçe aktarma tamamlandı.',
    doneDetail: '{count} tarif içe aktarıldı.',
    error: 'İçe aktarma başarısız oldu.',
    emptyFile: 'Lütfen bir dosya seçin.',
    denied: 'Tarif içe aktarma iznin yok.',
    previewTitle: 'Önizleme',
    recipes: 'Tarifler',
    noRecipes: 'Dosyada tarif bulunamadı.',
    unnamedRecipe: 'Adsız tarif',
    batchSize: '{liters}\u00a0L',
    equipment: 'Hedef ekipman',
    equipmentFromFile: 'Dosyadaki ekipman',
    equipmentHint: 'Miktarlar dosyadaki gibi kalır; seçilen ekipmana göre ölçeklenmez.',
    sourceFigures: 'Kaynak dosya',
    unmatchedCount: 'İçe aktarma uyarıları ({count})',
    unmatchedEmpty: 'İçe aktarma uyarısı yok.',
    unknownReason: 'Neden belirtilmedi',
    lineNumber: 'Satır {number}',
    idempotency: 'Aynı dosya ikinci kez uygulanmaz.',
    ingredients: 'Malzemeler',
    checkCount: 'Kontrol bekleyen malzeme: {count}',
    checkNone: 'Kontrol bekleyen malzeme yok.',
    matchLibrary: 'Kütüphane: {name}',
    matchFirst: 'Kütüphane: {name} (bu adda birden çok kayıt var)',
    matchChosen: 'Seçimin: {name}',
    matchFile: 'Kütüphane bağı yok; dosyadaki değerler kullanılır.',
    lineGone: 'Bu malzeme artık yok. Bu satırı kontrol edin.',
    change: 'Değiştir',
    changeLine: 'Değiştir: {name}',
    search: 'Kütüphanede ara',
    searching: 'Aranıyor…',
    searchError: 'Kütüphane okunamadı.',
    searchNone: 'Eşleşen kayıt yok.',
    useFile: 'Dosyadaki değerleri kullan',
    useMatch: 'Önerilen eşleşmeye dön',
    sections: {
      fermentables: 'Malt ve şeker',
      hops: 'Şerbetçiotu',
      yeasts: 'Maya',
      miscs: 'Katkı',
    },
    formats: {
      BeerXML: 'BeerXML',
      BeerJSON: 'BeerJSON',
      beersmith: 'BeerSmith',
      Brewfather: 'Brewfather',
    },
    statuses: {
      parsed: 'Ayrıştırıldı',
      applied: 'Uygulandı',
    },
  },
  en: {
    title: 'Import recipes',
    subtitle: 'Upload a recipe file, review the matches and warnings and apply the import.',
    formatLabel: 'File format',
    fileLabel: 'Recipe file',
    fileHint: 'The file is parsed on the server.',
    upload: 'Upload and preview',
    uploading: 'Uploading…',
    applying: 'Applying…',
    apply: 'Apply import',
    applied: 'Imported',
    retry: 'Try again',
    reset: 'New file',
    done: 'Import complete.',
    doneDetail: '{count} recipes imported.',
    error: 'The import failed.',
    emptyFile: 'Please choose a file.',
    denied: 'You do not have permission to import recipes.',
    previewTitle: 'Preview',
    recipes: 'Recipes',
    noRecipes: 'No recipes found in the file.',
    unnamedRecipe: 'Unnamed recipe',
    batchSize: '{liters}\u00a0L',
    equipment: 'Target equipment',
    equipmentFromFile: 'The equipment of the file',
    equipmentHint: 'The amounts stay as in the file. They are not scaled to the equipment.',
    sourceFigures: 'Source file',
    unmatchedCount: 'Import warnings ({count})',
    unmatchedEmpty: 'No import warnings.',
    unknownReason: 'No reason given',
    lineNumber: 'Line {number}',
    idempotency: 'The same file is never applied twice.',
    ingredients: 'Ingredients',
    checkCount: 'Ingredients to check: {count}',
    checkNone: 'No ingredient needs a check.',
    matchLibrary: 'Library: {name}',
    matchFirst: 'Library: {name} (more than one record has this name)',
    matchChosen: 'Your choice: {name}',
    matchFile: 'No library link; the values of the file are used.',
    lineGone: 'This ingredient no longer exists. Check this line.',
    change: 'Change',
    changeLine: 'Change: {name}',
    search: 'Search the library',
    searching: 'Searching…',
    searchError: 'The library could not be read.',
    searchNone: 'No record matches.',
    useFile: 'Use the file values',
    useMatch: 'Back to the proposed match',
    sections: { fermentables: 'Fermentable', hops: 'Hop', yeasts: 'Yeast', miscs: 'Misc' },
    formats: {
      BeerXML: 'BeerXML',
      BeerJSON: 'BeerJSON',
      beersmith: 'BeerSmith',
      Brewfather: 'Brewfather',
    },
    statuses: {
      parsed: 'Parsed',
      applied: 'Applied',
    },
  },
};

/** Resolves the active locale without ever throwing on unexpected values. */
export function currentLocale(): Locale {
  const value: unknown = resolveLocale();
  const raw = typeof value === 'string' ? value.toLowerCase() : '';
  return raw.startsWith('tr') ? 'tr' : 'en';
}

/** Strings for the active locale. */
export function importText(): ImportText {
  return text[currentLocale()];
}

/** Replaces `{name}` placeholders in a template string. */
export function formatTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key];
    return value === undefined ? match : String(value);
  });
}
