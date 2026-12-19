import { alternativeRecipeLabels } from '../../i18n/productScreenLabels';
import { useTranslate } from '../../i18n/useText';
import type { Recipe } from '../draft/api';
import { AlternativeRecipeForm } from './AlternativeRecipeForm';

export interface AlternativeRecipeRouteProps {
  workspaceId: string;
  canWrite: boolean;
  onCreated: (recipe: Recipe) => void;
}

/** E33: the mead, cider and seltzer form with its catalog labels. */
export default function AlternativeRecipeRoute(props: AlternativeRecipeRouteProps) {
  const translate = useTranslate();
  return <AlternativeRecipeForm {...props} labels={alternativeRecipeLabels(translate)} />;
}
