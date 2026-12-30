/**
 * Text of the trade settings screens in Turkish and in English.
 * The screens read their text from this module only, so the wording of the feature
 * stays in one place and the two languages stay side by side.
 */

import { useLocale } from '../../i18n/locale';

export type TradeSettingsLocale = 'tr' | 'en';

/** Text of the read states of one list screen. */
export interface TradeSettingsStateText {
  loading: string;
  errorTitle: string;
  errorBody: string;
  retry: string;
  emptyTitle: string;
  emptyBody: string;
  deniedTitle: string;
  deniedBody: string;
  /** Shown under a list that the user may read but whose cost value stays out. */
  costHidden: string;
  /** Shown in place of a value that the server did not send. */
  noValue: string;
  yes: string;
  no: string;
}

export interface TradeSettingsText {
  title: string;
  intro: string;
  /** Label of the clear action of a search field. */
  clearSearch: string;
  tabs: {
    purchaseItems: string;
    warehouses: string;
    finishedProducts: string;
  };
  search: {
    purchaseItems: string;
    warehouses: string;
    finishedProducts: string;
  };
  state: TradeSettingsStateText;
  purchaseItems: {
    code: string;
    name: string;
    unit: string;
    cost: string;
    status: string;
    active: string;
    inactive: string;
  };
  warehouses: {
    code: string;
    name: string;
    kind: string;
    defaultWarehouse: string;
    status: string;
    active: string;
    inactive: string;
    /** Label of a warehouse kind code. An unknown code is shown as it came from the server. */
    kinds: Record<string, string>;
  };
  finishedProducts: {
    sku: string;
    name: string;
    unit: string;
    packageType: string;
    status: string;
    active: string;
    inactive: string;
  };
}

const TURKISH: TradeSettingsText = {
  title: 'Ticaret ayarları',
  intro: 'Satın alma kalemlerini, depoları ve mamul kartlarını buradan izleyin.',
  clearSearch: 'Aramayı temizle',
  tabs: {
    purchaseItems: 'Satın alma kalemleri',
    warehouses: 'Depolar',
    finishedProducts: 'Mamul kartları',
  },
  search: {
    purchaseItems: 'Kod veya ada göre ara',
    warehouses: 'Kod veya ada göre ara',
    finishedProducts: 'Kod veya ada göre ara',
  },
  state: {
    loading: 'Yükleniyor…',
    errorTitle: 'Veriler yüklenemedi',
    errorBody: 'Bağlantınızı denetleyin ve yeniden deneyin.',
    retry: 'Yeniden dene',
    emptyTitle: 'Kayıt yok',
    emptyBody: 'Bu listede gösterilecek kayıt yok.',
    deniedTitle: 'Bu bölüm açık değil',
    deniedBody: 'Bu listeyi görmek için ticaret yetkisi gerekir.',
    costHidden: 'Fiyatı görmek için maliyet yetkisi gerekir.',
    noValue: '—',
    yes: 'Evet',
    no: 'Hayır',
  },
  purchaseItems: {
    code: 'Kod',
    name: 'Ad',
    unit: 'Birim',
    cost: 'Birim maliyet',
    status: 'Durum',
    active: 'Etkin',
    inactive: 'Pasif',
  },
  warehouses: {
    code: 'Kod',
    name: 'Ad',
    kind: 'Tür',
    defaultWarehouse: 'Varsayılan',
    status: 'Durum',
    active: 'Etkin',
    inactive: 'Pasif',
    kinds: {
      raw: 'Hammadde',
      finished: 'Mamul',
      byproduct: 'Yan ürün',
      waste: 'Atık',
    },
  },
  finishedProducts: {
    sku: 'Stok kodu',
    name: 'Ad',
    unit: 'Birim',
    packageType: 'Paket türü',
    status: 'Durum',
    active: 'Etkin',
    inactive: 'Pasif',
  },
};

const ENGLISH: TradeSettingsText = {
  title: 'Trade settings',
  intro: 'Read the purchase items, the warehouses and the finished product cards here.',
  clearSearch: 'Clear the search',
  tabs: {
    purchaseItems: 'Purchase items',
    warehouses: 'Warehouses',
    finishedProducts: 'Finished products',
  },
  search: {
    purchaseItems: 'Search by code or name',
    warehouses: 'Search by code or name',
    finishedProducts: 'Search by code or name',
  },
  state: {
    loading: 'Loading…',
    errorTitle: 'The data did not load',
    errorBody: 'Check the connection and try again.',
    retry: 'Try again',
    emptyTitle: 'No records',
    emptyBody: 'This list has no record to show.',
    deniedTitle: 'This section is closed',
    deniedBody: 'A trade permission is needed to read this list.',
    costHidden: 'A cost permission is needed to see the price.',
    noValue: '—',
    yes: 'Yes',
    no: 'No',
  },
  purchaseItems: {
    code: 'Code',
    name: 'Name',
    unit: 'Unit',
    cost: 'Unit cost',
    status: 'Status',
    active: 'Active',
    inactive: 'Inactive',
  },
  warehouses: {
    code: 'Code',
    name: 'Name',
    kind: 'Kind',
    defaultWarehouse: 'Default',
    status: 'Status',
    active: 'Active',
    inactive: 'Inactive',
    kinds: {
      raw: 'Raw material',
      finished: 'Finished',
      byproduct: 'By-product',
      waste: 'Waste',
    },
  },
  finishedProducts: {
    sku: 'Stock code',
    name: 'Name',
    unit: 'Unit',
    packageType: 'Package type',
    status: 'Status',
    active: 'Active',
    inactive: 'Inactive',
  },
};

export const TRADE_SETTINGS_TEXT: Record<TradeSettingsLocale, TradeSettingsText> = {
  tr: TURKISH,
  en: ENGLISH,
};

/** The text of this feature in one locale. Use it in tests and outside components. */
export function tradeSettingsText(locale: TradeSettingsLocale): TradeSettingsText {
  return TRADE_SETTINGS_TEXT[locale];
}

/** The locale of the app, limited to the two locales of this feature. */
export function useTradeSettingsLocale(): TradeSettingsLocale {
  const locale = useLocale();
  return locale === 'tr' ? 'tr' : 'en';
}

/** The text of this feature in the locale of the app. */
export function useTradeSettingsText(): TradeSettingsText {
  return tradeSettingsText(useTradeSettingsLocale());
}
