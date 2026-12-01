import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { getNotificationPreferences, putNotificationPreferences } from './api';
import type { Preferences, PreferencesBody } from './api';
import { ApiState, FormError } from './ApiState';
import { web06Text } from './text';

export interface NotificationRoutingScreenProps {
  workspaceId: string;
  canWrite?: boolean;
}

export function NotificationRoutingScreen({
  workspaceId,
  canWrite = true,
}: NotificationRoutingScreenProps) {
  const strings = web06Text();
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const intent = useRef<{ bodyKey: string; id: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getNotificationPreferences(workspaceId, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        setPreferences(result);
        setState('ready');
      },
      () => !controller.signal.aborted && setState('error'),
    );
    return () => controller.abort();
  }, [workspaceId, reload]);

  const change = <K extends keyof Preferences>(key: K, value: Preferences[K]): void => {
    intent.current = null;
    setPreferences((current) => (current ? { ...current, [key]: value } : current));
  };

  const save = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!preferences || busy || denied || !canWrite) return;
    const body: PreferencesBody = {
      timezone: preferences.timezone,
      push_enabled: preferences.push_enabled,
      email_enabled: preferences.email_enabled,
      daily_summary: preferences.daily_summary,
      summary_time: preferences.summary_time,
      quiet_start: preferences.quiet_start ?? null,
      quiet_end: preferences.quiet_end ?? null,
    };
    const bodyKey = JSON.stringify(body);
    if (!intent.current || intent.current.bodyKey !== bodyKey) {
      intent.current = { bodyKey, id: crypto.randomUUID() };
    }
    setBusy(true);
    setError(null);
    try {
      setPreferences(await putNotificationPreferences(workspaceId, body, intent.current.id));
      intent.current = null;
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) setDenied(true);
      setError(
        cause instanceof ApiError && cause.status === 403 ? strings.denied : strings.loadError,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="web06-screen" aria-labelledby="notification-routing-heading">
      <header className="web06-screen__header">
        <h1 id="notification-routing-heading">{strings.notificationRouting}</h1>
        <p>{strings.notificationRoutingBody}</p>
      </header>
      {state !== 'ready' || !preferences ? (
        <ApiState
          kind={state === 'error' ? 'error' : 'loading'}
          onRetry={() => setReload((value) => value + 1)}
        />
      ) : (
        <form className="web06-form" onSubmit={save}>
          <div className="web06-field">
            <label htmlFor="web06-notification-timezone">{strings.timezone}</label>
            <input
              id="web06-notification-timezone"
              value={preferences.timezone}
              disabled={busy || denied || !canWrite}
              onChange={(event) => change('timezone', event.target.value)}
            />
          </div>
          <div className="web06-grid">
            {(
              [
                ['push_enabled', strings.push],
                ['email_enabled', strings.email],
                ['daily_summary', strings.dailySummary],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={preferences[key]}
                  disabled={busy || denied || !canWrite}
                  onChange={(event) => change(key, event.target.checked)}
                />
                {label}
              </label>
            ))}
          </div>
          <div className="web06-grid">
            <label>
              {strings.summaryTime}
              <input
                type="time"
                value={preferences.summary_time}
                disabled={busy || denied || !canWrite || !preferences.daily_summary}
                onChange={(event) => change('summary_time', event.target.value)}
              />
            </label>
            <label>
              {strings.quietStart}
              <input
                type="time"
                value={preferences.quiet_start ?? ''}
                disabled={busy || denied || !canWrite}
                onChange={(event) => change('quiet_start', event.target.value || undefined)}
              />
            </label>
            <label>
              {strings.quietEnd}
              <input
                type="time"
                value={preferences.quiet_end ?? ''}
                disabled={busy || denied || !canWrite}
                onChange={(event) => change('quiet_end', event.target.value || undefined)}
              />
            </label>
          </div>
          <div className="web06-actions">
            <button
              type="button"
              disabled={busy || denied || !canWrite}
              onClick={() =>
                setPreferences((current) =>
                  current ? { ...current, quiet_start: null, quiet_end: null } : current,
                )
              }
            >
              {strings.clearQuiet}
            </button>
            <button
              type="submit"
              className="web06-button-primary"
              disabled={busy || denied || !canWrite}
            >
              {strings.save}
            </button>
          </div>
          {error && <FormError>{error}</FormError>}
          {(denied || !canWrite) && <FormError>{strings.denied}</FormError>}
        </form>
      )}
    </section>
  );
}
