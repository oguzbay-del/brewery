import { resolveLocale } from '../i18n/catalog';

export interface ScanTexts {
  title: string;
  codeLabel: string;
  submit: string;
  loading: string;
  empty: string;
  notFound: string;
  otherKind: string;
  error: string;
  resultTitle: string;
  print: string;
}

/**
 * Texts of the scan panel. The client text catalog has no scan keys yet.
 * TODO: move these texts to the catalog as `ui.containers.scan_*`.
 */
const SCAN_TEXTS: Record<'en' | 'tr', ScanTexts> = {
  en: {
    title: 'Scan a code',
    codeLabel: 'Serial number or QR code',
    submit: 'Look up',
    loading: 'Looking up the code',
    empty: 'Enter a code.',
    notFound: 'No item matches this code.',
    otherKind: 'The code points to a vessel or a stock lot.',
    error: 'The lookup failed.',
    resultTitle: 'Scanned item',
    print: 'Print label',
  },
  tr: {
    title: 'Kod okut',
    codeLabel: 'Seri numarası veya QR kod',
    submit: 'Bul',
    loading: 'Kod aranıyor',
    empty: 'Bir kod girin.',
    notFound: 'Bu kodla eşleşen kayıt yok.',
    otherKind: 'Kod bir tanka veya stok lotuna ait.',
    error: 'Arama başarısız oldu.',
    resultTitle: 'Okutulan kayıt',
    print: 'Etiket yazdır',
  },
};

export function scanTexts(): ScanTexts {
  return resolveLocale().toLowerCase().startsWith('tr') ? SCAN_TEXTS.tr : SCAN_TEXTS.en;
}
