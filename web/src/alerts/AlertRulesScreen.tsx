import { useEffect, useState } from 'react';
import { StaleVersionError } from '../api/errors';
import { deleteAlertRule, listAlertRules, type AlertRule } from './api';
import AlertRuleForm from './AlertRuleForm';
import { alertText } from './text';
import './alerts.css';
import { Heading, List, ListItem } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: AlertRule[] };

export interface AlertRulesScreenProps {
  workspaceId: string;
}

function AlertRulesScreenForWorkspace({ workspaceId }: AlertRulesScreenProps) {
  const strings = alertText();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const [formRule, setFormRule] = useState<AlertRule | null | false>(false);
  const [stale, setStale] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listAlertRules(workspaceId, controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', items });
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, reload]);

  async function remove(rule: AlertRule) {
    if (removingId !== null) return;
    if (!window.confirm(strings.confirmRemove)) return;
    setRemovingId(rule.id);
    try {
      await deleteAlertRule(workspaceId, rule.id, rule.version);
      setState((current) =>
        current.kind === 'ready'
          ? { kind: 'ready', items: current.items.filter((item) => item.id !== rule.id) }
          : current,
      );
      setReload((value) => value + 1);
    } catch (caught) {
      if (caught instanceof StaleVersionError) setStale(true);
      else setState({ kind: 'error' });
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <section className="alerts" data-testid="alert-rules-screen" data-state={state.kind}>
      <header className="alerts__header">
        <Heading level={1}>{strings.title}</Heading>
        {formRule === false && (
          <Button variant="secondary" type="button" onClick={() => setFormRule(null)}>
            {strings.create}
          </Button>
        )}
      </header>
      {stale && (
        <div role="alert">
          <p>{strings.stale}</p>
          {state.kind === 'ready' && formRule === false && (
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                setStale(false);
                setState({ kind: 'loading' });
                setReload((value) => value + 1);
              }}
            >
              {strings.retry}
            </Button>
          )}
        </div>
      )}
      {state.kind === 'loading' && <p role="status">{strings.loading}</p>}
      {state.kind === 'error' && (
        <div role="alert">
          <p>{strings.error}</p>
          <Button variant="secondary" type="button" onClick={() => setReload((value) => value + 1)}>
            {strings.retry}
          </Button>
        </div>
      )}
      {formRule !== false && (
        <AlertRuleForm
          key={formRule?.id ?? 'new'}
          workspaceId={workspaceId}
          strings={strings}
          rule={formRule}
          onSaved={() => {
            setFormRule(false);
            setStale(false);
            setReload((value) => value + 1);
          }}
          onCancel={() => setFormRule(false)}
          onStale={() => setStale(true)}
        />
      )}
      {state.kind === 'ready' &&
        (state.items.length === 0 ? (
          <p>{strings.empty}</p>
        ) : (
          <List className="alerts__list">
            {state.items.map((rule) => (
              <ListItem key={rule.id}>
                <strong>{rule.name}</strong>
                <span>{rule.enabled ? strings.enabled : strings.disabled}</span>
                <span>{rule.priority}</span>
                <Button variant="secondary" type="button" onClick={() => setFormRule(rule)}>
                  {strings.edit}
                </Button>
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => void remove(rule)}
                  isDisabled={removingId === rule.id}
                >
                  {strings.remove}
                </Button>
              </ListItem>
            ))}
          </List>
        ))}
    </section>
  );
}

export default function AlertRulesScreen({ workspaceId }: AlertRulesScreenProps) {
  return <AlertRulesScreenForWorkspace key={workspaceId} workspaceId={workspaceId} />;
}
