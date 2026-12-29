import { useCallback, useEffect, useState } from 'react';
import { withUnit } from '../i18n/numbers';
import { ApiError } from '../api/errors';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { useModuleAccess } from '../modules/ModulesProvider';
import { recipeHash } from '../shell/screenLinks';
import {
  getTotals,
  listIngredientRecipes,
  listIngredientSubstitutes,
  type IngredientRecipe,
  type IngredientSubstitutes,
  type Totals,
} from './api';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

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

/**
 * E17: the stock of one ingredient, the substitutes of a hop and the recipes that use the
 * ingredient (concept pane `pane-ing`).
 */
export function IngredientUsage({
  workspaceId,
  ingredientId,
  kind,
}: {
  workspaceId: string;
  ingredientId: string;
  kind: string;
}) {
  // One read of the stock totals serves the ingredient and its substitutes.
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
  return (
    <>
      <IngredientStock
        totals={totals}
        ingredientId={ingredientId}
        onRetry={() => {
          setTotals(null);
          setAttempt((value) => value + 1);
        }}
      />
      {kind === 'hop' && (
        <HopSubstitutes workspaceId={workspaceId} ingredientId={ingredientId} totals={totals} />
      )}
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
      <Button variant="secondary" type="button" onClick={onRetry}>
        {translate('ui.inventory.retry')}
      </Button>
    </div>
  );
}

/** The amounts of one ingredient in the totals of the server; one value for each unit. */
function stockText(
  totals: Totals,
  ingredientId: string,
  amount: (value: number) => string,
): string | null {
  const items = totals.items.filter((item) => item.ingredient_id === ingredientId);
  return items.length === 0
    ? null
    : items.map((item) => withUnit(amount(item.quantity), item.unit)).join(', ');
}

function IngredientStock({
  totals,
  ingredientId,
  onRetry,
}: {
  totals: Totals | 'error' | null;
  ingredientId: string;
  onRetry: () => void;
}) {
  const translate = useTranslate();
  const amount = useAmount();
  if (!totals) return null;
  return (
    <section>
      <Heading level={4}>{translate('ui.inventory_usage.stock')}</Heading>
      {totals === 'error' ? (
        <Retry message={translate('ui.inventory_usage.stock_error')} onRetry={onRetry} />
      ) : (
        <p>
          {stockText(totals, ingredientId, amount) ?? translate('ui.inventory_usage.stock_none')}
        </p>
      )}
    </section>
  );
}

/** The substitutes that the data source names, with their stock when the totals are known. */
function HopSubstitutes({
  workspaceId,
  ingredientId,
  totals,
}: {
  workspaceId: string;
  ingredientId: string;
  totals: Totals | 'error' | null;
}) {
  const translate = useTranslate();
  const amount = useAmount();
  const [items, setItems] = useState<IngredientSubstitutes['items'] | 'error' | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    listIngredientSubstitutes(workspaceId, ingredientId, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setItems(data.items);
      },
      () => {
        if (!controller.signal.aborted) setItems('error');
      },
    );
    return () => controller.abort();
  }, [workspaceId, ingredientId, attempt]);
  if (!items) return null;
  const stock = (id: string): string | null => {
    if (!totals || totals === 'error') return null;
    const text = stockText(totals, id, amount);
    return text
      ? translate('ui.hop_profile.in_stock', { amount: text })
      : translate('ui.hop_profile.not_in_stock');
  };
  return (
    <section>
      <Heading level={4}>{translate('ui.hop_profile.substitutes')}</Heading>
      {items === 'error' ? (
        <Retry
          message={translate('ui.hop_profile.substitutes_error')}
          onRetry={() => {
            setItems(null);
            setAttempt((value) => value + 1);
          }}
        />
      ) : items.length === 0 ? (
        <p>{translate('ui.hop_profile.substitutes_none')}</p>
      ) : (
        <List className="inventory-usage">
          {items.map((item) => (
            <ListItem key={item.ingredient_id}>
              <strong>{item.name}</strong>
              <span>{stock(item.ingredient_id)}</span>
            </ListItem>
          ))}
        </List>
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
      <Heading level={4}>{translate('ui.inventory_usage.recipes')}</Heading>
      {items && items.length === 0 && <p>{translate('ui.inventory_usage.recipes_none')}</p>}
      {items && items.length > 0 && (
        <List className="inventory-usage">
          {items.map((recipe) => (
            <ListItem key={recipe.recipe_id}>
              {core === 'off' ? (
                <strong>{recipe.name}</strong>
              ) : (
                <TextLink className="inventory-lot-link" href={recipeHash(recipe.recipe_id)}>
                  {recipe.name}
                </TextLink>
              )}
              <span>{recipe.lines.map(line).join(', ')}</span>
            </ListItem>
          ))}
        </List>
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
          <Button variant="secondary" type="button" onClick={() => setCursor(next)}>
            {translate('ui.inventory_usage.recipes_more')}
          </Button>
        )
      )}
    </section>
  );
}
