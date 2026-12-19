import { inventoryLabels } from '../i18n/productScreenLabels';
import { useTranslate } from '../i18n/useText';
import { InventoryReadView } from './InventoryReadView';

/** E07: the inventory read view with its catalog labels. */
export default function InventoryRoute({
  workspaceId,
  canRead,
}: {
  workspaceId: string;
  canRead: boolean;
}) {
  const translate = useTranslate();
  return (
    <InventoryReadView
      workspaceId={workspaceId}
      canRead={canRead}
      labels={inventoryLabels(translate)}
    />
  );
}
