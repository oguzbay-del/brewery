import type { SearchLabels } from './SearchScreen';

export type SearchLocale = 'tr' | 'en';
export interface SearchRouteLabels extends SearchLabels {
  workspaceRequired: string;
}

const labels: Record<SearchLocale, SearchRouteLabels> = {
  en: {
    title: 'Search',
    query: 'Search this workspace',
    category: 'Category',
    all: 'All categories',
    categories: { recipe: 'Recipes', batch: 'Batches', ingredient: 'Ingredients', stock: 'Stock' },
    ingredientKinds: { fermentable: 'Malt', hop: 'Hops', yeast: 'Yeast', misc: 'Other' },
    initial: 'Enter a search term.',
    loading: 'Searching…',
    empty: 'No results found.',
    results: 'Results',
    forbidden: 'You do not have permission to search this workspace.',
    error: 'Search could not be completed.',
    retry: 'Try again',
    queryTooLong: 'Use no more than 200 characters.',
    workspaceRequired: 'Select a workspace to search.',
  },
  tr: {
    title: 'Arama',
    query: 'Bu çalışma alanında ara',
    category: 'Kategori',
    all: 'Tüm kategoriler',
    categories: { recipe: 'Tarifler', batch: 'Partiler', ingredient: 'Malzemeler', stock: 'Stok' },
    ingredientKinds: {
      fermentable: 'Malt',
      hop: 'Şerbetçiotu',
      yeast: 'Maya',
      misc: 'Diğer',
    },
    initial: 'Bir arama terimi girin.',
    loading: 'Aranıyor…',
    empty: 'Sonuç bulunamadı.',
    results: 'Sonuçlar',
    forbidden: 'Bu çalışma alanında arama yapma yetkiniz yok.',
    error: 'Arama tamamlanamadı.',
    retry: 'Tekrar dene',
    queryTooLong: 'En fazla 200 karakter kullanın.',
    workspaceRequired: 'Aramak için bir çalışma alanı seçin.',
  },
};

export function searchText(locale: SearchLocale): SearchRouteLabels {
  return labels[locale];
}
