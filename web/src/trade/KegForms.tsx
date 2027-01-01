import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Callout, TextField } from '../kit';
import { CsvImportForm } from './CsvImportForm';
import { useLoad, useSubmit } from './hooks';
import {
  getKegSettings,
  importKegs,
  updateKegSettings,
  type KegSettings,
  type Tagged,
} from './operationsApi';
import { FormFrame, LoadState, StaleDraft } from './parts';

/** Imports the kegs that exist, with their opening balance. */
export function KegImportForm({ workspaceId }: { workspaceId: string }) {
  return (
    <CsvImportForm
      texts="ui.keg_tracking"
      send={(body, key) => importKegs(workspaceId, body, key)}
    />
  );
}

function SettingsFields({
  workspaceId,
  settings,
  saved,
  onSaved,
  onReload,
}: {
  workspaceId: string;
  settings: Tagged<KegSettings>;
  saved: boolean;
  onSaved: (saved: boolean) => void;
  onReload: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const [text, setText] = useState(settings.value.aging_days.join(', '));
  const [wrong, setWrong] = useState(false);
  const [stale, setStale] = useState(false);
  const send = () => {
    const days = text
      .split(/[\s,;]+/)
      .filter((part) => part)
      .map(Number);
    const valid = days.length > 0 && days.every((day) => Number.isInteger(day));
    setWrong(!valid);
    onSaved(false);
    if (!valid) return;
    void submit.save(
      () => updateKegSettings(workspaceId, settings, { aging_days: days }),
      () => {
        onSaved(true);
        onReload();
      },
      () => setStale(true),
    );
  };
  return (
    <>
      {saved && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {stale && <StaleDraft onLoad={onReload} />}
      <FormFrame title={t('ui.keg_tracking.settings')} submit={submit} onSubmit={send}>
        <TextField
          label={t('ui.keg_tracking.aging_days')}
          description={t('ui.keg_tracking.aging_hint')}
          value={text}
          onChange={setText}
          maxLength={60}
          isRequired
          isInvalid={wrong || undefined}
          validationBehavior="aria"
          errorMessage={wrong ? t('ui.purchasing.error_field') : undefined}
        />
      </FormFrame>
    </>
  );
}

/** The age bands of the kegs at the customers. */
export function KegSettingsForm({ workspaceId }: { workspaceId: string }) {
  const [saved, setSaved] = useState(false);
  const settings = useLoad(
    useCallback((signal: AbortSignal) => getKegSettings(workspaceId, signal), [workspaceId]),
  );
  if (settings.status !== 'ready') return <LoadState load={settings} />;
  return (
    <SettingsFields
      // A new version replaces the entries, also those of a stale draft.
      key={settings.data.etag}
      workspaceId={workspaceId}
      settings={settings.data}
      saved={saved}
      onSaved={setSaved}
      onReload={settings.reload}
    />
  );
}
