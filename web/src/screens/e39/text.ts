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
    description: 'Record a transfer, split or merge between two tanks.',
    modeLabel: 'Movement',
    modeOptions: { transfer: 'Transfer', split: 'Split', merge: 'Merge' },
    sourceLabel: 'Source tank',
    secondSourceLabel: 'Second source tank',
    destinationLabel: 'Destination tank',
    secondDestinationLabel: 'Second destination tank',
    volumeLabel: 'Volume (L)',
    volumeError: 'Enter a positive volume.',
    lossLabel: 'Loss (L), optional',
    lossError: 'Enter a loss from 0 to the volume.',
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
      'Transfer and split need an empty, clean destination tank. Merge needs a destination tank that holds a batch of the same recipe version: that batch stays, and the source batch closes as merged when its last liquid moves.',
    requestError: 'The movement could not be recorded.',
    uncertain:
      'The server may have received this movement. Check the same request before starting another.',
    expired:
      'The retry window has ended. Verify the movement history before attempting another transfer.',
    acknowledgeExpired: 'I checked the movement history',
    check: 'Check the same request',
    fieldErrors: {
      split_needs_remaining_volume: 'A split must leave liquid in the source tank.',
      same_vessel: 'Choose different source and destination tanks.',
      out_of_range: 'Enter a positive volume.',
      in_future: 'The time cannot be in the future.',
      source_batch_mismatch: 'The source tank now holds a different batch.',
      source_occupancy_unavailable: 'The source tank holds no batch at this time.',
      below_volume_precision: 'The volume is too small to record.',
      vessel_occupied: 'The destination tank is not empty.',
      vessel_not_clean: 'The destination tank is not clean. Record its cleaning first.',
      target_occupancy_unavailable:
        'The destination tank holds no batch at this time. A merge needs an occupied tank.',
      recipe_version_mismatch:
        'The destination tank holds a batch of a different recipe version. Only batches of the same recipe version can merge.',
      batch_closed: 'The batch is closed.',
      source_volume_exceeded: 'The source tank does not have that much liquid.',
      target_capacity_exceeded: 'The destination tank cannot hold that volume.',
    },
  },
  tr: {
    title: 'Tank hareketleri',
    description: 'İki tank arasında transfer, bölme veya birleştirme kaydedin.',
    modeLabel: 'Hareket',
    modeOptions: { transfer: 'Transfer', split: 'Bölme', merge: 'Birleştirme' },
    sourceLabel: 'Kaynak tank',
    secondSourceLabel: 'İkinci kaynak tank',
    destinationLabel: 'Hedef tank',
    secondDestinationLabel: 'İkinci hedef tank',
    volumeLabel: 'Hacim (L)',
    volumeError: 'Sıfırdan büyük bir hacim girin.',
    lossLabel: 'Kayıp (L), isteğe bağlı',
    lossError: '0 ile hacim arasında bir kayıp girin.',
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
      'Transfer ve bölme için boş ve temiz bir hedef tank gerekir. Birleştirme için hedef tankta aynı tarif sürümünden bir parti olmalıdır: o parti kalır, kaynak parti son sıvısı taşındığında birleştirilmiş olarak kapanır.',
    requestError: 'Hareket kaydedilemedi.',
    uncertain:
      'İstek sunucuya ulaşmış olabilir. Yeni hareket başlatmadan önce aynı isteği kontrol edin.',
    expired: 'Tekrar deneme süresi doldu. Yeni transferden önce hareket geçmişini doğrulayın.',
    acknowledgeExpired: 'Hareket geçmişini kontrol ettim',
    check: 'Aynı isteği kontrol et',
    fieldErrors: {
      split_needs_remaining_volume: 'Bölmede kaynak tankta sıvı kalmalıdır.',
      same_vessel: 'Kaynak ve hedef için farklı tanklar seçin.',
      out_of_range: 'Sıfırdan büyük bir hacim girin.',
      in_future: 'Zaman gelecekte olamaz.',
      source_batch_mismatch: 'Kaynak tankta artık başka bir parti var.',
      source_occupancy_unavailable: 'Kaynak tankta bu zamanda parti yok.',
      below_volume_precision: 'Hacim kaydedilemeyecek kadar küçük.',
      vessel_occupied: 'Hedef tank boş değil.',
      vessel_not_clean: 'Hedef tank temiz değil. Önce temizliğini kaydedin.',
      target_occupancy_unavailable:
        'Hedef tankta bu zamanda parti yok. Birleştirme için dolu bir tank gerekir.',
      recipe_version_mismatch:
        'Hedef tanktaki parti farklı bir tarif sürümünden. Yalnız aynı tarif sürümündeki partiler birleştirilebilir.',
      batch_closed: 'Parti kapalı.',
      source_volume_exceeded: 'Kaynak tankta bu kadar sıvı yok.',
      target_capacity_exceeded: 'Hedef tank bu hacmi alamaz.',
    },
  },
};
export function e39Text(locale = resolveLocale()): RouteText {
  return text[locale];
}
