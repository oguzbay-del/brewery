import { useTranslate } from '../i18n/useText';
import { useWorkspace } from '../workspace/useWorkspace';
import { ShoppingList } from './ShoppingList';

export function StockRoute() {
  const workspace = useWorkspace();
  const t = useTranslate();
  const labels = {
    title: t('ui.shopping.title'),
    unavailable: t('ui.shopping.unavailable'),
    loading: t('ui.shopping.loading'),
    empty: t('ui.shopping.empty'),
    error: t('ui.shopping.error'),
    denied: t('ui.shopping.denied'),
    retry: t('ui.shopping.retry'),
    next: t('ui.shopping.next'),
    previous: t('ui.shopping.previous'),
    checked: t('ui.shopping.checked'),
    unchecked: t('ui.shopping.unchecked'),
  };

  if (workspace.status === 'loading') return <p role="status">{labels.loading}</p>;
  return (
    <ShoppingList
      workspaceId={workspace.workspaceId}
      canRead={workspace.status === 'ready'}
      labels={labels}
    />
  );
}
