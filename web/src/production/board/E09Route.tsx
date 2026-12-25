import { useTranslate } from '../../i18n/useText';
import { productionBoardLabels } from '../../i18n/productScreenLabels';
import { vesselHash } from '../../shell/screenLinks';
import ProductionBoard from './ProductionBoard';

export interface E09RouteProps {
  workspaceId: string;
  allowed: boolean;
  canAddTank?: boolean;
}

export function E09Route({ workspaceId, allowed, canAddTank }: E09RouteProps) {
  const translate = useTranslate();
  return (
    <ProductionBoard
      workspaceId={workspaceId}
      allowed={allowed}
      canAddTank={canAddTank}
      labels={productionBoardLabels(translate)}
      vesselHref={vesselHash}
    />
  );
}
