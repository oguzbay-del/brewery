import type { Locale } from '../i18n/catalog';

const en = {
  title: 'Calculation',
  // The order of `recipe_version_calculate`: recipe option, workspace setting, engine default.
  description:
    'The calculation values of this workspace. Recipe drafts use them; an option stored in a recipe comes first. A published recipe keeps the values of its publication.',
  readOnly: 'Only a member who manages the workspace can change these values.',
  loading: 'Loading the calculation settings…',
  loadError: 'The calculation settings could not be loaded.',
  denied: 'You do not have permission for the calculation settings.',
  retry: 'Try again',
  bitterness: 'Bitterness and hops',
  mash: 'Mash and steeping',
  emptyHint: 'Leave a field empty to use the default of the calculation service.',
  default: 'Default',
  on: 'On',
  off: 'Off',
  save: 'Save',
  saving: 'Saving…',
  saved: 'Saved.',
  saveError: 'The change could not be saved.',
  invalid: 'The server did not accept a value. Check the fields.',
  saveDenied: 'You do not have permission to change these values.',
  changedElsewhere: 'Someone else changed the values. The current values are shown.',
  fields: {
    ibu_equation: 'IBU model',
    hop_type_adj: 'Hop form adjustment',
    hop_leaf_adj_pct: 'Leaf hop adjustment',
    hop_plug_adj_pct: 'Plug hop adjustment',
    hop_pellet_adj_pct: 'Pellet hop adjustment',
    hop_first_wort_adj_pct: 'First wort hop adjustment',
    hop_mash_adj_pct: 'Mash hop adjustment',
    mash_fg_adjust: 'FG adjustment for the mash temperature',
    mash_fg_adj_temp_c: 'Reference mash temperature',
    mash_fg_adj_slope_pct_per_c: 'Change for each degree',
    steep_efficiency_pct: 'Steep efficiency',
  },
};

export type CalculationText = typeof en;

const tr: CalculationText = {
  title: 'Hesaplama',
  description:
    'Bu çalışma alanının hesap değerleri. Tarif taslakları bunları kullanır; tarifte kayıtlı seçenek önce gelir. Yayınlanmış tarif, yayınlandığı andaki değerleri korur.',
  readOnly: 'Bu değerleri yalnız çalışma alanını yöneten bir üye değiştirebilir.',
  loading: 'Hesap ayarları yükleniyor…',
  loadError: 'Hesap ayarları yüklenemedi.',
  denied: 'Hesap ayarları için yetkiniz yok.',
  retry: 'Tekrar dene',
  bitterness: 'Acılık ve şerbetçiotu',
  mash: 'Mash ve steep',
  emptyHint: 'Hesap servisinin varsayılanını kullanmak için alanı boş bırakın.',
  default: 'Varsayılan',
  on: 'Açık',
  off: 'Kapalı',
  save: 'Kaydet',
  saving: 'Kaydediliyor…',
  saved: 'Kaydedildi.',
  saveError: 'Değişiklik kaydedilemedi.',
  invalid: 'Sunucu bir değeri kabul etmedi. Alanları kontrol edin.',
  saveDenied: 'Bu değerleri değiştirme yetkiniz yok.',
  changedElsewhere: 'Değerleri başka biri değiştirdi. Güncel değerler gösteriliyor.',
  fields: {
    ibu_equation: 'IBU modeli',
    hop_type_adj: 'Şerbetçiotu biçimi düzeltmesi',
    hop_leaf_adj_pct: 'Yaprak düzeltmesi',
    hop_plug_adj_pct: 'Tıpa (plug) düzeltmesi',
    hop_pellet_adj_pct: 'Pellet düzeltmesi',
    hop_first_wort_adj_pct: 'İlk şıra (FWH) düzeltmesi',
    hop_mash_adj_pct: 'Mash şerbetçiotu düzeltmesi',
    mash_fg_adjust: 'Mash sıcaklığına göre FG düzeltmesi',
    mash_fg_adj_temp_c: 'Referans mash sıcaklığı',
    mash_fg_adj_slope_pct_per_c: 'Derece başına değişim',
    steep_efficiency_pct: 'Steep verimi',
  },
};

export function calculationText(locale: Locale): CalculationText {
  return locale === 'tr' ? tr : en;
}
