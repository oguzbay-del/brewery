import type { ToolBody, ToolEndpoint } from './api';
import { ENGINE_TOOLS } from './engineTools';

// Tool list of the concept pane `pane-tools` (E16). Each tool is one server
// operation; the field names are the request field names of that operation.
// The browser does not calculate: it sends the fields and shows the answer.

export type GroupId =
  | 'refractometer'
  | 'hydrometer'
  | 'alcohol'
  | 'priming'
  | 'kegPressure'
  | 'dilution'
  | 'mash'
  | 'converter'
  | 'fermentation'
  | 'yeast'
  | 'water'
  | 'malt'
  | 'mead'
  | 'sensors'
  | 'label_cost';

/** A card of the screen: an operation, or one of the two cards of `carbonation`. */
export type ToolId = ToolEndpoint | 'bottle-priming' | 'keg-pressure';

export type UnitKey =
  | 'brix'
  | 'gravity'
  | 'celsius'
  | 'liter'
  | 'kilogram'
  | 'volumes'
  | 'bar'
  | 'fraction'
  | 'gram'
  | 'percent'
  | 'ppm'
  | 'degrees'
  | 'lintner'
  | 'ebc'
  | 'minutes'
  | 'days'
  | 'ibu'
  | 'plato'
  | 'cellrate'
  | 'cellsml'
  | 'celsius_per_day';

export type ToolFieldDef = {
  /** `decimal` sends the number as text (money); `rows` is a list of inputs. */
  kind: 'number' | 'decimal' | 'select' | 'checkbox' | 'rows';
  /** Request field name of the server operation. A dot makes a nested object. */
  name: string;
  /** Text key of the label and of the option labels; without it the field name. */
  text?: string;
  /** Text key of the group that the label starts with (one of several equal objects). */
  section?: string;
  unit?: UnitKey;
  step?: string;
  /** An empty optional number is not sent; the server uses its default. */
  optional?: boolean;
  /** Values of a select field (the server enum names). */
  options?: readonly string[];
  /** Fields of one row of a `rows` field. */
  columns?: readonly ToolFieldDef[];
  /** A `rows` field with one column that sends a list of numbers, not of objects. */
  scalar?: boolean;
  /** Number of rows at the start (default 1). */
  initialRows?: number;
};

export type ToolDef = {
  id: ToolId;
  group: GroupId;
  endpoint: ToolEndpoint;
  fields: readonly ToolFieldDef[];
  /** Fields that the tool always sends with the same value. */
  fixed?: ToolBody;
  /** Answer fields to show, in this order. Without it all answer fields show. */
  resultKeys?: readonly string[];
};

export const GROUP_ORDER: readonly GroupId[] = [
  'refractometer',
  'hydrometer',
  'alcohol',
  'priming',
  'kegPressure',
  'dilution',
  'mash',
  'converter',
  'fermentation',
  'yeast',
  'water',
  'malt',
  'mead',
  'sensors',
  'label_cost',
];

const GRAVITY_UNITS = ['sg', 'plato', 'brix'] as const;

