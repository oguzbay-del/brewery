import { getTextKeys, resolveLocale, translate } from '../i18n/catalog';

const tr = {
  title: 'Araçlar',
  subtitle: 'Hesaplamalar sunucuda yapılır; bu ekran yalnızca API sonuçlarını gösterir.',
  loading: 'Yükleniyor…',
  noWorkspace: 'Araçları kullanmak için bir çalışma alanı seçin.',
  error: 'Çalışma alanı yüklenemedi',
  tabsLabel: 'Araç grupları',
  unitsNote: 'Girdi birimleri SI olarak gönderilir; ekranda birim dönüşümü yapılmaz.',
  submit: 'Hesapla',
  submitting: 'Hesaplanıyor…',
  resultTitle: 'Sonuç',
  resultEmpty: 'Henüz sonuç yok.',
  errorTitle: 'Hesaplama başarısız oldu.',
  requiredField: 'Bu alan zorunludur.',
  invalidNumber: 'Geçerli bir sayı girin.',
  fieldInvalid: 'Bu alan geçersiz.',
  optional: 'isteğe bağlı',
  yes: 'Evet',
  no: 'Hayır',
  warningsNone: 'Uyarı yok',
  groups: {
    refractometer: 'Refraktometre',
    hydrometer: 'Hidrometre düzeltmesi',
    alcohol: 'Alkol',
    priming: 'Priming şekeri',
    kegPressure: 'Fıçı basıncı',
    dilution: 'Seyreltme',
    mash: 'Strike ve infüzyon',
    converter: 'Birim çevirici',
  } as Record<string, string>,
  tools: {
    'refractometer-unfermented': 'Fermantasyon öncesi',
    'refractometer-fermenting': 'Fermantasyon sırasında',
    'hydrometer-correct': 'Sıcaklığa göre SG',
    alcohol: 'ABV ve ABW',
    'bottle-priming': 'Şişe priming şekeri',
    'keg-priming': 'Fıçıda doğal karbonasyon',
    'keg-pressure': 'Hacim ve sıcaklıktan basınç',
    dilution: 'Su veya wort ile seyreltme',
    'strike-temp': 'Strike suyu sıcaklığı',
    'infusion-temp': 'İnfüzyon suyu sıcaklığı',
    'infusion-amount': 'İnfüzyon suyu miktarı',
    'gravity-convert': 'Yoğunluk birimi',
  } as Record<string, string>,
  fields: {
    brix: 'Brix',
    wort_correction_factor: 'Düzeltme faktörü',
    og_sg: 'Başlangıç yoğunluğu (OG)',
    fg_sg: 'Son yoğunluk (FG)',
    sg: 'Yoğunluk',
    sample_temp_c: 'Numune sıcaklığı',
    calibration_temp_c: 'Kalibrasyon sıcaklığı',
    type: 'Kullanım',
    co2_volumes: 'Hedef CO₂',
    co2_vol: 'Hedef CO₂',
    temp_c: 'Bira sıcaklığı',
    volume_l: 'Bira hacmi',
    agent: 'Şeker',
    beer_l: 'Bira hacmi',
    headspace_l: 'Boşluk hacmi',
    fermentation_max_c: 'En yüksek fermantasyon sıcaklığı',
    conditioning_c: 'Olgunlaştırma sıcaklığı',
    serving_c: 'Servis sıcaklığı',
    sugar: 'Şeker',
    mode: 'Yöntem',
    partial_fraction: 'Şekerle verilen pay',
    keg_limit_bar: 'Fıçı basınç sınırı',
    purged: 'Fıçı CO₂ ile süpürüldü',
    added_volume_l: 'Eklenen hacim',
    added_is_wort: 'Eklenen sıvı wort',
    added_sg: 'Eklenen wort yoğunluğu',
    water_l: 'Strike suyu',
    grain_kg: 'Tahıl',
    grain_c: 'Tahıl sıcaklığı',
    step_c: 'Hedef mash sıcaklığı',
    tun_c: 'Kazan sıcaklığı',
    mash_water_l: 'Mash suyu',
    mash_c: 'Mash sıcaklığı',
    target_c: 'Hedef sıcaklık',
    added_l: 'Eklenecek su',
    infusion_c: 'İnfüzyon suyu sıcaklığı',
    value: 'Değer',
    from: 'Kaynak birim',
    to: 'Hedef birim',
  } as Record<string, string>,
  options: {
    type: { bottle: 'Şişe', keg_priming: 'Fıçı (şekerle)' },
    agent: {
      corn_sugar: 'Mısır şekeri (dekstroz)',
      dme: 'Kuru malt özü',
      table_sugar: 'Sofra şekeri',
    },
    sugar: { dextrose: 'Dekstroz', sucrose: 'Sakaroz', invert: 'İnvert şeker' },
    mode: { full: 'Tam doğal karbonasyon', partial: 'Kısmi, CO₂ ile tamamlama' },
    from: { sg: 'SG', plato: '°P', brix: '°Bx' },
    to: { sg: 'SG', plato: '°P', brix: '°Bx' },
  } as Record<string, Record<string, string>>,
  units: {
    brix: '°Bx',
    gravity: 'SG',
    celsius: '°C',
    liter: 'L',
    kilogram: 'kg',
    volumes: 'hacim',
    bar: 'bar',
    fraction: '0–1',
  } as Record<string, string>,
  results: {
    og_sg: 'OG (SG)',
    fg_sg: 'Şimdiki yoğunluk (SG)',
    corrected_sg: 'Düzeltilmiş SG',
    abv_pct: 'ABV (%)',
    abw_pct: 'ABW (%)',
    priming_g: 'Seçilen şeker (g)',
    corn_sugar_g: 'Mısır şekeri (g)',
    dme_g: 'Kuru malt özü (g)',
    table_sugar_g: 'Sofra şekeri (g)',
    residual_co2_volumes: 'Biradaki CO₂ (hacim)',
    keg_pressure_bar: 'Regülatör basıncı (bar)',
    sugar_g: 'Şeker (g)',
    bottle_equivalent_g: 'Şişe eşdeğeri (g)',
    headspace_share_pct: 'Boşluk payı (%)',
    serving_bar: 'Servis basıncı (bar)',
    peak_co2_vol: 'En yüksek CO₂ (hacim)',
    peak_bar: 'En yüksek basınç (bar)',
    peak_total_gauge_bar: 'En yüksek gösterge basıncı (bar)',
    co2_topup_bar: 'CO₂ tamamlama basıncı (bar)',
    warnings: 'Uyarılar',
    total_volume_l: 'Toplam hacim (L)',
    sg: 'Yeni yoğunluk (SG)',
    strike_c: 'Strike suyu (°C)',
    infusion_c: 'İnfüzyon suyu (°C)',
    above_boiling: 'Kaynama noktasının üstünde',
    added_l: 'Eklenecek su (L)',
    value: 'Sonuç',
  } as Record<string, string>,
  warnings: {
    dry_matter_unknown: 'Kuru madde bilinmiyor; 1,0 kabul edildi.',
    polynomial_below_temperature: 'Sıcaklık CO₂ tablosunun altında.',
    polynomial_above_volume: 'CO₂ hacmi tablonun üstünde.',
    peak_volume_saturated: 'Toplam CO₂ 10 hacmin üstünde.',
    peak_above_limit: 'En yüksek basınç fıçı sınırının üstünde.',
  } as Record<string, string>,
  // Filled from the text catalog (`ui.tools_calc.*`).
  addRow: '',
  removeRow: '',
  sections: {} as Record<string, string>,
  rows: {} as Record<string, string>,
  values: {} as Record<string, Record<string, string>>,
};

