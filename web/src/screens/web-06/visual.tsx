import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { CalibrationScreen } from './CalibrationScreen';
import { CustomIngredientScreen } from './CustomIngredientScreen';
import { NotificationRoutingScreen } from './NotificationRoutingScreen';
import { OperatorScreen } from './OperatorScreen';
import { PackageTypesScreen } from './PackageTypesScreen';

const workspaceId = '0192f1c0-7a3b-7000-8000-00000000000c';
const now = '2026-12-01T09:00:00.000Z';
const ingredient = {
  id: 'ingredient-1',
  kind: 'fermentable',
  name: 'Local Pilsner',
  source: 'user',
  detail: { yield_pct: 81 },
  manufacturer: 'Regional Malt',
  origin: 'Türkiye',
  notes: null,
  price: null,
  price_currency: null,
  product_code: null,
  version: 1,
  created_at: now,
  updated_at: now,
  deleted_at: null,
};
const equipment = {
  id: 'equipment-1',
  name: 'Home brewhouse',
  efficiency_pct: 72,
  version: 3,
  created_at: now,
  updated_at: now,
  batch_volume_l: 20,
  altitude_m: 0,
  boil_off_l_per_h: 3,
  boil_time_min: 60,
  boil_volume_l: 24,
  conversion_efficiency_pct: null,
  cooling_shrinkage_pct: 4,
  deleted_at: null,
  fermenter_loss_l: 0.5,
  grain_absorption_l_per_kg: 1,
  hop_utilization_pct: 100,
  is_default: true,
  lauter_efficiency_pct: null,
  mash_dead_space_l: 0,
  mash_tun_mass_kg: 0,
  mash_tun_specific_heat: 0.12,
  mash_tun_volume_l: 30,
  notes: null,
  pre_trub_loss_l: 0,
  top_up_l: 0,
  trub_loss_l: 1,
  whirlpool_carry: false,
  whirlpool_time_min: 0,
};
const batch = {
  id: 'batch-1',
  code: 'B-0042',
  name: 'Citra Pale Ale',
  recipe_id: 'recipe-1',
  recipe_version_id: 'version-1',
  recipe_version_number: 2,
  stage: 'fermenting',
  target_volume_l: 20,
  planned_date: '2026-12-01',
  actual_volume_l: null,
  completed_at: null,
  created_at: now,
  deleted_at: null,
  engine_version: '1',
  equipment_id: 'equipment-1',
  notes: null,
  started_at: now,
  updated_at: now,
  version: 4,
};
const packageType = {
  id: 'package-1',
  kind: 'keg',
  name: 'Keg 20 L',
  volume_l: 20,
  single_use: false,
  system: false,
  material: 'stainless steel',
  tare_kg: 8.5,
};

globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const request = new URL(typeof input === 'string' ? input : input.toString(), location.origin);
  const method = init?.method ?? 'GET';
  let body: unknown;
  if (request.pathname.endsWith('/ingredients')) {
    body = method === 'POST' ? ingredient : { items: [ingredient], next_cursor: null };
  } else if (request.pathname.endsWith('/equipment')) {
    body = { items: [equipment] };
  } else if (request.pathname.endsWith('/calibration-suggestion')) {
    body = {
      equipment_id: equipment.id,
      equipment_version: 3,
      current_efficiency_pct: 72,
      suggested_efficiency_pct: 68.4,
      batches_used: 3,
      can_suggest: true,
      reason: null,
      engine_version: 'visual',
    };
  } else if (request.pathname.endsWith('/calibration-proposal')) {
    body = {
      equipment_id: equipment.id,
      current_efficiency_pct: 72,
      proposal: { efficiency_pct: 74.5, spread_pct: 1.2, based_on: 2 },
      reason: null,
      observations: [{ brewhouse_yield_pct: 74 }, { brewhouse_yield_pct: 75 }],
      engine_version: 'visual',
    };
  } else if (request.pathname.endsWith('/batches')) {
    body = { items: [batch], next_cursor: null };
  } else if (request.pathname.endsWith('/notification-preferences')) {
    body = {
      timezone: 'Europe/Istanbul',
      push_enabled: true,
      email_enabled: false,
      daily_summary: true,
      summary_time: '17:30',
      quiet_start: '22:00',
      quiet_end: '07:00',
    };
  } else if (request.pathname.endsWith('/package-types')) {
    body = method === 'POST' ? packageType : { items: [packageType] };
  } else if (request.pathname.endsWith('/equipment/equipment-1')) {
    body = { ...equipment, efficiency_pct: 74.5, version: 4 };
  } else {
    body = { items: [] };
  }
  return new Response(JSON.stringify(body), {
    status: method === 'POST' ? 200 : 200,
    headers: { 'Content-Type': 'application/json' },
  });
};

const screen = new URLSearchParams(location.search).get('screen') ?? 'custom-ingredient';
const lang = (new URLSearchParams(location.search).get('lang') ?? 'en')
  .toLowerCase()
  .startsWith('tr')
  ? 'tr'
  : 'en';
document.documentElement.lang = lang;
localStorage.setItem('demleme.locale', lang);
document.documentElement.dataset.theme =
  new URLSearchParams(location.search).get('theme') ?? 'light';

const screens = {
  'custom-ingredient': <CustomIngredientScreen workspaceId={workspaceId} />,
  calibration: <CalibrationScreen workspaceId={workspaceId} />,
  operator: <OperatorScreen workspaceId={workspaceId} />,
  'notification-routing': <NotificationRoutingScreen workspaceId={workspaceId} />,
  packages: <PackageTypesScreen workspaceId={workspaceId} />,
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>{screens[screen as keyof typeof screens]}</StrictMode>,
);
