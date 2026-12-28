import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { StateView } from '../../kit';
import { listRecipes, type Recipe, type RecipeQuery } from './api';
import './recipe-list.css';
import {
  Heading,
  Input,
  Label,
  List,
  ListItem,
  Option as KitOption,
  SelectBox,
} from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

type RecipeKind = 'extract' | 'partial_mash' | 'all_grain' | 'cider' | 'mead' | 'wine' | 'seltzer';
type Option = { id: string; label: string };

export interface RecipeListLabels {
  title: string;
  search: string;
  folder: string;
  allFolders: string;
  tag: string;
  allTags: string;
  favorite: string;
  kind: string;
  allKinds: string;
  kinds: Record<RecipeKind, string>;
  sort: string;
  sortAscending: string;
  sortDescending: string;
  loading: string;
  empty: string;
  error: string;
  retry: string;
  loadMore: string;
}

export interface RecipeListProps {
  workspaceId: string;
  labels: RecipeListLabels;
  folders: Option[];
  tags: Option[];
  onSelect: (recipe: Recipe) => void;
  /** Links or buttons that the host shows under the heading. */
  actions?: ReactNode;
  /** A card between the heading and the filters (E60 "Devam et"). */
  banner?: ReactNode;
}

type State =
  | { key: string; kind: 'error' }
  | {
      key: string;
      kind: 'ready';
      items: Recipe[];
      cursor: string | null;
      pageStatus: 'idle' | 'loading' | 'error';
    };

const kinds: RecipeKind[] = [
  'extract',
  'partial_mash',
  'all_grain',
  'cider',
  'mead',
  'wine',
  'seltzer',
];

function uniqueRecipes(items: Recipe[]): Recipe[] {
  const ids = new Set<string>();
  return items.filter((item) => {
    if (ids.has(item.id)) return false;
    ids.add(item.id);
    return true;
  });
}

export default function RecipeList(props: RecipeListProps) {
  return <RecipeListForWorkspace key={props.workspaceId} {...props} />;
}