const en: typeof tr = {
  title: 'Tools',
  subtitle: 'Calculations run on the server; this screen only displays API results.',
  loading: 'Loading…',
  noWorkspace: 'Select a workspace to use the tools.',
  error: 'The workspace could not be loaded',
  tabsLabel: 'Tool groups',
  unitsNote: 'Inputs are sent in SI units; unit conversion is not performed in the browser.',
  submit: 'Calculate',
  submitting: 'Calculating…',
  resultTitle: 'Result',
  resultEmpty: 'No result yet.',
  errorTitle: 'The calculation failed.',
  requiredField: 'This field is required.',
  invalidNumber: 'Enter a valid number.',
  fieldInvalid: 'This field is invalid.',
  optional: 'optional',
  yes: 'Yes',
  no: 'No',
  warningsNone: 'No warnings',
  groups: {
    refractometer: 'Refractometer',
    hydrometer: 'Hydrometer correction',
    alcohol: 'Alcohol',
    priming: 'Priming sugar',
    kegPressure: 'Keg pressure',
    dilution: 'Dilution',
    mash: 'Strike and infusion',
    converter: 'Unit converter',
  },
  tools: {
    'refractometer-unfermented': 'Before fermentation',
    'refractometer-fermenting': 'During fermentation',
    'hydrometer-correct': 'SG by temperature',
    alcohol: 'ABV and ABW',
    'bottle-priming': 'Bottle priming sugar',
    'keg-priming': 'Natural carbonation in a keg',
    'keg-pressure': 'Pressure from volumes and temperature',
    dilution: 'Dilution with water or wort',
    'strike-temp': 'Strike water temperature',
    'infusion-temp': 'Infusion water temperature',
    'infusion-amount': 'Infusion water amount',
    'gravity-convert': 'Gravity unit',
  },
  fields: {
    brix: 'Brix',
    wort_correction_factor: 'Correction factor',
    og_sg: 'Original gravity (OG)',
    fg_sg: 'Final gravity (FG)',
    sg: 'Gravity',
    sample_temp_c: 'Sample temperature',
    calibration_temp_c: 'Calibration temperature',
    type: 'Use',
    co2_volumes: 'Target CO₂',
    co2_vol: 'Target CO₂',
    temp_c: 'Beer temperature',
    volume_l: 'Beer volume',
    agent: 'Sugar',
    beer_l: 'Beer volume',
    headspace_l: 'Headspace volume',
    fermentation_max_c: 'Highest fermentation temperature',
    conditioning_c: 'Conditioning temperature',
    serving_c: 'Serving temperature',
    sugar: 'Sugar',
    mode: 'Method',
    partial_fraction: 'Share given by sugar',
    keg_limit_bar: 'Keg pressure limit',
    purged: 'Keg purged with CO₂',
    added_volume_l: 'Added volume',
    added_is_wort: 'Added liquid is wort',
    added_sg: 'Added wort gravity',
    water_l: 'Strike water',
    grain_kg: 'Grain',
    grain_c: 'Grain temperature',
    step_c: 'Target mash temperature',
    tun_c: 'Tun temperature',
    mash_water_l: 'Mash water',
    mash_c: 'Mash temperature',
    target_c: 'Target temperature',
    added_l: 'Water to add',
    infusion_c: 'Infusion water temperature',
    value: 'Value',
    from: 'Source unit',
    to: 'Target unit',
  },
  options: {
    type: { bottle: 'Bottle', keg_priming: 'Keg (with sugar)' },
    agent: {
      corn_sugar: 'Corn sugar (dextrose)',
      dme: 'Dry malt extract',
      table_sugar: 'Table sugar',
    },
    sugar: { dextrose: 'Dextrose', sucrose: 'Sucrose', invert: 'Invert sugar' },
    mode: { full: 'Full natural carbonation', partial: 'Partial, top up with CO₂' },
    from: { sg: 'SG', plato: '°P', brix: '°Bx' },
    to: { sg: 'SG', plato: '°P', brix: '°Bx' },
  },
  units: {
    brix: '°Bx',
    gravity: 'SG',
    celsius: '°C',
    liter: 'L',
    kilogram: 'kg',
    volumes: 'vol',
    bar: 'bar',
    fraction: '0–1',
  },
  results: {
    og_sg: 'OG (SG)',
    fg_sg: 'Current gravity (SG)',
    corrected_sg: 'Corrected SG',
    abv_pct: 'ABV (%)',
    abw_pct: 'ABW (%)',
    priming_g: 'Selected sugar (g)',
    corn_sugar_g: 'Corn sugar (g)',
    dme_g: 'Dry malt extract (g)',
    table_sugar_g: 'Table sugar (g)',
    residual_co2_volumes: 'CO₂ in the beer (vol)',
    keg_pressure_bar: 'Regulator pressure (bar)',
    sugar_g: 'Sugar (g)',
    bottle_equivalent_g: 'Bottle equivalent (g)',
    headspace_share_pct: 'Headspace share (%)',
    serving_bar: 'Serving pressure (bar)',
    peak_co2_vol: 'Peak CO₂ (vol)',
    peak_bar: 'Peak pressure (bar)',
    peak_total_gauge_bar: 'Peak gauge pressure (bar)',
    co2_topup_bar: 'CO₂ top-up pressure (bar)',
    warnings: 'Warnings',
    total_volume_l: 'Total volume (L)',
    sg: 'New gravity (SG)',
    strike_c: 'Strike water (°C)',
    infusion_c: 'Infusion water (°C)',
    above_boiling: 'Above the boiling point',
    added_l: 'Water to add (L)',
    value: 'Result',
  },
  warnings: {
    dry_matter_unknown: 'Dry matter unknown; 1.0 is used.',
    polynomial_below_temperature: 'The temperature is below the CO₂ table.',
    polynomial_above_volume: 'The CO₂ volume is above the table.',
    peak_volume_saturated: 'The total CO₂ is above 10 volumes.',
    peak_above_limit: 'The peak pressure is above the keg limit.',
  },
  addRow: '',
  removeRow: '',
  sections: {},
  rows: {},
  values: {},
};

