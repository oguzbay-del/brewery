import { useCallback, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { recipeWizardLabels } from '../../i18n/productScreenLabels';
import { useTranslate } from '../../i18n/useText';
import { Callout } from '../../kit';
import { createRecipe, newIdempotencyKey, type Recipe } from '../draft/api';
import { useLocale } from '../../i18n/locale';
import { TextLink } from '../../kit/Elements/Elements';
import { RecipeCopyPicker } from './RecipeCopyPicker';
import { startText } from './startText';
import { clearWizardProgress, loadWizardProgress, saveWizardProgress } from './progress';
import { RecipeWizard, type NewRecipe } from './RecipeWizard';
import { TemplatePicker } from './TemplatePicker';
import { Button } from '../../kit/Button/Button';

export interface NewRecipeRouteProps {
  workspaceId: string;
  /** Owner of the half-finished draft (E60). */
  userId?: string;
  onCreated: (recipe: Recipe) => void;
  onCancel: () => void;
}

type CreateState = { kind: 'idle' | 'creating' } | { kind: 'failed'; status: number | null };

/**
 * E01: the wizard builds the draft; this host creates the recipe with the draft editor API.
 * A retry sends the same draft with the same idempotency key. The start option "template"
 * (plan › Tarif sihirbazı, T3.11) copies a built-in template on the server instead. "Existing
 * recipe" copies a recipe of the workspace, and "import" opens the import screen.
 */
export default function NewRecipeRoute({
  workspaceId,
  userId,
  onCreated,
  onCancel,
}: NewRecipeRouteProps) {
  const translate = useTranslate();
  const text = startText(useLocale());
  const [state, setState] = useState<CreateState>({ kind: 'idle' });
  const [start, setStart] = useState<'blank' | 'template' | 'copy'>('blank');
  const pending = useRef<{ draft: NewRecipe; key: string } | null>(null);
  const keep = useCallback(
    (progress: Parameters<typeof saveWizardProgress>[2]) =>
      saveWizardProgress(workspaceId, userId, progress),
    [workspaceId, userId],
  );

  function create(): void {
    const intent = pending.current;
    if (!intent) return;
    setState({ kind: 'creating' });
    createRecipe(workspaceId, intent.draft, intent.key).then(
      (recipe) => {
        pending.current = null;
        clearWizardProgress(workspaceId, userId);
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

  if (start === 'template') {
    return (
      <TemplatePicker
        workspaceId={workspaceId}
        onCreated={onCreated}
        onBack={() => setStart('blank')}
      />
    );
  }

  if (start === 'copy') {
    return (
      <RecipeCopyPicker
        workspaceId={workspaceId}
        onCreated={onCreated}
        onBack={() => setStart('blank')}
      />
    );
  }

  return (
    <>
      <div className="recipe-wizard recipe-wizard__start">
        <Button variant="secondary" type="button" onClick={() => setStart('template')}>
          {translate('ui.recipe_wizard.start_template')}
        </Button>
        <Button variant="secondary" type="button" onClick={() => setStart('copy')}>
          {text.copy}
        </Button>
        <TextLink look="button" href="#/import">
          {text.import}
        </TextLink>
      </div>
      <RecipeWizard
        workspaceId={workspaceId}
        labels={recipeWizardLabels(translate)}
        onDraft={(draft) => {
          pending.current = { draft, key: newIdempotencyKey() };
          create();
        }}
        onCancel={onCancel}
        initial={loadWizardProgress(workspaceId, userId)}
        onProgress={keep}
      />
      {state.kind === 'creating' && <p role="status">{translate('ui.recipe_draft.saving')}</p>}
      {state.kind === 'failed' && (
        <Callout
          tone="error"
          title={failureTitle(state.status)}
          action={
            state.status === 403 ? undefined : (
              <Button variant="secondary" type="button" onClick={create}>
                {translate('ui.recipe_wizard.retry')}
              </Button>
            )
          }
        />
      )}
    </>
  );
}
