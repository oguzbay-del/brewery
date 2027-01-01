import { useId, useState } from 'react';
import { ApiError } from '../api/errors';
import { useTranslate } from '../i18n/useText';
import { Button, Callout } from '../kit';
import { Input, Label } from '../kit/Elements/Elements';
import { useSubmit } from './hooks';
import { WriteError } from './parts';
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

/** Imports the rows of a CSV file. The server checks the file before it saves the rows. */
export function CsvImportForm({
  texts,
  send: write,
}: {
  /** The start of the text keys: `import`, `import_hint`, `import_columns` and the results. */
  texts: 'ui.keg_tracking' | 'ui.customer';
  send: (
    body: { csv: string; dry_run: boolean },
    idempotencyKey: string,
  ) => Promise<{ rows: number; created: number }>;
}) {
  const t = useTranslate();
  const inputId = useId();
  const submit = useSubmit();
  const [file, setFile] = useState<{ name: string; csv: string } | null>(null);
  const [checked, setChecked] = useState<number | null>(null);
  const [created, setCreated] = useState<number | null>(null);
  const send = async (dryRun: boolean) => {
    if (!file) return;
    const body = { csv: file.csv, dry_run: dryRun };
    const done = await submit.run(() => write(body, submit.keyFor(body)));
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
    <section className="trade-form" aria-label={t(`${texts}.import`)}>
      <p className="trade-muted">{t(`${texts}.import_hint`)}</p>
      <p className="trade-muted">{t(`${texts}.import_columns`)}</p>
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
          title={t(`${texts}.import_checked`, { count: checked })}
        />
      )}
      {created !== null && (
        <Callout
          tone="success"
          role="status"
          title={t(`${texts}.import_done`, { count: created })}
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
              {t(`${texts}.import_save`)}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
