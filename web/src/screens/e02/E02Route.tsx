import { useEffect, useMemo, useState } from 'react';
import { withUnit } from '../../i18n/numbers';
import { ApiError } from '../../api/errors';
import {
  recipeDraftEditorLabels,
  recipeVersionReaderLabels,
  recipeWizardLabels,
} from '../../i18n/productScreenLabels';
import { useLocale } from '../../i18n/locale';
import { useTranslate } from '../../i18n/useText';
import { Callout } from '../../kit';
import { useModuleAccess } from '../../modules/ModulesProvider';
import { TargetAdjustPanel } from '../../recipes/adjust/TargetAdjustPanel';
import { RecipeActions } from '../../recipes/list/RecipeActions';
import type { VersionInput } from '../../recipes/draft/api';
import { RecipeLineEditor } from '../../recipes/draft/lines/RecipeLineEditor';
import { lineEditorText } from '../../recipes/draft/lines/text';
import {
  RecipeDraftEditor,
  type RecipeKind,
  type RecipeKindOption,
  type RecipeReferenceOptions,
} from '../../recipes/draft/RecipeDraftEditor';
import { getRecipe, type Recipe, type RecipeVersion } from '../../recipes/editor/api';
import { listRecipeWizardOptions, type RecipeWizardOptions } from '../../recipes/wizard/api';
import {
  RecipeVersionReader,
  type RecipeVersionReaderLabels,
  type NumberPrecision,
  type RecipeVersionReaderStock,
} from '../../recipes/editor/RecipeVersionReader';
import { RecipeDetailLinks } from '../../shell/RecipeDetailLinks';
import { getTotals } from '../../inventory/api';
import { scaleHash, startBatchHash } from '../../shell/screenLinks';
import { useShellLayout } from '../../shell/useShellLayout';

const APPROVALS_HASH = '#/approvals';
import { useWorkspace } from '../../workspace/useWorkspace';
import { createDraft, getVersionWithEtag } from './api';
import { CostLine } from './CostLine';
import { PublishPanel, type PublishOutcome } from './PublishPanel';
import { StyleRanges } from './StyleRanges';
import { e02Text, type E02Text } from './text';
import './e02.css';
import { DescList, Detail, Heading, Term, TextLink } from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

const RECIPE_KINDS = [
  'all_grain',
  'extract',
  'partial_mash',
  'cider',
  'mead',
  'wine',
  'seltzer',
] as const satisfies readonly RecipeKind[];

const VERSION_INPUT_KEYS = [
  'kind',
  'style_id',
  'equipment_id',
  'batch_volume_l',
  'boil_volume_l',
  'boil_time_min',
  'efficiency_pct',
  'target_og_sg',
  'target_fg_sg',
  'target_ibu',
  'target_srm',
  'target_abv_pct',
  'target_co2_vols',
  'change_note',
  'fermentables',
  'hops',
  'yeasts',
  'miscs',
  'water_additions',
] as const;

/** The editable part of a version, as `recipe_version_update` takes it. */
export function versionInputOf(version: RecipeVersion): VersionInput {
  const source = version as unknown as Record<string, unknown>;
  const input: Record<string, unknown> = {};
  for (const key of VERSION_INPUT_KEYS) {
    if (source[key] !== undefined) input[key] = source[key];
  }
  return input as VersionInput;
}

/**
 * Write permission of the editor. A session without a permission list leaves the check to the
 * server (it answers 403); a list without `recipe.edit` blocks the form.
 */
export function editPermission(
  permissions: readonly string[] | undefined,
): 'allowed' | 'denied' | 'unknown' {
  if (!permissions) return 'allowed';
  return permissions.includes('recipe.edit') ? 'allowed' : 'denied';
}

/**
 * Identity of the open version for the style ranges. Another version id or another version number
 * is a new key: the ranges then load again.
 */
function versionKey(version: { id: string }): string {
  const source = version as unknown as Record<string, unknown>;
  return JSON.stringify([version.id, source.version_number ?? null]);
}

type DraftState =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'no-draft'; recipe: Recipe }
  | { kind: 'ready'; recipe: Recipe; version: RecipeVersion; etag: string };

interface CalculationValues {
  og_sg?: unknown;
  fg_sg?: unknown;
  ibu?: unknown;
  color_srm?: unknown;
  abv_pct?: unknown;
}

