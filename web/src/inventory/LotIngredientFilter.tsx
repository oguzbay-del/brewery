import { useEffect, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Label, Option, SelectBox } from '../kit/Elements/Elements';
import { listIngredients } from './api';

/** Reads every ingredient page. The names are the options of the lot filter. */
async function allIngredients(workspaceId: string, signal: AbortSignal) {
  const options: { id: string; name: string }[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await listIngredients(workspaceId, { limit: 200, cursor }, signal);
    options.push(...page.items.map(({ id, name }) => ({ id, name })));
    cursor = page.next_cursor ?? undefined;
    if (cursor !== undefined && seen.has(cursor)) break;
    if (cursor !== undefined) seen.add(cursor);
  } while (cursor !== undefined);
  return options.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * E17: the ingredient filter of the lot list, by name. The form field is `ingredient_id`. The
 * names are read when the user goes to the field, not with the page.
 */
export function LotIngredientFilter({
  workspaceId,
  allLabel,
}: {
  workspaceId: string;
  allLabel: string;
}) {
  const translate = useTranslate();
  const [options, setOptions] = useState<{ id: string; name: string }[]>([]);
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    allIngredients(workspaceId, controller.signal).then(
      (found) => {
        if (!controller.signal.aborted) setOptions(found);
      },
      // Without the list the other filters still work.
      () => undefined,
    );
    return () => controller.abort();
  }, [workspaceId, wanted]);
  return (
    <Label>
      {translate('ui.inventory.lot_ingredient')}
      <SelectBox name="ingredient_id" onFocus={() => setWanted(true)}>
        <Option value="">{allLabel}</Option>
        {options.map((option) => (
          <Option key={option.id} value={option.id}>
            {option.name}
          </Option>
        ))}
      </SelectBox>
    </Label>
  );
}
