import { useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { useLocale } from '../../i18n/locale';
import { useTranslate } from '../../i18n/useText';
import { Callout } from '../../kit';
import { Button } from '../../kit/Button/Button';
import { Heading, Input, Label, List, ListItem } from '../../kit/Elements/Elements';
import { createRecipe, newIdempotencyKey, type NewRecipe, type Recipe } from '../draft/api';
import { listRecipes } from '../list/api';
import { copyBody } from './copyRecipe';
import { startText } from './startText';
import './recipeWizard.css';

export interface RecipeCopyPickerProps {
  workspaceId: string;
  onCreated: (recipe: Recipe) => void;
  onBack: () => void;
}

type ListState =
  | { key: string; kind: 'error' }
  | { key: string; kind: 'ready'; items: Recipe[]; nextCursor: string | null };

/**
 * E01 start option "existing recipe" (T3.11): the new draft takes the content of the chosen
 * recipe. A retry of a failed create sends the same body with the same idempotency key.
 */
export function RecipeCopyPicker({ workspaceId, onCreated, onBack }: RecipeCopyPickerProps) {
  const translate = useTranslate();
  const text = startText(useLocale());
  const titleId = useId();
  const searchId = useId();
  const [search, setSearch] = useState('');
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([workspaceId, search, retry]);
  const [stored, setStored] = useState<ListState | null>(null);
  const list = stored?.key === key ? stored : null;
  const [copy, setCopy] = useState<{ kind: 'idle' | 'copying' | 'failed'; recipe?: Recipe }>({
    kind: 'idle',
  });
  const [status, setStatus] = useState<number | null>(null);
  const pending = useRef<{ id: string; body: NewRecipe; key: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listRecipes(workspaceId, { q: search || undefined }, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) {
          setStored({
            key,
            kind: 'ready',
            items: page.items,
            nextCursor: page.next_cursor ?? null,
          });
        }
      },
      () => {
        if (!controller.signal.aborted) setStored({ key, kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, search, key]);

  function loadMore(): void {
    if (list?.kind !== 'ready' || !list.nextCursor) return;
    const current = list;
    listRecipes(workspaceId, { q: search || undefined, cursor: current.nextCursor! }).then(
      (page) =>
        setStored({
          key: current.key,
          kind: 'ready',
          items: [...current.items, ...page.items],
          nextCursor: page.next_cursor ?? null,
        }),
      () => setStored({ key: current.key, kind: 'error' }),
    );
  }

  async function start(source: Recipe): Promise<void> {
    if (copy.kind === 'copying') return;
    setCopy({ kind: 'copying', recipe: source });
    try {
      if (pending.current?.id !== source.id) {
        const body = await copyBody(workspaceId, source, text.copyName(source.name));
        pending.current = { id: source.id, body, key: newIdempotencyKey() };
      }
      const created = await createRecipe(workspaceId, pending.current.body, pending.current.key);
      pending.current = null;
      onCreated(created);
    } catch (error) {
      setStatus(error instanceof ApiError ? error.status : null);
      setCopy({ kind: 'failed', recipe: source });
    }
  }

  return (
    <section className="recipe-wizard recipe-templates" aria-labelledby={titleId}>
      <header className="recipe-wizard__header">
        <Heading level={1} id={titleId}>
          {text.copyTitle}
        </Heading>
      </header>
      <div className="recipe-wizard__field">
        <Label htmlFor={searchId}>{text.search}</Label>
        <Input
          id={searchId}
          type="search"
          value={search}
          autoComplete="off"
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {!list && <p role="status">{text.loading}</p>}
      {list?.kind === 'error' && (
        <Callout
          tone="error"
          title={text.loadError}
          action={
            <Button variant="secondary" type="button" onClick={() => setRetry((n) => n + 1)}>
              {translate('ui.recipe_wizard.retry')}
            </Button>
          }
        />
      )}
      {list?.kind === 'ready' && list.items.length === 0 && <p role="status">{text.none}</p>}
      {list?.kind === 'ready' && list.items.length > 0 && (
        <List className="recipe-templates__list">
          {list.items.map((recipe) => (
            <ListItem key={recipe.id} className="recipe-templates__item">
              <span>{recipe.name}</span>
              <Button
                variant="secondary"
                type="button"
                aria-label={text.copyNamed(recipe.name)}
                isDisabled={copy.kind === 'copying'}
                onClick={() => void start(recipe)}
              >
                {translate('ui.recipe_wizard.template_copy')}
              </Button>
            </ListItem>
          ))}
        </List>
      )}
      {list?.kind === 'ready' && list.nextCursor && (
        <Button variant="secondary" type="button" onClick={loadMore}>
          {text.more}
        </Button>
      )}
      {copy.kind === 'copying' && <p role="status">{text.copying}</p>}
      {copy.kind === 'failed' && (
        <Callout
          tone="error"
          title={status === 403 ? translate('ui.recipe_draft.permission_denied') : text.copyFailed}
          action={
            status === 403 || !copy.recipe ? undefined : (
              <Button variant="secondary" type="button" onClick={() => void start(copy.recipe!)}>
                {translate('ui.recipe_wizard.retry')}
              </Button>
            )
          }
        />
      )}
      <div className="recipe-wizard__actions">
        <Button variant="secondary" type="button" onClick={onBack}>
          {translate('ui.recipe_wizard.start_blank')}
        </Button>
      </div>
    </section>
  );
}
