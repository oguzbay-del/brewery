import { useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { useLocale } from '../../i18n/locale';
import { useTranslate } from '../../i18n/useText';
import { Callout } from '../../kit';
import { newIdempotencyKey, type Recipe } from '../draft/api';
import { copyRecipeTemplate, listRecipeTemplates, type RecipeTemplateSummary } from './templates';
import './recipeWizard.css';
import { Heading, Input, Label, List, ListItem } from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

export interface TemplatePickerProps {
  workspaceId: string;
  onCreated: (recipe: Recipe) => void;
  onBack: () => void;
}

type ListState = { key: string } & (
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; items: RecipeTemplateSummary[]; nextCursor: string | null }
);

type CopyState =
  | { kind: 'idle' }
  | { kind: 'copying'; id: string }
  | { kind: 'failed'; id: string; status: number | null };

/** Time to wait after the last key press before the search runs. */
const SEARCH_DELAY_MS = 250;

/**
 * E01 start option "template" (plan › Tarif sihirbazı, T3.11): search the built-in templates by
 * name and copy one into the workspace. The server makes a normal draft recipe from it; this
 * screen does no calculation. A retry of a failed copy sends the same idempotency key.
 */
export function TemplatePicker({ workspaceId, onCreated, onBack }: TemplatePickerProps) {
  const translate = useTranslate();
  const locale = useLocale();
  const titleId = useId();
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [retry, setRetry] = useState(0);
  const requestKey = JSON.stringify([workspaceId, search, retry]);
  const [stored, setList] = useState<ListState>({ key: requestKey, kind: 'loading' });
  // A new search shows the loading state until its answer comes (no state change in the effect).
  const list: ListState = stored.key === requestKey ? stored : { key: requestKey, kind: 'loading' };
  const [moreLoading, setMoreLoading] = useState(false);
  const [copy, setCopy] = useState<CopyState>({ kind: 'idle' });
  const pending = useRef<{ id: string; key: string } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    listRecipeTemplates(workspaceId, { q: search }, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) {
          setList({
            key: requestKey,
            kind: 'ready',
            items: page.items,
            nextCursor: page.next_cursor ?? null,
          });
        }
      },
      () => {
        if (!controller.signal.aborted) setList({ key: requestKey, kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, search, requestKey]);

  function loadMore(): void {
    if (list.kind !== 'ready' || !list.nextCursor) return;
    const current = list;
    setMoreLoading(true);
    listRecipeTemplates(workspaceId, { q: search, cursor: current.nextCursor ?? undefined }).then(
      (page) => {
        setMoreLoading(false);
        setList({
          key: current.key,
          kind: 'ready',
          items: [...current.items, ...page.items],
          nextCursor: page.next_cursor ?? null,
        });
      },
      () => {
        setMoreLoading(false);
        setList({ key: current.key, kind: 'error' });
      },
    );
  }

  function startCopy(id: string): void {
    if (copy.kind === 'copying') return;
    if (pending.current?.id !== id) pending.current = { id, key: newIdempotencyKey() };
    const intent = pending.current;
    setCopy({ kind: 'copying', id });
    copyRecipeTemplate(workspaceId, intent.id, intent.key).then(
      (recipe) => {
        pending.current = null;
        setCopy({ kind: 'idle' });
        onCreated(recipe);
      },
      (error: unknown) => {
        setCopy({ kind: 'failed', id, status: error instanceof ApiError ? error.status : null });
      },
    );
  }

  function figures(item: RecipeTemplateSummary): string | null {
    if (item.source_og_sg == null || item.source_ibu == null) return null;
    const og = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3,
    }).format(item.source_og_sg);
    const ibu = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(item.source_ibu);
    return translate('ui.recipe_wizard.template_figures', { og, ibu });
  }

  function copyFailureTitle(status: number | null): string {
    if (status === 403) return translate('ui.recipe_draft.permission_denied');
    return translate('ui.recipe_wizard.template_copy_failed');
  }

  return (
    <section className="recipe-wizard recipe-templates" aria-labelledby={titleId}>
      <header className="recipe-wizard__header">
        <Heading level={1} id={titleId}>
          {translate('ui.recipe_wizard.template_title')}
        </Heading>
        <p>{translate('ui.recipe_wizard.template_description')}</p>
      </header>
      <div className="recipe-wizard__field">
        <Label htmlFor={searchId}>{translate('ui.recipe_wizard.template_search')}</Label>
        <Input
          id={searchId}
          type="search"
          value={query}
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {list.kind === 'loading' && (
        <p role="status">{translate('ui.recipe_wizard.template_loading')}</p>
      )}
      {list.kind === 'error' && (
        <Callout
          tone="error"
          title={translate('ui.recipe_wizard.template_load_error')}
          action={
            <Button variant="secondary" type="button" onClick={() => setRetry((n) => n + 1)}>
              {translate('ui.recipe_wizard.retry')}
            </Button>
          }
        />
      )}
      {list.kind === 'ready' && list.items.length === 0 && (
        <p role="status">{translate('ui.recipe_wizard.template_empty')}</p>
      )}
      {list.kind === 'ready' && list.items.length > 0 && (
        <List className="recipe-templates__list">
          {list.items.map((item) => {
            const line = figures(item);
            const busy = copy.kind === 'copying' && copy.id === item.id;
            return (
              <ListItem key={item.id} className="recipe-templates__item">
                <div className="recipe-templates__text">
                  <Heading level={2}>{item.name}</Heading>
                  {item.summary && <p>{item.summary}</p>}
                  {line && <p className="recipe-templates__figures">{line}</p>}
                  {!item.complete && (
                    <p className="recipe-templates__note">
                      {translate('ui.recipe_wizard.template_incomplete')}
                    </p>
                  )}
                </div>
                <Button
                  variant="secondary"
                  type="button"
                  aria-label={translate('ui.recipe_wizard.template_copy_named', {
                    name: item.name,
                  })}
                  isDisabled={copy.kind === 'copying'}
                  aria-busy={busy}
                  onClick={() => startCopy(item.id)}
                >
                  {translate('ui.recipe_wizard.template_copy')}
                </Button>
              </ListItem>
            );
          })}
        </List>
      )}
      {list.kind === 'ready' && list.nextCursor && (
        <Button variant="secondary" type="button" isDisabled={moreLoading} onClick={loadMore}>
          {translate('ui.recipe_wizard.template_more')}
        </Button>
      )}
      {copy.kind === 'copying' && (
        <p role="status">{translate('ui.recipe_wizard.template_copying')}</p>
      )}
      {copy.kind === 'failed' && (
        <Callout
          tone="error"
          title={copyFailureTitle(copy.status)}
          action={
            copy.status === 403 ? undefined : (
              <Button variant="secondary" type="button" onClick={() => startCopy(copy.id)}>
                {translate('ui.recipe_wizard.retry')}
              </Button>
            )
          }
        />
      )}
      <p className="recipe-templates__source">{translate('ui.recipe_wizard.template_source')}</p>
      <div className="recipe-wizard__actions">
        <Button variant="secondary" type="button" onClick={onBack}>
          {translate('ui.recipe_wizard.start_blank')}
        </Button>
      </div>
    </section>
  );
}
