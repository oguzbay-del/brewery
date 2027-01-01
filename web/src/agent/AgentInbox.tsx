import { useEffect, useState } from 'react';
import { useLocale, useTranslate } from '../i18n/useText';
import { Button } from '../kit/Button/Button';
import {
  BATCHES_HASH,
  CONNECTED_APPS_HASH,
  customerHash,
  fermentationHash,
  purchaseOrderHash,
  recipeHash,
  salesOrderHash,
} from '../shell/screenLinks';
import { useWorkspace } from '../workspace/useWorkspace';
import { listAgentRecords, type AgentRecord } from './api';
import './agent.css';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';

type State = { kind: 'hidden' } | { kind: 'error' } | { kind: 'ready'; items: AgentRecord[] };

/** The screen of a record. A purchase request has no web screen yet, so it has no link. */
function hrefOf({ kind, record_id: id }: AgentRecord): string | null {
  switch (kind) {
    case 'draft_recipe':
      return recipeHash(id);
    case 'measurements':
      return fermentationHash(id);
    case 'draft_sales_order':
      return salesOrderHash(id);
    case 'draft_purchase_order':
      return purchaseOrderHash(id);
    case 'visit_note':
      return customerHash(id);
    case 'production_proposal':
      return BATCHES_HASH;
    default:
      return null;
  }
}

/** The "From your agent" box of Home. */
export function AgentInbox() {
  const workspace = useWorkspace();
  if (workspace.status !== 'ready' || !workspace.workspaceId) return null;
  return <Inbox key={workspace.workspaceId} workspaceId={workspace.workspaceId} />;
}

/** Takes no space while it loads and when the agent added nothing: most users have no agent. */
function Inbox({ workspaceId }: { workspaceId: string }) {
  const t = useTranslate();
  const locale = useLocale();
  const [state, setState] = useState<State>({ kind: 'hidden' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    listAgentRecords(workspaceId, controller.signal).then(
      ({ items }) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', items });
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  if (state.kind === 'hidden' || (state.kind === 'ready' && state.items.length === 0)) return null;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <section className="agent-inbox" aria-labelledby="agent-inbox-title">
      <Heading level={2} id="agent-inbox-title">
        {t('ui.agent_records.title')}
      </Heading>
      {state.kind === 'error' ? (
        <div className="agent-inbox__error">
          <p role="status">{t('ui.agent_records.error')}</p>
          <Button variant="secondary" onPress={() => setAttempt((count) => count + 1)}>
            {t('ui.agent_records.retry')}
          </Button>
        </div>
      ) : (
        <>
          <p className="agent-inbox__muted">{t('ui.agent_records.intro')}</p>
          <List>
            {state.items.map((item) => {
              const href = hrefOf(item);
              const plural = item.write_count === 1 ? 'one' : 'other';
              return (
                <ListItem key={`${item.kind}-${item.record_id}`}>
                  {href ? (
                    <TextLink href={href}>
                      <bdi>{item.title}</bdi>
                    </TextLink>
                  ) : (
                    <bdi>{item.title}</bdi>
                  )}
                  <span>
                    {item.kind === 'measurements'
                      ? t(`ui.agent_records.measurements_${plural}`, { count: item.write_count })
                      : t(
                          item.kind === 'draft_recipe'
                            ? 'ui.agent_records.draft'
                            : `ui.agent_records.${item.kind}`,
                        )}
                  </span>
                  <span className="agent-inbox__muted">
                    <bdi>
                      {t('ui.agent_records.from', {
                        client: item.client_name ?? t('ui.agent_records.unknown_client'),
                      })}
                    </bdi>
                    {' · '}
                    <time dateTime={item.last_write_at}>
                      {date.format(new Date(item.last_write_at))}
                    </time>
                  </span>
                </ListItem>
              );
            })}
          </List>
        </>
      )}
      <TextLink href={CONNECTED_APPS_HASH}>{t('ui.agent_records.manage')}</TextLink>
    </section>
  );
}
