export interface E44RouteText {
  title: string;
  description: string;
  fieldsLabel: string;
  serial: string;
  packageType: string;
  packageKind: string;
  volume: string;
  status: string;
  lastLot: string;
  updated: string;
  printLabel: string;
  printingLabel: string;
  printNoticeTitle: string;
  printNoticeBody: string;
  printErrorTitle: string;
  printForbiddenTitle: string;
  printDoneTitle: string;
  loadingTitle: string;
  errorTitle: string;
  notFoundTitle: string;
  forbiddenTitle: string;
  retry: string;
  backToContainers: string;
  statuses: Record<string, string>;
}

const text: Record<'tr' | 'en', E44RouteText> = {
  en: {
    title: 'Label information',
    description: 'The data that the server prints on the label of this keg.',
    fieldsLabel: 'Label fields',
    serial: 'Serial no.',
    packageType: 'Package type',
    packageKind: 'Container kind',
    volume: 'Volume',
    status: 'Status',
    lastLot: 'Last lot',
    updated: 'Updated',
    printLabel: 'Print label',
    printingLabel: 'Printing…',
    printNoticeTitle: 'Each print issues a new QR code.',
    printNoticeBody: 'Earlier codes stay valid. Retire the keg to revoke its codes.',
    printErrorTitle: 'The label file could not be created.',
    printForbiddenTitle: 'You do not have permission to print labels.',
    printDoneTitle: 'The label file is ready.',
    loadingTitle: 'Loading the label information…',
    errorTitle: 'The label information could not be loaded.',
    notFoundTitle: 'The keg was not found.',
    forbiddenTitle: 'You do not have permission to see this keg.',
    retry: 'Try again',
    backToContainers: 'Back to kegs',
    statuses: {
      clean: 'Clean',
      filled: 'Filled',
      out: 'Out',
      dirty: 'Dirty',
      maintenance: 'Maintenance',
      retired: 'Retired',
    },
  },
  tr: {
    title: 'Etiket bilgisi',
    description: 'Sunucunun bu fıçının etiketine bastığı bilgiler.',
    fieldsLabel: 'Etiket alanları',
    serial: 'Seri no.',
    packageType: 'Ambalaj türü',
    packageKind: 'Kap türü',
    volume: 'Hacim',
    status: 'Durum',
    lastLot: 'Son lot',
    updated: 'Güncellendi',
    printLabel: 'Etiket yazdır',
    printingLabel: 'Yazdırılıyor…',
    printNoticeTitle: 'Her yazdırma yeni bir QR kod üretir.',
    printNoticeBody: 'Eski kodlar geçerli kalır. Kodları iptal etmek için fıçıyı emekliye ayırın.',
    printErrorTitle: 'Etiket dosyası oluşturulamadı.',
    printForbiddenTitle: 'Etiket yazdırma yetkiniz yok.',
    printDoneTitle: 'Etiket dosyası hazır.',
    loadingTitle: 'Etiket bilgisi yükleniyor…',
    errorTitle: 'Etiket bilgisi yüklenemedi.',
    notFoundTitle: 'Fıçı bulunamadı.',
    forbiddenTitle: 'Bu fıçıyı görme yetkiniz yok.',
    retry: 'Tekrar dene',
    backToContainers: 'Fıçılara dön',
    statuses: {
      clean: 'Temiz',
      filled: 'Dolu',
      out: 'Dışarıda',
      dirty: 'Kirli',
      maintenance: 'Bakımda',
      retired: 'Emekli',
    },
  },
};

export function e44Text(locale: 'tr' | 'en'): E44RouteText {
  return text[locale];
}