function CalculationResult({
  result,
  text,
  labels,
}: {
  result: unknown;
  text: E02Text;
  labels: ReturnType<typeof recipeVersionReaderLabels>;
}) {
  if (typeof result !== 'object' || result === null) return null;
  const values = result as CalculationValues;
  // IBU and SRM show one decimal, as in the target adjust panel; the server value stays unchanged.
  const rows: [string, unknown, NumberPrecision?][] = [
    [labels.originalGravity, values.og_sg, 'gravity'],
    [labels.finalGravity, values.fg_sg, 'gravity'],
    [labels.bitterness, values.ibu, 'tenth'],
    [labels.color, values.color_srm, 'tenth'],
    [labels.alcohol, values.abv_pct],
  ];
  return (
    <section className="e02__calculation" aria-label={text.calculationHeading}>
      <Heading level={2}>{text.calculationHeading}</Heading>
      <p>{text.calculationSource}</p>
      <DescList>
        {rows.map(([label, value, precision]) =>
          typeof value === 'number' ? (
            <div key={label}>
              <Term>{label}</Term>
              <Detail>{labels.formatNumber(value, precision)}</Detail>
            </div>
          ) : null,
        )}
      </DescList>
    </section>
  );
}

/** Style and equipment names for the editor. A failed request keeps the plain ID fields. */
function useReferenceOptions(workspaceId: string): RecipeReferenceOptions | undefined {
  const [loaded, setLoaded] = useState<{
    workspaceId: string;
    options: RecipeWizardOptions;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listRecipeWizardOptions(workspaceId, controller.signal).then(
      (options) => {
        if (!controller.signal.aborted) setLoaded({ workspaceId, options });
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [workspaceId]);

  return useMemo(() => {
    if (loaded?.workspaceId !== workspaceId) return undefined;
    const guides = new Map(loaded.options.styleGuides.map((guide) => [guide.id, guide.name]));
    return {
      style_id: loaded.options.styles.map((style) => ({
        value: style.id,
        label: [guides.get(style.guide_id), style.code, style.name].filter(Boolean).join(' · '),
      })),
      equipment_id: loaded.options.equipment.map((item) => ({
        value: item.id,
        label: item.name ?? item.id,
      })),
    };
  }, [loaded, workspaceId]);
}

interface DraftPanelProps {
  workspaceId: string;
  recipeId: string;
  text: E02Text;
  onChanged: () => void;
}

function DraftPanel({ workspaceId, recipeId, text, onChanged }: DraftPanelProps) {
  const translate = useTranslate();
  const locale = useLocale();
  const referenceOptions = useReferenceOptions(workspaceId);
  const workspace = useWorkspace();
  const moduleAccess = useModuleAccess('core');
  const permissions = workspace.status === 'ready' ? workspace.permissions : undefined;
  const mode = workspace.status === 'ready' ? workspace.mode : undefined;
  const [token, setToken] = useState(0);
  const [state, setState] = useState<{ key: string; draft: DraftState } | null>(null);
  const [creating, setCreating] = useState<'idle' | 'pending' | 'failed'>('idle');
  const [savedEtag, setSavedEtag] = useState<{ key: string; etag: string } | null>(null);
  const [outcome, setOutcome] = useState<PublishOutcome | null>(null);
  const key = JSON.stringify([workspaceId, recipeId, token]);

  useEffect(() => {
    const controller = new AbortController();
    const requestKey = JSON.stringify([workspaceId, recipeId, token]);
    const done = (draft: DraftState) => {
      if (!controller.signal.aborted) setState({ key: requestKey, draft });
    };
    getRecipe(workspaceId, recipeId, controller.signal)
      .then(async (recipe) => {
        if (!recipe.draft_version_id) {
          done({ kind: 'no-draft', recipe });
          return;
        }
        const { version, etag } = await getVersionWithEtag(
          workspaceId,
          recipe.draft_version_id,
          controller.signal,
        );
        done({ kind: 'ready', recipe, version, etag });
      })
      .catch(() => done({ kind: 'failed' }));
    return () => controller.abort();
  }, [recipeId, token, workspaceId]);

  const current: DraftState = state?.key === key ? state.draft : { kind: 'loading' };
  const readerText = recipeVersionReaderLabels(translate);
  const kindLabels = recipeWizardLabels(translate).kindOptions;
  const kindOptions: RecipeKindOption[] = RECIPE_KINDS.map((value) => ({
    value,
    label: kindLabels[value],
  }));
  const editorLabels = recipeDraftEditorLabels(translate);
  if (referenceOptions) {
    editorLabels.styleId = translate('ui.recipe_wizard.style_label');
    editorLabels.equipmentId = translate('ui.recipe_wizard.equipment_label');
  }
  const permission = editPermission(permissions);
  const canStartDraft = moduleAccess === 'on' && permission === 'allowed';

  function reload(): void {
    setToken((value) => value + 1);
  }

  function startDraft(): void {
    if (creating === 'pending') return;
    setCreating('pending');
    setOutcome(null);
    createDraft(workspaceId, recipeId).then(
      () => {
        setCreating('idle');
        reload();
        onChanged();
      },
      (error: unknown) => {
        // `draft_exists`: another tab started one; load it.
        if (error instanceof ApiError && error.status === 409) {
          setCreating('idle');
          reload();
          return;
        }
        setCreating('failed');
      },
    );
  }

  return (
    <section className="e02__draft" aria-label={text.editHeading}>
      {outcome === 'approved' && (
        <Callout
          tone="success"
          title={text.published}
          action={
            <TextLink look="button" href={startBatchHash(recipeId)}>
              {translate('ui.start_batch.title')}
            </TextLink>
          }
        >
          {null}
        </Callout>
      )}
      {outcome === 'in_review' && (
        <Callout
          tone="info"
          title={text.inReview}
          action={
            <TextLink look="button" href={APPROVALS_HASH}>
              {text.openApprovals}
            </TextLink>
          }
        >
          {null}
        </Callout>
      )}
      {current.kind === 'loading' && <p role="status">{text.loadingDraft}</p>}
      {current.kind === 'failed' && (
        <div role="alert" className="e02__retry">
          <p>{text.draftLoadFailed}</p>
          <Button variant="secondary" type="button" onClick={reload}>
            {text.retry}
          </Button>
        </div>
      )}
      {current.kind === 'no-draft' && (
        <div className="e02__no-draft">
          <p>{text.noDraft}</p>
          {current.recipe.approved_version_id && (
            <CostLine
              workspaceId={workspaceId}
              versionId={current.recipe.approved_version_id}
              permissions={permissions}
            />
          )}
          {creating === 'failed' && (
            <Callout tone="error" title={text.newDraftFailed}>
              {null}
            </Callout>
          )}
          <Button
            variant="secondary"
            type="button"
            isDisabled={!canStartDraft || creating === 'pending'}
            onClick={startDraft}
          >
            {creating === 'pending' ? text.creatingDraft : text.newDraft}
          </Button>
        </div>
      )}
      {current.kind === 'ready' && (
        <>
          <RecipeDraftEditor
            key={`${current.version.id}-${token}`}
            mode="edit"
            workspaceId={workspaceId}
            versionId={current.version.id}
            etag={current.etag}
            initialDraft={versionInputOf(current.version)}
            moduleAccess={moduleAccess}
            permission={permission}
            labels={editorLabels}
            referenceOptions={referenceOptions}
            noReferenceLabel={translate('ui.recipe_wizard.review_empty_value')}
            kindOptions={kindOptions}
            renderLineSections={(draft, onChange, disabled) => (
              <RecipeLineEditor
                workspaceId={workspaceId}
                draft={draft}
                disabled={disabled}
                text={lineEditorText(locale)}
                onChange={onChange}
              />
            )}
            renderCalculation={(result) => (
              <CalculationResult result={result} text={text} labels={readerText} />
            )}
            onSaved={(_body, etag) => {
              setSavedEtag({ key, etag });
              onChanged();
            }}
            onCancel={reload}
          />
          <CostLine
            workspaceId={workspaceId}
            versionId={current.version.id}
            permissions={permissions}
            refreshKey={savedEtag?.key === key ? savedEtag.etag : current.etag}
          />
          {permission === 'allowed' && (
            <TargetAdjustPanel
              // The panel holds the version that it loaded. A save in the editor makes that old.
              key={savedEtag?.key === key ? savedEtag.etag : current.etag}
              workspaceId={workspaceId}
              versionId={current.version.id}
              onSaved={() => {
                // The panel saved new amounts in the draft: load the draft and its ETag again so
                // that the next save does not get 412.
                reload();
                onChanged();
              }}
            />
          )}
          <PublishPanel
            workspaceId={workspaceId}
            versionId={current.version.id}
            etag={savedEtag?.key === key ? savedEtag.etag : current.etag}
            mode={mode}
            permissions={permissions}
            moduleAccess={moduleAccess}
            text={text}
            onDone={(result) => {
              setOutcome(result);
              reload();
              onChanged();
            }}
            onReload={reload}
          />
        </>
      )}
    </section>
  );
}

export interface E02RouteProps {
  workspaceId: string;
  recipeId: string;
}

/**
 * The on-hand stock by ingredient, from the stock totals of the server. `null` when the stock
 * module is off or the request fails: the reader then shows no stock badge.
 */
function useStockByIngredient(workspaceId: string): RecipeVersionReaderStock | null {
  const access = useModuleAccess('stock');
  const enabled = access === 'on' || access === 'read_only';
  const [stock, setStock] = useState<{
    workspaceId: string;
    value: RecipeVersionReaderStock;
  } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    getTotals(workspaceId, controller.signal)
      .then((totals) => {
        const quantityByIngredientId: Record<string, number> = {};
        const unitByIngredientId: Record<string, string> = {};
        for (const item of totals.items) {
          quantityByIngredientId[item.ingredient_id] = item.quantity;
          unitByIngredientId[item.ingredient_id] = item.unit;
        }
        setStock({ workspaceId, value: { quantityByIngredientId, unitByIngredientId } });
      })
      .catch(() => {
        // The badge is optional context. A failed request hides it.
      });
    return () => controller.abort();
  }, [enabled, workspaceId]);
  return enabled && stock?.workspaceId === workspaceId ? stock.value : null;
}

