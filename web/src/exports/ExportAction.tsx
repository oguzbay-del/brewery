import { useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../api/errors';
import { Button, Callout, SegmentedControl } from '../kit';
import { createExport, getExport, isFinished, type ExportJob, type ExportScope } from './api';
import { exportText } from './text';
import './exports.css';
import { Form, Heading, Input, Label, TextLink } from '../kit/Elements/Elements';

/** Formats the concept offers per scope (Ayarlar › Veri ve yedekleme; plan › Kişisel veri). */
const DEFAULT_FORMATS: Record<ExportScope, readonly string[]> = {
  recipe: ['beerxml', 'beerjson'],
  batch: ['csv'],
  workspace: ['zip'],
};

export interface ExportActionProps {
  workspaceId: string;
  scope: ExportScope;
  /** The recipe or batch; not used for the full export. */
  scopeId?: string;
  /** Formats to offer; the first one is selected. */
  formats?: readonly string[];
  /** Wait between two status reads, ms. */
  pollIntervalMs?: number;
  /** Status reads before the screen stops waiting. */
  maxPolls?: number;
}

type Phase =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'done'; job: ExportJob }
  | { kind: 'message'; tone: 'warning' | 'error'; text: string };

function hasIssue(error: ApiError, code: string): boolean {
  return error.code === code || error.errors.some((issue) => issue.code === code);
}

/** Local day start or end as an RFC 3339 time (`from` and `to` of a batch export). */
function dayBound(date: string, end: boolean): string | undefined {
  if (!date) return undefined;
  const local = new Date(`${date}T${end ? '23:59:59.999' : '00:00:00'}`);
  return Number.isNaN(local.getTime()) ? undefined : local.toISOString();
}

/**
 * Starts an export job (`export_create`), waits for the worker (`export_get`) and shows the
 * download link. The server writes the file; the browser only follows the link.
 */
export function ExportAction({
  workspaceId,
  scope,
  scopeId,
  formats = DEFAULT_FORMATS[scope],
  pollIntervalMs = 2000,
  maxPolls = 60,
}: ExportActionProps) {
  const text = exportText();
  const headingId = useId();
  const fromId = useId();
  const toId = useId();
  const [format, setFormat] = useState(formats[0] ?? '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const run = useRef<AbortController | null>(null);

  useEffect(() => () => run.current?.abort(), []);

  function finish(job: ExportJob) {
    if (job.status === 'done' && job.download) setPhase({ kind: 'done', job });
    else if (job.status === 'expired')
      setPhase({ kind: 'message', tone: 'warning', text: text.expired });
    else setPhase({ kind: 'message', tone: 'error', text: text.failed });
  }

  async function start() {
    const fromTime = scope === 'batch' ? dayBound(from, false) : undefined;
    const toTime = scope === 'batch' ? dayBound(to, true) : undefined;
    if (fromTime && toTime && fromTime > toTime) {
      setPhase({ kind: 'message', tone: 'error', text: text.dateOrder });
      return;
    }
    run.current?.abort();
    const controller = new AbortController();
    run.current = controller;
    setPhase({ kind: 'working' });
    try {
      let job = await createExport(
        workspaceId,
        {
          scope,
          format,
          ...(scopeId ? { scope_id: scopeId } : {}),
          ...(fromTime ? { from: fromTime } : {}),
          ...(toTime ? { to: toTime } : {}),
        },
        controller.signal,
      );
      for (let n = 0; !isFinished(job) && n < maxPolls; n += 1) {
        await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
        if (controller.signal.aborted) return;
        job = await getExport(workspaceId, job.id, controller.signal);
      }
      if (controller.signal.aborted) return;
      if (isFinished(job)) finish(job);
      else setPhase({ kind: 'message', tone: 'warning', text: text.stillWorking });
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      let message = text.error;
      if (error instanceof ApiError) {
        if (hasIssue(error, 'step_up_required')) message = text.stepUp;
        else if (error.status === 429) message = text.oncePerDay;
        else if (error.status === 403) message = text.forbidden;
      }
      setPhase({ kind: 'message', tone: 'error', text: message });
    }
  }

  const working = phase.kind === 'working';

  return (
    <section className="export-action" aria-labelledby={headingId}>
      <Heading level={2} id={headingId}>
        {text.title[scope]}
      </Heading>
      <p className="export-action__description">{text.description[scope]}</p>
      <Form
        className="export-action__form"
        onSubmit={(event) => {
          event.preventDefault();
          void start();
        }}
      >
        {formats.length > 1 && (
          <SegmentedControl
            label={text.format}
            options={formats.map((value) => ({ value, label: text.formats[value] ?? value }))}
            value={format}
            onChange={setFormat}
            isDisabled={working}
          />
        )}
        {scope === 'batch' && (
          <div className="export-action__dates">
            <Label htmlFor={fromId}>
              {text.from}
              <Input
                id={fromId}
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
            </Label>
            <Label htmlFor={toId}>
              {text.to}
              <Input
                id={toId}
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
              />
            </Label>
          </div>
        )}
        <div>
          <Button variant="secondary" type="submit" isDisabled={working}>
            {text.start}
            {formats.length === 1 ? ` (${text.formats[format] ?? format})` : ''}
          </Button>
        </div>
      </Form>
      {working && (
        <p className="export-action__status" role="status">
          {text.queued}
        </p>
      )}
      {phase.kind === 'done' && phase.job.download && (
        <Callout tone="success" title={text.ready}>
          <p>
            <TextLink href={phase.job.download.url} download rel="noopener">
              {text.download}
            </TextLink>
          </p>
          <p>{text.linkExpires(new Date(phase.job.download.expires_at).toLocaleString())}</p>
        </Callout>
      )}
      {phase.kind === 'message' && <Callout tone={phase.tone} title={phase.text} />}
    </section>
  );
}