function RecipeListForWorkspace({
  workspaceId,
  labels,
  folders,
  tags,
  onSelect,
  actions,
  banner,
}: RecipeListProps) {
  const id = useId();
  const [q, setQ] = useState('');
  const [folder, setFolder] = useState('');
  const [tag, setTag] = useState('');
  const [favorite, setFavorite] = useState(false);
  const [kind, setKind] = useState('');
  const [sort, setSort] = useState('name');
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<State | null>(null);
  const controller = useRef<AbortController | null>(null);
  const pageBusy = useRef(false);
  const seenCursors = useRef(new Set<string>());
  // A deleted folder or tag stops to filter the list.
  const activeFolder = folders.some((option) => option.id === folder) ? folder : '';
  const activeTag = tags.some((option) => option.id === tag) ? tag : '';
  const key = JSON.stringify([
    workspaceId,
    q,
    activeFolder,
    activeTag,
    favorite,
    kind,
    sort,
    retry,
  ]);

  useEffect(() => {
    const request = new AbortController();
    controller.current = request;
    pageBusy.current = false;
    seenCursors.current = new Set();
    const query: RecipeQuery = {
      q: q || undefined,
      folder_id: activeFolder || undefined,
      tag_id: activeTag || undefined,
      favorite: favorite || undefined,
      kind: kind || undefined,
      sort,
    };
    listRecipes(workspaceId, query, request.signal).then(
      (page) => {
        if (!request.signal.aborted) {
          setState({
            key,
            kind: 'ready',
            items: uniqueRecipes(page.items),
            cursor: page.next_cursor ?? null,
            pageStatus: 'idle',
          });
        }
      },
      () => {
        if (!request.signal.aborted) setState({ key, kind: 'error' });
      },
    );
    return () => request.abort();
  }, [workspaceId, q, activeFolder, activeTag, favorite, kind, sort, retry, key]);

  function loadMore() {
    const request = controller.current;
    if (
      !request ||
      request.signal.aborted ||
      !state ||
      state.key !== key ||
      state.kind !== 'ready' ||
      !state.cursor ||
      pageBusy.current
    )
      return;
    pageBusy.current = true;
    const cursor = state.cursor;
    setState({ ...state, pageStatus: 'loading' });
    listRecipes(
      workspaceId,
      {
        q: q || undefined,
        folder_id: folder || undefined,
        tag_id: tag || undefined,
        favorite: favorite || undefined,
        kind: kind || undefined,
        sort,
        cursor,
      },
      request.signal,
    ).then(
      (page) => {
        if (!request.signal.aborted) {
          pageBusy.current = false;
          seenCursors.current.add(cursor);
          const nextCursor = page.next_cursor ?? null;
          const safeCursor = nextCursor && !seenCursors.current.has(nextCursor) ? nextCursor : null;
          setState((current) =>
            current?.kind === 'ready' && current.key === key
              ? {
                  ...current,
                  items: uniqueRecipes([...current.items, ...page.items]),
                  cursor: safeCursor,
                  pageStatus: 'idle',
                }
              : current,
          );
        }
      },
      () => {
        if (!request.signal.aborted) {
          pageBusy.current = false;
          setState((current) =>
            current?.kind === 'ready' && current.key === key
              ? { ...current, pageStatus: 'error' }
              : current,
          );
        }
      },
    );
  }

  const current = state?.key === key ? state : null;
  return (
    <section className="recipe-list" aria-labelledby={`${id}-title`}>
      <Heading level={1} id={`${id}-title`}>
        {labels.title}
      </Heading>
      {actions != null && <div className="recipe-list__actions">{actions}</div>}
      {banner}
      <div className="recipe-list__filters">
        <Label>
          {labels.search}
          <Input type="search" value={q} onChange={(event) => setQ(event.target.value)} />
        </Label>
        <Label>
          {labels.folder}
          <SelectBox value={folder} onChange={(event) => setFolder(event.target.value)}>
            <KitOption value="">{labels.allFolders}</KitOption>
            {folders.map((option) => (
              <KitOption key={option.id} value={option.id}>
                {option.label}
              </KitOption>
            ))}
          </SelectBox>
        </Label>
        <Label>
          {labels.tag}
          <SelectBox value={tag} onChange={(event) => setTag(event.target.value)}>
            <KitOption value="">{labels.allTags}</KitOption>
            {tags.map((option) => (
              <KitOption key={option.id} value={option.id}>
                {option.label}
              </KitOption>
            ))}
          </SelectBox>
        </Label>
        <Label>
          {labels.kind}
          <SelectBox value={kind} onChange={(event) => setKind(event.target.value)}>
            <KitOption value="">{labels.allKinds}</KitOption>
            {kinds.map((value) => (
              <KitOption key={value} value={value}>
                {labels.kinds[value]}
              </KitOption>
            ))}
          </SelectBox>
        </Label>
        <Label>
          {labels.sort}
          <SelectBox value={sort} onChange={(event) => setSort(event.target.value)}>
            <KitOption value="name">{labels.sortAscending}</KitOption>
            <KitOption value="-name">{labels.sortDescending}</KitOption>
          </SelectBox>
        </Label>
        <Label className="recipe-list__favorite">
          <Input
            type="checkbox"
            checked={favorite}
            onChange={(event) => setFavorite(event.target.checked)}
          />
          {labels.favorite}
        </Label>
      </div>
      {!current && <StateView kind="loading" title={labels.loading} />}
      {current?.kind === 'error' && (
        <StateView
          kind="error"
          title={labels.error}
          action={
            <Button
              variant="secondary"
              type="button"
              onClick={() => setRetry((value) => value + 1)}
            >
              {labels.retry}
            </Button>
          }
        />
      )}
      {current?.kind === 'ready' && (
        <>
          {current.items.length === 0 && !current.cursor ? (
            <StateView kind="empty" title={labels.empty} />
          ) : (
            <List className="recipe-list__items">
              {current.items.map((recipe) => (
                <ListItem key={recipe.id}>
                  <Button variant="secondary" type="button" onClick={() => onSelect(recipe)}>
                    {recipe.name}
                  </Button>
                </ListItem>
              ))}
            </List>
          )}
          {current.pageStatus === 'loading' && <p role="status">{labels.loading}</p>}
          {current.pageStatus === 'error' && <p role="alert">{labels.error}</p>}
          {current.cursor && current.pageStatus !== 'loading' && (
            <Button variant="secondary" type="button" onClick={loadMore}>
              {current.pageStatus === 'error' ? labels.retry : labels.loadMore}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
