import { useEffect, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { useModuleAccess } from '../modules/ModulesProvider';
import {
  NEW_ALTERNATIVE_RECIPE_HASH,
  NEW_RECIPE_HASH,
  recipeHash,
  SEARCH_HASH,
  STYLE_GUIDE_COMPARE_HASH,
} from '../shell/screenLinks';
import { PrimaryAction } from '../shell/PrimaryAction';
import { WorkspaceGate } from '../workspace/WorkspaceGate';
import { useWorkspace } from '../workspace/useWorkspace';
import { ActiveBatchCard } from './active/ActiveBatchCard';
import RecipeList, { type RecipeListLabels } from './list/RecipeList';
import { listFolders, listTags } from './list/api';
import { OrganizationManager } from './list/OrganizationManager';
import { ResumeCard } from './wizard/ResumeCard';
import { e38Text } from '../screens/e38/text';
import { TextLink } from '../kit/Elements/Elements';

type Option = { id: string; label: string };

export { recipeHash };

function useRecipeListLabels(): RecipeListLabels {
  const t = useTranslate();
  return {
    title: t('ui.nav.recipes'),
    search: t('ui.recipe_list.search'),
    folder: t('ui.recipe_list.folder'),
    allFolders: t('ui.recipe_list.all_folders'),
    tag: t('ui.recipe_list.tag'),
    allTags: t('ui.recipe_list.all_tags'),
    favorite: t('ui.recipe_list.favorite'),
    kind: t('ui.recipe_list.kind'),
    allKinds: t('ui.recipe_list.all_kinds'),
    kinds: {
      extract: t('ui.recipe_wizard.kind_extract'),
      partial_mash: t('ui.recipe_wizard.kind_partial_mash'),
      all_grain: t('ui.recipe_wizard.kind_all_grain'),
      cider: t('ui.recipe_wizard.kind_cider'),
      mead: t('ui.recipe_wizard.kind_mead'),
      wine: t('ui.recipe_wizard.kind_wine'),
      seltzer: t('ui.recipe_wizard.kind_seltzer'),
    },
    sort: t('ui.recipe_list.sort'),
    sortAscending: t('ui.recipe_list.sort_ascending'),
    sortDescending: t('ui.recipe_list.sort_descending'),
    loading: t('ui.recipe_list.loading'),
    empty: t('ui.recipe_list.empty'),
    error: t('ui.recipe_list.error'),
    retry: t('ui.recipe_list.retry'),
    loadMore: t('ui.recipe_list.load_more'),
  };
}

/**
 * Folder and tag filters. A failed request leaves the filter empty; the list itself
 * still loads and shows its own error.
 */
function useFilterOptions(
  workspaceId: string,
  revision: number,
): { folders: Option[]; tags: Option[] } {
  const [options, setOptions] = useState<{
    workspaceId: string;
    folders: Option[];
    tags: Option[];
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const folders = listFolders(workspaceId, {}, controller.signal).then(
      (page) => page.items.map((folder) => ({ id: folder.id, label: folder.name })),
      () => [],
    );
    const tags = listTags(workspaceId, {}, controller.signal).then(
      (page) => page.items.map((tag) => ({ id: tag.id, label: tag.name })),
      () => [],
    );
    void Promise.all([folders, tags]).then(([folderOptions, tagOptions]) => {
      if (!controller.signal.aborted) {
        setOptions({ workspaceId, folders: folderOptions, tags: tagOptions });
      }
    });
    return () => controller.abort();
  }, [workspaceId, revision]);

  return options?.workspaceId === workspaceId ? options : { folders: [], tags: [] };
}

function RecipeListActions() {
  const t = useTranslate();
  return (
    <>
      <PrimaryAction href={NEW_RECIPE_HASH}>{t('ui.recipe_wizard.title')}</PrimaryAction>
      <TextLink href={NEW_ALTERNATIVE_RECIPE_HASH}>{t('ui.alternative_recipe.title')}</TextLink>
      <TextLink href={SEARCH_HASH}>{t('ui.search.title')}</TextLink>
      <TextLink href={STYLE_GUIDE_COMPARE_HASH}>{e38Text().title}</TextLink>
    </>
  );
}

function RecipeListForWorkspace({ workspaceId }: { workspaceId: string }) {
  const labels = useRecipeListLabels();
  const [revision, setRevision] = useState(0);
  const { folders, tags } = useFilterOptions(workspaceId, revision);
  const workspace = useWorkspace();
  const userId = workspace.status === 'ready' ? workspace.userId : undefined;
  const permissions = workspace.status === 'ready' ? workspace.permissions : undefined;
  const writable = useModuleAccess('core') === 'on';
  const canEdit = writable && (!permissions || permissions.includes('recipe.edit'));
  return (
    <RecipeList
      workspaceId={workspaceId}
      labels={labels}
      folders={folders}
      tags={tags}
      actions={
        <>
          <RecipeListActions />
          {canEdit && (
            <OrganizationManager
              workspaceId={workspaceId}
              onChanged={() => setRevision((value) => value + 1)}
            />
          )}
        </>
      }
      banner={
        <>
          <ActiveBatchCard workspaceId={workspaceId} />
          <ResumeCard key={userId ?? ''} workspaceId={workspaceId} userId={userId} />
        </>
      }
      onSelect={(recipe) => {
        window.location.hash = recipeHash(recipe.id);
      }}
    />
  );
}

/** E11 recipe list on the Recipes navigation entry. */
export default function RecipesRoute() {
  return (
    <WorkspaceGate>
      {(workspaceId) => <RecipeListForWorkspace workspaceId={workspaceId} />}
    </WorkspaceGate>
  );
}
