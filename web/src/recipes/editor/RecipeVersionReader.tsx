import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getRecipe,
  getRecipeVersion,
  listRecipeVersions,
  type Recipe,
  type RecipeVersion,
  type RecipeVersionSummary,
} from './api';
import { ExportAction } from '../../exports/ExportAction';
import './RecipeVersionReader.css';
import {
  DescList,
  Detail,
  Heading,
  Label,
  List,
  ListItem,
  Option,
  SelectBox,
  Term,
} from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

export type NumberPrecision = 'gravity' | 'tenth';

export interface RecipeVersionReaderLabels {
  loading: string;
  loadingVersion: string;
  loadError: string;
  /** Heading of the states that have no recipe name (load error, cancelled load). */
  title?: string;
  staleWorkspace: string;
  cancelled: string;
  empty: string;
  retry: string;
  cancel: string;
  versionSelect: string;
  versionOption: (version: RecipeVersionSummary) => string;
  versionTitle: (number: number) => string;
  statusLabel: (status: string) => string;
  recipeKind: string;
  recipeKindLabel: (kind: string) => string;
  batchVolume: string;
  boilTime: string;
  efficiency: string;
  changeNote: string;
  summary: string;
  originalGravity: string;
  finalGravity: string;
  bitterness: string;
  color: string;
  alcohol: string;
  ingredients: string;
  fermentables: string;
  hops: string;
  yeasts: string;
  miscs: string;
  waterAdditions: string;
  amountKg: string;
  amount: string;
  usage: string;
  ingredientUsageLabel: (usage: string) => string;
  yieldPercent: string;
  colorSrm: string;
  alphaPercent: string;
  timeMinutes: string;
  packs: string;
  liquidAmount: string;
  waterAgent: string;
  stage: string;
  waterStageLabel: (stage: string) => string;
  unnamedIngredient: string;
  noIngredients: string;
  /** `precision`: `gravity` for OG and FG, `tenth` for IBU and colour. */
  formatNumber: (value: number, precision?: NumberPrecision) => string;
  /** Colour chip text. The values are the server values, with no unit conversion. */
  colorChip?: (srm: number, ebc: number | null) => string;
  /** Scale chip text. The chip opens the scaling sheet. The chip is hidden without it. */
  scaleChip?: (volumeL: number | null) => string;
  /** Stock badge text for one ingredient. The badge is hidden without it. */
  stockBadge?: (amount: number, unit: string | null) => string;
  /** Label of the grain bill share. The share is hidden without it and `formatShare`. */
  share?: string;
  formatShare?: (sharePct: number) => string;
}

export interface RecipeVersionReaderStock {
  /** On-hand amount by ingredient id. The caller passes this when the stock module is on. */
  quantityByIngredientId: Readonly<Record<string, number>>;
  /** The stock unit by ingredient id, as the server sends it. */
  unitByIngredientId?: Readonly<Record<string, string>>;
}

export interface RecipeVersionReaderProps {
  workspaceId: string;
  recipeId: string;
  labels: RecipeVersionReaderLabels;
  selectedVersionId?: string;
  onVersionSelect?: (version: RecipeVersionSummary) => void;
  /** The existing scaling sheet opener. The scale chip is a plain chip without it. */
  onScale?: (version: RecipeVersion) => void;
  /** Stock data. The stock badge is hidden when this is missing. */
  stock?: RecipeVersionReaderStock | null;
}

type RequestKey = {
  workspaceId: string;
  recipeId: string;
};

type State =
  | { key: RequestKey; kind: 'loading' }
  | { key: RequestKey; kind: 'cancelled' }
  | { key: RequestKey; kind: 'empty'; recipe: Recipe }
  | { key: RequestKey; kind: 'error' }
  | {
      key: RequestKey;
      kind: 'version-loading';
      recipe: Recipe;
      versions: RecipeVersionSummary[];
      selectedVersionId: string;
    }
  | {
      key: RequestKey;
      kind: 'ready';
      recipe: Recipe;
      versions: RecipeVersionSummary[];
      version: RecipeVersion;
    };

