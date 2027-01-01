import { AT, STAMPS, WS, uid, type Screen } from './harness';
import {
  BATCH_ID,
  BATCH_NAME,
  RECIPE_ID,
  RECIPE_NAME,
  VERSION_ID,
  batch,
  equipment,
  ingredient,
  page,
  recipe,
  version,
} from './data';

const step = {
  id: uid(210),
  batch_id: BATCH_ID,
  position: 0,
  kind: 'boil',
  name: 'Boil with the first hop addition',
  status: 'pending',
  planned_start_at: AT,
  planned_end_at: null,
  actual_start_at: null,
  actual_end_at: null,
  input_source: null,
  payload: {},
  timers: [],
  version: 1,
};

const steps = { [`GET ${WS}/batches/${BATCH_ID}/steps`]: page([step]) };
// E04: a brew day with a step that is not in the plan.
const brewDaySteps = {
  [`GET ${WS}/batches/${BATCH_ID}/steps`]: page([
    { ...step, plan_position: 0 },
    { ...step, id: uid(211), position: 1, plan_position: null, kind: 'custom', name: 'Hop stand' },
    { ...step, id: uid(212), position: 2, plan_position: 1, kind: 'pitch', name: 'Pitch yeast' },
  ]),
};
const noSteps = { [`GET ${WS}/batches/${BATCH_ID}/steps`]: page([]) };

const qualitySpec = {
  id: uid(225),
  recipe_id: RECIPE_ID,
  parameter: 'ph',
  min: 4,
  max: 4.6,
  unit: 'pH',
  notes: null,
  updated_at: AT,
  version: 1,
};

const measurement = {
  id: uid(220),
  batch_id: BATCH_ID,
  kind: 'sg',
  value: 1.048,
  measured_at: AT,
  source: 'manual',
};

const summary = {
  batch: { id: BATCH_ID, code: batch.code },
  plan: {},
  actual: {},
  steps: { done: 0, total: 1, items: [] },
};

/** A signed-in user without a workspace. */
const noWorkspace = {
  'GET /v1/me/session': {
    session: { id: uid(1), client: 'web', csrf_token: 'token', created_at: AT, expires_at: AT },
    user: { id: uid(2), display_name: 'Deniz Brewer' },
    workspaces: [],
  },
};

const harvest = {
  id: uid(230),
  batch_id: BATCH_ID,
  generation: 1,
  strain_id: uid(231),
  amount_ml: 250,
  viability_pct: 92,
  harvested_at: AT,
};

const scan = {
  id: uid(250),
  batch_id: BATCH_ID,
  form_type: 'brew_log',
  content_type: 'application/pdf',
  size_bytes: 120_000,
  sha256: '0'.repeat(64),
  legal_hold: false,
  ...STAMPS,
};

