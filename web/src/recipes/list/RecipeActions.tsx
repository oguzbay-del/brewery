import { useEffect, useId, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/errors';
import { useTranslate } from '../../i18n/useText';
import { Button, Checkbox, Dialog, TextField } from '../../kit';
import { useModuleAccess } from '../../modules/ModulesProvider';
import { RECIPES_HASH } from '../../shell/screenLinks';
import { useWorkspace } from '../../workspace/useWorkspace';
import { getRecipe } from '../editor/api';
import {
  deleteRecipe,
  listFolders,
  listTags,
  setRecipeFavorite,
  setRecipeTag,
  updateRecipe,
  type Folder,
  type Recipe,
  type Tag,
} from './api';
import './recipe-actions.css';
import { FieldSet, Form, Label, Legend, Option, SelectBox } from '../../kit/Elements/Elements';

type Failure = 'denied' | 'locked' | 'stale' | 'failed' | 'name_required';

export interface RecipeActionsProps {
  workspaceId: string;
  recipeId: string;
  /** A new value loads the recipe again, so that `If-Match` has the current version. */
  refreshKey?: number;
  onRenamed?: () => void;
}

function failureOf(error: unknown): Failure {
  const status = error instanceof ApiError ? error.status : null;
  if (status === 403) return 'denied';
  if (status === 409) return 'locked';
  if (status === 412) return 'stale';
  return 'failed';
}

/** Folders and tags of the workspace. A failed request leaves the list empty. */
function useOrganization(workspaceId: string): { folders: Folder[]; tags: Tag[] } {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    listFolders(workspaceId, { limit: 200 }, controller.signal).then(
      (page) => setFolders(page.items),
      () => undefined,
    );
    listTags(workspaceId, { limit: 200 }, controller.signal).then(
      (page) => setTags(page.items),
      () => undefined,
    );
    return () => controller.abort();
  }, [workspaceId]);
  return { folders, tags };
}

/**
 * E11 recipe actions in the header of the recipe screen: favorite, rename, folder, tags and
 * delete. The favorite mark is personal; the other actions need `recipe.edit`.
 */
export function RecipeActions({
  workspaceId,
  recipeId,
  refreshKey = 0,
  onRenamed,
}: RecipeActionsProps) {
  const t = useTranslate();
  const workspace = useWorkspace();
  const moduleAccess = useModuleAccess('core');
  const { folders, tags } = useOrganization(workspaceId);
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [reload, setReload] = useState(0);
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [open, setOpen] = useState(false);
  const panelId = useId();

  useEffect(() => {
    const controller = new AbortController();
    getRecipe(workspaceId, recipeId, controller.signal).then(
      (loaded) => {
        if (!controller.signal.aborted) setRecipe(loaded);
      },
      // The reader shows the load error; the actions stay hidden.
      () => undefined,
    );
    return () => controller.abort();
  }, [workspaceId, recipeId, refreshKey, reload]);

  if (!recipe) return null;

  const permissions = workspace.status === 'ready' ? workspace.permissions : undefined;
  const writable = moduleAccess === 'on';
  const canEdit = writable && (!permissions || permissions.includes('recipe.edit'));
  const tagIds = recipe.tag_ids ?? [];

  function run(action: () => Promise<void>): void {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    action()
      .catch((error: unknown) => {
        const next = failureOf(error);
        setFailure(next);
        if (next === 'stale') setReload((value) => value + 1);
      })
      .finally(() => setBusy(false));
  }

  function rename(event: FormEvent<HTMLFormElement>, current: Recipe): void {
    event.preventDefault();
    const next = (name ?? current.name).trim();
    if (!next) {
      setFailure('name_required');
      return;
    }
    run(async () => {
      setRecipe(await updateRecipe(workspaceId, recipeId, { name: next }, current.version));
      setName(null);
      onRenamed?.();
    });
  }

  function move(folderId: string | null, version: number): void {
    run(async () => {
      setRecipe(await updateRecipe(workspaceId, recipeId, { folder_id: folderId }, version));
    });
  }

  function toggleFavorite(on: boolean): void {
    run(async () => {
      await setRecipeFavorite(workspaceId, recipeId, on);
      setRecipe((value) => value && { ...value, is_favorite: on });
    });
  }

  function toggleTag(tagId: string, on: boolean): void {
    run(async () => {
      await setRecipeTag(workspaceId, recipeId, tagId, on);
      setRecipe((value) => {
        if (!value) return value;
        const others = (value.tag_ids ?? []).filter((id) => id !== tagId);
        return { ...value, tag_ids: on ? [...others, tagId] : others };
      });
    });
  }

  return (
    <section className="recipe-actions" aria-label={t('ui.recipe_actions.label')}>
      <Button
        variant="secondary"
        isDisabled={!writable || busy}
        onPress={() => toggleFavorite(!recipe.is_favorite)}
      >
        {recipe.is_favorite
          ? t('ui.recipe_actions.remove_favorite')
          : t('ui.recipe_actions.add_favorite')}
      </Button>
      {canEdit && (
        <Button
          variant="secondary"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onPress={() => setOpen((value) => !value)}
        >
          {t('ui.recipe_actions.manage')}
        </Button>
      )}
      {canEdit && open && (
        <div id={panelId} className="recipe-actions__panel">
          <Form
            className="recipe-actions__rename"
            onSubmit={(event) => rename(event, recipe)}
            noValidate
          >
            <TextField
              label={t('ui.recipe_actions.name')}
              maxLength={200}
              value={name ?? recipe.name}
              onChange={setName}
            />
            <Button type="submit" variant="secondary" isDisabled={busy}>
              {t('ui.recipe_actions.rename')}
            </Button>
          </Form>
          <Label className="recipe-actions__folder">
            <span>{t('ui.recipe_actions.folder')}</span>
            <SelectBox
              disabled={busy}
              value={recipe.folder_id ?? ''}
              onChange={(event) => move(event.target.value || null, recipe.version)}
            >
              <Option value="">{t('ui.recipe_actions.no_folder')}</Option>
              {folders.map((folder) => (
                <Option key={folder.id} value={folder.id}>
                  {folder.name}
                </Option>
              ))}
            </SelectBox>
          </Label>
          <FieldSet className="recipe-actions__tags">
            <Legend>{t('ui.recipe_actions.tags')}</Legend>
            {tags.length === 0 && <p>{t('ui.recipe_actions.no_tags')}</p>}
            {tags.map((tag) => (
              <Checkbox
                key={tag.id}
                label={tag.name}
                isDisabled={busy}
                isSelected={tagIds.includes(tag.id)}
                onChange={(on) => toggleTag(tag.id, on)}
              />
            ))}
          </FieldSet>
          <Dialog
            variant="confirmation"
            trigger={t('ui.recipe_actions.delete')}
            title={t('ui.recipe_actions.delete_title', { name: recipe.name })}
            confirmLabel={t('ui.recipe_actions.delete_confirm')}
            cancelLabel={t('ui.recipe_actions.cancel')}
            onConfirm={() =>
              run(async () => {
                await deleteRecipe(workspaceId, recipeId, recipe.version);
                window.location.hash = RECIPES_HASH;
              })
            }
          >
            {t('ui.recipe_actions.delete_body')}
          </Dialog>
        </div>
      )}
      {failure && (
        <p className="recipe-actions__error" role="alert">
          {t(`ui.recipe_actions.${failure}`)}
        </p>
      )}
    </section>
  );
}
