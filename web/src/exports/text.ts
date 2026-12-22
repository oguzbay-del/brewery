import { resolveLocale } from '../i18n/catalog';

const tr = {
  title: {
    recipe: 'Tarifi dışa aktar',
    batch: 'Parti verilerini dışa aktar',
    workspace: 'Verilerimi dışa aktar',
  },
  description: {
    recipe: 'Tarif BeerXML veya BeerJSON dosyası olarak hazırlanır.',
    batch: 'Partinin ölçümleri CSV olarak indirilir. Tarih aralığı isteğe bağlıdır.',
    workspace:
      'Tarifler, partiler, ölçümler, ekipman ve belgeler tek bir ZIP dosyasında hazırlanır. Günde bir kez yapılabilir.',
  },
  format: 'Biçim',
  formats: {
    beerxml: 'BeerXML',
    beerjson: 'BeerJSON',
    json: 'JSON',
    csv: 'CSV',
    zip: 'ZIP',
  } as Record<string, string>,
  from: 'Başlangıç tarihi',
  to: 'Bitiş tarihi',
  start: 'Dışa aktar',
  queued: 'Dosya hazırlanıyor…',
  ready: 'Dosya hazır',
  download: 'İndir',
  linkExpires: (time: string) => `Bağlantı ${time} saatine kadar geçerli.`,
  failed: 'Dosya hazırlanamadı.',
  expired: 'Dosyanın süresi doldu. Yeniden dışa aktar.',
  stillWorking:
    'Dosya hâlâ hazırlanıyor. Bu sayfayı açık tutabilir ya da daha sonra tekrar deneyebilirsin.',
  oncePerDay: 'Tam dışa aktarma günde bir kez yapılabilir. Daha sonra tekrar dene.',
  stepUp: 'Tam dışa aktarma için kimliğini yeniden doğrula, sonra tekrar dene.',
  forbidden: 'Dışa aktarma yetkin yok.',
  error: 'Dışa aktarma başlatılamadı. Tekrar dene.',
  dateOrder: 'Başlangıç tarihi bitiş tarihinden sonra olamaz.',
};

const en: typeof tr = {
  title: {
    recipe: 'Export the recipe',
    batch: 'Export batch data',
    workspace: 'Export my data',
  },
  description: {
    recipe: 'The recipe is written as a BeerXML or BeerJSON file.',
    batch: 'The batch readings download as CSV. The date range is optional.',
    workspace:
      'Recipes, batches, readings, equipment and documents go into one ZIP file. You can do this once a day.',
  },
  format: 'Format',
  formats: {
    beerxml: 'BeerXML',
    beerjson: 'BeerJSON',
    json: 'JSON',
    csv: 'CSV',
    zip: 'ZIP',
  },
  from: 'From date',
  to: 'To date',
  start: 'Export',
  queued: 'The file is being prepared…',
  ready: 'The file is ready',
  download: 'Download',
  linkExpires: (time: string) => `The link works until ${time}.`,
  failed: 'The file could not be prepared.',
  expired: 'The file has expired. Export again.',
  stillWorking: 'The file is still being prepared. Keep this page open or try again later.',
  oncePerDay: 'The full export runs once a day. Try again later.',
  stepUp: 'Verify your identity again for the full export, then try again.',
  forbidden: 'You do not have permission to export.',
  error: 'The export could not start. Try again.',
  dateOrder: 'The from date cannot be after the to date.',
};

export type ExportText = typeof tr;

export function exportText(): ExportText {
  return String(resolveLocale()).toLowerCase().startsWith('en') ? en : tr;
}