function readerLabels(base: RecipeVersionReaderLabels, text: E02Text): RecipeVersionReaderLabels {
  const format = base.formatNumber;
  return {
    ...base,
    title: text.title,
    scaleChip: (volumeL) =>
      volumeL == null ? text.scale : `${text.scale} · ${format(volumeL)}\u00a0L`,
    stockBadge: (amount, unit) => `${text.inStock}: ${withUnit(format(amount), unit)}`,
  };
}

/**
 * E02 recipe editor (web): the version reader, the batch start link and the draft editor with
 * the ingredient lines. Every derived value comes from the server.
 */
export function E02Route({ workspaceId, recipeId }: E02RouteProps) {
  const translate = useTranslate();
  const text = e02Text(useLocale());
  const labels = readerLabels(recipeVersionReaderLabels(translate), text);
  const [refresh, setRefresh] = useState(0);
  const [selectedVersionId, setSelectedVersionId] = useState<string>();
  const [selectedVersionKey, setSelectedVersionKey] = useState('none');
  const stock = useStockByIngredient(workspaceId);
  const layout = useShellLayout();
  return (
    <div className="e02">
      <RecipeActions
        workspaceId={workspaceId}
        recipeId={recipeId}
        refreshKey={refresh}
        onRenamed={() => setRefresh((value) => value + 1)}
      />
      <div className="e02__regions">
        <div className="e02__main">
          <RecipeVersionReader
            key={refresh}
            workspaceId={workspaceId}
            recipeId={recipeId}
            labels={labels}
            onVersionSelect={(version) => {
              setSelectedVersionId(version.id);
              setSelectedVersionKey(versionKey(version));
            }}
            onScale={(version) => {
              window.location.hash = scaleHash(version.id);
            }}
            stock={stock}
          />
          <DraftPanel
            workspaceId={workspaceId}
            recipeId={recipeId}
            text={text}
            onChanged={() => setRefresh((value) => value + 1)}
          />
        </div>
        <div className="e02__side">
          <StyleRanges
            workspaceId={workspaceId}
            recipeId={recipeId}
            refreshKey={`${selectedVersionKey}:${refresh}`}
            text={text}
            labels={labels}
            mode={layout === 'compact' ? 'sheet' : 'persistent'}
          />
          <RecipeDetailLinks
            workspaceId={workspaceId}
            recipeId={recipeId}
            selectedVersionId={selectedVersionId}
          />
        </div>
      </div>
    </div>
  );
}
