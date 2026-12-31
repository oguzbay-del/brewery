import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import { resolveLocale } from '../../i18n/catalog';
import { formatDateTime } from '../../i18n/dates';
import { Button, StateView } from '../../kit';
import { E42Screen } from './E42Screen';
import {
  getAuditEntries,
  toAuditEntry,
  type AuditEntryList,
  type AuditEntryListQuery,
} from './api';
import { auditText, type AuditRouteText } from './text';

type Load =
  | { key: string; kind: 'ready'; page: AuditEntryList }
  | { key: string; kind: 'error'; forbidden: boolean };

export interface E42RouteProps {
  workspaceId: string | null;
  locale?: 'tr' | 'en';
}

/** E42 / pane-au. Shared shell registration stays with its single writer. */
export function E42Route({ workspaceId, locale = resolveLocale() }: E42RouteProps) {
  const text = auditText(locale);
  if (!workspaceId) return <StateView kind="empty" title={text.workspace} />;
  return <AuditWorkspace key={workspaceId} workspaceId={workspaceId} text={text} locale={locale} />;
}

function AuditWorkspace({
  workspaceId,
  text,
  locale,
}: {
  workspaceId: string;
  text: AuditRouteText;
  locale: 'tr' | 'en';
}) {
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [query, setQuery] = useState<AuditEntryListQuery>({});
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load | null>(null);
  const key = JSON.stringify([workspaceId, query, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    getAuditEntries(workspaceId, query, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) setLoad({ key, kind: 'ready', page });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setLoad({
            key,
            kind: 'error',
            forbidden: error instanceof ApiError && error.status === 403,
          });
        }
      },
    );
    return () => controller.abort();
  }, [key, workspaceId, query]);

  const current = load?.key === key ? load : null;
  const page = current?.kind === 'ready' ? current.page : null;
  const state = !current
    ? 'loading'
    : current.kind === 'ready'
      ? 'ready'
      : current.forbidden
        ? 'permission'
        : 'error';
  // Options only describe actions returned by the server. They do not grant access.
  const actions = [
    ...new Set([action, ...(page?.items.map((entry) => entry.action) ?? [])]),
  ].filter(Boolean);

  function apply() {
    setQuery({ actor_id: actor.trim() || undefined, action: action || undefined });
  }

  // A redacted actor has an empty display name. Show a neutral label instead of a blank row.
  function entries(): ReturnType<typeof toAuditEntry>[] {
    return (page?.items ?? []).map((raw) => {
      const entry = toAuditEntry(raw);
      return {
        ...entry,
        actor: entry.actor.trim() ? entry.actor : text.unknownActor,
        // "via MCP · <client>"; an app entry shows only the client name, if it has one.
        action: [
          text.actions[entry.action] ?? entry.action,
          text.channels[raw.via],
          raw.client_name,
        ]
          .filter(Boolean)
          .join(' · '),
        target: text.resources[entry.target] ?? entry.target,
        occurredAt: formatDateTime(entry.occurredAt, locale),
      };
    });
  }

  return (
    <>
      <E42Screen
        text={text}
        state={state}
        entries={entries()}
        actorQuery={actor}
        onActorQueryChange={setActor}
        actionOptions={[
          { value: '', label: text.allActions },
          ...actions.map((value) => ({ value, label: text.actions[value] ?? value })),
        ]}
        actionFilter={action}
        onActionFilterChange={setAction}
        errorAction={<Button onPress={() => setAttempt((value) => value + 1)}>{text.retry}</Button>}
      />
      {state === 'error' && (
        <Button
          variant="secondary"
          onPress={() => {
            setActor('');
            setAction('');
            setQuery({});
          }}
        >
          {text.reset}
        </Button>
      )}
      {state === 'ready' && (
        <div>
          <Button onPress={apply}>{text.apply}</Button>
          {page?.next_cursor && (
            <Button
              variant="secondary"
              onPress={() => setQuery((value) => ({ ...value, cursor: page.next_cursor! }))}
            >
              {text.next}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
