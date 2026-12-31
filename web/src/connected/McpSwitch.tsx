import { useEffect, useState } from 'react';
import { isForbidden } from '../api/errors';
import { useTranslate } from '../i18n/useText';
import { Button } from '../kit/Button/Button';
import { Dialog } from '../kit/Dialog/Dialog';
import { Heading } from '../kit/Elements/Elements';
import { Toggle } from '../kit/Toggle/Toggle';
import './connected.css';
import { getMcpSwitch, setMcpSwitch, type McpSwitchState } from './mcpSwitchApi';

export interface McpSwitchProps {
  workspaceId: string;
  workspaceName?: string;
  /** Called after the server turned MCP off: the list of connections is then old. */
  onTurnedOff?: () => void;
}

type Load = 'loading' | 'ready' | 'error' | 'hidden';

/**
 * The MCP switch of a Business workspace (ADR-0015 rule 3.9). The caller shows it only to a
 * user with `workspace.manage`; the server makes the decision.
 */
export function McpSwitch({ workspaceId, workspaceName, onTurnedOff }: McpSwitchProps) {
  const t = useTranslate();
  const [load, setLoad] = useState<Load>('loading');
  const [enabled, setEnabled] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [result, setResult] = useState<McpSwitchState | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getMcpSwitch(workspaceId, controller.signal).then(
      (state) => {
        if (controller.signal.aborted) return;
        setEnabled(state.enabled);
        setLoad('ready');
      },
      (error: unknown) => {
        // 403: a Home workspace or no permission. There is no setting to show.
        if (!controller.signal.aborted) setLoad(isForbidden(error) ? 'hidden' : 'error');
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  if (load === 'hidden') return null;

  async function save(next: boolean) {
    setSaving(true);
    setSaveFailed(false);
    setResult(null);
    try {
      const state = await setMcpSwitch(workspaceId, next);
      setEnabled(state.enabled);
      setResult(state);
      if (!state.enabled) onTurnedOff?.();
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="connected-apps__agent" aria-labelledby="mcp-switch-title">
      <Heading level={2} id="mcp-switch-title">
        {t('ui.mcp_switch.title')}
      </Heading>
      <p>
        {workspaceName
          ? t('ui.mcp_switch.intro', { workspace: workspaceName })
          : t('ui.mcp_switch.intro_unnamed')}
      </p>
      {load === 'loading' ? <p role="status">{t('ui.mcp_switch.loading')}</p> : null}
      {load === 'error' ? (
        <div className="connected-apps__state">
          <p className="connected-apps__error" role="alert">
            {t('ui.mcp_switch.load_error')}
          </p>
          <Button
            variant="secondary"
            onPress={() => {
              setLoad('loading');
              setAttempt((count) => count + 1);
            }}
          >
            {t('ui.mcp_switch.retry')}
          </Button>
        </div>
      ) : null}
      {load === 'ready' ? (
        <Toggle
          label={t('ui.mcp_switch.toggle')}
          isSelected={enabled}
          isDisabled={saving}
          onChange={(next) => {
            if (next) void save(true);
            else setConfirming(true);
          }}
        />
      ) : null}
      <p role="status">
        {saving
          ? t('ui.mcp_switch.saving')
          : result
            ? result.enabled
              ? t('ui.mcp_switch.turned_on')
              : t('ui.mcp_switch.turned_off', { count: result.revoked_grants })
            : ''}
      </p>
      {saveFailed ? (
        <p className="connected-apps__error" role="alert">
          {t('ui.mcp_switch.save_error')}
        </p>
      ) : null}
      <Dialog
        variant="confirmation"
        title={t('ui.mcp_switch.confirm_title')}
        confirmLabel={t('ui.mcp_switch.confirm')}
        cancelLabel={t('ui.mcp_switch.cancel')}
        isOpen={confirming}
        onOpenChange={setConfirming}
        onConfirm={() => void save(false)}
      >
        <p>{t('ui.mcp_switch.confirm_body')}</p>
      </Dialog>
    </section>
  );
}
