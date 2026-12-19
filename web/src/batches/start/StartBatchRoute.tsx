import { startBatchLabels } from '../../i18n/productScreenLabels';
import { useTranslate } from '../../i18n/useText';
import type { Batch } from './api';
import StartBatchForm from './StartBatchForm';

export interface StartBatchRouteProps {
  workspaceId: string;
  recipeId: string;
  canWrite: boolean;
  onCreated: (batch: Batch) => void;
}

/** E46: the start batch form with its catalog labels. */
export default function StartBatchRoute(props: StartBatchRouteProps) {
  const translate = useTranslate();
  return <StartBatchForm {...props} labels={startBatchLabels(translate)} />;
}
