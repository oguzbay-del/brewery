import { AT, STAMPS, uid } from './harness';

// Records that more than one area uses. Names are long on purpose, to test the layout.

export const RECIPE_ID = uid(100);
export const VERSION_ID = uid(101);
export const OTHER_VERSION_ID = uid(102);
export const BATCH_ID = uid(200);
export const VESSEL_ID = uid(300);
export const RECIPE_NAME = 'West Coast Pale Ale with a long seasonal name';
export const BATCH_NAME = 'Winter porter with roasted barley and dark sugar';

export const recipe = {
  id: RECIPE_ID,
  name: RECIPE_NAME,
  kind: 'all_grain',
  is_locked: false,
  is_favorite: false,
  tag_ids: [],
  draft_version_id: VERSION_ID,
  approved_version_id: OTHER_VERSION_ID,
  ...STAMPS,
};

export const version = {
  id: VERSION_ID,
  recipe_id: RECIPE_ID,
  number: 3,
  status: 'draft',
  kind: 'all_grain',
  name: RECIPE_NAME,
  change_note: null,
  approved_at: null,
  batch_volume_l: 20,
  boil_volume_l: 26,
  boil_time_min: 60,
  efficiency_pct: 72,
  fermentables: [
    {
      id: uid(110),
      name: 'Floor-malted Maris Otter',
      amount_kg: 4.5,
      color_srm: 3,
      grain_type: 'grain',
    },
  ],
  hops: [
    {
      id: uid(111),
      name: 'Magnum',
      amount_kg: 0.019,
      alpha_pct: 12,
      usage: 'boil',
      form: 'pellet',
      time_min: 60,
    },
  ],
  yeasts: [{ id: uid(112), name: 'SafAle US-05', packs: 1 }],
  miscs: [{ id: uid(113), name: 'Irish moss', amount: 0.005, is_liquid: false, usage: 'boil' }],
  water_additions: [{ agent: 'gypsum', stage: 'mash', amount_kg: 0.004 }],
  water_snapshot: null,
  calc_summary: {
    schema_version: 1,
    engine_version: '1.4.0',
    og_sg: 1.055,
    fg_sg: 1.012,
    abv_pct: 5.6,
    ibu: 38,
    color_srm: 8,
  },
  ...STAMPS,
};

export const versionRows = [
  {
    id: VERSION_ID,
    recipe_id: RECIPE_ID,
    number: 3,
    status: 'draft',
    kind: 'all_grain',
    batch_volume_l: 20,
    change_note: 'More late hops',
    approved_at: null,
    created_at: AT,
    version: 1,
  },
  {
    id: OTHER_VERSION_ID,
    recipe_id: RECIPE_ID,
    number: 2,
    status: 'approved',
    kind: 'all_grain',
    batch_volume_l: 20,
    change_note: null,
    approved_at: AT,
    created_at: AT,
    version: 1,
  },
];

export const batch = {
  id: BATCH_ID,
  code: 'B-2026-014',
  name: BATCH_NAME,
  recipe_id: RECIPE_ID,
  recipe_version_id: VERSION_ID,
  recipe_version_number: 3,
  stage: 'fermenting',
  planned_date: '2026-12-10',
  target_volume_l: 20,
  actual_volume_l: 19.5,
  ...STAMPS,
};

export const page = (items: unknown[]) => ({ items, next_cursor: null });

export const ingredient = {
  id: uid(400),
  kind: 'fermentable',
  name: 'Floor-malted Maris Otter from the valley maltings',
  manufacturer: 'Crisp',
  source: 'user',
  detail: {},
  ...STAMPS,
};

export const equipment = {
  id: uid(500),
  name: 'Three vessel system',
  batch_volume_l: 20,
  boil_volume_l: 26,
  boil_time_min: 60,
  efficiency_pct: 72,
  is_default: true,
  ...STAMPS,
};

export const styleGuide = {
  id: uid(600),
  name: 'BJCP 2021',
  source: 'bjcp',
  year: 2021,
  ...STAMPS,
};
export const style = {
  id: uid(601),
  guide_id: uid(600),
  name: 'American Pale Ale',
  code: '18B',
  source: 'bjcp',
  og_min_sg: 1.045,
  og_max_sg: 1.06,
  fg_min_sg: 1.01,
  fg_max_sg: 1.015,
  ibu_min: 30,
  ibu_max: 50,
  srm_min: 5,
  srm_max: 10,
  abv_min_pct: 4.5,
  abv_max_pct: 6.2,
  ...STAMPS,
};

export const vessel = {
  id: VESSEL_ID,
  name: 'Fermenter 1',
  code: 'FV-1',
  kind: 'fermenter',
  capacity_l: 1000,
  max_pressure_bar: 1,
  cleaning_status: 'clean',
  ...STAMPS,
};
