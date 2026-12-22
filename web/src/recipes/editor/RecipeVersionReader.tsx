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

export interface RecipeVersionReaderLabels {
  loading: string;
  loadingVersion: string;
  loadError: string;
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
  formatNumber: (value: number) => string;
  /** Colour chip text. The values are the server values, with no unit conversion. */
  colorChip?: (srm: number, ebc: number | null) => string;
  /** Scale chip text. The chip opens the scaling sheet. */
  scaleChip?: (volumeL: number | null) => string;
  /** Stock badge text for one ingredient. */
  stockBadge?: (amount: number) => string;
}

export interface RecipeVersionReaderStock {
  /** On-hand amount by ingredient id. The caller passes this when the stock module is on. */
  quantityByIngredientId: Readonly<Record<string, number>>;
}

export interface RecipeVersionReaderProps {
  workspaceId: string;
  recipeId: string;
  labels: RecipeVersionReaderLabels;
  selectedVersionId?: string;
  onVersionSelect?: (version: RecipeVersionSummary) => void;
  /** The existing scaling sheet opener. The scale chip is a plain chip without it. */
  onScale?: () => void;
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

/** Server colour values that the reader can show. `color_ebc` is optional on the server. */
type SummaryWithColor = {
  color_srm?: number | null;
  color_ebc?: number | null;
};

/** Swatch steps. Presentation only: the number always comes from the server. */
const SWATCH_BAND_UPPER_BOUNDS = [2, 4, 6, 9, 14, 20, 26, 34];

function swatchBand(srm: number): number {
  const index = SWATCH_BAND_UPPER_BOUNDS.findIndex((upper) => srm < upper);
  return index === -1 ? SWATCH_BAND_UPPER_BOUNDS.length : index;
}

function defaultColorChip(
  srm: number,
  ebc: number | null,
  format: (value: number) => string,
): string {
  if (ebc == null) return `SRM ${format(srm)}`;
  return `SRM ${format(srm)} · EBC ${format(ebc)}`;
}

function defaultScaleChip(volumeL: number | null, format: (value: number) => string): string {
  if (volumeL == null) return 'Scale';
  return `Scale · ${format(volumeL)} L`;
}

function defaultStockBadge(amount: number, format: (value: number) => string): string {
  return `In stock: ${format(amount)}`;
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
      <dt>{label}</dt>
      <dd>{value}</dd>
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
      <h3>{title}</h3>
      <ul>{children}</ul>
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
        <button type="button" onClick={cancel}>
          {labels.cancel}
        </button>
      </section>
    );
  }

  if (current.kind === 'cancelled') {
    return (
      <section className="recipe-version-reader" data-state="cancelled">
        <p role="status">{labels.cancelled}</p>
        <button type="button" onClick={retry}>
          {labels.retry}
        </button>
      </section>
    );
  }

  if (current.kind === 'error') {
    return (
      <section className="recipe-version-reader" data-state="error">
        <p role="alert">{labels.loadError}</p>
        <button type="button" onClick={retry}>
          {labels.retry}
        </button>
      </section>
    );
  }

  if (current.kind === 'empty') {
    return (
      <section className="recipe-version-reader" data-state="empty">
        <h1>{current.recipe.name}</h1>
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

  const colorSummary = summary as SummaryWithColor | undefined;
  const srm = colorSummary?.color_srm ?? null;
  const ebc = colorSummary?.color_ebc ?? null;
  const colorChip =
    srm == null
      ? null
      : {
          band: swatchBand(srm),
          text: labels.colorChip ? labels.colorChip(srm, ebc) : defaultColorChip(srm, ebc, format),
        };
  const batchVolume = version.batch_volume_l ?? null;
  const scaleChipText = labels.scaleChip
    ? labels.scaleChip(batchVolume)
    : defaultScaleChip(batchVolume, format);
  const stockBadgeText = (ingredientId: string | null): string | null => {
    if (!stock || ingredientId == null) return null;
    const amount = stock.quantityByIngredientId[ingredientId];
    if (amount == null) return null;
    return labels.stockBadge ? labels.stockBadge(amount) : defaultStockBadge(amount, format);
  };

  return (
    <section className="recipe-version-reader" data-state="ready">
      <header className="recipe-version-reader__header">
        <div>
          <h1>{recipe.name}</h1>
          {recipe.notes && <p>{recipe.notes}</p>}
        </div>
        <label className="recipe-version-reader__version-select">
          <span>{labels.versionSelect}</span>
          <select
            value={version.id}
            onChange={(event) => {
              const selected = versions.find((item) => item.id === event.target.value);
              if (!selected) return;
              onVersionSelect?.(selected);
              loadVersion(recipe, versions, selected.id, current.key);
            }}
          >
            {versions.map((item) => (
              <option key={item.id} value={item.id}>
                {labels.versionOption(item)}
              </option>
            ))}
          </select>
        </label>
        <div className="recipe-version-reader__chips">
          {colorChip && (
            <span className="recipe-version-reader__chip" data-chip="colour">
              <span
                className="recipe-version-reader__swatch"
                data-band={colorChip.band}
                aria-hidden="true"
              />
              <span>{colorChip.text}</span>
            </span>
          )}
          {onScale ? (
            <button
              type="button"
              className="recipe-version-reader__chip-button"
              data-chip="scale"
              aria-haspopup="dialog"
              onClick={onScale}
            >
              {scaleChipText}
            </button>
          ) : (
            <span className="recipe-version-reader__chip" data-chip="scale">
              {scaleChipText}
            </span>
          )}
          <span className="recipe-version-reader__chip" data-chip="version">
            {labels.versionTitle(version.number)}
          </span>
        </div>
      </header>

      <div className="recipe-version-reader__version-heading">
        <h2>{labels.versionTitle(version.number)}</h2>
        <span className="recipe-version-reader__status" data-status={version.status}>
          {labels.statusLabel(version.status)}
        </span>
      </div>

      {version.change_note && <p>{version.change_note}</p>}
      <dl className="recipe-version-reader__details">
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
      </dl>

      {summary && (
        <section className="recipe-version-reader__summary">
          <h2>{labels.summary}</h2>
          <dl>
            <DetailRow
              label={labels.originalGravity}
              value={summary.og_sg == null ? null : format(summary.og_sg)}
            />
            <DetailRow
              label={labels.finalGravity}
              value={summary.fg_sg == null ? null : format(summary.fg_sg)}
            />
            <DetailRow
              label={labels.bitterness}
              value={summary.ibu == null ? null : format(summary.ibu)}
            />
            <DetailRow
              label={labels.color}
              value={summary.color_srm == null ? null : format(summary.color_srm)}
            />
            <DetailRow
              label={labels.alcohol}
              value={summary.abv_pct == null ? null : format(summary.abv_pct)}
            />
          </dl>
        </section>
      )}

      <section className="recipe-version-reader__ingredients">
        <h2>{labels.ingredients}</h2>
        {ingredientCount === 0 ? (
          <p>{labels.noIngredients}</p>
        ) : (
          <>
            {version.fermentables.length > 0 && (
              <IngredientSection title={labels.fermentables}>
                {version.fermentables.map((item, index) => (
                  <li key={item.id ?? `${index}-${item.name ?? 'fermentable'}`}>
                    <strong>{item.name ?? labels.unnamedIngredient}</strong>
                    <StockBadge text={stockBadgeText(ingredientIdOf(item))} />
                    <dl>
                      <DetailRow label={labels.amountKg} value={format(item.amount_kg)} />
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
                        value={item.color_srm == null ? null : format(item.color_srm)}
                      />
                    </dl>
                  </li>
                ))}
              </IngredientSection>
            )}
            {version.hops.length > 0 && (
              <IngredientSection title={labels.hops}>
                {version.hops.map((item, index) => (
                  <li key={item.id ?? `${index}-${item.name ?? 'hop'}`}>
                    <strong>{item.name ?? labels.unnamedIngredient}</strong>
                    <StockBadge text={stockBadgeText(ingredientIdOf(item))} />
                    <dl>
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
                    </dl>
                  </li>
                ))}
              </IngredientSection>
            )}
            {version.yeasts.length > 0 && (
              <IngredientSection title={labels.yeasts}>
                {version.yeasts.map((item, index) => (
                  <li key={item.id ?? `${index}-${item.name ?? 'yeast'}`}>
                    <strong>{item.name ?? labels.unnamedIngredient}</strong>
                    <StockBadge text={stockBadgeText(ingredientIdOf(item))} />
                    <dl>
                      <DetailRow
                        label={labels.packs}
                        value={item.packs == null ? null : format(item.packs)}
                      />
                      <DetailRow
                        label={labels.amountKg}
                        value={item.amount_kg == null ? null : format(item.amount_kg)}
                      />
                    </dl>
                  </li>
                ))}
              </IngredientSection>
            )}
            {version.miscs.length > 0 && (
              <IngredientSection title={labels.miscs}>
                {version.miscs.map((item, index) => (
                  <li key={item.id ?? `${index}-${item.name ?? 'misc'}`}>
                    <strong>{item.name ?? labels.unnamedIngredient}</strong>
                    <StockBadge text={stockBadgeText(ingredientIdOf(item))} />
                    <dl>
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
                    </dl>
                  </li>
                ))}
              </IngredientSection>
            )}
            {version.water_additions.length > 0 && (
              <IngredientSection title={labels.waterAdditions}>
                {version.water_additions.map((item, index) => (
                  <li key={item.id ?? `${index}-${item.agent}`}>
                    <strong>{item.agent}</strong>
                    <dl>
                      <DetailRow label={labels.waterAgent} value={item.agent} />
                      <DetailRow label={labels.amountKg} value={format(item.amount_kg)} />
                      <DetailRow
                        label={labels.stage}
                        value={item.stage ? labels.waterStageLabel(item.stage) : null}
                      />
                    </dl>
                  </li>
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
