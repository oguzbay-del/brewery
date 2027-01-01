import { useCallback, useId, useState } from 'react';
import { ApiError } from '../api/errors';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, TextField } from '../kit';
import { Input, Label } from '../kit/Elements/Elements';
import { useLoad, useSubmit } from './hooks';
import {
  getKegSettings,
  importKegs,
  updateKegSettings,
  type KegSettings,
  type Tagged,
} from './operationsApi';
import { FormFrame, LoadState, StaleDraft, WriteError } from './parts';
import type { Translate } from './support';

/** The line and the column that the server refused: `/csv/{line}/{column}`. */
function csvProblem(error: unknown, t: Translate): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const places = error.errors.flatMap((issue) => {
    const found = /^\/csv\/(\d+)(?:\/([a-z_]+))?/.exec(issue.field);
    if (!found) return [];
    return [
      found[2]
        ? t('ui.keg_tracking.csv_cell', { line: found[1] ?? '', column: found[2] })
        : t('ui.keg_tracking.csv_line', { line: found[1] ?? '' }),
    ];
  });
  return places.length > 0
    ? t('ui.keg_tracking.csv_error', { places: places.join(', ') })
    : undefined;
}

/** The text of a CSV file. Excel on Windows saves a Turkish "CSV" as windows-1254, not as UTF-8. */
async function readCsv(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1254').decode(bytes);
  }
}

/** Imports the kegs that exist, with their opening balance. The file is checked before it is saved. */
export function KegImportForm({ workspaceId }: { workspaceId: string }) {
  const t = useTranslate();
  const inputId = useId();
  const submit = useSubmit();
  const [file, setFile] = useState<{ name: string; csv: string } | null>(null);
  const [checked, setChecked] = useState<number | null>(null);
  const [created, setCreated] = useState<number | null>(null);
  const send = async (dryRun: boolean) => {
    if (!file) return;
    const body = { csv: file.csv, dry_run: dryRun };
    const done = await submit.run(() => importKegs(workspaceId, body, submit.keyFor(body)));
    if (!done) return;
    if (dryRun) {
      setChecked(done.value.rows);
    } else {
      setCreated(done.value.created);
      setFile(null);
      setChecked(null);
    }
  };
  return (
    <section className="trade-form" aria-label={t('ui.keg_tracking.import')}>
      <p className="trade-muted">{t('ui.keg_tracking.import_hint')}</p>
      <p className="trade-muted">{t('ui.keg_tracking.import_columns')}</p>
      <div className="trade-actions">
        <Label htmlFor={inputId}>{t('ui.keg_tracking.csv_file')}</Label>
        <Input
          id={inputId}
          type="file"
          accept=".csv,text/csv"
          // After a lost answer the same file must go again with the same key.
          disabled={submit.busy || submit.unknown}
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            event.target.value = '';
            if (!chosen) return;
            setChecked(null);
            setCreated(null);
            void readCsv(chosen).then((csv) => setFile({ name: chosen.name, csv }));
          }}
        />
        {file && <span>{file.name}</span>}
      </div>
      <WriteError
        error={submit.error}
        refusedText={csvProblem(submit.error, t)}
        unknownText={t('ui.sales.unknown_once')}
      />
      {checked !== null && (
        <Callout
          tone="info"
          role="status"
          title={t('ui.keg_tracking.import_checked', { count: checked })}
        />
      )}
      {created !== null && (
        <Callout
          tone="success"
          role="status"
          title={t('ui.keg_tracking.import_done', { count: created })}
        />
      )}
      {file && (
        <div className="trade-actions">
          {checked === null ? (
            <Button isDisabled={submit.busy} onPress={() => void send(true)}>
              {t('ui.keg_tracking.check_file')}
            </Button>
          ) : (
            <Button isDisabled={submit.busy} onPress={() => void send(false)}>
              {t('ui.keg_tracking.import_save')}
            </Button>
          )}
        </div>
      )}
    </section>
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
