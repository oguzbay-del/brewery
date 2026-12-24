import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api/errors';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { useModuleAccess } from '../modules/ModulesProvider';
import { recipeHash } from '../shell/screenLinks';
import { getTotals, listIngredientRecipes, type IngredientRecipe, type Totals } from './api';

/** Catalog key of the use of a recipe line. */
const USAGE_KEYS = {
  boil: 'ui.boil_program.usage_boil',
  dry_hop: 'ui.boil_program.usage_dry_hop',
  mash: 'ui.boil_program.usage_mash',
  first_wort: 'ui.boil_program.usage_first_wort',
  whirlpool: 'ui.boil_program.usage_whirlpool',
  steep: 'ui.inventory_usage.usage_steep',
  primary: 'ui.inventory_usage.usage_primary',
  secondary: 'ui.inventory_usage.usage_secondary',
  tertiary: 'ui.inventory_usage.usage_tertiary',
  bottling: 'ui.inventory_usage.usage_bottling',
  sparge: 'ui.inventory_usage.usage_sparge',
} as const;

const UNIT_KEYS = {
  kg: 'ui.inventory_usage.unit_kg',
  l: 'ui.inventory_usage.unit_l',
  pack: 'ui.inventory_usage.unit_pack',
} as const;

function lookup<T extends object>(map: T, key: string): T[keyof T] | undefined {
  return Object.hasOwn(map, key) ? map[key as keyof T] : undefined;
}

/** E17: the stock of one ingredient and the recipes that use it (concept pane `pane-ing`). */
export function IngredientUsage({
  workspaceId,
  ingredientId,
}: {
  workspaceId: string;
  ingredientId: string;
}) {
  return (
    <>
      <IngredientStock workspaceId={workspaceId} ingredientId={ingredientId} />
      <IngredientRecipes workspaceId={workspaceId} ingredientId={ingredientId} />
    </>
  );
}

function useAmount(): (value: number) => string {
  const format = new Intl.NumberFormat(useLocale(), { maximumFractionDigits: 3 });
  return (value) => format.format(value);
}

function Retry({ message, onRetry }: { message: string; onRetry: () => void }) {
  const translate = useTranslate();
  return (
    <div role="alert">
      <p>{message}</p>
      <button type="button" onClick={onRetry}>
        {translate('ui.inventory.retry')}
      </button>
    </div>
  );
}

/** The total of the stock ledger that the server gives; one value for each unit. */
function IngredientStock({
  workspaceId,
  ingredientId,
}: {
  workspaceId: string;
  ingredientId: string;
}) {
  const translate = useTranslate();
  const amount = useAmount();
  const [totals, setTotals] = useState<Totals | 'error' | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getTotals(workspaceId, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setTotals(data);
      },
      () => {
        if (!controller.signal.aborted) setTotals('error');
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);
  if (!totals) return null;
  const items =
    totals === 'error' ? [] : totals.items.filter((item) => item.ingredient_id === ingredientId);
  return (
    <section>
      <h4>{translate('ui.inventory_usage.stock')}</h4>
      {totals === 'error' ? (
        <Retry
          message={translate('ui.inventory_usage.stock_error')}
          onRetry={() => {
            setTotals(null);
            setAttempt((value) => value + 1);
          }}
        />
      ) : items.length === 0 ? (
        <p>{translate('ui.inventory_usage.stock_none')}</p>
      ) : (
        <p>{items.map((item) => `${amount(item.quantity)} ${item.unit}`).join(', ')}</p>
      )}
    </section>
  );
}

function IngredientRecipes({
  workspaceId,
  ingredientId,
}: {
  workspaceId: string;
  ingredientId: string;
}) {
  const translate = useTranslate();
  const amount = useAmount();
  // Recipe links follow the module of the recipes.
  const core = useModuleAccess('core');
  const [items, setItems] = useState<IngredientRecipe[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState<'error' | 'denied' | null>(null);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);

  const read = useCallback(
    (signal: AbortSignal) => listIngredientRecipes(workspaceId, ingredientId, { cursor }, signal),
    [workspaceId, ingredientId, cursor],
  );
  useEffect(() => {
    const controller = new AbortController();
    read(controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        setItems((old) => (cursor ? [...(old ?? []), ...page.items] : page.items));
        setNext(page.next_cursor ?? null);
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setFailed(error instanceof ApiError && error.status === 403 ? 'denied' : 'error');
        }
      },
    );
    return () => controller.abort();
  }, [read, cursor, attempt]);

  const line = (entry: IngredientRecipe['lines'][number]): string => {
    const usage = lookup(USAGE_KEYS, entry.usage);
    const unit = lookup(UNIT_KEYS, entry.unit);
    return `${translate(usage ?? 'ui.recipe_reader.usage_unknown')} ${amount(entry.amount)} ${
      unit ? translate(unit) : entry.unit
    }`;
  };

  // A member without `recipe.view` does not see the part.
  if (failed === 'denied') return null;
  return (
    <section>
      <h4>{translate('ui.inventory_usage.recipes')}</h4>
      {items && items.length === 0 && <p>{translate('ui.inventory_usage.recipes_none')}</p>}
      {items && items.length > 0 && (
        <ul className="inventory-usage">
          {items.map((recipe) => (
            <li key={recipe.recipe_id}>
              {core === 'off' ? (
                <strong>{recipe.name}</strong>
              ) : (
                <a className="inventory-lot-link" href={recipeHash(recipe.recipe_id)}>
                  {recipe.name}
                </a>
              )}
              <span>{recipe.lines.map(line).join(', ')}</span>
            </li>
          ))}
        </ul>
      )}
      {failed === 'error' ? (
        <Retry
          message={translate('ui.inventory_usage.recipes_error')}
          onRetry={() => {
            setFailed(null);
            setAttempt((value) => value + 1);
          }}
        />
      ) : (
        next && (
          <button type="button" onClick={() => setCursor(next)}>
            {translate('ui.inventory_usage.recipes_more')}
          </button>
        )
      )}
    </section>
  );
}
