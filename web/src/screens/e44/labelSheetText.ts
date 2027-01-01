import type { Locale } from '../../i18n/catalog';

const en = {
  title: 'Tank and lot labels',
  description: 'Select tanks or stock lots and print their QR labels. One page holds 24 labels.',
  kind: 'Label for',
  vessels: 'Tanks',
  lots: 'Stock lots',
  code: 'Code',
  name: 'Name',
  ingredient: 'Ingredient',
  lotSearch: 'Search lots',
  clearSearch: 'Clear the search',
  selectAll: 'Select all rows',
  selectRow: 'Select {code}',
  loading: 'Loading…',
  error: 'The list could not be loaded.',
  denied: 'You do not have permission to see this list.',
  noVessels: 'There are no tanks.',
  noLots: 'No stock lots were found.',
  retry: 'Try again',
  more: 'Show more',
  selected: '{count} selected (at most {max})',
  noPermission: 'You do not have permission to print labels.',
  notice: 'Each print issues new QR codes. Earlier codes stay valid.',
  print: 'Print labels',
  printing: 'Printing…',
  printError: 'The label file could not be created.',
  printDone: 'The label file is ready.',
};

export type LabelSheetText = typeof en;

const tr: LabelSheetText = {
  title: 'Tank ve lot etiketleri',
  description:
    'Tankları veya stok lotlarını seçin ve QR etiketlerini yazdırın. Bir sayfada 24 etiket bulunur.',
  kind: 'Etiket türü',
  vessels: 'Tanklar',
  lots: 'Stok lotları',
  code: 'Kod',
  name: 'Ad',
  ingredient: 'Malzeme',
  lotSearch: 'Lot ara',
  clearSearch: 'Aramayı temizle',
  selectAll: 'Tüm satırları seç',
  selectRow: '{code} satırını seç',
  loading: 'Yükleniyor…',
  error: 'Liste yüklenemedi.',
  denied: 'Bu listeyi görme yetkiniz yok.',
  noVessels: 'Tank yok.',
  noLots: 'Stok lotu bulunamadı.',
  retry: 'Tekrar dene',
  more: 'Daha fazla göster',
  selected: '{count} seçili (en çok {max})',
  noPermission: 'Etiket yazdırma yetkiniz yok.',
  notice: 'Her yazdırma yeni QR kodlar üretir. Eski kodlar geçerli kalır.',
  print: 'Etiketleri yazdır',
  printing: 'Yazdırılıyor…',
  printError: 'Etiket dosyası oluşturulamadı.',
  printDone: 'Etiket dosyası hazır.',
};

export function labelSheetText(locale: Locale): LabelSheetText {
  return locale === 'tr' ? tr : en;
}
