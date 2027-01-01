import { AT, Problem, STAMPS, WORKSPACE_ID, WS, uid, type Screen } from './harness';
import { equipment, page } from './data';

const rule = {
  id: uid(800),
  name: 'Fermentation temperature above the range',
  condition: { type: 'temperature_above', max_c: 24 },
  priority: 1,
  enabled: true,
  version: 1,
};

const device = {
  id: uid(810),
  kind: 'hydrometer',
  name: 'Red floating hydrometer in fermenter 1',
  ingest_key_rotated_at: AT,
  ...STAMPS,
};

const role = {
  id: uid(820),
  name: 'Brewer',
  permissions: ['batch.record'],
  ...STAMPS,
};

const billing = {
  subscription: {
    access: 'full',
    access_source: 'trial',
    trial_ends_at: '2027-01-01T09:00:00.000Z',
    subscriptions: [],
  },
  web_billing_available: true,
};

const unitSettings = { settings: { unit_system: 'metric' }, version: 1, updated_at: AT };

const preferences = {
  timezone: 'Europe/Istanbul',
  push_enabled: true,
  email_enabled: false,
  daily_summary: true,
  summary_time: '08:00',
  quiet_start: '22:00',
  quiet_end: '07:00',
};

const routing = {
  [`GET ${WS}/me/notification-preferences`]: preferences,
  [`GET ${WS}/alert-rules`]: [rule],
  [`GET ${WS}/notification-shifts`]: [],
  [`GET ${WS}/members`]: { items: [] },
  [`GET ${WS}/roles`]: { items: [role] },
};

