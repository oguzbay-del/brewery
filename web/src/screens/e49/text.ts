type Translate = (key: string, params?: Record<string, string | number>) => string;

const KINDS = [
  'fermenter',
  'brite',
  'kettle',
  'mash_tun',
  'hlt',
  'yeast_brink',
  'keg_store',
  'other',
];
const STATUSES = ['dirty', 'cleaning', 'clean', 'sanitized'];
const FIELDS = [
  'name',
  'code',
  'kind',
  'capacity_l',
  'max_pressure_bar',
  'cleaning_status',
  'notes',
];

export function e49Text(translate: Translate) {
  const known = (list: string[], prefix: string, value: string | undefined, fallback: string) =>
    translate(
      value && list.includes(value) ? `ui.tank_detail.${prefix}_${value}` : `ui.${fallback}`,
    );
  return {
    kinds: KINDS,
    title: translate('ui.tank_detail.title'),
    kind: (value?: string) => known(KINDS, 'kind', value, 'tank_detail.kind_other'),
    status: (value?: string) => known(STATUSES, 'status', value, 'tank_detail.status_unknown'),
    field: (value: string) => known(FIELDS, 'field', value, 'tank_detail.field_unknown'),
    capacity: translate('ui.tank_detail.field_capacity_l'),
    pressure: translate('ui.tank_detail.field_max_pressure_bar'),
    history: translate('ui.tank_detail.history'),
    historyRecord: translate('ui.tank_detail.history_record'),
    historyChanged: translate('ui.tank_detail.history_changed'),
    historyDate: translate('ui.tank_detail.history_date'),
    version: (version: number) => translate('ui.tank_detail.history_version', { version }),
    measure: translate('ui.tank_detail.measure'),
    transfer: translate('ui.tank_detail.transfer'),
    clean: translate('ui.tank_detail.clean'),
    print: translate('ui.tank_detail.print'),
    loading: translate('ui.tank_detail.loading'),
    notFound: translate('ui.tank_detail.not_found'),
    denied: translate('ui.tank_detail.denied'),
    error: translate('ui.tank_detail.error'),
    retry: translate('ui.tank_detail.retry'),
  };
}