const BASE_TOOLS: readonly ToolDef[] = [
  {
    id: 'refractometer-unfermented',
    group: 'refractometer',
    endpoint: 'refractometer-unfermented',
    fields: [
      { kind: 'number', name: 'brix', unit: 'brix', step: '0.1' },
      { kind: 'number', name: 'wort_correction_factor', step: '0.01', optional: true },
    ],
  },
  {
    id: 'refractometer-fermenting',
    group: 'refractometer',
    endpoint: 'refractometer-fermenting',
    fields: [
      { kind: 'number', name: 'og_sg', unit: 'gravity', step: '0.001' },
      { kind: 'number', name: 'brix', unit: 'brix', step: '0.1' },
    ],
  },
  {
    id: 'hydrometer-correct',
    group: 'hydrometer',
    endpoint: 'hydrometer-correct',
    fields: [
      { kind: 'number', name: 'sg', unit: 'gravity', step: '0.001' },
      { kind: 'number', name: 'sample_temp_c', unit: 'celsius', step: '0.1' },
      { kind: 'number', name: 'calibration_temp_c', unit: 'celsius', step: '0.1' },
    ],
  },
  {
    id: 'alcohol',
    group: 'alcohol',
    endpoint: 'alcohol',
    fields: [
      { kind: 'number', name: 'og_sg', unit: 'gravity', step: '0.001' },
      { kind: 'number', name: 'fg_sg', unit: 'gravity', step: '0.001' },
    ],
  },
  {
    id: 'bottle-priming',
    group: 'priming',
    endpoint: 'carbonation',
    fields: [
      { kind: 'select', name: 'type', options: ['bottle', 'keg_priming'] },
      { kind: 'number', name: 'co2_volumes', unit: 'volumes', step: '0.1' },
      { kind: 'number', name: 'temp_c', unit: 'celsius', step: '0.1' },
      { kind: 'number', name: 'volume_l', unit: 'liter', step: '0.1' },
      { kind: 'select', name: 'agent', options: ['corn_sugar', 'dme', 'table_sugar'] },
    ],
    resultKeys: ['priming_g', 'corn_sugar_g', 'dme_g', 'table_sugar_g', 'residual_co2_volumes'],
  },
  {
    id: 'keg-priming',
    group: 'priming',
    endpoint: 'keg-priming',
    fields: [
      { kind: 'number', name: 'co2_vol', unit: 'volumes', step: '0.1' },
      { kind: 'number', name: 'beer_l', unit: 'liter', step: '0.1' },
      { kind: 'number', name: 'headspace_l', unit: 'liter', step: '0.1' },
      { kind: 'number', name: 'fermentation_max_c', unit: 'celsius', step: '0.1' },
      { kind: 'number', name: 'conditioning_c', unit: 'celsius', step: '0.1' },
      { kind: 'number', name: 'serving_c', unit: 'celsius', step: '0.1' },
      { kind: 'select', name: 'sugar', options: ['dextrose', 'sucrose', 'invert'] },
      { kind: 'select', name: 'mode', options: ['full', 'partial'] },
      { kind: 'number', name: 'partial_fraction', unit: 'fraction', step: '0.05', optional: true },
      { kind: 'number', name: 'keg_limit_bar', unit: 'bar', step: '0.1', optional: true },
      { kind: 'checkbox', name: 'purged' },
    ],
  },
  {
    id: 'keg-pressure',
    group: 'kegPressure',
    endpoint: 'carbonation',
    fields: [
      { kind: 'number', name: 'co2_volumes', unit: 'volumes', step: '0.1' },
      { kind: 'number', name: 'temp_c', unit: 'celsius', step: '0.1' },
    ],
    // Forced carbonation: the pressure uses only the CO2 volumes and the
    // temperature. The operation needs a volume; zero is a valid value.
    fixed: { type: 'keg', volume_l: 0 },
    resultKeys: ['keg_pressure_bar'],
  },
  {
    id: 'dilution',
    group: 'dilution',
    endpoint: 'dilution',
    fields: [
      { kind: 'number', name: 'sg', unit: 'gravity', step: '0.001' },
      { kind: 'number', name: 'volume_l', unit: 'liter', step: '0.1' },
      { kind: 'number', name: 'added_volume_l', unit: 'liter', step: '0.1' },
      { kind: 'checkbox', name: 'added_is_wort' },
      { kind: 'number', name: 'added_sg', unit: 'gravity', step: '0.001', optional: true },
    ],
  },
  {
    id: 'strike-temp',
    group: 'mash',
    endpoint: 'strike-temp',
    fields: [
      { kind: 'number', name: 'water_l', unit: 'liter', step: '0.1' },
      { kind: 'number', name: 'grain_kg', unit: 'kilogram', step: '0.01' },
      { kind: 'number', name: 'grain_c', unit: 'celsius', step: '0.1' },
      { kind: 'number', name: 'step_c', unit: 'celsius', step: '0.1' },
      { kind: 'number', name: 'tun_c', unit: 'celsius', step: '0.1', optional: true },
    ],
  },
  {
    id: 'infusion-temp',
    group: 'mash',
    endpoint: 'infusion-temp',
    fields: [
      { kind: 'number', name: 'mash_water_l', unit: 'liter', step: '0.1' },
      { kind: 'number', name: 'grain_kg', unit: 'kilogram', step: '0.01' },
      { kind: 'number', name: 'mash_c', unit: 'celsius', step: '0.1' },
      { kind: 'number', name: 'target_c', unit: 'celsius', step: '0.1' },
      { kind: 'number', name: 'added_l', unit: 'liter', step: '0.1' },
    ],
  },
  {
    id: 'infusion-amount',
    group: 'mash',
    endpoint: 'infusion-amount',
    fields: [
      { kind: 'number', name: 'mash_water_l', unit: 'liter', step: '0.1' },
      { kind: 'number', name: 'grain_kg', unit: 'kilogram', step: '0.01' },
      { kind: 'number', name: 'mash_c', unit: 'celsius', step: '0.1' },
      { kind: 'number', name: 'target_c', unit: 'celsius', step: '0.1' },
      { kind: 'number', name: 'infusion_c', unit: 'celsius', step: '0.1' },
    ],
  },
  {
    id: 'gravity-convert',
    group: 'converter',
    endpoint: 'gravity-convert',
    fields: [
      { kind: 'number', name: 'value', step: '0.001' },
      { kind: 'select', name: 'from', options: GRAVITY_UNITS },
      { kind: 'select', name: 'to', options: GRAVITY_UNITS },
    ],
  },
];

export const TOOLS: readonly ToolDef[] = [...BASE_TOOLS, ...ENGINE_TOOLS];
