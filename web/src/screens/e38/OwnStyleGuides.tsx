import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/errors';
import { formatGravity } from '../../i18n/numbers';
import {
  Button,
  Callout,
  DataTable,
  Dialog,
  NumberField,
  SelectField,
  StateView,
  TextField,
  type DataTableColumn,
} from '../../kit';
import { Form, Heading, Input, Label } from '../../kit/Elements/Elements';
import { listGuideStyles, listStyleGuides } from '../../recipes/style-comparison/api';
import {
  createStyle,
  createStyleGuide,
  deleteStyle,
  deleteStyleGuide,
  importStyleGuide,
  updateStyle,
  updateStyleGuide,
  type Style,
  type StyleGuide,
  type StyleInput,
} from './api';
import { useOwnGuideText, type OwnGuideText } from './ownText';
import { range } from './ranges';
import { StyleForm } from './StyleForm';
import { e38Text } from './text';

export interface OwnStyleGuidesProps {
  workspaceId: string;
  /** Permission `recipe.edit`. */
  canWrite: boolean;
}

type Load<T> = { kind: 'loading' | 'error' } | { kind: 'ready'; items: T[] };
type Feedback = { tone: 'success' | 'warning' | 'error'; title: string };

const NEW = 'new';
const MAX_FILE_BYTES = 1024 * 1024;

function errorText(error: unknown, text: OwnGuideText): string {
  if (!(error instanceof ApiError)) return text.failed;
  if (error.status === 403) return text.forbidden;
  if (error.status === 404 || error.status === 412) return text.stale;
  if (error.status === 409) return text.inUse;
  if (error.status === 413) return text.tooLarge;
  const issue = error.errors[0];
  if (error.status !== 422 || !issue) return text.failed;
  if (issue.field === '/content') return text.badFile;
  const inFile = /^\/styles\/(\d+)\//.exec(issue.field);
  if (inFile) return text.badFileStyle(Number(inFile[1]) + 1);
  if (issue.code === 'min_over_max') return text.minOverMax;
  return text.invalid;
}

