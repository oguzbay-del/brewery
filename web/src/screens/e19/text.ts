import type { E19ScreenText } from './E19Screen';

export interface E19RouteText extends E19ScreenText {
  /** Shown when a batch is not in the first page of the batch list. */
  unknownBatch: string;
  /** Summary of a brew day without a next step. */
  noNextStep: string;
  /** Prefix of the next step of a brew day. */
  nextStepPrefix: string;
  /** Status label of a due step. */
  dueStatus: string;
  /** Status labels of a checklist task. */
  checklistLate: string;
  checklistStarted: string;
  /** Prefix of the time when the next step of an active batch is due. */
  nextDuePrefix: string;
  stages: Record<string, string>;
  stepKinds: Record<string, string>;
}

const text: Record<'tr' | 'en', E19RouteText> = {
  en: {
    title: 'Today',
    description: 'Brew days, active batches and the steps that are due today.',
    dateLabel: 'Date',
    brewDaysHeading: 'Brew days',
    activeBatchesHeading: 'Active batches',
    dueStepsHeading: 'Due steps',
    openStepLabel: 'Open batches',
    checklistsHeading: 'Checklists',
    checklistsHint: 'Lists are filled on the iPad or iPhone.',
    openChecklistsLabel: 'Open the checklist tasks',
    checklistLate: 'Overdue',
    checklistStarted: 'Started',
    retryLabel: 'Try again',
    loadingTitle: 'Loading today…',
    loadingDescription: 'The server prepares the plan of the day.',
    emptyTitle: 'Nothing planned for today',
    emptyDescription: 'There are no brew days, active batches or due steps.',
    errorTitle: 'Today could not be loaded.',
    errorDescription: 'Check the connection and try again.',
    permissionTitle: 'You do not have permission to see today.',
    permissionDescription: 'Ask an owner of the workspace for access.',
    unknownBatch: 'Batch',
    noNextStep: 'No planned step',
    nextStepPrefix: 'Next:',
    dueStatus: 'Due',
    nextDuePrefix: 'Next step',
    stages: {
      planned: 'Planned',
      brewing: 'Brewing',
      fermenting: 'Fermenting',
      conditioning: 'Conditioning',
      packaging: 'Packaging',
      completed: 'Completed',
      cancelled: 'Cancelled',
    },
    stepKinds: {
      prepare: 'Preparation',
      mash_step: 'Mash step',
      cool: 'Cooling',
      pitch: 'Yeast pitch',
      mash: 'Mash',
      boil: 'Boil',
      ferment: 'Fermentation',
      dry_hop: 'Dry hop',
      cold_crash: 'Cold crash',
      transfer: 'Transfer',
      package: 'Packaging',
      clean: 'Cleaning',
    },
  },
  tr: {
    title: 'Bugün',
    description: 'Bugünün demleme günleri, aktif partiler ve zamanı gelen adımlar.',
    dateLabel: 'Tarih',
    brewDaysHeading: 'Demleme günleri',
    activeBatchesHeading: 'Aktif partiler',
    dueStepsHeading: 'Zamanı gelen adımlar',
    openStepLabel: 'Partileri aç',
    checklistsHeading: 'Kontrol listeleri',
    checklistsHint: "Listeler iPad veya iPhone'da doldurulur.",
    openChecklistsLabel: 'Kontrol listesi görevlerini aç',
    checklistLate: 'Gecikti',
    checklistStarted: 'Başlandı',
    retryLabel: 'Tekrar dene',
    loadingTitle: 'Bugün yükleniyor…',
    loadingDescription: 'Sunucu günün planını hazırlıyor.',
    emptyTitle: 'Bugün için plan yok',
    emptyDescription: 'Demleme günü, aktif parti veya zamanı gelen adım yok.',
    errorTitle: 'Bugün yüklenemedi.',
    errorDescription: 'Bağlantıyı kontrol edip tekrar deneyin.',
    permissionTitle: 'Bugün görünümünü görme yetkiniz yok.',
    permissionDescription: 'Erişim için çalışma alanı sahibine başvurun.',
    unknownBatch: 'Parti',
    noNextStep: 'Planlı adım yok',
    nextStepPrefix: 'Sıradaki:',
    dueStatus: 'Zamanı geldi',
    nextDuePrefix: 'Sıradaki adım',
    stages: {
      planned: 'Planlandı',
      brewing: 'Demleniyor',
      fermenting: 'Fermantasyonda',
      conditioning: 'Olgunlaşıyor',
      packaging: 'Paketleniyor',
      completed: 'Tamamlandı',
      cancelled: 'İptal edildi',
    },
    stepKinds: {
      prepare: 'Hazırlık',
      mash_step: 'Mash adımı',
      cool: 'Soğutma',
      pitch: 'Maya ekleme',
      mash: 'Mash',
      boil: 'Kaynatma',
      ferment: 'Fermantasyon',
      dry_hop: 'Dry hop',
      cold_crash: 'Soğuk dinlendirme',
      transfer: 'Aktarma',
      package: 'Paketleme',
      clean: 'Temizlik',
    },
  },
};

export function e19Text(locale: 'tr' | 'en'): E19RouteText {
  return text[locale];
}
