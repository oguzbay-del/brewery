import type { TextKey, TextParams } from '../../i18n/catalog';

type Translate = (key: TextKey, params?: TextParams) => string;

export function e56Text(translate: Translate) {
  return {
    title: translate('ui.layout.title'),
    description: translate('ui.layout.description'),
    loading: translate('ui.layout.loading'),
    error: translate('ui.layout.error'),
    denied: translate('ui.layout.denied'),
    retry: translate('ui.layout.retry'),
    done: translate('ui.layout.done'),
    discard: translate('ui.layout.discard'),
    views: translate('ui.layout.views'),
    view: translate('ui.layout.view'),
    newView: translate('ui.layout.new_view'),
    defaultView: (name: string) => translate('ui.layout.default_view', { name }),
    page: translate('ui.layout.page'),
    today: translate('ui.layout.page_today'),
    dashboard: translate('ui.layout.page_dashboard'),
    name: translate('ui.layout.name'),
    save: translate('ui.layout.save'),
    makeDefault: translate('ui.layout.make_default'),
    remove: translate('ui.layout.delete'),
    confirmRemove: translate('ui.layout.confirm_delete'),
    noViews: translate('ui.layout.no_views'),
    noCards: translate('ui.layout.no_cards'),
    active: translate('ui.layout.active'),
    available: translate('ui.layout.available'),
    taxNeedsPermission: translate('ui.layout.tax_permission'),
    saveFailed: translate('ui.layout.save_failed'),
    tooMany: translate('ui.layout.too_many'),
    stale: translate('ui.layout.stale'),
    reload: translate('ui.layout.reload'),
    card: (type: string) => translate(`ui.layout.card_${type}` as TextKey),
    cardAction: (action: 'add' | 'remove' | 'up' | 'down', card: string) =>
      translate(`ui.layout.card_action_${action}`, { card }),
  };
}
