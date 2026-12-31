import { resolveLocale } from '../../../i18n/catalog';

export type LineEditorLocale = 'tr' | 'en';

export interface LineEditorText {
  heading: string;
  fermentables: string;
  hops: string;
  yeasts: string;
  miscs: string;
  name: string;
  amountKg: string;
  amount: string;
  yieldPct: string;
  grainType: string;
  grainTypes: Record<string, string>;
  colorSrm: string;
  alphaPct: string;
  timeMin: string;
  packs: string;
  form: string;
  usage: string;
  isLiquid: string;
  addLine: string;
  removeLine: string;
  lineLabel: (section: string, index: number) => string;
  search: string;
  searchHint: string;
  searching: string;
  noResults: string;
  searchFailed: string;
  addFromLibrary: (name: string) => string;
  noLines: string;
  numberInvalid: string;
  defaultOption: string;
  chooseOption: string;
  usages: Record<string, string>;
  forms: Record<string, string>;
}

const en: LineEditorText = {
  heading: 'Ingredients',
  fermentables: 'Fermentables',
  hops: 'Hops',
  yeasts: 'Yeast',
  miscs: 'Other ingredients',
  name: 'Name',
  amountKg: 'Amount (kg)',
  amount: 'Amount (kg or L)',
  yieldPct: 'Yield (%)',
  grainType: 'Grain type',
  grainTypes: {
    grain: 'Grain',
    extract: 'Malt extract',
    sugar: 'Sugar',
    adjunct: 'Adjunct',
    dry_extract: 'Dry extract',
    fruit: 'Fruit',
    juice: 'Juice',
    honey: 'Honey',
    acid: 'Acid',
  },
  colorSrm: 'Color (SRM)',
  alphaPct: 'Alpha acid (%)',
  timeMin: 'Time (min)',
  packs: 'Packs',
  form: 'Form',
  usage: 'Use',
  isLiquid: 'Liquid',
  addLine: 'Add line',
  removeLine: 'Remove line',
  lineLabel: (section, index) => `${section}, line ${index}`,
  search: 'Search the library',
  searchHint: 'Type at least 2 letters.',
  searching: 'Searching…',
  noResults: 'No ingredient found.',
  searchFailed: 'The library could not be searched.',
  addFromLibrary: (name) => `Add ${name}`,
  noLines: 'No lines yet.',
  numberInvalid: 'Enter a valid number.',
  defaultOption: 'Default',
  chooseOption: 'Choose',
  usages: {
    mash: 'Mash',
    steep: 'Steep',
    boil: 'Boil',
    whirlpool: 'Whirlpool',
    first_wort: 'First wort',
    dry_hop: 'Dry hop',
    primary: 'Primary',
    secondary: 'Secondary',
    tertiary: 'Tertiary',
    bottling: 'Bottling',
    sparge: 'Sparge',
  },
  forms: {
    pellet: 'Pellet',
    plug: 'Plug',
    leaf: 'Leaf',
    co2_extract: 'CO₂ extract',
    isomerized_extract: 'Isomerized extract',
    liquid: 'Liquid',
    dry: 'Dry',
    slant: 'Slant',
    culture: 'Culture',
  },
};

const tr: LineEditorText = {
  heading: 'Malzemeler',
  fermentables: 'Fermente edilebilirler',
  hops: 'Şerbetçiotları',
  yeasts: 'Maya',
  miscs: 'Diğer malzemeler',
  name: 'Ad',
  amountKg: 'Miktar (kg)',
  amount: 'Miktar (kg veya L)',
  yieldPct: 'Verim (%)',
  grainType: 'Tahıl türü',
  grainTypes: {
    grain: 'Tahıl',
    extract: 'Malt özütü',
    sugar: 'Şeker',
    adjunct: 'Katkı tahılı',
    dry_extract: 'Kuru özüt',
    fruit: 'Meyve',
    juice: 'Meyve suyu',
    honey: 'Bal',
    acid: 'Asit',
  },
  colorSrm: 'Renk (SRM)',
  alphaPct: 'Alfa asit (%)',
  timeMin: 'Süre (dk)',
  packs: 'Paket',
  form: 'Biçim',
  usage: 'Kullanım',
  isLiquid: 'Sıvı',
  addLine: 'Satır ekle',
  removeLine: 'Satırı kaldır',
  lineLabel: (section, index) => `${section}, satır ${index}`,
  search: 'Kütüphanede ara',
  searchHint: 'En az 2 harf yaz.',
  searching: 'Aranıyor…',
  noResults: 'Malzeme bulunamadı.',
  searchFailed: 'Kütüphanede arama yapılamadı.',
  addFromLibrary: (name) => `${name} ekle`,
  noLines: 'Henüz satır yok.',
  numberInvalid: 'Geçerli bir sayı gir.',
  defaultOption: 'Varsayılan',
  chooseOption: 'Seç',
  usages: {
    mash: 'Mayşe',
    steep: 'Demleme',
    boil: 'Kaynatma',
    whirlpool: 'Whirlpool',
    first_wort: 'İlk şıra',
    dry_hop: 'Kuru şerbetçiotu',
    primary: 'Birincil',
    secondary: 'İkincil',
    tertiary: 'Üçüncül',
    bottling: 'Şişeleme',
    sparge: 'Yıkama',
  },
  forms: {
    pellet: 'Pelet',
    plug: 'Tıkaç',
    leaf: 'Yaprak',
    co2_extract: 'CO₂ özütü',
    isomerized_extract: 'İzomerize özüt',
    liquid: 'Sıvı',
    dry: 'Kuru',
    slant: 'Eğik agar',
    culture: 'Kültür',
  },
};

export function lineEditorText(locale: LineEditorLocale = resolveLocale()): LineEditorText {
  return locale === 'tr' ? tr : en;
}
