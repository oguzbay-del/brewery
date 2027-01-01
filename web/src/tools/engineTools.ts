import type { GroupId, ToolDef, ToolFieldDef, UnitKey } from './definitions';
import type { ToolEndpoint } from './api';

// The tools of the #2286 operations. `tax-report` and `fermentation-track` have no
// screen here (reasons: gelistirme/SORU-KAYDI.md, #2322).

type Extra = Partial<Omit<ToolFieldDef, 'kind' | 'name' | 'unit'>>;

function num(name: string, unit?: UnitKey, extra: Extra = {}): ToolFieldDef {
  return { kind: 'number', name, unit, step: 'any', ...extra };
}

function opt(name: string, unit?: UnitKey, extra: Extra = {}): ToolFieldDef {
  return num(name, unit, { optional: true, ...extra });
}

function select(name: string, options: readonly string[], text?: string): ToolFieldDef {
  return { kind: 'select', name, options, text };
}

function check(name: string): ToolFieldDef {
  return { kind: 'checkbox', name };
}

function decimal(name: string): ToolFieldDef {
  return { kind: 'decimal', name, step: '0.01' };
}

function rows(name: string, columns: ToolFieldDef[], initialRows = 1): ToolFieldDef {
  return { kind: 'rows', name, columns, initialRows };
}

/** A list of numbers: one input in each row. */
function values(name: string, unit?: UnitKey, initialRows = 1): ToolFieldDef {
  return { kind: 'rows', name, scalar: true, columns: [num(name, unit)], initialRows };
}

function tool(group: GroupId, id: ToolEndpoint, fields: ToolFieldDef[]): ToolDef {
  return { id, group, endpoint: id, fields };
}

/** The mash tun object. All three are optional; the server asks for all of them together. */
const TUN = [
  opt('tun.mass_kg', 'kilogram', { text: 'tun_mass_kg' }),
  opt('tun.specific_heat_cal', undefined, { text: 'tun_specific_heat_cal' }),
  opt('tun.volume_l', 'liter', { text: 'tun_volume_l' }),
];

const IONS = [
  'calcium_ppm',
  'magnesium_ppm',
  'sodium_ppm',
  'sulfate_ppm',
  'chloride_ppm',
  'bicarbonate_ppm',
];

function ions(prefix: string, section?: string): ToolFieldDef[] {
  return IONS.map((ion) => num(`${prefix}.${ion}`, 'ppm', { text: ion, section }));
}

const FERMENTATION_KINDS = ['ale', 'lager'];

