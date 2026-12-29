import { useEffect, useState } from 'react';
import { useText, useTranslate } from '../i18n/useText';
import {
  getRecipe,
  listRecipeVersions,
  type Recipe,
  type RecipeVersionSummary,
} from '../recipes/editor/api';
import {
  boilHash,
  explanationHash,
  MASH_HASH,
  recipeCompareHash,
  scaleHash,
  startBatchHash,
  waterHash,
} from './screenLinks';
import './recipe-detail-links.css';
import { List, ListItem, TextLink } from '../kit/Elements/Elements';

export interface RecipeDetailLinksProps {
  workspaceId: string;
  recipeId: string;
  /** The version that the reader shows after the user picks one. */
  selectedVersionId?: string;
}

interface Loaded {
  key: string;
  recipe: Recipe;
  versions: RecipeVersionSummary[];
}

/** The version the reader opens first: the draft, then the approved version, then the first. */
export function defaultVersionId(
  recipe: Pick<Recipe, 'draft_version_id' | 'approved_version_id'>,
  versions: readonly Pick<RecipeVersionSummary, 'id'>[],
): string | undefined {
  const has = (id: string | null | undefined): id is string =>
    typeof id === 'string' && versions.some((version) => version.id === id);
  if (has(recipe.draft_version_id)) return recipe.draft_version_id;
  if (has(recipe.approved_version_id)) return recipe.approved_version_id;
  return versions[0]?.id;
}

/** The nearest older version to compare with, or the nearest newer one. */
export function compareTarget(
  versions: readonly Pick<RecipeVersionSummary, 'id' | 'number'>[],
  versionId: string,
): Pick<RecipeVersionSummary, 'id' | 'number'> | undefined {
  const current = versions.find((version) => version.id === versionId);
  if (!current) return undefined;
  const others = versions.filter((version) => version.id !== versionId);
  const older = others
    .filter((version) => version.number < current.number)
    .sort((a, b) => b.number - a.number)[0];
  return older ?? others.sort((a, b) => a.number - b.number)[0];
}

/**
 * Links from the recipe reader (E02) to the screens of the recipe and of its version:
 * start batch (E46), mash (E13), scale (E47), boil program (E03), water and mash pH (E12),
 * how it was calculated (E51) and version comparison (E18).
 */
export function RecipeDetailLinks({
  workspaceId,
  recipeId,
  selectedVersionId,
}: RecipeDetailLinksProps) {
  const translate = useTranslate();
  const label = useText('ui.recipe_links.label');
  const key = `${workspaceId}/${recipeId}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      getRecipe(workspaceId, recipeId, controller.signal),
      listRecipeVersions(workspaceId, recipeId, controller.signal),
    ]).then(
      ([recipe, page]) => {
        if (!controller.signal.aborted) setLoaded({ key, recipe, versions: page.items });
      },
      () => {
        // The reader shows the load error; the version links stay hidden.
      },
    );
    return () => controller.abort();
  }, [key, workspaceId, recipeId]);

  const current = loaded?.key === key ? loaded : null;
  const versionId =
    current &&
    (selectedVersionId && current.versions.some((version) => version.id === selectedVersionId)
      ? selectedVersionId
      : defaultVersionId(current.recipe, current.versions));
  const other = current && versionId ? compareTarget(current.versions, versionId) : undefined;

  return (
    <List className="recipe-detail-links" aria-label={label}>
      <ListItem>
        <TextLink look="button" href={startBatchHash(recipeId)}>
          {translate('ui.start_batch.title')}
        </TextLink>
      </ListItem>
      <ListItem>
        <TextLink look="button" href={MASH_HASH}>
          {translate('ui.recipe_links.mash')}
        </TextLink>
      </ListItem>
      {versionId && (
        <>
          <ListItem>
            <TextLink look="button" href={scaleHash(versionId)}>
              {translate('ui.recipe_links.scale')}
            </TextLink>
          </ListItem>
          <ListItem>
            <TextLink look="button" href={boilHash(versionId)}>
              {translate('ui.recipe_links.boil')}
            </TextLink>
          </ListItem>
          <ListItem>
            <TextLink look="button" href={waterHash(versionId)}>
              {translate('ui.recipe_links.water')}
            </TextLink>
          </ListItem>
          <ListItem>
            <TextLink look="button" href={explanationHash(versionId)}>
              {translate('ui.recipe_links.explanation')}
            </TextLink>
          </ListItem>
          {other && (
            <ListItem>
              <TextLink look="button" href={recipeCompareHash(versionId, other.id)}>
                {translate('ui.recipe_links.compare', { number: other.number })}
              </TextLink>
            </ListItem>
          )}
        </>
      )}
    </List>
  );
}
