import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import { getNotificationPreferences, putNotificationPreferences } from './api';
import type { Preferences, PreferencesBody } from './api';
import { ApiState, FormError } from './ApiState';
import { OnCallSection } from './OnCallSection';
import { web06Text } from './text';
import './web06.css';
import { Form, Heading, Input, Label } from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

export interface NotificationRoutingScreenProps {
  workspaceId: string;
  canWrite?: boolean;
  /** Shifts and escalation are Business only. */
  mode?: 'home' | 'business';
  /** The user has `workspace.manage`. */
  canManage?: boolean;
  /** The user has `batch.record`. */
  canRecord?: boolean;
  userId?: string;
}

export function NotificationRoutingScreen({
  workspaceId,
  canWrite = true,
  mode,
  canManage = false,
  canRecord = false,
  userId,
}: NotificationRoutingScreenProps) {
  const strings = web06Text();
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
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
      ...(preferences.quiet_start == null && preferences.quiet_end == null
        ? { clear_quiet_hours: true }
        : {
            quiet_start: preferences.quiet_start ?? null,
            quiet_end: preferences.quiet_end ?? null,
          }),
    };
    setBusy(true);
    setError(null);
    try {
      setPreferences(await putNotificationPreferences(workspaceId, body));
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
        <Heading level={1} id="notification-routing-heading">
          {strings.notificationRouting}
        </Heading>
        <p>{strings.notificationRoutingBody}</p>
      </header>
      {state !== 'ready' || !preferences ? (
        <ApiState
          kind={state === 'error' ? 'error' : 'loading'}
          onRetry={() => setReload((value) => value + 1)}
        />
      ) : (
        <Form className="web06-form" onSubmit={save}>
          <div className="web06-field">
            <Label htmlFor="web06-notification-timezone">{strings.timezone}</Label>
            <Input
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
              <Label key={key}>
                <Input
                  type="checkbox"
                  checked={preferences[key]}
                  disabled={busy || denied || !canWrite}
                  onChange={(event) => change(key, event.target.checked)}
                />
                {label}
              </Label>
            ))}
          </div>
          <div className="web06-grid">
            <Label>
              {strings.summaryTime}
              <Input
                type="time"
                value={preferences.summary_time}
                disabled={busy || denied || !canWrite || !preferences.daily_summary}
                onChange={(event) => change('summary_time', event.target.value)}
              />
            </Label>
            <Label>
              {strings.quietStart}
              <Input
                type="time"
                value={preferences.quiet_start ?? ''}
                disabled={busy || denied || !canWrite}
                onChange={(event) => change('quiet_start', event.target.value || undefined)}
              />
            </Label>
            <Label>
              {strings.quietEnd}
              <Input
                type="time"
                value={preferences.quiet_end ?? ''}
                disabled={busy || denied || !canWrite}
                onChange={(event) => change('quiet_end', event.target.value || undefined)}
              />
            </Label>
          </div>
          <div className="web06-actions">
            <Button
              variant="secondary"
              type="button"
              isDisabled={busy || denied || !canWrite}
              onClick={() =>
                setPreferences((current) =>
                  current ? { ...current, quiet_start: null, quiet_end: null } : current,
                )
              }
            >
              {strings.clearQuiet}
            </Button>
            <Button
              variant="primary"
              type="submit"
              className="web06-button-primary"
              isDisabled={busy || denied || !canWrite}
            >
              {strings.save}
            </Button>
          </div>
          {error && <FormError>{error}</FormError>}
          {(denied || !canWrite) && <FormError>{strings.denied}</FormError>}
        </Form>
      )}
      <OnCallSection
        // A workspace change drops the drafts of the old workspace.
        key={workspaceId}
        workspaceId={workspaceId}
        business={mode === 'business'}
        canManage={canManage}
        canWrite={canWrite}
        canRecord={canRecord}
        userId={userId}
        timezone={preferences?.timezone ?? 'UTC'}
      />
    </section>
  );
}
