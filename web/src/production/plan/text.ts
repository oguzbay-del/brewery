import { resolveLocale } from '../../i18n/catalog';

export interface TankPlanText {
  title: string;
  add: string;
  loading: string;
  error: string;
  denied: string;
  retry: string;
  empty: string;
  occupied: string;
  emptyCount: (count: number) => string;
  fill: string;
  volume: (used: string, capacity: string) => string;
  freeSoon: string;
  none: string;
  conflicts: string;
  filterLabel: string;
  filters: Record<'all' | 'fermenter' | 'brite' | 'free' | 'problem', string>;
  rangeLabel: string;
  weeks: (count: number) => string;
  earlier: string;
  later: string;
  today: string;
  vessel: string;
  noMatch: string;
  estimate: string;
  planned: string;
  cleaning: string;
  cleaningShort: string;
  conflict: string;
  unknownEnd: string;
  stages: Record<string, string>;
  kinds: Record<string, string>;
  legend: string;
  close: string;
  openBatch: string;
  remove: string;
  removeError: string;
  dates: string;
  batch: string;
  chooseBatch: string;
  chooseVessel: string;
  startsOn: string;
  endsOn: string;
  endsOnHint: string;
  plannedVolume: string;
  save: string;
  saving: string;
  required: string;
  noBatch: string;
  saveError: string;
  openCalendar: string;
  previousMonth: string;
  nextMonth: string;
  errors: Record<string, string>;
}

const text: Record<'tr' | 'en', TankPlanText> = {
  en: {
    title: 'Tank plan',
    add: 'Plan a tank',
    loading: 'Loading the tank plan',
    error: 'The tank plan did not load.',
    denied: 'You do not have access to the tank plan.',
    retry: 'Try again',
    empty: 'There are no tanks. Add a tank on the production board.',
    occupied: 'Tanks in use',
    emptyCount: (count) => `${count} empty`,
    fill: 'Volume in tanks',
    volume: (used, capacity) => `${used} of ${capacity}\u00a0L`,
    freeSoon: 'Free within 7 days',
    none: 'None',
    conflicts: 'Conflicts',
    filterLabel: 'Tanks to show',
    filters: {
      all: 'All',
      fermenter: 'Fermenters',
      brite: 'Brite tanks',
      free: 'Empty now',
      problem: 'Conflicts',
    },
    rangeLabel: 'Range',
    weeks: (count) => `${count} weeks`,
    earlier: 'Earlier',
    later: 'Later',
    today: 'Today',
    vessel: 'Tank',
    noMatch: 'No tank matches this filter.',
    estimate: 'Expected',
    planned: 'Planned',
    cleaning: 'Cleaned',
    cleaningShort: 'CIP',
    conflict: 'Conflict',
    unknownEnd: 'End not known',
    stages: {
      planned: 'Planned',
      brewing: 'Brewing',
      fermenting: 'Fermenting',
      conditioning: 'Conditioning',
      packaging: 'Packaging',
      completed: 'Completed',
      cancelled: 'Cancelled',
    },
    kinds: {
      fermenter: 'Fermenter',
      brite: 'Brite tank',
      yeast_brink: 'Yeast tank',
      other: 'Other',
    },
    legend: 'Legend',
    close: 'Close',
    openBatch: 'Open batch',
    remove: 'Remove plan',
    removeError: 'The plan was not removed.',
    dates: 'Dates',
    batch: 'Batch',
    chooseBatch: 'Choose a batch',
    chooseVessel: 'Choose a tank',
    startsOn: 'Into the tank',
    endsOn: 'Tank free again',
    endsOnHint: 'The next batch can start on this day.',
    plannedVolume: 'Volume (L), optional',
    save: 'Save plan',
    saving: 'Saving',
    required: 'This field is required.',
    noBatch: 'There is no open batch to plan.',
    saveError: 'The plan was not saved.',
    openCalendar: 'Open calendar',
    previousMonth: 'Previous month',
    nextMonth: 'Next month',
    errors: {
      before_start: 'The free day must be after the first day.',
      in_past: 'The plan is in the past.',
      out_of_range: 'A value is out of range.',
      batch_closed: 'The batch is closed.',
      target_capacity_exceeded: 'The volume is more than the tank holds.',
    },
  },
  tr: {
    title: 'Tank planı',
    add: 'Tank planla',
    loading: 'Tank planı yükleniyor',
    error: 'Tank planı yüklenemedi.',
    denied: 'Tank planına erişiminiz yok.',
    retry: 'Yeniden dene',
    empty: 'Tank yok. Üretim panosundan tank ekleyin.',
    occupied: 'Dolu tank',
    emptyCount: (count) => `${count} tank boş`,
    fill: 'Hacim doluluğu',
    volume: (used, capacity) => `${used} / ${capacity}\u00a0L`,
    freeSoon: '7 günde boşalacak',
    none: 'Yok',
    conflicts: 'Çakışma',
    filterLabel: 'Gösterilecek tanklar',
    filters: {
      all: 'Tümü',
      fermenter: 'Fermenter',
      brite: 'Parlak tank',
      free: 'Şu an boş',
      problem: 'Çakışan',
    },
    rangeLabel: 'Aralık',
    weeks: (count) => `${count} hafta`,
    earlier: 'Önceki',
    later: 'Sonraki',
    today: 'Bugün',
    vessel: 'Tank',
    noMatch: 'Bu filtreye uyan tank yok.',
    estimate: 'Tahmini',
    planned: 'Planlanan',
    cleaning: 'Temizlendi',
    cleaningShort: 'CIP',
    conflict: 'Çakışma',
    unknownEnd: 'Bitiş belli değil',
    stages: {
      planned: 'Planlandı',
      brewing: 'Demleniyor',
      fermenting: 'Fermantasyon',
      conditioning: 'Dinlendirme',
      packaging: 'Paketleme',
      completed: 'Tamamlandı',
      cancelled: 'İptal',
    },
    kinds: {
      fermenter: 'Fermenter',
      brite: 'Parlak tank',
      yeast_brink: 'Maya tankı',
      other: 'Diğer',
    },
    legend: 'Renkler',
    close: 'Kapat',
    openBatch: 'Partiyi aç',
    remove: 'Planı kaldır',
    removeError: 'Plan kaldırılamadı.',
    dates: 'Tarihler',
    batch: 'Parti',
    chooseBatch: 'Parti seçin',
    chooseVessel: 'Tank seçin',
    startsOn: 'Tanka giriş',
    endsOn: 'Tankın boşalacağı gün',
    endsOnHint: 'Sıradaki parti bu gün girebilir.',
    plannedVolume: 'Hacim (L), isteğe bağlı',
    save: 'Planı kaydet',
    saving: 'Kaydediliyor',
    required: 'Bu alan zorunlu.',
    noBatch: 'Planlanacak açık parti yok.',
    saveError: 'Plan kaydedilemedi.',
    openCalendar: 'Takvimi aç',
    previousMonth: 'Önceki ay',
    nextMonth: 'Sonraki ay',
    errors: {
      before_start: 'Boşalma günü giriş gününden sonra olmalı.',
      in_past: 'Plan geçmişte kalıyor.',
      out_of_range: 'Bir değer aralık dışında.',
      batch_closed: 'Parti kapalı.',
      target_capacity_exceeded: 'Hacim tankın kapasitesinden fazla.',
    },
  },
};

export function tankPlanText(locale: ReturnType<typeof resolveLocale> = resolveLocale()) {
  return { locale, ...text[locale === 'tr' ? 'tr' : 'en'] };
}
