import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/errors';
import { useTranslate } from '../i18n/useText';
import { Button, SelectField, StateView } from '../kit';
import { useWorkspace } from '../workspace/useWorkspace';
import {
  getUserSettings,
  updateUserSettings,
  type SettingsValues,
  type UserSettingsRecord,
} from './userSettingsApi';
import './UnitSettings.css';
import { Heading } from '../kit/Elements/Elements';

/** The allowed values of the server (`SETTING_KEYS`). */
const FIELDS = [
  { key: 'unit_system', values: ['metric', 'us', 'imperial'] },
  { key: 'temperature_unit', values: ['celsius', 'fahrenheit'] },
  { key: 'gravity_unit', values: ['sg', 'plato', 'brix'] },
  { key: 'color_unit', values: ['srm', 'ebc'] },
] as const satisfies readonly { key: keyof SettingsValues; values: readonly string[] }[];

/** The option of a `null` value. */
const REGION_DEFAULT = 'region_default';

type Load =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'denied' }
  | ({ kind: 'ready' } & UserSettingsRecord);

type Notice = 'saving' | 'saved' | 'save_failed' | 'changed_elsewhere' | 'denied' | null;

export function UnitForm({ workspaceId }: { workspaceId: string }) {
  const translate = useTranslate();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [notice, setNotice] = useState<Notice>(null);
  const [attempt, setAttempt] = useState(0);
  const saving = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getUserSettings(workspaceId, controller.signal).then(
      (record) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', ...record });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && error.status === 403;
        setLoad({ kind: denied ? 'denied' : 'error' });
      },
    );
    return () => controller.abort();
  }, [attempt, workspaceId]);

  // A late answer of a previous workspace must not change this form.
  useEffect(() => () => saving.current?.abort(), []);

  function reload(): void {
    setLoad({ kind: 'loading' });
    setAttempt((value) => value + 1);
  }

  function save(key: keyof SettingsValues, value: string): void {
    if (load.kind !== 'ready' || notice === 'saving') return;
    const next = value === REGION_DEFAULT ? null : value;
    if (next === (load.settings[key] ?? null)) return;
    const controller = new AbortController();
    saving.current = controller;
    setNotice('saving');
    updateUserSettings(workspaceId, { [key]: next }, load.etag, controller.signal).then(
      (record) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'ready', ...record });
        setNotice('saved');
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const status = error instanceof ApiError ? error.status : 0;
        if (status === 412) {
          setNotice('changed_elsewhere');
          reload();
          return;
        }
        setNotice(status === 403 ? 'denied' : 'save_failed');
      },
    );
  }

  const failed = notice === 'save_failed' || notice === 'denied';
  return (
    <>
      {notice && (
        <p role={failed ? 'alert' : 'status'}>{translate(`ui.unit_settings.${notice}`)}</p>
      )}
      {load.kind === 'loading' && (
        <StateView kind="loading" title={translate('ui.unit_settings.loading')} />
      )}
      {load.kind === 'denied' && (
        <StateView kind="error" title={translate('ui.unit_settings.denied')} />
      )}
      {load.kind === 'error' && (
        <StateView
          kind="error"
          title={translate('ui.unit_settings.load_error')}
          action={<Button onPress={reload}>{translate('ui.unit_settings.retry')}</Button>}
        />
      )}
      {load.kind === 'ready' && (
        <div className="unit-settings__fields">
          {FIELDS.map(({ key, values }) => (
            <SelectField
              key={key}
              label={translate(`ui.unit_settings.${key}`)}
              value={load.settings[key] ?? REGION_DEFAULT}
              isDisabled={notice === 'saving'}
              onChange={(value) => save(key, value)}
              options={[REGION_DEFAULT, ...values].map((value) => ({
                value,
                label: translate(`ui.unit_settings.${value}`),
              }))}
            />
          ))}
        </div>
      )}
    </>
  );
}

/** Settings > Units (E08): the unit preferences of the member. The server stores them. */
export function UnitSettings() {
  const workspace = useWorkspace();
  const translate = useTranslate();
  // `ModulesList` above shows the workspace states; this section needs a workspace.
  if (workspace.status !== 'ready') return null;
  return (
    <section className="unit-settings" aria-labelledby="unit-settings-heading">
      <Heading level={2} id="unit-settings-heading">
        {translate('ui.unit_settings.title')}
      </Heading>
      <UnitForm key={workspace.workspaceId} workspaceId={workspace.workspaceId} />
    </section>
  );
}
