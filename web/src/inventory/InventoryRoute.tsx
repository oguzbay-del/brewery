import { inventoryLabels } from '../i18n/productScreenLabels';
import { useTranslate } from '../i18n/useText';
import { InventoryReadView } from './InventoryReadView';

/** E07: the inventory read view with its catalog labels. */
export default function InventoryRoute({
  workspaceId,
  canRead,
  canEditIngredients,
  canCorrectStock,
}: {
  workspaceId: string;
  canRead: boolean;
  canEditIngredients: boolean;
  canCorrectStock: boolean;
}) {
  const translate = useTranslate();
  return (
    <InventoryReadView
      workspaceId={workspaceId}
      canRead={canRead}
      canEditIngredients={canEditIngredients}
      canCorrectStock={canCorrectStock}
      labels={inventoryLabels(translate)}
    />
  );
}
