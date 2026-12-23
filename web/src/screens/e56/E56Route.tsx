import { useEffect, useRef, useState } from 'react';
import { newUuid } from '../../api/client';
import { ApiError, StaleVersionError } from '../../api/errors';
import { useTranslate } from '../../i18n/useText';
import { Button, Callout } from '../../kit';
import {
  createView,
  deleteView,
  listViews,
  updateView,
  type CardType,
  type DashboardCard,
  type DashboardView,
  type ViewPage,
} from './api';
import { E56Screen } from './E56Screen';
import { e56Text } from './text';

export interface E56RouteProps {
  workspaceId: string;
  /** False in a read-only module. */
  canWrite: boolean;
  /** The `reports.export` permission. The server needs it for the tax period card. */
  canTax: boolean;
  /** A Home workspace has a fixed layout. */
  home?: boolean;
  onDone: () => void;
}

/** The closed card list of the contract, in the order of the concept pane. */
const CARDS: readonly CardType[] = [
  'tasks',
  'overdue',
  'shift_handover',
  'vessels',
  'alerts',
  'pending_approvals',
  'fermentation_chart',
  'tank_calendar',
  'low_stock',
  'tax_period',
];

const NEW_VIEW = 'new';

type Load =
  { kind: 'loading' | 'error' | 'permission' } | { kind: 'ready'; views: DashboardView[] };
type Draft = { page: ViewPage; id: string; name: string; cards: DashboardCard[] };
type Problem = 'failed' | 'too_many' | 'stale' | null;

/** The draft of one view. Without an id: the default view of the page, or else the first. */
function draftOf(views: DashboardView[], page: ViewPage, id?: string): Draft {
  const onPage = views.filter((view) => view.page === page);
  const view =
    id === NEW_VIEW
      ? undefined
      : (onPage.find((entry) => entry.id === id) ??
        onPage.find((entry) => entry.is_default) ??
        onPage[0]);
  return { page, id: view?.id ?? NEW_VIEW, name: view?.name ?? '', cards: view?.cards ?? [] };
}

export function E56Route(props: E56RouteProps) {
  return <E56Content key={props.workspaceId} {...props} />;
}

