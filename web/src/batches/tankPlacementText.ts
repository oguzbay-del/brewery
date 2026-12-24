import { resolveLocale } from '../i18n/catalog';

export interface TankPlacementText {
  title: string;
  open: string;
  cancel: string;
  tank: string;
  choose: string;
  volume: string;
  volumeError: string;
  time: string;
  timeError: string;
  pastNote: string;
  submit: string;
  submitting: string;
  noEmptyTank: string;
  placed: (tank: string) => string;
  loading: string;
  loadError: string;
  retry: string;
  error: string;
  forbidden: string;
  errors: Record<string, string>;
}

const text: Record<'tr' | 'en', TankPlacementText> = {
  en: {
    title: 'Tank',
    open: 'Place in a tank',
    cancel: 'Cancel',
    tank: 'Empty tank',
    choose: 'Select a tank',
    volume: 'Volume (L)',
    volumeError: 'Enter a positive volume.',
    time: 'Time the batch went into the tank',
    timeError: 'Enter the date and time.',
    pastNote:
      'If you enter a time in the past, the batch also gets the held device readings of this tank from that time, up to the last 30 days.',
    submit: 'Place batch',
    submitting: 'Placing…',
    noEmptyTank: 'There is no empty tank.',
    placed: (tank) => `The batch is in tank ${tank}.`,
    loading: 'Loading tanks.',
    loadError: 'Tanks could not be loaded.',
    retry: 'Retry',
    error: 'The batch could not be placed.',
    forbidden: 'You do not have permission to place a batch.',
    errors: {
      out_of_range: 'Enter a positive volume.',
      in_future: 'The time cannot be in the future.',
      batch_closed: 'The batch is closed.',
      batch_already_placed: 'The batch is already in a tank at this time.',
      target_capacity_exceeded: 'The tank cannot hold that volume.',
      vessel_occupied: 'The tank is not empty at this time.',
      vessel_not_clean: 'The tank is not clean at this time. Record its cleaning first.',
    },
  },
  tr: {
    title: 'Tank',
    open: 'Tanka yerleştir',
    cancel: 'Vazgeç',
    tank: 'Boş tank',
    choose: 'Tank seçin',
    volume: 'Hacim (L)',
    volumeError: 'Sıfırdan büyük bir hacim girin.',
    time: 'Partinin tanka girdiği zaman',
    timeError: 'Tarih ve saat girin.',
    pastNote:
      'Geçmiş bir zaman girerseniz bu tankın bekletilen cihaz okumaları da o zamandan itibaren, en fazla son 30 gün için, partiye eklenir.',
    submit: 'Partiyi yerleştir',
    submitting: 'Yerleştiriliyor…',
    noEmptyTank: 'Boş tank yok.',
    placed: (tank) => `Parti ${tank} tankında.`,
    loading: 'Tanklar yükleniyor.',
    loadError: 'Tanklar yüklenemedi.',
    retry: 'Tekrar dene',
    error: 'Parti yerleştirilemedi.',
    forbidden: 'Parti yerleştirme yetkiniz yok.',
    errors: {
      out_of_range: 'Sıfırdan büyük bir hacim girin.',
      in_future: 'Zaman gelecekte olamaz.',
      batch_closed: 'Parti kapalı.',
      batch_already_placed: 'Parti bu zamanda zaten bir tankta.',
      target_capacity_exceeded: 'Tank bu hacmi alamaz.',
      vessel_occupied: 'Tank bu zamanda boş değil.',
      vessel_not_clean: 'Tank bu zamanda temiz değil. Önce temizliğini kaydedin.',
    },
  },
};

export function tankPlacementText(locale = resolveLocale()): TankPlacementText {
  return text[locale];
}