export const SETTINGS_SCREENS: Screen[] = [
  {
    key: 'E08',
    hash: '/settings/connected-apps',
    modes: ['home'],
    answers: {
      'GET /v1/me/connected-apps': {
        items: [
          {
            id: uid(830),
            client_id: 'https://assistant.example/client.json',
            client_name: 'Brewing assistant with a long product name',
            workspace_id: WORKSPACE_ID,
            workspace_name: 'Riverside Brewing',
            scopes: ['recipes.read'],
            resource: 'https://gristora.example/mcp',
            created_at: AT,
          },
        ],
        mcp_url: 'https://gristora.example/mcp',
      },
    },
    heading: 'ui.connected_apps.title',
    see: ['Brewing assistant with a long product name'],
    empty: {
      answers: {
        'GET /v1/me/connected-apps': { items: [], mcp_url: 'https://gristora.example/mcp' },
      },
      see: [],
    },
    error: { request: 'GET /v1/me/connected-apps' },
  },
  {
    key: 'E28',
    hash: '/settings/alert-rules',
    modes: ['home'],
    answers: { [`GET ${WS}/alert-rules`]: [rule] },
    heading: { en: 'Alert rules', tr: 'Uyarı kuralları' },
    see: [rule.name],
    empty: { answers: { [`GET ${WS}/alert-rules`]: [] }, see: [] },
    error: { request: `GET ${WS}/alert-rules` },
  },
  {
    key: 'E29',
    hash: '/settings/equipment',
    modes: ['home'],
    answers: {
      [`GET ${WS}/equipment`]: page([equipment]),
      [`GET ${WS}/equipment/${equipment.id}`]: equipment,
    },
    heading: { en: 'Equipment', tr: 'Ekipman' },
    see: [equipment.name],
    empty: { answers: { [`GET ${WS}/equipment`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/equipment` },
  },
  {
    key: 'E30',
    hash: '/settings/devices',
    modes: ['home'],
    answers: {
      [`GET ${WS}/devices`]: page([device]),
      [`GET ${WS}/batches`]: page([]),
      [`GET ${WS}/vessels`]: page([]),
    },
    heading: { en: 'Devices', tr: 'Cihazlar' },
    see: [device.name],
    empty: { answers: { [`GET ${WS}/devices`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/devices` },
  },
  {
    key: 'E35',
    hash: '/settings/subscription',
    modes: ['home'],
    answers: { 'GET /v1/billing': billing },
    heading: { en: 'Subscription', tr: 'Abonelik' },
    see: [{ en: 'Trial end', tr: 'Deneme bitişi' }],
    empty: null,
    error: { request: 'GET /v1/billing' },
  },
  {
    key: 'E41',
    hash: '/settings/invite',
    modes: ['business'],
    answers: {
      [`GET ${WS}/roles`]: { items: [role] },
      [`GET ${WS}/invitations`]: {
        items: [
          {
            id: uid(840),
            role_id: role.id,
            expires_at: '2027-01-01T09:00:00.000Z',
            created_at: AT,
          },
        ],
      },
    },
    heading: { en: 'Invite user', tr: 'Kullanıcı davet et' },
    see: ['Brewer'],
    empty: { answers: { [`GET ${WS}/invitations`]: { items: [] } }, see: [] },
    error: { request: `GET ${WS}/invitations` },
  },
  {
    key: 'E41',
    variant: 'shares',
    hash: '/settings/shares',
    modes: ['home'],
    answers: {
      [`GET ${WS}/shares`]: {
        items: [
          {
            id: uid(845),
            kind: 'recipe',
            record_id: uid(101),
            record_name: 'Riverside pale ale with a long recipe name',
            access: 'editor',
            status: 'accepted',
            friend_name: 'Sam Brewer',
            created_at: AT,
            expires_at: null,
          },
          {
            id: uid(846),
            kind: 'batch',
            record_id: uid(102),
            record_name: 'B-7',
            access: 'viewer',
            status: 'pending',
            friend_name: null,
            created_at: AT,
            expires_at: '2027-01-01T09:00:00.000Z',
          },
        ],
      },
    },
    heading: { en: 'Shared by me', tr: 'Paylaştıklarım' },
    see: ['Sam Brewer'],
    empty: {
      answers: { [`GET ${WS}/shares`]: { items: [] } },
      see: [{ en: 'Nothing shared yet', tr: 'Henüz paylaşım yok' }],
    },
    error: { request: `GET ${WS}/shares` },
  },
  {
    key: 'E42',
    hash: '/settings/audit',
    modes: ['business'],
    answers: {
      [`GET ${WS}/audit-entries`]: page([
        {
          id: uid(850),
          occurred_at: AT,
          actor: { id: uid(2), display_name: 'Deniz Brewer with a long display name' },
          action: 'recipe.approve',
          resource_type: 'recipe_version',
          resource_id: uid(101),
          // The server repeats the action code; the screen does not show it.
          summary: 'recipe.approve',
          request_id: uid(851),
          via: 'app',
          client_name: null,
        },
      ]),
    },
    heading: { en: 'Audit log', tr: 'Denetim kaydı' },
    see: [{ en: 'Recipe approval', tr: 'Tarif onayı' }],
    empty: { answers: { [`GET ${WS}/audit-entries`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/audit-entries` },
  },
  {
    key: 'E57',
    hash: '/settings/notifications',
    modes: ['home', 'business'],
    answers: routing,
    heading: { en: 'Notification routing', tr: 'Bildirim yönlendirme' },
    see: [{ en: 'Quiet hours start', tr: 'Sessiz saat başlangıcı' }],
    empty: { answers: { [`GET ${WS}/alert-rules`]: [] }, see: [] },
    error: { request: `GET ${WS}/me/notification-preferences` },
  },
  {
    key: 'E58',
    hash: '/settings',
    modes: ['home', 'business'],
    answers: {
      [`GET ${WS}/me/settings`]: unitSettings,
      [`GET ${WS}/settings`]: { settings: { ibu_equation: 'tinseth' }, version: 1, updated_at: AT },
    },
    heading: { en: 'Settings', tr: 'Ayarlar' },
    see: [
      { en: 'Modules', tr: 'Modüller' },
      { en: 'Unit system', tr: 'Birim sistemi' },
    ],
    empty: null,
    error: { request: `GET ${WS}/me/settings` },
  },
  {
    key: 'E58',
    variant: 'mode',
    hash: '/settings/mode',
    modes: ['home', 'business'],
    answers: {
      [`GET ${WS}/mode`]: {
        mode: 'business',
        version: 1,
        other_members: 2,
        shared_devices: 1,
      },
    },
    heading: { en: 'Mode', tr: 'Mod' },
    see: [{ en: 'Only in Business mode', tr: 'Yalnız İşletme modunda' }],
    empty: null,
    error: { request: `GET ${WS}/mode`, see: [] },
  },
  {
    key: 'E62',
    hash: '/settings/security',
    modes: ['home'],
    answers: {
      'GET /v1/me/sessions': {
        items: [
          {
            id: uid(860),
            client: 'Safari 19, macOS',
            device_name: 'Brewhouse laptop',
            current: true,
            created_at: AT,
            last_activity_at: AT,
            expires_at: AT,
          },
        ],
        next_cursor: null,
      },
      'GET /v1/me/identities': {
        items: [{ id: uid(861), provider: 'google', label: 'brewer@example.com', linked_at: AT }],
        next_cursor: null,
      },
      'GET /v1/me/passkeys': [{ id: uid(862), name: 'Workshop tablet', created_at: AT }],
    },
    heading: { en: 'Sign-in security', tr: 'Giriş güvenliği' },
    see: ['Brewhouse laptop', 'Workshop tablet'],
    empty: { answers: { 'GET /v1/me/passkeys': [] }, see: [] },
    error: { request: 'GET /v1/me/sessions' },
  },
  {
    key: 'E63',
    hash: '/help',
    modes: ['home'],
    answers: {
      [`GET ${WS}/support/requests`]: page([
        {
          id: uid(870),
          public_number: 1042,
          kind: 'question',
          topic: 'other',
          title: 'The label printer prints an empty page',
          status: 'open',
          ...STAMPS,
        },
      ]),
      [`GET ${WS}/support/access-history`]: { grants: [], actions: [] },
    },
    heading: { en: 'Help and support', tr: 'Yardım ve destek' },
    see: ['The label printer prints an empty page'],
    empty: { answers: { [`GET ${WS}/support/requests`]: page([]) }, see: [] },
    error: { request: `GET ${WS}/support/requests` },
  },
];

export const ACCOUNT_SCREENS: Screen[] = [
  {
    key: 'E34',
    // The shared state of a module that the plan does not have, on a real route.
    hash: '/calendar',
    modes: ['home'],
    answers: {},
    session: {
      'GET /v1/meta': { modules: [{ id: 'core', enabled: false, read_only: false }] },
    },
    heading: { en: 'The Core module is off', tr: 'Çekirdek modülü kapalı' },
    see: [],
    empty: null,
    error: null,
  },
  {
    key: 'E34',
    variant: 'no-connection',
    hash: '/calendar',
    modes: ['home'],
    answers: {},
    session: { 'GET /v1/me/session': new Problem(503, 'unavailable') },
    heading: null,
    see: [{ en: 'Could not load', tr: 'Yüklenemedi' }],
    empty: null,
    error: null,
  },
  {
    key: 'E48',
    hash: '/settings/account-deletion',
    modes: ['home'],
    answers: {
      'GET /v1/me/deletion': {
        id: uid(880),
        status: 'pending',
        requested_at: AT,
        purge_at: '2026-12-30T09:00:00.000Z',
      },
    },
    heading: { en: 'Delete account', tr: 'Hesabı sil' },
    see: [{ en: 'Cancel deletion', tr: 'Silmeyi iptal et' }],
    empty: null,
    error: { request: 'GET /v1/me/deletion' },
  },
  {
    key: 'E62',
    variant: 'signin',
    hash: '/signin',
    modes: ['home'],
    answers: {},
    heading: { en: 'Sign in with email', tr: 'E-postayla giriş' },
    see: [],
    empty: null,
    error: null,
  },
  {
    key: 'E64',
    hash: '/invite/invite-token',
    modes: ['business'],
    answers: {
      'POST /v1/invitations/preview': {
        workspace_name: 'Riverside Brewing',
        role_name: 'Brewer',
        expires_at: '2027-01-01T09:00:00Z',
        status: 'pending',
      },
    },
    heading: { en: 'Accept invitation', tr: 'Daveti kabul et' },
    see: ['Riverside Brewing'],
    empty: null,
    error: { request: 'POST /v1/invitations/preview' },
  },
];
