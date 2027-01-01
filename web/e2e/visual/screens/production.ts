import { AT, STAMPS, WS, uid, type Screen } from './harness';
import {
  BATCH_ID,
  BATCH_NAME,
  RECIPE_NAME,
  VESSEL_ID,
  batch,
  ingredient,
  page,
  vessel,
} from './data';

const container = {
  id: uid(310),
  serial_number: 'KEG-0001',
  package_type_id: uid(311),
  package_type_name: 'Keg 30 L',
  package_kind: 'keg',
  volume_l: 30,
  status: 'filled',
  ownership: 'own',
  ...STAMPS,
};

const packageType = {
  id: uid(311),
  kind: 'keg',
  name: 'Keg 30 L',
  volume_l: 30,
  material: 'Stainless steel',
  single_use: false,
  system: true,
  version: 1,
};
/** A row of the workspace: it has the edit and delete buttons. */
const ownPackageType = {
  ...packageType,
  id: uid(312),
  kind: 'bottle',
  name: 'Bottle 0.33 L',
  volume_l: 0.33,
  material: 'Glass',
  single_use: true,
  system: false,
};

const containers = (items: unknown[]) => ({
  items,
  next_cursor: null,
  status_counts: items.length > 0 ? [{ status: 'filled', count: items.length }] : [],
});

const tankItem = {
  vessel_id: VESSEL_ID,
  vessel_name: vessel.name,
  status: 'in_use',
  batch_id: BATCH_ID,
  batch_name: BATCH_NAME,
  days_in_vessel: 6,
  alerts: [],
};

const lot = {
  id: uid(410),
  ingredient_id: ingredient.id,
  ingredient_name: 'Citra pellets from the 2025 harvest',
  ingredient_kind: 'hop',
  lot_code: 'LOT-2025-0042',
  unit: 'kg',
  quantity: 2.5,
  ...STAMPS,
};