function defaultColorChip(
  srm: number,
  ebc: number | null,
  format: RecipeVersionReaderLabels['formatNumber'],
): string {
  if (ebc == null) return `SRM ${format(srm, 'tenth')}`;
  return `SRM ${format(srm, 'tenth')} · EBC ${format(ebc, 'tenth')}`;
}

function ingredientIdOf(item: unknown): string | null {
  if (typeof item !== 'object' || item === null) return null;
  const value = (item as { ingredient_id?: unknown }).ingredient_id;
  return typeof value === 'string' && value !== '' ? value : null;
}

function sameKey(a: RequestKey, b: RequestKey): boolean {
  return a.workspaceId === b.workspaceId && a.recipeId === b.recipeId;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

function preferredVersionId(
  recipe: Recipe,
  versions: RecipeVersionSummary[],
  requestedId: string | undefined,
): string | undefined {
  if (requestedId && versions.some((item) => item.id === requestedId)) return requestedId;
  if (recipe.draft_version_id && versions.some((item) => item.id === recipe.draft_version_id)) {
    return recipe.draft_version_id;
  }
  if (
    recipe.approved_version_id &&
    versions.some((item) => item.id === recipe.approved_version_id)
  ) {
    return recipe.approved_version_id;
  }
  return versions[0]?.id;
}

function DetailRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (value == null || value === '') return null;
  return (
    <>
      <Term>{label}</Term>
      <Detail>{value}</Detail>
    </>
  );
}

function StockBadge({ text }: { text: string | null }) {
  if (text == null) return null;
  return <span className="recipe-version-reader__stock">{text}</span>;
}

function IngredientSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="recipe-version-reader__ingredient-section">
      <Heading level={3}>{title}</Heading>
      <List>{children}</List>
    </section>
  );
}

