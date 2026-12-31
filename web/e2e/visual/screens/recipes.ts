import { STAMPS, WS, uid, type Screen } from './harness';
import {
  OTHER_VERSION_ID,
  RECIPE_ID,
  RECIPE_NAME,
  VERSION_ID,
  equipment,
  ingredient,
  page,
  recipe,
  style,
  styleGuide,
  version,
  versionRows,
} from './data';

const wizardOptions = {
  [`GET ${WS}/equipment`]: page([equipment]),
  [`GET ${WS}/style-guides`]: page([styleGuide]),
  [`GET ${WS}/styles`]: page([style]),
};

const recipeReads = {
  [`GET ${WS}/recipes/${RECIPE_ID}`]: recipe,
  [`GET ${WS}/recipes/${RECIPE_ID}/versions`]: page(versionRows),
  [`GET ${WS}/recipe-versions/${VERSION_ID}`]: version,
};

const water = {
  id: uid(700),
  name: 'Burton upon Trent',
  kind: 'source',
  calcium_mg_l: 80,
  magnesium_mg_l: 10,
  sodium_mg_l: 20,
  sulfate_mg_l: 90,
  chloride_mg_l: 50,
  bicarbonate_mg_l: 120,
  ph: 7.4,
  ...STAMPS,
};

const mashProfile = {
  id: uid(710),
  name: 'Single infusion with a long mash out',
  notes: 'House ale profile',
  steps: [
    { kind: 'infusion', name: 'Saccharification', temp_c: 66, time_min: 60, ramp_min: 0 },
    { kind: 'temperature', name: 'Mash out', temp_c: 76, time_min: 10, ramp_min: 5 },
  ],
  ...STAMPS,
};

const editSession = {
  id: uid(901),
  recipe_id: RECIPE_ID,
  user_id: uid(902),
  started_at: '2026-12-30T10:00:00Z',
  last_seen_at: '2026-12-30T10:00:00Z',
  expires_at: '2026-12-30T10:01:30Z',
};

const fermentationProfile = { id: uid(710), name: 'Ale, 18 °C', steps: [], ...STAMPS };

