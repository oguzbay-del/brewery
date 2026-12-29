import { useState } from 'react';

import { createRecipe, newIdempotencyKey, updateRecipeDraft } from './api';
import type { DraftUpdateResult, NewRecipe, Recipe, VersionInput } from './api';

export interface RecipeCreateIntent {
  payload: NewRecipe;
  idempotencyKey: string;
}

/** The request that the editor started. A late response of an old request must have no effect. */
export interface RecipeSaveOperation {
  signal: AbortSignal;
  isCurrent: () => boolean;
}

interface RecipeSaveOptions {
  workspaceId: string;
  initialCreateIntent: RecipeCreateIntent | null;
  onCreateIntentChange?: (intent: RecipeCreateIntent | null) => void;
}

interface CreateDraftInput {
  buildPayload: () => NewRecipe;
  onSuccess: (recipe: Recipe) => void;
}

interface UpdateDraftInput {
  versionId: string;
  etag: string;
  patch: VersionInput;
  onSuccess: (result: DraftUpdateResult) => void;
}

/**
 * The two save paths of the recipe draft editor. The create path uses an idempotency key and
 * keeps its intent for a retry. The edit path uses the ETag of the draft.
 */
export function useRecipeSave({
  workspaceId,
  initialCreateIntent,
  onCreateIntentChange,
}: RecipeSaveOptions) {
  const [createIntent, setCreateIntent] = useState(initialCreateIntent);
  const [created, setCreated] = useState(false);

  function changeCreateIntent(intent: RecipeCreateIntent | null): void {
    setCreateIntent(intent);
    onCreateIntentChange?.(intent);
  }

  async function saveNewRecipe(
    operation: RecipeSaveOperation,
    { buildPayload, onSuccess }: CreateDraftInput,
  ): Promise<void> {
    let intent = createIntent;
    if (!intent) {
      intent = { payload: buildPayload(), idempotencyKey: newIdempotencyKey() };
      changeCreateIntent(intent);
    }
    const recipe = await createRecipe(
      workspaceId,
      intent.payload,
      intent.idempotencyKey,
      operation.signal,
    );
    if (!operation.isCurrent()) return;
    changeCreateIntent(null);
    setCreated(true);
    onSuccess(recipe);
  }

  async function saveDraftChanges(
    operation: RecipeSaveOperation,
    { versionId, etag, patch, onSuccess }: UpdateDraftInput,
  ): Promise<void> {
    const result = await updateRecipeDraft(workspaceId, versionId, patch, etag, operation.signal);
    if (!operation.isCurrent()) return;
    onSuccess(result);
  }

  return { createIntent, created, saveNewRecipe, saveDraftChanges };
}
