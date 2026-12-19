import { useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { recipeWizardLabels } from '../../i18n/productScreenLabels';
import { useTranslate } from '../../i18n/useText';
import { Callout } from '../../kit';
import { createRecipe, newIdempotencyKey, type Recipe } from '../draft/api';
import { RecipeWizard, type NewRecipe } from './RecipeWizard';

export interface NewRecipeRouteProps {
  workspaceId: string;
  onCreated: (recipe: Recipe) => void;
  onCancel: () => void;
}

type CreateState = { kind: 'idle' | 'creating' } | { kind: 'failed'; status: number | null };

/**
 * E01: the wizard builds the draft; this host creates the recipe with the draft editor API.
 * A retry sends the same draft with the same idempotency key.
 */
export default function NewRecipeRoute({ workspaceId, onCreated, onCancel }: NewRecipeRouteProps) {
  const translate = useTranslate();
  const [state, setState] = useState<CreateState>({ kind: 'idle' });
  const pending = useRef<{ draft: NewRecipe; key: string } | null>(null);

  function create(): void {
    const intent = pending.current;
    if (!intent) return;
    setState({ kind: 'creating' });
    createRecipe(workspaceId, intent.draft, intent.key).then(
      (recipe) => {
        pending.current = null;
        onCreated(recipe);
      },
      (error: unknown) => {
        setState({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      },
    );
  }

  function failureTitle(status: number | null): string {
    if (status === 403) return translate('ui.recipe_draft.permission_denied');
    if (status === 422) return translate('ui.recipe_draft.validation_failed');
    return translate('ui.recipe_draft.save_failed');
  }

  return (
    <>
      <RecipeWizard
        workspaceId={workspaceId}
        labels={recipeWizardLabels(translate)}
        onDraft={(draft) => {
          pending.current = { draft, key: newIdempotencyKey() };
          create();
        }}
        onCancel={onCancel}
      />
      {state.kind === 'creating' && <p role="status">{translate('ui.recipe_draft.saving')}</p>}
      {state.kind === 'failed' && (
        <Callout
          tone="error"
          title={failureTitle(state.status)}
          action={
            state.status === 403 ? undefined : (
              <button type="button" onClick={create}>
                {translate('ui.recipe_wizard.retry')}
              </button>
            )
          }
        />
      )}
    </>
  );
}
