import { useEffect, useRef, useState } from 'react';
import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';
import { ApiError } from '../api/errors';
import { ExportAction } from '../exports/ExportAction';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, StateView } from '../kit';
import { useWorkspace } from '../workspace/useWorkspace';
import { SignedOutRedirect, WorkspaceStatus } from '../workspace/WorkspaceGate';
import './DataRoute.css';
import {
  DescList,
  Detail,
  Heading,
  List,
  ListItem,
  Term,
  TextLink,
} from '../kit/Elements/Elements';

type TrashItem = components['schemas']['TrashItem'];
type Page = components['schemas']['Page_TrashItem'];

const KINDS = ['recipe', 'batch', 'ingredient', 'equipment'];

type Load =
  | { kind: 'loading' | 'error' | 'denied' | 'not_found' }
  | { kind: 'ready'; items: TrashItem[]; cursor: string | null };

/** Why a restore failed. `expired` and `gone` remove the row: the record cannot come back. */
type Problem = 'expired' | 'gone' | 'taken' | 'denied' | 'failed';

function problemOf(error: unknown): Problem {
  if (!(error instanceof ApiError)) return 'failed';
  if (error.status === 403) return 'denied';
  if (error.status === 404) return 'gone';
  if (error.status === 409) {
    if (error.errors.some((issue) => issue.code === 'restore_window_expired')) return 'expired';
    if (error.errors.some((issue) => issue.code === 'taken')) return 'taken';
  }
  return 'failed';
}

function trashPath(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/trash`;
}

/** Settings > Data (`#/settings/data`): the records deleted in the last 30 days. */
export function DataRoute() {
  const workspace = useWorkspace();
  const translate = useTranslate();
  return (
    <div className="data-screen">
      <SignedOutRedirect />
      <Heading level={1}>{translate('ui.data.title')}</Heading>
      {workspace.status === 'ready' ? (
        <>
          <RecentlyDeleted key={workspace.workspaceId} workspaceId={workspace.workspaceId} />
          <ExportAction
            key={`export-${workspace.workspaceId}`}
            workspaceId={workspace.workspaceId}
            scope="workspace"
          />
          <TextLink href="#/import">{translate('ui.nav.import')}</TextLink>
        </>
      ) : (
        <WorkspaceStatus />
      )}
    </div>
  );
}

function RecentlyDeleted({ workspaceId }: { workspaceId: string }) {
  const translate = useTranslate();
  const locale = useLocale();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [moreState, setMoreState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [restoring, setRestoring] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    apiFetch<Page>(trashPath(workspaceId), { signal }).then(
      (page) => {
        if (!signal.aborted) {
          setLoad({ kind: 'ready', items: page.items, cursor: page.next_cursor ?? null });
        }
      },
      (error: unknown) => {
        if (signal.aborted) return;
        const status = error instanceof ApiError ? error.status : 0;
        setLoad({ kind: status === 403 ? 'denied' : status === 404 ? 'not_found' : 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  const retry = () => {
    setLoad({ kind: 'loading' });
    setAttempt((value) => value + 1);
  };

  const loadMore = async (cursor: string) => {
    setMoreState('loading');
    try {
      const page = await apiFetch<Page>(
        `${trashPath(workspaceId)}?cursor=${encodeURIComponent(cursor)}`,
      );
      setLoad((current) =>
        current.kind === 'ready'
          ? {
              kind: 'ready',
              items: [...current.items, ...page.items],
              cursor: page.next_cursor ?? null,
            }
          : current,
      );
      setMoreState('idle');
    } catch {
      setMoreState('error');
    }
  };

  const removeRow = (id: string) => {
    setLoad((current) =>
      current.kind === 'ready'
        ? { ...current, items: current.items.filter((item) => item.id !== id) }
        : current,
    );
    // The focused button leaves with its row, so the focus moves to the section heading.
    heading.current?.focus();
  };

  const restore = async (item: TrashItem) => {
    setRestoring(item.id);
    setNotice('');
    setFailure('');
    const params = { name: item.name };
    try {
      await apiFetch<TrashItem>(
        `${trashPath(workspaceId)}/${encodeURIComponent(item.kind)}/${encodeURIComponent(item.id)}/restore`,
        { method: 'POST' },
      );
      removeRow(item.id);
      setNotice(translate('ui.data.restored', params));
    } catch (error) {
      const problem = problemOf(error);
      if (problem === 'expired' || problem === 'gone') removeRow(item.id);
      setFailure(translate(`ui.data.restore_${problem}`, params));
    } finally {
      setRestoring(null);
    }
  };

  const date = (value: string) =>
    new Date(value).toLocaleDateString(locale, { dateStyle: 'medium' });

  const content = () => {
    if (load.kind === 'loading') {
      return <StateView kind="loading" title={translate('ui.data.loading')} />;
    }
    if (load.kind !== 'ready') {
      return (
        <StateView
          kind="error"
          title={translate(`ui.data.${load.kind}`)}
          action={
            load.kind === 'error' ? (
              <Button onPress={retry}>{translate('ui.data.retry')}</Button>
            ) : undefined
          }
        />
      );
    }
    const { items, cursor } = load;
    if (items.length === 0 && cursor === null) {
      return <StateView kind="empty" title={translate('ui.data.empty')} />;
    }
    return (
      <>
        <List className="data-screen__list" aria-label={translate('ui.data.recently_deleted')}>
          {items.map((item) => {
            const kind = translate(
              `ui.data.kind_${KINDS.includes(item.kind) ? item.kind : 'other'}`,
            );
            return (
              <ListItem key={`${item.kind}:${item.id}`} className="data-screen__row">
                <div className="data-screen__record">
                  <span className="data-screen__kind">{kind}</span>
                  <Heading level={3}>{item.name}</Heading>
                </div>
                <DescList className="data-screen__dates">
                  <div>
                    <Term>{translate('ui.data.deleted_at')}</Term>
                    <Detail>{date(item.deleted_at)}</Detail>
                  </div>
                  <div>
                    <Term>{translate('ui.data.restorable_until')}</Term>
                    <Detail>{date(item.restorable_until)}</Detail>
                  </div>
                </DescList>
                <Button
                  variant="secondary"
                  aria-label={translate('ui.data.restore_label', { name: item.name, kind })}
                  isDisabled={restoring !== null}
                  onPress={() => void restore(item)}
                >
                  {translate('ui.data.restore')}
                </Button>
              </ListItem>
            );
          })}
        </List>
        {moreState === 'error' ? <p role="alert">{translate('ui.data.more_error')}</p> : null}
        {cursor !== null ? (
          <div>
            <Button
              variant="secondary"
              isDisabled={moreState === 'loading'}
              onPress={() => void loadMore(cursor)}
            >
              {translate(moreState === 'error' ? 'ui.data.retry' : 'ui.data.load_more')}
            </Button>
          </div>
        ) : null}
      </>
    );
  };

  return (
    <section className="data-screen__section" aria-labelledby="data-recently-deleted">
      <Heading level={2} id="data-recently-deleted" ref={heading} tabIndex={-1}>
        {translate('ui.data.recently_deleted')}
      </Heading>
      <p className="data-screen__hint">{translate('ui.data.hint')}</p>
      <p role="status" className="data-screen__notice">
        {notice}
      </p>
      {failure ? (
        <p role="alert" className="data-screen__failure">
          {failure}
        </p>
      ) : null}
      {content()}
    </section>
  );
}
