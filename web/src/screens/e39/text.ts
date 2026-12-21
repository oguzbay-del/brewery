import { resolveLocale } from '../../i18n/catalog';
import type { E39Text } from './E39Screen';

type RouteText = E39Text & {
  limits: string;
  requestError: string;
  uncertain: string;
  expired: string;
  acknowledgeExpired: string;
  check: string;
  fieldErrors: Record<string, string>;
};

const text: Record<'tr' | 'en', RouteText> = {
  en: {
    title: 'Tank movements',
    description: 'Record a transfer or split between two tanks.',
    modeLabel: 'Movement',
    modeOptions: { transfer: 'Transfer', split: 'Split', merge: 'Merge' },
    sourceLabel: 'Source tank',
    secondSourceLabel: 'Second source tank',
    destinationLabel: 'Destination tank',
    secondDestinationLabel: 'Second destination tank',
    volumeLabel: 'Volume (L)',
    volumeError: 'Enter a positive volume.',
    noteLabel: 'Note',
    placeholder: 'Select a tank',
    submit: 'Record movement',
    submitting: 'Recording…',
    sameVesselError: 'Choose different source and destination tanks.',
    loadingTitle: 'Loading tanks…',
    emptyTitle: 'No tanks are available.',
    emptyDescription: 'Add a tank in Settings first.',
    errorTitle: 'Tanks could not be loaded.',
    errorDescription: 'Try again.',
    retry: 'Try again',
    forbiddenTitle: 'You do not have permission to see these tanks.',
    forbiddenDescription: '',
    blockedTitle: 'Tank movements are not available.',
    blockedDescription: 'The server operation is not connected.',
    successTitle: 'Tank movement recorded.',
    limits:
      'A split leaves some liquid in the source and moves the rest to one empty, clean tank. Merging is not available yet.',
    requestError: 'The movement could not be recorded.',
    uncertain:
      'The server may have received this movement. Check the same request before starting another.',
    expired:
      'The retry window has ended. Verify the movement history before attempting another transfer.',
    acknowledgeExpired: 'I checked the movement history',
    check: 'Check the same request',
    fieldErrors: {
      split_needs_remaining_volume: 'A split must leave liquid in the source tank.',
      source_volume_exceeded: 'The source tank does not have that much liquid.',
      target_capacity_exceeded: 'The destination tank cannot hold that volume.',
    },
  },
  tr: {
    title: 'Tank hareketleri',
    description: 'İki tank arasında transfer veya bölme kaydedin.',
    modeLabel: 'Hareket',
    modeOptions: { transfer: 'Transfer', split: 'Bölme', merge: 'Birleştirme' },
    sourceLabel: 'Kaynak tank',
    secondSourceLabel: 'İkinci kaynak tank',
    destinationLabel: 'Hedef tank',
    secondDestinationLabel: 'İkinci hedef tank',
    volumeLabel: 'Hacim (L)',
    volumeError: 'Sıfırdan büyük bir hacim girin.',
    noteLabel: 'Not',
    placeholder: 'Tank seçin',
    submit: 'Hareketi kaydet',
    submitting: 'Kaydediliyor…',
    sameVesselError: 'Kaynak ve hedef için farklı tanklar seçin.',
    loadingTitle: 'Tanklar yükleniyor…',
    emptyTitle: 'Kullanılabilir tank yok.',
    emptyDescription: 'Önce Ayarlar’dan tank ekleyin.',
    errorTitle: 'Tanklar yüklenemedi.',
    errorDescription: 'Tekrar deneyin.',
    retry: 'Tekrar dene',
    forbiddenTitle: 'Bu tankları görme yetkiniz yok.',
    forbiddenDescription: '',
    blockedTitle: 'Tank hareketleri kullanılamıyor.',
    blockedDescription: 'Sunucu işlemi bağlı değil.',
    successTitle: 'Tank hareketi kaydedildi.',
    limits:
      'Bölmede sıvının bir kısmı kaynakta kalır, diğer kısmı tek bir boş ve temiz tanka gider. Birleştirme henüz kullanılamıyor.',
    requestError: 'Hareket kaydedilemedi.',
    uncertain:
      'İstek sunucuya ulaşmış olabilir. Yeni hareket başlatmadan önce aynı isteği kontrol edin.',
    expired: 'Tekrar deneme süresi doldu. Yeni transferden önce hareket geçmişini doğrulayın.',
    acknowledgeExpired: 'Hareket geçmişini kontrol ettim',
    check: 'Aynı isteği kontrol et',
    fieldErrors: {
      split_needs_remaining_volume: 'Bölmede kaynak tankta sıvı kalmalıdır.',
      source_volume_exceeded: 'Kaynak tankta bu kadar sıvı yok.',
      target_capacity_exceeded: 'Hedef tank bu hacmi alamaz.',
    },
  },
};
export function e39Text(locale = resolveLocale()): RouteText {
  return text[locale];
}