export const BATCH_SCREENS: Screen[] = [
  {
    key: 'E04',
    hash: '/batches',
    modes: ['home'],
    answers: {
      [`GET ${WS}/batches`]: page([batch]),
      [`GET ${WS}/batches/${BATCH_ID}`]: batch,
      [`GET ${WS}/batches/${BATCH_ID}/summary`]: summary,
      [`GET ${WS}/batches/${BATCH_ID}/actuals`]: { items: [] },
      [`GET ${WS}/recipe-versions/${VERSION_ID}`]: version,
      [`GET ${WS}/tank-tour`]: { date: '2026-11-30', items: [] },
      [`GET ${WS}/attachments`]: page([]),
      ...brewDaySteps,
      [`GET ${WS}/batches/${BATCH_ID}/brew-day-package`]: {
        id: uid(240),
        batch_id: BATCH_ID,
        content_version: 1,
        content: {},
        signature: 'signature',
        key_id: 'key',
        created_at: AT,
      },
    },
    heading: { en: 'Brew day', tr: 'Demleme günü' },
    open: async (current, locale) => {
      const main = current.getByRole('main');
      await main.getByRole('button', { name: BATCH_NAME }).click();
      await main
        .getByRole('button', { name: locale === 'tr' ? 'Demleme gününü aç' : 'Open brew day' })
        .click();
    },
    see: [step.name],
    empty: { answers: noSteps, see: [] },
    error: { request: `GET ${WS}/batches/${BATCH_ID}/steps` },
  },
  {
    key: 'E05',
    hash: `/batches/${BATCH_ID}/paper`,
    modes: ['home'],
    answers: { ...steps, [`GET ${WS}/scanned-documents`]: page([scan]) },
    heading: { en: 'Paper transfer', tr: 'Kâğıttan aktarma' },
    see: [step.name],
    empty: { answers: noSteps, see: [] },
    error: { request: `GET ${WS}/batches/${BATCH_ID}/steps` },
  },
  {
    key: 'E05',
    variant: 'sheet',
    hash: `/batches/${BATCH_ID}/brew-sheet`,
    modes: ['home'],
    answers: {
      [`GET ${WS}/batches/${BATCH_ID}`]: batch,
      [`GET ${WS}/batches/${BATCH_ID}/summary`]: summary,
      [`GET ${WS}/recipe-versions/${VERSION_ID}`]: version,
      ...steps,
    },
    heading: `${BATCH_NAME} · ${batch.code}`,
    see: [step.name],
    empty: null,
    error: { request: `GET ${WS}/batches/${BATCH_ID}/summary`, heading: 'ui.brew_sheet.title' },
  },
  {
    key: 'E06',
    hash: `/batches/${BATCH_ID}/fermentation`,
    modes: ['home'],
    answers: {
      [`GET ${WS}/batches/${BATCH_ID}/measurements`]: page([measurement]),
      [`GET ${WS}/batches/${BATCH_ID}`]: batch,
      [`GET ${WS}/recipe-versions/${VERSION_ID}`]: version,
      ...steps,
    },
    heading: { en: 'Fermentation readings', tr: 'Fermantasyon ölçümleri' },
    see: [{ en: 'Latest gravity', tr: 'Son yoğunluk' }],
    empty: { answers: { [`GET ${WS}/batches/${BATCH_ID}/measurements`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/batches/${BATCH_ID}/measurements` },
  },
  {
    key: 'E10',
    // The setup shows in place of a screen that needs a workspace.
    hash: '/tools',
    modes: ['home'],
    answers: {},
    session: noWorkspace,
    heading: { en: 'Set up your workspace', tr: 'Çalışma alanını kur' },
    see: [],
    empty: null,
    error: {
      request: 'GET /v1/me/session',
      heading: null,
      see: [{ en: 'Could not load', tr: 'Yüklenemedi' }],
    },
  },
  {
    key: 'E10',
    variant: 'home',
    // A new user starts on Home, so Home shows the setup.
    hash: '/',
    modes: ['home'],
    answers: {},
    session: noWorkspace,
    heading: { en: 'Set up your workspace', tr: 'Çalışma alanını kur' },
    see: [],
    empty: null,
    error: null,
  },
  {
    key: 'E16',
    hash: '/tools',
    modes: ['home'],
    answers: {},
    heading: { en: 'Tools', tr: 'Araçlar' },
    see: [],
    empty: null,
    error: null,
  },
  {
    key: 'E19',
    hash: '/today',
    modes: ['business'],
    answers: {
      [`GET ${WS}/today`]: {
        date: '2026-11-30',
        brew_days: [{ batch_id: BATCH_ID, recipe_name: RECIPE_NAME, planned_at: AT }],
        active_batches: [{ batch_id: BATCH_ID, stage: 'fermenting', next_step_due_at: AT }],
        due_tasks: [{ batch_id: BATCH_ID, step_id: step.id, due_at: AT, kind: 'gravity' }],
        unread_notification_count: 1,
        notifications: [{ id: uid(250), kind: 'task', title: 'Check tank FV-1', created_at: AT }],
      },
      [`GET ${WS}/batches`]: page([batch]),
    },
    heading: { en: 'Today', tr: 'Bugün' },
    see: [RECIPE_NAME],
    empty: {
      answers: {
        [`GET ${WS}/today`]: {
          date: '2026-11-30',
          brew_days: [],
          active_batches: [],
          due_tasks: [],
          unread_notification_count: 0,
          notifications: [],
        },
      },
      see: [],
    },
    error: { request: `GET ${WS}/today` },
  },
  {
    key: 'E20',
    hash: '/approvals',
    modes: ['business'],
    answers: {
      [`GET ${WS}/recipe-reviews`]: {
        items: [
          {
            version_id: VERSION_ID,
            recipe_id: RECIPE_ID,
            recipe_name: RECIPE_NAME,
            number: 3,
            review_state: 'in_review',
            requested_at: AT,
            version: 1,
          },
        ],
      },
    },
    heading: { en: 'Approval box', tr: 'Onay kutusu' },
    see: [RECIPE_NAME],
    empty: { answers: { [`GET ${WS}/recipe-reviews`]: { items: [] } }, see: [] },
    error: { request: `GET ${WS}/recipe-reviews` },
  },
  {
    key: 'E21',
    hash: `/batches/${BATCH_ID}/quality`,
    modes: ['business'],
    answers: {
      [`GET ${WS}/batches/${BATCH_ID}/quality`]: {
        batch_id: BATCH_ID,
        limits: [{ parameter: 'ph', unit: 'pH', min: 4, max: 4.6 }],
        results: [{ parameter: 'ph', value: 4.3, unit: 'pH', measured_at: AT, outcome: 'pass' }],
        release_state: 'pending',
      },
      [`GET ${WS}/batches/${BATCH_ID}`]: batch,
      [`GET ${WS}/recipes/${RECIPE_ID}/quality-specs`]: page([qualitySpec]),
    },
    heading: { en: 'Quality and release', tr: 'Kalite ve serbest bırakma' },
    see: ['B-2026-014'],
    empty: {
      answers: {
        [`GET ${WS}/batches/${BATCH_ID}/quality`]: {
          batch_id: BATCH_ID,
          limits: [],
          results: [],
          release_state: 'pending',
        },
        [`GET ${WS}/recipes/${RECIPE_ID}/quality-specs`]: page([]),
      },
      see: [],
    },
    error: { request: `GET ${WS}/batches/${BATCH_ID}/quality` },
  },
  {
    key: 'E25',
    hash: '/yeast',
    modes: ['business'],
    answers: {
      [`GET ${WS}/yeast-harvests`]: page([harvest]),
      [`GET ${WS}/ingredients`]: page([{ ...ingredient, id: uid(231), kind: 'yeast' }]),
      [`GET ${WS}/batches`]: page([batch]),
    },
    heading: { en: 'Yeast management', tr: 'Maya yönetimi' },
    see: ['Floor-malted Maris Otter from the valley maltings'],
    empty: { answers: { [`GET ${WS}/yeast-harvests`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/yeast-harvests` },
  },
  {
    key: 'E32',
    hash: '/calendar',
    modes: ['home'],
    answers: {
      [`GET ${WS}/calendar`]: {
        items: [
          {
            batch_id: BATCH_ID,
            code: batch.code,
            name: BATCH_NAME,
            planned_date: '2026-12-10',
            stage: 'planned',
            steps: [],
          },
        ],
      },
      [`GET ${WS}/recipes`]: page([recipe]),
    },
    heading: { en: 'Calendar', tr: 'Takvim' },
    see: [BATCH_NAME],
    empty: { answers: { [`GET ${WS}/calendar`]: { items: [] } }, see: [] },
    error: { request: `GET ${WS}/calendar` },
  },
  {
    key: 'E43',
    hash: `/batches/${BATCH_ID}/deviations`,
    modes: ['business'],
    answers: {
      [`GET ${WS}/batches/${BATCH_ID}/actuals`]: {
        items: [{ id: uid(260), line_kind: 'hop', line_id: uid(111), line_name: 'Magnum' }],
      },
      [`GET ${WS}/batches/${BATCH_ID}/deviations`]: {
        items: [
          {
            id: uid(261),
            kind: 'ingredient_amount',
            line_ref: `hop:${uid(111)}`,
            planned: 0.05,
            actual: 0.054,
            percent: 8,
            status: 'open',
            note: null,
            opened_at: AT,
          },
          {
            id: uid(262),
            kind: 'manual',
            description: 'Dissolved oxygen 62 ppb, limit 50 ppb',
            severity: 'major',
            holds_batch: true,
            decision: null,
            status: 'open',
            note: null,
            opened_at: AT,
          },
        ],
      },
    },
    heading: { en: 'Deviation record', tr: 'Sapma kaydı' },
    see: [],
    empty: { answers: { [`GET ${WS}/batches/${BATCH_ID}/deviations`]: { items: [] } }, see: [] },
    error: { request: `GET ${WS}/batches/${BATCH_ID}/deviations` },
  },
  {
    key: 'E54',
    hash: '/calibration',
    modes: ['home'],
    answers: {
      [`GET ${WS}/equipment`]: page([equipment]),
      [`GET ${WS}/equipment/${equipment.id}/calibration-suggestion`]: {
        equipment_id: equipment.id,
        equipment_version: 1,
        current_efficiency_pct: 72,
        suggested_efficiency_pct: 68.4,
        batches_used: 3,
        can_suggest: true,
        reason: null,
      },
    },
    heading: { en: 'Equipment calibration', tr: 'Ekipman kalibrasyonu' },
    see: [{ en: 'Suggestion from your batches', tr: 'Partilerinden gelen öneri' }],
    empty: { answers: { [`GET ${WS}/equipment`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/equipment` },
  },
  {
    key: 'E55',
    hash: '/operator',
    modes: ['business'],
    answers: { [`GET ${WS}/batches`]: page([batch]) },
    heading: { en: 'Operator view', tr: 'Operatör görünümü' },
    see: [BATCH_NAME],
    empty: { answers: { [`GET ${WS}/batches`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/batches` },
  },
  {
    key: 'E61',
    hash: '/notifications',
    modes: ['home'],
    answers: {
      [`GET ${WS}/notifications`]: page([
        {
          id: uid(270),
          status: 'open',
          priority: 1,
          kind: 'system',
          text_key: 'ui.notifications.preferences_error_title',
          params: {},
          batch_id: BATCH_ID,
          created_at: AT,
          version: 1,
        },
      ]),
    },
    heading: { en: 'Notifications', tr: 'Bildirimler' },
    see: [],
    empty: { answers: { [`GET ${WS}/notifications`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/notifications` },
  },
];