export function RecipeVersionReader({
  workspaceId,
  recipeId,
  labels,
  selectedVersionId,
  onVersionSelect,
  onScale,
  stock,
}: RecipeVersionReaderProps) {
  const key = { workspaceId, recipeId };
  const [state, setState] = useState<State>({ key, kind: 'loading' });
  const [reload, setReload] = useState(0);
  const requestNumber = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const beginRequest = useCallback(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    requestNumber.current += 1;
    return { controller, number: requestNumber.current };
  }, []);

  const isCurrentRequest = useCallback(
    (number: number, controller: AbortController, requestKey: RequestKey) =>
      requestNumber.current === number &&
      !controller.signal.aborted &&
      requestKey.workspaceId === key.workspaceId &&
      requestKey.recipeId === key.recipeId,
    [key.recipeId, key.workspaceId],
  );

  const loadVersion = useCallback(
    (
      recipe: Recipe,
      versions: RecipeVersionSummary[],
      versionId: string,
      requestKey: RequestKey,
    ) => {
      const { controller, number } = beginRequest();
      setState({
        key: requestKey,
        kind: 'version-loading',
        recipe,
        versions,
        selectedVersionId: versionId,
      });
      void getRecipeVersion(requestKey.workspaceId, versionId, controller.signal).then(
        (version) => {
          if (!isCurrentRequest(number, controller, requestKey)) return;
          setState({ key: requestKey, kind: 'ready', recipe, versions, version });
        },
        (error: unknown) => {
          if (!isCurrentRequest(number, controller, requestKey) || isAbortError(error)) {
            return;
          }
          setState({ key: requestKey, kind: 'error' });
        },
      );
    },
    [beginRequest, isCurrentRequest],
  );

  useEffect(() => {
    const requestKey = { workspaceId, recipeId };
    const { controller, number } = beginRequest();

    void Promise.all([
      getRecipe(workspaceId, recipeId, controller.signal),
      listRecipeVersions(workspaceId, recipeId, controller.signal),
    ]).then(
      ([recipe, page]) => {
        if (!isCurrentRequest(number, controller, requestKey)) return;
        if (page.items.length === 0) {
          setState({ key: requestKey, kind: 'empty', recipe });
          return;
        }

        const versionId = preferredVersionId(recipe, page.items, selectedVersionId);
        if (!versionId) {
          setState({ key: requestKey, kind: 'empty', recipe });
          return;
        }
        loadVersion(recipe, page.items, versionId, requestKey);
      },
      (error: unknown) => {
        if (!isCurrentRequest(number, controller, requestKey) || isAbortError(error)) {
          return;
        }
        setState({ key: requestKey, kind: 'error' });
      },
    );

    return () => {
      controllerRef.current?.abort();
      requestNumber.current += 1;
    };
  }, [
    beginRequest,
    isCurrentRequest,
    loadVersion,
    recipeId,
    reload,
    selectedVersionId,
    workspaceId,
  ]);

  const cancel = () => {
    controllerRef.current?.abort();
    requestNumber.current += 1;
    setState({ key, kind: 'cancelled' });
  };

  const retry = () => {
    setState({ key, kind: 'loading' });
    setReload((value) => value + 1);
  };
  const current = sameKey(state.key, key) ? state : { key, kind: 'loading' as const };

  if (!sameKey(state.key, key)) {
    return (
      <section className="recipe-version-reader" data-state="stale-workspace" aria-busy="true">
        <p role="status">{labels.staleWorkspace}</p>
      </section>
    );
  }

  if (current.kind === 'loading' || current.kind === 'version-loading') {
    return (
      <section className="recipe-version-reader" data-state={current.kind} aria-busy="true">
        <p role="status">{current.kind === 'loading' ? labels.loading : labels.loadingVersion}</p>
        <Button variant="secondary" type="button" onClick={cancel}>
          {labels.cancel}
        </Button>
      </section>
    );
  }

  if (current.kind === 'cancelled') {
    return (
      <section className="recipe-version-reader" data-state="cancelled">
        {labels.title && <Heading level={1}>{labels.title}</Heading>}
        <p role="status">{labels.cancelled}</p>
        <Button variant="secondary" type="button" onClick={retry}>
          {labels.retry}
        </Button>
      </section>
    );
  }

  if (current.kind === 'error') {
    return (
      <section className="recipe-version-reader" data-state="error">
        {labels.title && <Heading level={1}>{labels.title}</Heading>}
        <p role="alert">{labels.loadError}</p>
        <Button variant="secondary" type="button" onClick={retry}>
          {labels.retry}
        </Button>
      </section>
    );
  }

  if (current.kind === 'empty') {
    return (
      <section className="recipe-version-reader" data-state="empty">
        <Heading level={1}>{current.recipe.name}</Heading>
        <p role="status">{labels.empty}</p>
      </section>
    );
  }

  const { recipe, version, versions } = current;
  const ingredientCount =
    version.fermentables.length +
    version.hops.length +
    version.yeasts.length +
    version.miscs.length +
    version.water_additions.length;
  const summary = version.calc_summary;
  const format = labels.formatNumber;

  const srm = summary?.color_srm ?? null;
  const ebc = summary?.color_ebc ?? null;
  const colorChip =
    srm == null
      ? null
      : labels.colorChip
        ? labels.colorChip(srm, ebc)
        : defaultColorChip(srm, ebc, format);
  const batchVolume = version.batch_volume_l ?? null;
  const scaleChipText = labels.scaleChip ? labels.scaleChip(batchVolume) : null;
  const stockBadgeText = (ingredientId: string | null): string | null => {
    if (!stock || !labels.stockBadge || ingredientId == null) return null;
    const amount = stock.quantityByIngredientId[ingredientId];
    if (amount == null) return null;
    return labels.stockBadge(amount, stock.unitByIngredientId?.[ingredientId] ?? null);
  };

  // The server calculates the shares. A line without a share shows no value and no fill.
  const shares = new Map(
    (summary?.fermentable_shares ?? []).map((item) => [item.line_id, item.share_pct]),
  );

  return (
    <section className="recipe-version-reader" data-state="ready">
      <header className="recipe-version-reader__header">
        <div>
          <Heading level={1}>{recipe.name}</Heading>
          {recipe.notes && <p>{recipe.notes}</p>}
        </div>
        <Label className="recipe-version-reader__version-select">
          <span>{labels.versionSelect}</span>
          <SelectBox
            value={version.id}
            onChange={(event) => {
              const selected = versions.find((item) => item.id === event.target.value);
              if (!selected) return;
              onVersionSelect?.(selected);
              loadVersion(recipe, versions, selected.id, current.key);
            }}
          >
            {versions.map((item) => (
              <Option key={item.id} value={item.id}>
                {labels.versionOption(item)}
              </Option>
            ))}
          </SelectBox>
        </Label>
        <div className="recipe-version-reader__chips">
          {colorChip && (
            <span className="recipe-version-reader__chip" data-chip="colour">
              {colorChip}
            </span>
          )}
          {scaleChipText != null && onScale ? (
            <Button
              variant="secondary"
              type="button"
              className="recipe-version-reader__chip-button"
              data-chip="scale"
              onClick={() => onScale(version)}
            >
              {scaleChipText}
            </Button>
          ) : (
            scaleChipText != null && (
              <span className="recipe-version-reader__chip" data-chip="scale">
                {scaleChipText}
              </span>
            )
          )}
          <span className="recipe-version-reader__chip" data-chip="version">
            {labels.versionTitle(version.number)}
          </span>
        </div>
      </header>

      <div className="recipe-version-reader__version-heading">
        <Heading level={2}>{labels.versionTitle(version.number)}</Heading>
        <span className="recipe-version-reader__status" data-status={version.status}>
          {labels.statusLabel(version.status)}
        </span>
      </div>

      {version.change_note && <p>{version.change_note}</p>}
      <DescList className="recipe-version-reader__details">
        <DetailRow
          label={labels.recipeKind}
          value={version.kind ? labels.recipeKindLabel(version.kind) : null}
        />
        <DetailRow
          label={labels.batchVolume}
          value={version.batch_volume_l == null ? null : format(version.batch_volume_l)}
        />
        <DetailRow
          label={labels.boilTime}
          value={version.boil_time_min == null ? null : format(version.boil_time_min)}
        />
        <DetailRow
          label={labels.efficiency}
          value={version.efficiency_pct == null ? null : format(version.efficiency_pct)}
        />
      </DescList>

      {summary && (
        <section className="recipe-version-reader__summary">
          <Heading level={2}>{labels.summary}</Heading>
          <DescList>
            <DetailRow
              label={labels.originalGravity}
              value={summary.og_sg == null ? null : format(summary.og_sg, 'gravity')}
            />
            <DetailRow
              label={labels.finalGravity}
              value={summary.fg_sg == null ? null : format(summary.fg_sg, 'gravity')}
            />
            <DetailRow
              label={labels.bitterness}
              value={summary.ibu == null ? null : format(summary.ibu, 'tenth')}
            />
            <DetailRow
              label={labels.color}
              value={summary.color_srm == null ? null : format(summary.color_srm, 'tenth')}
            />
            <DetailRow
              label={labels.alcohol}
              value={summary.abv_pct == null ? null : format(summary.abv_pct)}
            />
          </DescList>
        </section>
      )}

      <section className="recipe-version-reader__ingredients">
        <Heading level={2}>{labels.ingredients}</Heading>
        {ingredientCount === 0 ? (
          <p>{labels.noIngredients}</p>
        ) : (
          <>
            {version.fermentables.length > 0 && (
              <IngredientSection title={labels.fermentables}>
                {version.fermentables.map((item, index) => {
                  const share = item.id == null ? undefined : shares.get(item.id);
                  return (
                    <ListItem key={item.id ?? `${index}-${item.name ?? 'fermentable'}`}>
                      <strong>{item.name ?? labels.unnamedIngredient}</strong>
                      <StockBadge text={stockBadgeText(ingredientIdOf(item))} />
                      <DescList>
                        <DetailRow label={labels.amountKg} value={format(item.amount_kg)} />
                        {labels.share && labels.formatShare && share != null && (
                          <DetailRow label={labels.share} value={labels.formatShare(share)} />
                        )}
                        <DetailRow
                          label={labels.usage}
                          value={item.usage ? labels.ingredientUsageLabel(item.usage) : null}
                        />
                        <DetailRow
                          label={labels.yieldPercent}
                          value={item.yield_pct == null ? null : format(item.yield_pct)}
                        />
                        <DetailRow
                          label={labels.colorSrm}
                          value={item.color_srm == null ? null : format(item.color_srm, 'tenth')}
                        />
                      </DescList>
                      {labels.formatShare && share != null && (
                        <span className="recipe-version-reader__share" aria-hidden="true">
                          <span style={{ inlineSize: `${share}%` }} />
                        </span>
                      )}
                    </ListItem>
                  );
                })}
              </IngredientSection>
            )}
            {version.hops.length > 0 && (
              <IngredientSection title={labels.hops}>
                {version.hops.map((item, index) => (
                  <ListItem key={item.id ?? `${index}-${item.name ?? 'hop'}`}>
                    <strong>{item.name ?? labels.unnamedIngredient}</strong>
                    <StockBadge text={stockBadgeText(ingredientIdOf(item))} />
                    <DescList>
                      <DetailRow label={labels.amountKg} value={format(item.amount_kg)} />
                      <DetailRow
                        label={labels.usage}
                        value={item.usage ? labels.ingredientUsageLabel(item.usage) : null}
                      />
                      <DetailRow
                        label={labels.alphaPercent}
                        value={item.alpha_pct == null ? null : format(item.alpha_pct)}
                      />
                      <DetailRow
                        label={labels.timeMinutes}
                        value={item.time_min == null ? null : format(item.time_min)}
                      />
                    </DescList>
                  </ListItem>
                ))}
              </IngredientSection>
            )}
            {version.yeasts.length > 0 && (
              <IngredientSection title={labels.yeasts}>
                {version.yeasts.map((item, index) => (
                  <ListItem key={item.id ?? `${index}-${item.name ?? 'yeast'}`}>
                    <strong>{item.name ?? labels.unnamedIngredient}</strong>
                    <StockBadge text={stockBadgeText(ingredientIdOf(item))} />
                    <DescList>
                      <DetailRow
                        label={labels.packs}
                        value={item.packs == null ? null : format(item.packs)}
                      />
                      <DetailRow
                        label={labels.amountKg}
                        value={item.amount_kg == null ? null : format(item.amount_kg)}
                      />
                    </DescList>
                  </ListItem>
                ))}
              </IngredientSection>
            )}
            {version.miscs.length > 0 && (
              <IngredientSection title={labels.miscs}>
                {version.miscs.map((item, index) => (
                  <ListItem key={item.id ?? `${index}-${item.name ?? 'misc'}`}>
                    <strong>{item.name ?? labels.unnamedIngredient}</strong>
                    <StockBadge text={stockBadgeText(ingredientIdOf(item))} />
                    <DescList>
                      <DetailRow
                        label={item.is_liquid ? labels.liquidAmount : labels.amount}
                        value={format(item.amount)}
                      />
                      <DetailRow
                        label={labels.usage}
                        value={item.usage ? labels.ingredientUsageLabel(item.usage) : null}
                      />
                      <DetailRow
                        label={labels.timeMinutes}
                        value={item.time_min == null ? null : format(item.time_min)}
                      />
                    </DescList>
                  </ListItem>
                ))}
              </IngredientSection>
            )}
            {version.water_additions.length > 0 && (
              <IngredientSection title={labels.waterAdditions}>
                {version.water_additions.map((item, index) => (
                  <ListItem key={item.id ?? `${index}-${item.agent}`}>
                    <strong>{item.agent}</strong>
                    <DescList>
                      <DetailRow label={labels.waterAgent} value={item.agent} />
                      <DetailRow label={labels.amountKg} value={format(item.amount_kg)} />
                      <DetailRow
                        label={labels.stage}
                        value={item.stage ? labels.waterStageLabel(item.stage) : null}
                      />
                    </DescList>
                  </ListItem>
                ))}
              </IngredientSection>
            )}
          </>
        )}
      </section>
      <ExportAction workspaceId={workspaceId} scope="recipe" scopeId={recipeId} />
    </section>
  );
}