export const messages = { tr, en };

export type Locale = keyof typeof messages;
export type Messages = typeof tr;

const PREFIX = 'ui.tools_calc.';

/** The texts of one section of the catalog (`ui.tools_calc.<section>.<name>`). */
function section(locale: Locale, name: string): Record<string, string> {
  const prefix = `${PREFIX}${name}.`;
  return Object.fromEntries(
    getTextKeys(locale)
      .filter((key) => key.startsWith(prefix))
      .map((key) => [key.slice(prefix.length), translate(key, locale)]),
  );
}

/** Groups `<field>.<value>` names by the field. */
function grouped(flat: Record<string, string>): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const [name, value] of Object.entries(flat)) {
    const [field = '', option = ''] = name.split('.');
    (out[field] ??= {})[option] = value;
  }
  return out;
}

/** Result texts of one tool: the catalog key has `_` where the tool id has `-`. */
function toolResults(flat: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(flat).map(([name, value]) => {
      const dot = name.indexOf('.');
      const id = dot < 0 ? name : `${name.slice(0, dot).replace(/_/g, '-')}${name.slice(dot)}`;
      return [id, value];
    }),
  );
}

const cache = new Map<Locale, Messages>();

export function getMessages(): Messages {
  const raw = String(resolveLocale()).toLowerCase();
  const locale: Locale = raw.startsWith('en') ? 'en' : 'tr';
  const cached = cache.get(locale);
  if (cached) return cached;

  const base = messages[locale];
  const rowActions = section(locale, 'row_action');
  const merged: Messages = {
    ...base,
    addRow: rowActions.add ?? '',
    removeRow: rowActions.remove ?? '',
    groups: { ...base.groups, ...section(locale, 'group') },
    tools: {
      ...base.tools,
      ...Object.fromEntries(
        Object.entries(section(locale, 'tool')).map(([id, value]) => [
          id.replace(/_/g, '-'),
          value,
        ]),
      ),
    },
    fields: { ...base.fields, ...section(locale, 'field') },
    options: { ...base.options, ...grouped(section(locale, 'option')) },
    units: { ...base.units, ...section(locale, 'unit') },
    results: { ...base.results, ...toolResults(section(locale, 'result')) },
    warnings: { ...base.warnings, ...section(locale, 'warning') },
    sections: section(locale, 'section'),
    rows: section(locale, 'rows'),
    values: grouped(section(locale, 'value')),
  };
  cache.set(locale, merged);
  return merged;
}