export const RECIPE_SCREENS: Screen[] = [
  {
    key: 'E01',
    hash: '/recipes/new',
    modes: ['home'],
    answers: wizardOptions,
    heading: { en: 'New recipe', tr: 'Yeni tarif' },
    see: [{ en: 'Type and method', tr: 'Tür ve yöntem' }],
    empty: null,
    error: { request: `GET ${WS}/equipment` },
  },
  {
    key: 'E02',
    hash: `/recipes/${RECIPE_ID}`,
    modes: ['home'],
    answers: {
      ...recipeReads,
      ...wizardOptions,
      [`GET ${WS}/stock/totals`]: { items: [], warnings: [] },
      // The style panel reads the style of the published version.
      [`GET ${WS}/recipe-versions/${OTHER_VERSION_ID}`]: {
        ...version,
        id: OTHER_VERSION_ID,
        style_id: style.id,
      },
      [`GET ${WS}/recipe-versions/${VERSION_ID}/cost`]: {},
      [`GET ${WS}/recipes/${RECIPE_ID}/style-fit`]: {
        style_id: style.id,
        recipe_version_id: OTHER_VERSION_ID,
        metrics: [{ key: 'ibu', value: 38, min: 30, max: 50, status: 'within' }],
        overall_within_count: 1,
      },
      [`POST ${WS}/recipe-versions/${VERSION_ID}/cost`]: {
        volume_l: 20,
        estimated: false,
        total_cost: '18.40',
        cost_per_l: '0.92',
        currency: 'EUR',
        lines: [],
        unpriced: [],
      },
      [`GET ${WS}/tags`]: page([]),
      [`GET ${WS}/folders`]: page([]),
      [`GET ${WS}/fermentation-profiles`]: page([fermentationProfile]),
      // The editor takes the soft lock when it opens and releases it when it closes.
      [`POST ${WS}/recipes/${RECIPE_ID}/edit-session`]: editSession,
      [`PUT ${WS}/recipes/${RECIPE_ID}/edit-session`]: editSession,
      [`DELETE ${WS}/recipes/${RECIPE_ID}/edit-session`]: undefined,
      // The draft editor offers the saved mash and fermentation profiles.
      [`GET ${WS}/mash-profiles`]: page([]),
      [`GET ${WS}/fermentation-profiles`]: page([]),
    },
    heading: RECIPE_NAME,
    see: [RECIPE_NAME],
    empty: null,
    error: {
      request: `GET ${WS}/recipes/${RECIPE_ID}`,
      heading: { en: 'Recipe', tr: 'Tarif' },
      see: [{ en: 'Recipe could not be loaded.', tr: 'Tarif yüklenemedi.' }],
    },
  },
  {
    key: 'E03',
    hash: `/recipes/${VERSION_ID}/boil`,
    modes: ['home'],
    answers: { [`GET ${WS}/recipe-versions/${VERSION_ID}`]: version },
    heading: { en: 'Boil program', tr: 'Kaynatma programı' },
    see: ['Magnum'],
    empty: {
      answers: { [`GET ${WS}/recipe-versions/${VERSION_ID}`]: { ...version, hops: [], miscs: [] } },
      see: [],
    },
    error: { request: `GET ${WS}/recipe-versions/${VERSION_ID}` },
  },
  {
    key: 'E12',
    hash: `/recipes/${VERSION_ID}/water`,
    modes: ['home'],
    answers: {
      [`GET ${WS}/recipe-versions/${VERSION_ID}`]: {
        ...version,
        water_snapshot: { source: { water_profile_id: water.id, name: water.name } },
      },
      [`GET ${WS}/water-profiles`]: page([water]),
      [`POST ${WS}/recipe-versions/${VERSION_ID}/calculate`]: {
        water_profile: {
          water_ph: 7.4,
          mash_ph: { estimated_ph: 5.52, adjusted_ph: 5.41, grist_ph: 5.63 },
          mash_stats: {
            alkalinity_ppm: 98,
            hardness_ppm: 241,
            residual_alkalinity_ppm: 41,
            sulfate_chloride_ratio: 2.1,
          },
          mash: { calcium_ppm: 134, sulfate_ppm: 220, chloride_ppm: 50 },
          inputs: { mash_thickness_l_per_kg: 3, target_ph: 5.4, ignored: [] },
          warnings: [],
        },
      },
    },
    heading: { en: 'Water and mash pH', tr: 'Su ve mash pH' },
    see: [water.name],
    empty: { answers: { [`GET ${WS}/water-profiles`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/recipe-versions/${VERSION_ID}` },
  },
  {
    key: 'E13',
    hash: '/recipes/mash',
    modes: ['home'],
    answers: {
      [`GET ${WS}/mash-profiles`]: page([mashProfile]),
      [`GET ${WS}/ingredients`]: page([{ ...ingredient, kind: 'yeast', name: 'SafAle US-05' }]),
    },
    heading: { en: 'Mash', tr: 'Mash' },
    see: [mashProfile.name],
    empty: { answers: { [`GET ${WS}/mash-profiles`]: page([]) }, see: [] },
    error: {
      request: `GET ${WS}/mash-profiles`,
      heading: null,
      see: [{ en: 'The mash request failed', tr: 'Mash isteği başarısız' }],
    },
  },
  {
    key: 'E14',
    hash: '/import',
    modes: ['home'],
    answers: {},
    heading: { en: 'Import recipes', tr: 'Tarif içe aktarma' },
    see: [],
    empty: null,
    error: null,
  },
  {
    key: 'E18',
    hash: `/recipes/compare?versionId=${VERSION_ID}&otherVersionId=${OTHER_VERSION_ID}`,
    modes: ['home'],
    answers: {
      [`GET ${WS}/recipe-versions/${VERSION_ID}/compare/${OTHER_VERSION_ID}`]: {
        a: { id: VERSION_ID, recipe_id: RECIPE_ID, number: 3, status: 'draft' },
        b: { id: OTHER_VERSION_ID, recipe_id: RECIPE_ID, number: 2, status: 'approved' },
        fields: [{ field: 'batch_volume_l', a: 20, b: 19 }],
        summary: [{ field: 'ibu', a: 38, b: 34 }],
        lines: {
          hops: {
            added: [{ name: 'Citra', amount_kg: 0.05 }],
            removed: [{ name: 'Cascade', amount_kg: 0.03 }],
            changed: [{ key: 'Magnum', fields: [{ field: 'amount_kg', a: 0.019, b: 0.02 }] }],
          },
        },
      },
    },
    heading: { en: 'Compare versions', tr: 'Sürüm karşılaştırma' },
    see: ['Magnum'],
    empty: null,
    error: { request: `GET ${WS}/recipe-versions/${VERSION_ID}/compare/${OTHER_VERSION_ID}` },
  },
  {
    key: 'E27',
    hash: '/fermentation-profiles',
    modes: ['home'],
    // The route opens the form for a new profile and lists the saved profiles.
    answers: {
      [`GET ${WS}/fermentation-profiles`]: page([fermentationProfile]),
    },
    heading: { en: 'New fermentation profile', tr: 'Yeni fermantasyon profili' },
    permissions: ['settings.equipment'],
    see: [],
    empty: null,
    error: null,
  },
  {
    key: 'E33',
    hash: '/recipes/new/alternative',
    modes: ['home'],
    answers: {},
    heading: { en: 'New alternative drink', tr: 'Yeni alternatif içecek' },
    see: [],
    empty: null,
    error: null,
  },
  {
    key: 'E36',
    hash: '/search',
    modes: ['home'],
    answers: {
      [`GET ${WS}/search`]: {
        items: [{ type: 'recipe', id: RECIPE_ID, title: RECIPE_NAME, rank: 1 }],
      },
    },
    heading: { en: 'Search', tr: 'Arama' },
    open: async (current) => {
      await current.getByRole('main').getByRole('searchbox').fill('pale');
      await current.keyboard.press('Enter');
    },
    see: [RECIPE_NAME],
    empty: { answers: { [`GET ${WS}/search`]: { items: [] } }, see: [] },
    error: { request: `GET ${WS}/search` },
  },
  {
    key: 'E38',
    hash: '/style-guides/compare',
    modes: ['home'],
    answers: {
      [`GET ${WS}/style-guides`]: page([
        styleGuide,
        { ...styleGuide, id: uid(610), name: 'Brewers Association 2025', source: 'ba' },
      ]),
      [`GET ${WS}/style-guides/${styleGuide.id}/styles`]: page([style]),
      [`GET ${WS}/style-guides/${uid(610)}/styles`]: page([
        { ...style, id: uid(611), guide_id: uid(610), source: 'ba' },
      ]),
      [`GET ${WS}/style-mappings`]: page([]),
    },
    heading: { en: 'Style guide comparison', tr: 'Stil kılavuzu karşılaştırması' },
    see: ['American Pale Ale'],
    empty: {
      answers: { [`GET ${WS}/style-guides`]: page([]) },
      heading: null,
      see: [{ en: 'No style guides', tr: 'Stil kılavuzu yok' }],
    },
    error: {
      request: `GET ${WS}/style-guides`,
      heading: null,
      see: [{ en: 'Request failed', tr: 'İstek başarısız' }],
    },
  },
  {
    key: 'E46',
    hash: `/recipes/${RECIPE_ID}/start-batch`,
    modes: ['home'],
    answers: {
      [`GET ${WS}/recipes/${RECIPE_ID}`]: recipe,
      [`GET ${WS}/recipes/${RECIPE_ID}/versions`]: page(versionRows),
    },
    heading: { en: 'Start batch', tr: 'Parti başlat' },
    see: [
      { en: 'Add missing items to the shopping list', tr: 'Eksikleri alışveriş listesine ekle' },
    ],
    empty: null,
    error: { request: `GET ${WS}/recipes/${RECIPE_ID}/versions` },
  },
  {
    key: 'E47',
    hash: `/recipes/${VERSION_ID}/scale`,
    modes: ['home'],
    answers: {
      [`GET ${WS}/recipe-versions/${VERSION_ID}`]: version,
      [`GET ${WS}/equipment`]: page([equipment]),
    },
    heading: { en: 'Recipe scaling', tr: 'Tarif ölçekleme' },
    see: ['Floor-malted Maris Otter'],
    empty: null,
    error: { request: `GET ${WS}/recipe-versions/${VERSION_ID}` },
  },
  {
    key: 'E51',
    hash: `/recipes/${VERSION_ID}/explanation`,
    modes: ['home'],
    answers: {
      [`GET ${WS}/recipe-versions/${VERSION_ID}/calculation-explanation`]: {
        engine_version: '1.4.0',
        schema_version: 1,
        source: 'engine',
        metrics: [
          { metric: 'ibu', value: 38, unit: 'IBU', precision: 0, inputs: [] },
          { metric: 'og', value: 1.055, unit: 'SG', precision: 3, inputs: [] },
        ],
      },
    },
    heading: { en: 'How it was calculated', tr: 'Nasıl hesaplandı?' },
    see: ['ibu = 38 IBU'],
    empty: null,
    error: { request: `GET ${WS}/recipe-versions/${VERSION_ID}/calculation-explanation` },
  },
  {
    key: 'E53',
    hash: '/water-reports',
    modes: ['home'],
    answers: {},
    heading: { en: 'Water analysis report', tr: 'Su analiz raporu girişi' },
    see: [],
    empty: null,
    error: null,
  },
  {
    key: 'E52',
    hash: '/ingredients/new',
    modes: ['home'],
    answers: { [`GET ${WS}/ingredients`]: page([ingredient]) },
    heading: { en: 'Add a custom ingredient', tr: 'Kendi malzemeni ekle' },
    see: [ingredient.name],
    empty: { answers: { [`GET ${WS}/ingredients`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/ingredients` },
  },
];