/** The own style guides of the workspace (E38): create, import, change and delete. */
export function OwnStyleGuides({ workspaceId, canWrite }: OwnStyleGuidesProps) {
  const text = useOwnGuideText();
  const [load, setLoad] = useState<Load<StyleGuide>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listStyleGuides(workspaceId, controller.signal).then(
      (guides) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'ready', items: guides.filter((guide) => guide.source === 'user') });
      },
      () => {
        if (!controller.signal.aborted) setLoad({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  /** Runs one write, shows its result and reads the lists again. */
  async function run(write: () => Promise<Feedback>): Promise<boolean> {
    setIsBusy(true);
    setFeedback(null);
    try {
      setFeedback(await write());
      setAttempt((value) => value + 1);
      return true;
    } catch (error) {
      setFeedback({ tone: 'error', title: errorText(error, text) });
      if (error instanceof ApiError && (error.status === 404 || error.status === 412)) {
        setAttempt((value) => value + 1);
      }
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  const items = load.kind === 'ready' ? load.items : [];
  const guide = items.find((item) => item.id === picked) ?? (canWrite ? null : (items[0] ?? null));

  return (
    <section className="e38-own" aria-label={e38Text().tabOwn}>
      <p className="e38-own__hint">{text.hint}</p>
      {load.kind === 'loading' && <StateView kind="loading" title={text.loading} />}
      {load.kind === 'error' && (
        <StateView
          kind="error"
          title={text.loadError}
          action={
            <Button
              variant="secondary"
              onPress={() => {
                setLoad({ kind: 'loading' });
                setAttempt((value) => value + 1);
              }}
            >
              {text.retry}
            </Button>
          }
        />
      )}
      {items.length > 0 && (
        <SelectField
          label={text.picker}
          value={guide?.id ?? NEW}
          isDisabled={isBusy}
          options={[
            ...(canWrite ? [{ value: NEW, label: text.newGuide }] : []),
            ...items.map((item) => ({
              value: item.id,
              label: item.year ? `${item.name} (${item.year})` : item.name,
            })),
          ]}
          onChange={(value) => {
            setFeedback(null);
            setPicked(value === NEW ? null : value);
          }}
        />
      )}
      {feedback && <Callout tone={feedback.tone} title={feedback.title} />}
      {load.kind === 'ready' && items.length === 0 && !canWrite && (
        <StateView kind="empty" title={text.none} />
      )}
      {load.kind === 'ready' && canWrite && (
        <GuideForm
          key={guide ? `${guide.id}-${guide.version}` : NEW}
          workspaceId={workspaceId}
          guide={guide}
          text={text}
          isBusy={isBusy}
          run={run}
          onPick={setPicked}
        />
      )}
      {guide && (
        <GuideStyles
          key={guide.id}
          workspaceId={workspaceId}
          guide={guide}
          attempt={attempt}
          canWrite={canWrite}
          text={text}
          isBusy={isBusy}
          run={run}
        />
      )}
    </section>
  );
}

type Run = (write: () => Promise<Feedback>) => Promise<boolean>;

interface GuideFormProps {
  workspaceId: string;
  /** The guide to change. Without it the form creates a guide. */
  guide: StyleGuide | null;
  text: OwnGuideText;
  isBusy: boolean;
  run: Run;
  onPick: (guideId: string | null) => void;
}

function GuideForm({ workspaceId, guide, text, isBusy, run, onPick }: GuideFormProps) {
  const [name, setName] = useState(guide?.name ?? '');
  const [year, setYear] = useState<number | null>(guide?.year ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [nameMissing, setNameMissing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  // One key for each set of values, so that a repeated press does not make a second guide.
  const key = useRef<string | null>(null);

  function change(update: () => void): void {
    key.current = null;
    setNameMissing(false);
    update();
  }

  async function write(): Promise<Feedback> {
    const body = { name: name.trim(), year };
    if (guide) {
      await updateStyleGuide(workspaceId, guide, body);
      return { tone: 'success', title: text.saved };
    }
    key.current ??= crypto.randomUUID();
    if (!file) {
      onPick((await createStyleGuide(workspaceId, body, key.current)).id);
      return { tone: 'success', title: text.created };
    }
    if (file.size > MAX_FILE_BYTES) throw new ApiError(413, null);
    const content = await file.text();
    const result = await importStyleGuide(workspaceId, { ...body, content }, key.current);
    onPick(result.guide.id);
    const title = text.imported(result.style_count);
    return result.incomplete.length === 0
      ? { tone: 'success', title }
      : { tone: 'warning', title: `${title} ${text.incomplete(result.incomplete.join(', '))}` };
  }

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!name.trim()) {
      setNameMissing(true);
      return;
    }
    void run(write);
  }

  return (
    <Form className="e38-own__form" onSubmit={submit}>
      <Heading level={2}>{guide ? guide.name : text.newGuide}</Heading>
      <div className="e38-own__fields">
        <TextField
          label={text.guideName}
          value={name}
          maxLength={200}
          isDisabled={isBusy}
          isInvalid={nameMissing}
          errorMessage={text.nameNeeded}
          onChange={(value) => change(() => setName(value))}
        />
        <NumberField
          label={text.year}
          minValue={1900}
          maxValue={2200}
          formatOptions={{ useGrouping: false, maximumFractionDigits: 0 }}
          value={year ?? NaN}
          isDisabled={isBusy}
          onChange={(value) => change(() => setYear(Number.isNaN(value) ? null : value))}
        />
      </div>
      {!guide && (
        <div>
          <Label>
            {text.file}
            <Input
              type="file"
              accept=".json,.beerjson"
              disabled={isBusy}
              onChange={(event) => {
                const next = event.target.files?.[0] ?? null;
                change(() => setFile(next));
              }}
            />
          </Label>
          <p className="e38-own__hint">{text.fileHint}</p>
        </div>
      )}
      <div className="e38-own__actions">
        <Button variant={guide ? 'secondary' : 'primary'} type="submit" isDisabled={isBusy}>
          {guide ? text.saveGuide : text.createGuide}
        </Button>
        {guide && (
          <Button variant="destructive" isDisabled={isBusy} onPress={() => setIsDeleting(true)}>
            {text.deleteGuide}
          </Button>
        )}
      </div>
      {guide && isDeleting && (
        <Dialog
          variant="confirmation"
          title={text.deleteGuideTitle}
          cancelLabel={text.cancel}
          confirmLabel={text.deleteGuide}
          isOpen
          onOpenChange={setIsDeleting}
          onConfirm={() =>
            void run(async () => {
              await deleteStyleGuide(workspaceId, guide);
              onPick(null);
              return { tone: 'success', title: text.deleted };
            })
          }
        >
          <p>{guide.name}</p>
          <p>{text.deleteGuideBody}</p>
        </Dialog>
      )}
    </Form>
  );
}

interface GuideStylesProps {
  workspaceId: string;
  guide: StyleGuide;
  /** A new number reads the styles again. */
  attempt: number;
  canWrite: boolean;
  text: OwnGuideText;
  isBusy: boolean;
  run: Run;
}

function GuideStyles({
  workspaceId,
  guide,
  attempt,
  canWrite,
  text,
  isBusy,
  run,
}: GuideStylesProps) {
  const metrics = e38Text();
  const [load, setLoad] = useState<Load<Style>>({ kind: 'loading' });
  const [retry, setRetry] = useState(0);
  /** `null`: the form is closed. `new`: the form adds a style. */
  const [editing, setEditing] = useState<Style | typeof NEW | null>(null);
  const [deleting, setDeleting] = useState<Style | null>(null);
  const key = useRef<{ body: string; id: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listGuideStyles(workspaceId, guide.id, controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', items });
      },
      () => {
        if (!controller.signal.aborted) setLoad({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, guide.id, attempt, retry]);

  const rows = load.kind === 'ready' ? load.items : [];
  // After a conflict the list has the new version, and the form starts again from it.
  const openStyle =
    editing === null || editing === NEW
      ? null
      : (rows.find((row) => row.id === editing.id) ?? editing);

  async function save(body: StyleInput): Promise<void> {
    const done = await run(async () => {
      if (openStyle) {
        await updateStyle(workspaceId, openStyle, body);
      } else {
        const bodyText = JSON.stringify(body);
        if (key.current?.body !== bodyText) {
          key.current = { body: bodyText, id: crypto.randomUUID() };
        }
        await createStyle(workspaceId, guide.id, body, key.current.id);
        key.current = null;
      }
      return { tone: 'success', title: text.saved };
    });
    if (done) setEditing(null);
  }

  const columns: DataTableColumn<Style>[] = [
    { id: 'name', header: metrics.style, isRowHeader: true, render: (row) => row.name },
    { id: 'code', header: text.code, render: (row) => row.code ?? '' },
    {
      id: 'og',
      header: metrics.og,
      numeric: true,
      render: (row) => range(row.og_min_sg, row.og_max_sg, formatGravity),
    },
    {
      id: 'fg',
      header: metrics.fg,
      numeric: true,
      render: (row) => range(row.fg_min_sg, row.fg_max_sg, formatGravity),
    },
    {
      id: 'ibu',
      header: metrics.ibu,
      numeric: true,
      render: (row) => range(row.ibu_min, row.ibu_max),
    },
    {
      id: 'srm',
      header: metrics.srm,
      numeric: true,
      render: (row) => range(row.srm_min, row.srm_max),
    },
    {
      id: 'abv',
      header: metrics.abv,
      numeric: true,
      render: (row) => range(row.abv_min_pct, row.abv_max_pct),
    },
    {
      id: 'co2',
      header: metrics.co2,
      numeric: true,
      render: (row) => range(row.co2_min_vols, row.co2_max_vols),
    },
  ];
  if (canWrite) {
    columns.push({
      id: 'actions',
      header: text.actions,
      render: (row) => (
        <div className="e38-own__actions">
          <Button
            variant="secondary"
            aria-label={text.editNamed(row.name)}
            isDisabled={isBusy}
            onPress={() => setEditing(row)}
          >
            {text.edit}
          </Button>
          <Button
            variant="secondary"
            aria-label={text.removeNamed(row.name)}
            isDisabled={isBusy}
            onPress={() => setDeleting(row)}
          >
            {text.remove}
          </Button>
        </div>
      ),
    });
  }

  return (
    <>
      <Heading level={2}>{text.styles}</Heading>
      {load.kind === 'loading' && <StateView kind="loading" title={metrics.loading} />}
      {load.kind === 'error' && (
        <StateView
          kind="error"
          title={text.loadError}
          action={
            <Button variant="secondary" onPress={() => setRetry((value) => value + 1)}>
              {text.retry}
            </Button>
          }
        />
      )}
      {load.kind === 'ready' && (
        <DataTable
          aria-label={text.styles}
          columns={columns}
          rows={rows}
          emptyState={<StateView kind="empty" title={text.noStyles} />}
        />
      )}
      {canWrite && editing === null && load.kind === 'ready' && (
        <div className="e38-own__actions">
          <Button variant="secondary" isDisabled={isBusy} onPress={() => setEditing(NEW)}>
            {text.addStyle}
          </Button>
        </div>
      )}
      {canWrite && editing !== null && (
        <StyleForm
          key={openStyle ? `${openStyle.id}-${openStyle.version}` : NEW}
          style={openStyle}
          text={text}
          metrics={metrics}
          isBusy={isBusy}
          onSubmit={(body) => void save(body)}
          onCancel={() => setEditing(null)}
        />
      )}
      {deleting && (
        <Dialog
          variant="confirmation"
          title={text.deleteStyleTitle}
          cancelLabel={text.cancel}
          confirmLabel={text.remove}
          isOpen
          onOpenChange={(open) => {
            if (!open) setDeleting(null);
          }}
          onConfirm={() => {
            void run(async () => {
              await deleteStyle(workspaceId, deleting);
              if (editing !== NEW && editing?.id === deleting.id) setEditing(null);
              return { tone: 'success', title: text.deleted };
            });
          }}
        >
          <p>{deleting.name}</p>
        </Dialog>
      )}
    </>
  );
}