export const PRODUCTION_SCREENS: Screen[] = [
  {
    key: 'E07',
    hash: '/stock/inventory',
    modes: ['home'],
    answers: {
      [`GET ${WS}/stock/totals`]: {
        items: [
          {
            ingredient_id: ingredient.id,
            ingredient_name: lot.ingredient_name,
            ingredient_kind: 'hop',
            unit: 'kg',
            lots: 1,
            quantity: 2.5,
            cached_quantity: 2.5,
          },
        ],
        warnings: [],
      },
      [`GET ${WS}/stock/lots`]: page([lot]),
      [`GET ${WS}/ingredients`]: page([ingredient]),
    },
    heading: { en: 'Inventory', tr: 'Stok' },
    see: [lot.ingredient_name],
    empty: {
      answers: {
        [`GET ${WS}/stock/totals`]: { items: [], warnings: [] },
        [`GET ${WS}/stock/lots`]: page([]),
        [`GET ${WS}/ingredients`]: page([]),
      },
      see: [],
    },
    error: { request: `GET ${WS}/stock/totals` },
  },
  {
    key: 'E09',
    hash: '/production',
    modes: ['business'],
    answers: {
      [`GET ${WS}/production/board`]: {
        columns: [
          {
            stage: 'fermenting',
            batches: [
              {
                batch_id: BATCH_ID,
                recipe_name: RECIPE_NAME,
                day: 6,
                reading_stale: false,
                vessel: { id: VESSEL_ID, name: vessel.name },
              },
              {
                batch_id: uid(303),
                recipe_name: 'Pilsner',
                on_hold: true,
                day: 9,
                reading_stale: false,
              },
            ],
          },
        ],
        unassigned_vessels: [{ id: uid(301), name: 'Fermenter 2' }],
      },
    },
    heading: { en: 'Production board', tr: 'Üretim panosu' },
    see: [RECIPE_NAME],
    empty: {
      answers: { [`GET ${WS}/production/board`]: { columns: [], unassigned_vessels: [] } },
      see: [],
    },
    error: { request: `GET ${WS}/production/board` },
  },
  {
    key: 'E17',
    hash: '/stock/inventory',
    modes: ['home'],
    answers: {
      [`GET ${WS}/stock/totals`]: { items: [], warnings: [] },
      [`GET ${WS}/stock/lots`]: page([]),
      [`GET ${WS}/ingredients`]: page([ingredient]),
      // A hop, so that the substitute list shows.
      [`GET ${WS}/ingredients/${ingredient.id}`]: { ...ingredient, kind: 'hop' },
      [`GET ${WS}/ingredients/${ingredient.id}/substitutes`]: {
        items: [{ ingredient_id: uid(401), name: 'East Kent Goldings' }],
      },
      [`GET ${WS}/ingredients/${ingredient.id}/recipes`]: page([]),
    },
    heading: { en: 'Ingredient detail', tr: 'Malzeme detayı' },
    open: async (current) => {
      await current.getByRole('main').getByRole('button', { name: ingredient.name }).click();
    },
    see: [ingredient.name, 'East Kent Goldings'],
    empty: null,
    error: { request: `GET ${WS}/ingredients/${ingredient.id}` },
  },
  {
    key: 'E22',
    hash: `/production/cip?vessel=${VESSEL_ID}`,
    modes: ['business'],
    answers: {
      [`GET ${WS}/cip-runs`]: page([
        {
          id: uid(320),
          program: 'Caustic 2 %',
          started_at: AT,
          ended_at: AT,
          result: 'pass',
          target_ids: [VESSEL_ID],
          target_kind: 'vessel',
          created_by: uid(2),
          concentration: 2,
          temperature: 70,
          steps: [],
        },
      ]),
      // The name of the operator of the run.
      [`GET ${WS}/members`]: {
        items: [
          {
            id: uid(321),
            user_id: uid(2),
            display_name: 'Elif S.',
            status: 'active',
            joined_at: AT,
            version: 1,
            assignments: [],
          },
        ],
      },
      // The packaging run form reads both lists.
      [`GET ${WS}/batches`]: page([batch]),
      [`GET ${WS}/package-types`]: { items: [packageType] },
    },
    heading: { en: 'CIP and packaging', tr: 'CIP ve ambalaj' },
    see: ['Caustic 2 %'],
    empty: { answers: { [`GET ${WS}/cip-runs`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/cip-runs` },
  },
  {
    key: 'E23',
    hash: '/containers',
    modes: ['business'],
    answers: {
      [`GET ${WS}/containers`]: containers([container]),
      [`GET ${WS}/package-types`]: { items: [packageType] },
    },
    heading: { en: 'Kegs', tr: 'Fıçılar' },
    see: [container.serial_number],
    empty: { answers: { [`GET ${WS}/containers`]: containers([]) }, see: [] },
    error: { request: `GET ${WS}/containers` },
  },
  {
    key: 'E26',
    hash: '/reports',
    modes: ['business'],
    answers: {
      [`GET ${WS}/report-definitions`]: {
        items: [
          {
            id: 'production-summary',
            kind: 'production',
            title: 'Production summary for the period',
            parameters: [
              { name: 'from', type: 'date', required: true },
              { name: 'to', type: 'date', required: true },
            ],
            formats: ['csv', 'pdf'],
          },
        ],
      },
    },
    heading: { en: 'Reports', tr: 'Raporlar' },
    see: [{ en: 'No report results yet.', tr: 'Henüz rapor sonucu yok.' }],
    empty: {
      answers: { [`GET ${WS}/report-definitions`]: { items: [] } },
      heading: null,
      see: [
        {
          en: 'The production summary is not available for this workspace.',
          tr: 'Bu çalışma alanında üretim özeti kullanılamıyor.',
        },
      ],
    },
    error: { request: `GET ${WS}/report-definitions` },
  },
  {
    key: 'E31',
    hash: '/stock/receiving',
    modes: ['home'],
    answers: {
      [`GET ${WS}/stock/lots`]: page([lot]),
      [`GET ${WS}/ingredients`]: page([ingredient]),
    },
    heading: { en: 'Stock receiving', tr: 'Mal kabul ve stok sayımı' },
    see: [{ en: 'Server quantity', tr: 'Sunucudaki miktar' }],
    empty: { answers: { [`GET ${WS}/stock/lots`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/stock/lots` },
  },
  {
    key: 'E39',
    hash: '/vessels/moves',
    modes: ['business'],
    answers: {
      [`GET ${WS}/vessels`]: page([vessel, { ...vessel, id: uid(301), name: 'Bright tank 2' }]),
      [`GET ${WS}/batches`]: page([batch]),
      [`GET ${WS}/tank-tour`]: { date: '2026-11-30', items: [tankItem] },
    },
    heading: { en: 'Tank movements', tr: 'Tank hareketleri' },
    see: [{ en: 'Record movement', tr: 'Hareketi kaydet' }],
    empty: { answers: { [`GET ${WS}/vessels`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/vessels` },
  },
  {
    key: 'E44',
    hash: `/containers/${container.id}/label`,
    modes: ['business'],
    answers: {
      [`GET ${WS}/containers/${container.id}`]: { container, events: [] },
    },
    heading: { en: 'Label information', tr: 'Etiket bilgisi' },
    see: [container.serial_number],
    empty: null,
    error: { request: `GET ${WS}/containers/${container.id}` },
  },
  {
    key: 'E44',
    variant: 'sheet',
    hash: '/labels',
    modes: ['business'],
    answers: { [`GET ${WS}/vessels`]: page([vessel]) },
    heading: { en: 'Tank and lot labels', tr: 'Tank ve lot etiketleri' },
    see: [vessel.name],
    empty: { answers: { [`GET ${WS}/vessels`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/vessels` },
  },
  {
    key: 'E45',
    hash: '/production/tank-tour',
    modes: ['business'],
    answers: { [`GET ${WS}/tank-tour`]: { date: '2026-11-30', items: [tankItem] } },
    heading: { en: 'Daily tank tour', tr: 'Günlük tank turu' },
    see: [vessel.name],
    empty: {
      answers: { [`GET ${WS}/tank-tour`]: { date: '2026-11-30', items: [] } },
      see: [],
    },
    error: { request: `GET ${WS}/tank-tour` },
  },
  {
    key: 'E49',
    hash: `/vessels/${VESSEL_ID}`,
    modes: ['business'],
    answers: {
      [`GET ${WS}/vessels/${VESSEL_ID}`]: vessel,
      [`GET ${WS}/vessels/${VESSEL_ID}/history`]: page([
        {
          id: uid(330),
          record_version: 2,
          created_at: AT,
          previous_value: { cleaning_status: 'dirty' },
        },
      ]),
    },
    heading: { en: 'Tank detail', tr: 'Tank detayı' },
    see: [vessel.name],
    empty: { answers: { [`GET ${WS}/vessels/${VESSEL_ID}/history`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/vessels/${VESSEL_ID}` },
  },
  {
    key: 'E50',
    hash: '/stock/trace',
    modes: ['business'],
    answers: {
      [`GET ${WS}/stock/lots`]: page([lot]),
      [`GET ${WS}/stock/lots/${lot.id}/trace`]: {
        lot,
        movements: [],
        batches: [{ batch_id: BATCH_ID, quantity: 0.5, consumed_at: AT }],
        containers: page([]),
        generated_at: AT,
      },
    },
    heading: { en: 'Lot traceability report', tr: 'Lot izlenebilirlik raporu' },
    open: async (current) => {
      const search = current.getByRole('main').getByRole('searchbox');
      await search.fill(lot.lot_code);
      await search.press('Enter');
    },
    see: [lot.ingredient_name],
    empty: { answers: { [`GET ${WS}/stock/lots`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/stock/lots` },
  },
  {
    key: 'E56',
    hash: '/today/layout',
    modes: ['business'],
    answers: {
      [`GET ${WS}/dashboard-views`]: {
        views: [
          {
            id: uid(340),
            name: 'Brew day',
            scope: 'user',
            page: 'today',
            cards: [
              { card_type: 'tasks', position: 0, config: {} },
              { card_type: 'vessels', position: 1, config: {} },
            ],
            is_default: true,
            version: 1,
          },
        ],
      },
    },
    heading: { en: 'Layout', tr: 'Düzen' },
    see: [{ en: 'Add a card', tr: 'Kart ekle' }],
    empty: { answers: { [`GET ${WS}/dashboard-views`]: { views: [] } }, see: [] },
    error: { request: `GET ${WS}/dashboard-views` },
  },
  {
    key: 'E59',
    hash: '/settings/package-types',
    modes: ['home', 'business'],
    answers: { [`GET ${WS}/package-types`]: { items: [packageType, ownPackageType] } },
    heading: { en: 'Package types', tr: 'Kaplar' },
    see: [packageType.name],
    empty: { answers: { [`GET ${WS}/package-types`]: { items: [] } }, see: [] },
    error: { request: `GET ${WS}/package-types` },
  },
];