export const ENGINE_TOOLS: readonly ToolDef[] = [
  tool('mash', 'mash-schedule', [
    rows('steps', [
      select('kind', ['infusion', 'decoction', 'temperature'], 'step_kind'),
      num('temp_c', 'celsius', { text: 'step_temp_c' }),
      num('infusion_l', 'liter'),
    ]),
    num('grain_kg', 'kilogram'),
    num('grain_c', 'celsius'),
    ...TUN,
    opt('tun_c', 'celsius'),
    opt('deadspace_l', 'liter'),
    opt('boil_c', 'celsius'),
    check('biab'),
    opt('biab_volume_l', 'liter'),
  ]),
  tool('mash', 'decoction-volume', [
    num('target_c', 'celsius'),
    num('mash_water_l', 'liter'),
    num('mash_c', 'celsius'),
    num('grain_kg', 'kilogram'),
    ...TUN,
    opt('boil_c', 'celsius'),
  ]),
  tool('mash', 'sparge-plan', [
    num('mash_water_l', 'liter'),
    num('sparge_l', 'liter'),
    num('grain_kg', 'kilogram'),
    num('absorb_l', 'liter'),
    num('tun_l', 'liter'),
    num('fill_pct', 'percent'),
    check('even'),
    check('drain_first'),
  ]),
  tool('mash', 'total-water', [
    select(
      'kind',
      ['all_grain', 'partial_mash', 'extract', 'cider', 'mead', 'wine', 'seltzer'],
      'recipe_kind',
    ),
    num('batch_l', 'liter'),
    num('preboil_l', 'liter'),
    num('mash_water_l', 'liter'),
    num('sparge_l', 'liter'),
    num('topup_kettle_l', 'liter'),
    num('topup_fermenter_l', 'liter'),
    check('has_boil_ingredients'),
  ]),
  tool('priming', 'cask-conditioning', [
    num('volume_l', 'liter'),
    opt('co2_vol', 'volumes'),
    num('rack_sg', 'gravity'),
    num('fg_reference_sg', 'gravity'),
    num('fermentation_max_c', 'celsius'),
    num('cellar_c', 'celsius'),
    select('sugar', ['dextrose', 'sucrose', 'invert']),
    opt('dry_matter_fraction', 'fraction'),
    opt('finings_ml_per_l'),
    opt('base_days', 'days'),
    opt('base_temp_c', 'celsius'),
  ]),
  tool('fermentation', 'fermentation-schedule', [
    num('og_sg', 'gravity'),
    select('kind', FERMENTATION_KINDS, 'ferm_kind'),
    rows('ramps', [
      num('from_c', 'celsius'),
      num('to_c', 'celsius'),
      opt('rate_c_per_day', 'celsius_per_day'),
    ]),
  ]),
  tool('fermentation', 'spunding', [
    num('target_co2_vol', 'volumes'),
    num('temp_c', 'celsius'),
    num('fg_expected_sg', 'gravity'),
    opt('tank_max_bar', 'bar'),
    opt('fg_low_sg', 'gravity'),
    opt('fg_high_sg', 'gravity'),
  ]),
  tool('fermentation', 'no-chill-ibu', [
    rows('hops', [
      num('amount_g', 'gram'),
      num('alpha_pct', 'percent'),
      num('time_min', 'minutes'),
    ]),
    num('boil_sg', 'gravity'),
    num('volume_l', 'liter', { text: 'batch_l' }),
    select('mode', ['rule', 'model'], 'ibu_mode'),
    opt('cube_fill_c', 'celsius'),
    opt('ambient_c', 'celsius'),
    opt('cube_l', 'liter'),
  ]),
  tool('dilution', 'blend', [
    rows(
      'components',
      [
        num('volume_l', 'liter'),
        num('abv_pct', 'percent'),
        num('ibu', 'ibu'),
        num('color_srm'),
        num('co2_vol', 'volumes'),
        num('extract_p', 'plato'),
      ],
      2,
    ),
  ]),
  tool('dilution', 'blend-to-target', [
    num('first_volume_l', 'liter'),
    num('first_value'),
    num('second_value'),
    num('target_value'),
  ]),
  tool('yeast', 'yeast-reuse', [
    num('pitch_rate_m_ml_p', 'cellrate'),
    num('wort_volume_l', 'liter'),
    num('wort_extract_p', 'plato'),
    opt('count.total_counted', undefined, { text: 'total_counted' }),
    opt('count.squares_counted', undefined, { text: 'squares_counted' }),
    opt('count.dilution', undefined, { text: 'count_dilution' }),
    opt('measured_density_cells_ml', 'cellsml'),
    opt('default_density_cells_ml', 'cellsml'),
    opt('stain.unstained', undefined, { text: 'unstained' }),
    opt('stain.stained', undefined, { text: 'stained' }),
    opt('viability_pct', 'percent'),
    num('generation'),
    num('harvest_age_days', 'days'),
    opt('max_generation'),
    check('history_differs'),
  ]),
  tool('water', 'profile-describe', ions('ions')),
  tool('water', 'profile-tool', [
    ...ions('base', 'base_water'),
    num('base_l', 'liter'),
    ...ions('dilution', 'dilution_water'),
    num('dilution_l', 'liter'),
    ...ions('target', 'target_water'),
  ]),
  tool('malt', 'malt-analysis', [
    num('lab.fine_grind_dry_pct', 'percent', { text: 'fine_grind_dry_pct' }),
    num('lab.moisture_pct', 'percent', { text: 'moisture_pct' }),
    num('lab.fine_coarse_diff_pct', 'percent', { text: 'fine_coarse_diff_pct' }),
    opt('color_ebc', 'ebc'),
  ]),
  tool('malt', 'diastatic-check', [
    rows('grains', [num('amount_kg', 'kilogram'), num('diastatic_power_lintner', 'lintner')], 2),
    opt('threshold_lintner', 'lintner'),
  ]),
  tool('mead', 'mead-nutrients', [
    num('og_sg', 'gravity'),
    num('volume_l', 'liter', { text: 'must_volume_l' }),
    opt('honey_pct', 'percent'),
    select('nitrogen', ['low', 'medium', 'high']),
    select('method', ['tosna', 'tiosna']),
    opt('yeast_g', 'gram'),
  ]),
  tool('mead', 'wine-stabilizers', [
    num('ph'),
    num('volume_l', 'liter', { text: 'wine_volume_l' }),
    opt('free_so2_ppm', 'ppm'),
    opt('target_so2_ppm', 'ppm'),
  ]),
  tool('mead', 'backsweeten', [
    num('volume_l', 'liter', { text: 'drink_volume_l' }),
    num('beverage_sg', 'gravity'),
    num('target_sg', 'gravity'),
    select(
      'agent',
      ['honey', 'apple_juice_concentrate', 'juice', 'dry_malt_extract', 'table_sugar', 'other'],
      'sweetener',
    ),
    opt('agent_brix', 'brix'),
  ]),
  tool('sensors', 'ispindel-calibrate', [
    rows('points', [num('angle_deg', 'degrees'), num('sg', 'gravity')], 3),
    opt('degree'),
  ]),
  tool('sensors', 'ispindel-convert', [
    values('coefficients', undefined, 3),
    num('angle_min_deg', 'degrees'),
    num('angle_max_deg', 'degrees'),
    values('angles_deg', 'degrees'),
  ]),
  tool('sensors', 'tilt-calibrate', [
    rows('points', [num('tilt_sg', 'gravity'), num('reference_sg', 'gravity')], 3),
  ]),
  tool('sensors', 'tilt-convert', [num('slope'), num('offset_sg'), values('tilt_sg', 'gravity')]),
  tool('label_cost', 'label-energy', [
    num('og_sg', 'gravity'),
    num('fg_sg', 'gravity'),
    opt('protein_g_100ml', 'gram'),
    opt('measured_abv_pct', 'percent'),
  ]),
  tool('label_cost', 'landed-price', [
    decimal('invoice_unit_price'),
    decimal('quantity'),
    decimal('shipping_share'),
  ]),
];
