import type { Locale } from '../i18n/catalog';

export interface StoredFilesText {
  photosTitle: string;
  scansTitle: string;
  photo: string;
  scan: string;
  loading: string;
  error: string;
  denied: string;
  photosEmpty: string;
  scansEmpty: string;
  retry: string;
  more: string;
  show: string;
  hide: string;
  opening: string;
  openError: string;
  noPreview: string;
  download: string;
}

const text: Record<Locale, StoredFilesText> = {
  en: {
    photosTitle: 'Photos and files',
    scansTitle: 'Scanned brew sheets',
    photo: 'Batch file',
    scan: 'Brew sheet',
    loading: 'Loading the files…',
    error: 'The files could not be loaded.',
    denied: 'You do not have permission to see these files.',
    photosEmpty: 'This batch has no photos.',
    scansEmpty: 'This batch has no scanned brew sheets.',
    retry: 'Try again',
    more: 'Show more',
    show: 'Show',
    hide: 'Hide',
    opening: 'Opening the file…',
    openError: 'The file could not be opened.',
    noPreview: 'The browser cannot show this file type here. Download it to open it.',
    download: 'Download',
  },
  tr: {
    photosTitle: 'Fotoğraflar ve dosyalar',
    scansTitle: 'Taranmış demleme kâğıtları',
    photo: 'Parti dosyası',
    scan: 'Demleme kâğıdı',
    loading: 'Dosyalar yükleniyor…',
    error: 'Dosyalar yüklenemedi.',
    denied: 'Bu dosyaları görme yetkiniz yok.',
    photosEmpty: 'Bu partide fotoğraf yok.',
    scansEmpty: 'Bu partide taranmış demleme kâğıdı yok.',
    retry: 'Tekrar dene',
    more: 'Daha fazla göster',
    show: 'Göster',
    hide: 'Gizle',
    opening: 'Dosya açılıyor…',
    openError: 'Dosya açılamadı.',
    noPreview: 'Tarayıcı bu dosya türünü burada gösteremez. Açmak için indirin.',
    download: 'İndir',
  },
};

export function storedFilesText(locale: Locale): StoredFilesText {
  return text[locale];
}