function E56Content({ workspaceId, canWrite, canTax, home, onDone }: E56RouteProps) {
  const translate = useTranslate();
  const text = e56Text(translate);
  const [load, setLoad] = useState<Load>({ kind: home ? 'permission' : 'loading' });
  const [draft, setDraft] = useState<Draft>(() => draftOf([], 'today'));
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const [confirming, setConfirming] = useState(false);
  // A repeat of the same create keeps its key, so that the server makes one view.
  const createKey = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    if (home) return;
    const controller = new AbortController();
    listViews(workspaceId, controller.signal).then(
      (views) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'ready', views });
        // Without a saved view, the draft opens the default view of the page.
        setDraft((previous) =>
          draftOf(views, previous.page, previous.id === NEW_VIEW ? undefined : previous.id),
        );
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && error.status === 403;
        setLoad({ kind: denied ? 'permission' : 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, home, attempt]);

  const reload = () => {
    setProblem(null);
    setLoad({ kind: 'loading' });
    setAttempt((value) => value + 1);
  };

  if (load.kind !== 'ready') {
    const titles = { loading: text.loading, permission: text.denied, error: text.error };
    return (
      <E56Screen
        title={text.title}
        kind={load.kind}
        status={{
          title: titles[load.kind],
          action:
            load.kind === 'error' ? <Button onPress={reload}>{text.retry}</Button> : undefined,
        }}
      />
    );
  }

  const { views } = load;
  const saved = views.find((view) => view.id === draft.id);
  const onPage = views.filter((view) => view.page === draft.page);
  const locked = !canWrite || pending;

  const open = (next: Draft) => {
    setDraft(next);
    setConfirming(false);
    setProblem(null);
  };
  const setCards = (cards: DashboardCard[]) => {
    setDraft({ ...draft, cards: cards.map((card, position) => ({ ...card, position })) });
  };
  const move = (from: number, to: number) => {
    const cards = [...draft.cards];
    const [card] = cards.splice(from, 1);
    if (!card || to < 0) return;
    cards.splice(to, 0, card);
    setCards(cards);
  };
  const indexOf = (type: string) => draft.cards.findIndex((card) => card.card_type === type);

  const write = async (request: () => Promise<void>) => {
    setPending(true);
    setProblem(null);
    setConfirming(false);
    try {
      await request();
    } catch (error: unknown) {
      if (error instanceof StaleVersionError) setProblem('stale');
      else if (error instanceof ApiError && error.errors.some((e) => e.code === 'too_many_items'))
        setProblem('too_many');
      else setProblem('failed');
    } finally {
      setPending(false);
    }
  };
  const keep = (view: DashboardView) => {
    const others = views
      .filter((entry) => entry.id !== view.id)
      // The server clears the default of the other views of the page.
      .map((entry) =>
        view.is_default && entry.page === view.page ? { ...entry, is_default: false } : entry,
      );
    const index = views.findIndex((entry) => entry.id === view.id);
    others.splice(index < 0 ? others.length : index, 0, view);
    setLoad({ kind: 'ready', views: others });
  };
  const save = () =>
    write(async () => {
      const name = draft.name.trim();
      if (saved) {
        keep(await updateView(workspaceId, saved, { name, cards: draft.cards }));
        return;
      }
      const body = { name, scope: 'user' as const, page: draft.page, cards: draft.cards };
      const json = JSON.stringify(body);
      if (createKey.current?.body !== json) createKey.current = { body: json, key: newUuid() };
      const view = await createView(workspaceId, body, createKey.current.key);
      createKey.current = null;
      keep(view);
      setDraft(draftOf([view], view.page, view.id));
    });
  const makeDefault = (view: DashboardView) =>
    write(async () => keep(await updateView(workspaceId, view, { is_default: true })));
  const remove = (view: DashboardView) =>
    write(async () => {
      await deleteView(workspaceId, view);
      const left = views.filter((entry) => entry.id !== view.id);
      setLoad({ kind: 'ready', views: left });
      setDraft(draftOf(left, view.page));
    });

  return (
    <E56Screen
      title={text.title}
      description={text.description}
      kind="ready"
      notice={
        <>
          {onPage.length === 0 ? <p>{text.noViews}</p> : null}
          {problem === 'stale' ? (
            <Callout tone="warning" title={text.stale}>
              <Button variant="secondary" onPress={reload}>
                {text.reload}
              </Button>
            </Callout>
          ) : problem ? (
            <p role="alert">{problem === 'too_many' ? text.tooMany : text.saveFailed}</p>
          ) : null}
        </>
      }
      active={{
        title: text.active,
        empty: text.noCards,
        cards: draft.cards.map((card) => ({
          id: card.card_type,
          title: text.card(card.card_type),
          isDisabled: locked,
        })),
      }}
      available={{
        title: text.available,
        cards: CARDS.filter((type) => indexOf(type) < 0).map((type) => {
          const noTax = type === 'tax_period' && !canTax;
          return {
            id: type,
            title: text.card(type),
            description: noTax ? text.taxNeedsPermission : undefined,
            isDisabled: locked || noTax,
          };
        }),
      }}
      views={{
        title: text.views,
        page: {
          label: text.page,
          value: draft.page,
          options: [
            { value: 'today', label: text.today },
            { value: 'dashboard', label: text.dashboard },
          ],
          onChange: (value) => open(draftOf(views, value as ViewPage)),
        },
        select: {
          label: text.view,
          value: draft.id,
          options: [
            ...onPage.map((view) => ({
              value: view.id,
              label: view.is_default ? text.defaultView(view.name) : view.name,
            })),
            { value: NEW_VIEW, label: text.newView },
          ],
          onChange: (value) => open(draftOf(views, draft.page, value)),
        },
        name: {
          label: text.name,
          value: draft.name,
          maxLength: 100,
          isDisabled: locked,
          onChange: (name: string) => setDraft({ ...draft, name }),
        },
        save: {
          label: text.save,
          onPress: () => void save(),
          disabled: locked || draft.name.trim() === '',
        },
        makeDefault:
          saved && !saved.is_default
            ? { label: text.makeDefault, onPress: () => void makeDefault(saved), disabled: locked }
            : undefined,
        remove: saved
          ? {
              label: confirming ? text.confirmRemove : text.remove,
              onPress: () => (confirming ? void remove(saved) : setConfirming(true)),
              disabled: locked,
            }
          : undefined,
      }}
      reset={{
        label: text.discard,
        onPress: () => open(draftOf(views, draft.page, draft.id)),
        disabled: pending,
      }}
      done={{ label: text.done, onPress: onDone }}
      cardLabel={(action, card) => text.cardAction(action, card.title)}
      onAdd={(id) =>
        setCards([...draft.cards, { card_type: id as CardType, position: 0, config: {} }])
      }
      onRemove={(id) => setCards(draft.cards.filter((card) => card.card_type !== id))}
      onMove={(id, direction) => move(indexOf(id), indexOf(id) + (direction === 'up' ? -1 : 1))}
      onDropCard={(id, beforeId) => move(indexOf(id), indexOf(beforeId))}
    />
  );
}
