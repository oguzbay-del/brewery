import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import {
  Button,
  Callout,
  DataTable,
  I18nProvider,
  NumberField,
  SegmentedControl,
  type DataTableColumn,
} from '../../kit';
import type { Locale } from '../../i18n/catalog';
import { useLocale } from '../../i18n/locale';
import {
  adjustRecipeVersion,
  getVersionWithEtag,
  saveProposedAmounts,
  type AdjustLine,
  type AdjustResult,
  type AdjustTargetKind,
  type VersionWithEtag,
} from './api';
import { targetAdjustText } from './text';
import './targetAdjust.css';
import { DescList, Detail, Form, Heading, Term } from '../../kit/Elements/Elements';

export interface TargetAdjustPanelProps {
  workspaceId: string;
  versionId: string;
  /** Called after the proposed amounts are saved in the draft. */
  onSaved?: () => void;
}

interface Row {
  id: string;
  name: string;
  current: string;
  proposed: string;
}

const TARGETS: AdjustTargetKind[] = ['og', 'ibu', 'color'];

/** A specific gravity always has three decimals (tasarim-sistemi: "1.048"). */
const SG_FORMAT = { minimumFractionDigits: 3, maximumFractionDigits: 3 };

/** Display format only: the server values are not changed or sent back. */
function formatNumber(locale: Locale, value: number, options: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(locale, options).format(value);
}

function lineName(line: AdjustLine | undefined): string {
  return typeof line?.name === 'string' ? line.name : '';
}

function lineAmount(locale: Locale, line: AdjustLine | undefined, unit: string): string {
  const amount = line?.amount_kg;
  return typeof amount === 'number'
    ? // A non-breaking space keeps the unit with its number (tasarim-sistemi).
      `${formatNumber(locale, amount, { maximumFractionDigits: 3 })}\u00a0${unit}`
    : '';
}

/**
 * "Adjust to target" (plan: Tarif editörü, Hedefle ayarlama; concept `pane-ed`). The server
 * (`recipe_version_adjust`) proposes the amounts; the user saves them in the draft with
 * `recipe_version_update`. The browser does not calculate.
 */
export function TargetAdjustPanel({ workspaceId, versionId, onSaved }: TargetAdjustPanelProps) {
  const locale = useLocale();
  const text = targetAdjustText();
  const headingId = useId();
  const [target, setTarget] = useState<AdjustTargetKind>('og');
  const [value, setValue] = useState<number | null>(null);
  const [valueError, setValueError] = useState<string>();
  const [result, setResult] = useState<AdjustResult | null>(null);
  const [current, setCurrent] = useState<VersionWithEtag | null>(null);
  const [busy, setBusy] = useState<'preview' | 'save' | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const request = useRef(0);

  const loadVersion = useCallback(
    (signal?: AbortSignal) =>
      getVersionWithEtag(workspaceId, versionId, signal).then((loaded) => {
        if (!signal?.aborted) setCurrent(loaded);
      }),
    [workspaceId, versionId],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadVersion(controller.signal).catch(() => {
      // The preview still works; saving then reports the problem.
    });
    return () => {
      controller.abort();
      request.current += 1;
    };
  }, [loadVersion]);

  const reset = useCallback(() => {
    request.current += 1;
    setBusy(null);
    setResult(null);
    setMessage(null);
  }, []);

  const preview = useCallback(() => {
    setValueError(undefined);
    setMessage(null);
    if (value === null || !Number.isFinite(value)) {
      setValueError(text.valueRequired);
      return;
    }
    const id = ++request.current;
    setBusy('preview');
    adjustRecipeVersion(workspaceId, versionId, { target, value })
      .then((next) => {
        if (request.current === id) setResult(next);
      })
      .catch((error: unknown) => {
        if (request.current !== id) return;
        const status = error instanceof ApiError ? error.status : null;
        if (status === 422) setValueError(text.valueRange);
        else if (status === 403 || status === 404) setValueError(text.forbidden);
        else setValueError(text.previewError);
      })
      .finally(() => {
        if (request.current === id) setBusy(null);
      });
  }, [value, target, workspaceId, versionId, text]);

  const save = useCallback(() => {
    if (!result || !current) return;
    const id = ++request.current;
    setBusy('save');
    setMessage(null);
    saveProposedAmounts(workspaceId, versionId, current, result)
      .then(() => loadVersion())
      .then(() => {
        if (request.current !== id) return;
        setResult(null);
        setMessage({ tone: 'success', text: text.saved });
        onSaved?.();
      })
      .catch((error: unknown) => {
        if (request.current !== id) return;
        const status = error instanceof ApiError ? error.status : null;
        setMessage({
          tone: 'error',
          text: status === 412 || status === 409 ? text.conflict : text.saveError,
        });
      })
      .finally(() => {
        if (request.current === id) setBusy(null);
      });
  }, [result, current, workspaceId, versionId, loadVersion, onSaved, text]);

  const rows = useMemo<Row[]>(() => {
    if (!result) return [];
    const base = current?.version;
    const out: Row[] = [];
    result.fermentables.forEach((line, index) => {
      out.push({
        id: `fermentables-${index}`,
        name: lineName(line) || `${text.fermentables} ${index + 1}`,
        current: lineAmount(locale, base?.fermentables?.[index], text.kg),
        proposed: lineAmount(locale, line, text.kg),
      });
    });
    result.hops.forEach((line, index) => {
      out.push({
        id: `hops-${index}`,
        name: lineName(line) || `${text.hops} ${index + 1}`,
        current: lineAmount(locale, base?.hops?.[index], text.kg),
        proposed: lineAmount(locale, line, text.kg),
      });
    });
    return out;
  }, [result, current, locale, text]);

  const columns: DataTableColumn<Row>[] = [
    { id: 'name', header: text.name, isRowHeader: true, render: (row) => row.name },
    { id: 'current', header: text.current, numeric: true, render: (row) => row.current },
    { id: 'proposed', header: text.proposed, numeric: true, render: (row) => row.proposed },
  ];

  const isDraft = current?.version.status === 'draft';
  const summary = result?.summary;
  const range =
    result && result.color_min_srm !== null && result.color_max_srm !== null
      ? text.range(
          formatNumber(locale, result.color_min_srm, { maximumFractionDigits: 1 }),
          formatNumber(locale, result.color_max_srm, { maximumFractionDigits: 1 }),
        )
      : null;

  return (
    <section className="target-adjust" aria-labelledby={headingId}>
      <Heading level={2} id={headingId}>
        {text.title}
      </Heading>
      <p className="target-adjust__description">{text.description}</p>
      <Form
        className="target-adjust__form"
        onSubmit={(event) => {
          event.preventDefault();
          preview();
        }}
      >
        <SegmentedControl
          label={text.target}
          options={TARGETS.map((kind) => ({ value: kind, label: text.targets[kind] }))}
          value={target}
          onChange={(next) => {
            reset();
            setTarget(next as AdjustTargetKind);
            setValue(null);
            setValueError(undefined);
          }}
        />
        {/* The input reads and shows numbers in the application locale. */}
        <I18nProvider locale={locale}>
          <NumberField
            // A new target starts with its own number format.
            key={target}
            formatOptions={target === 'og' ? SG_FORMAT : undefined}
            label={text.valueLabel[target]}
            unit={text.units[target]}
            value={value ?? Number.NaN}
            onChange={(next) => {
              reset();
              setValueError(undefined);
              setValue(Number.isNaN(next) ? null : next);
            }}
            errorMessage={valueError}
            isInvalid={Boolean(valueError)}
          />
        </I18nProvider>
        <div>
          <Button variant="secondary" type="submit" isDisabled={busy !== null}>
            {busy === 'preview' ? text.previewing : text.preview}
          </Button>
        </div>
      </Form>

      {result && (
        <Callout
          tone={result.status === 'adjusted' ? (result.reached ? 'success' : 'warning') : 'info'}
          title={text.status[result.status]}
        >
          {result.status === 'adjusted' && !result.reached ? <p>{text.notReached}</p> : null}
          {range ? <p>{range}</p> : null}
        </Callout>
      )}

      {result && summary && (
        <DescList className="target-adjust__summary">
          {typeof summary.og_sg === 'number' && (
            <div>
              <Term>{text.summary.og_sg}</Term>
              <Detail>{formatNumber(locale, summary.og_sg, SG_FORMAT)}</Detail>
            </div>
          )}
          {typeof summary.ibu === 'number' && (
            <div>
              <Term>{text.summary.ibu}</Term>
              <Detail>{formatNumber(locale, summary.ibu, { maximumFractionDigits: 1 })}</Detail>
            </div>
          )}
          {typeof summary.color_srm === 'number' && (
            <div>
              <Term>{text.summary.color_srm}</Term>
              <Detail>
                {formatNumber(locale, summary.color_srm, { maximumFractionDigits: 1 })}
              </Detail>
            </div>
          )}
          {typeof summary.abv_pct === 'number' && (
            <div>
              <Term>{text.summary.abv_pct}</Term>
              <Detail>{formatNumber(locale, summary.abv_pct, { maximumFractionDigits: 1 })}</Detail>
            </div>
          )}
        </DescList>
      )}

      {result && result.status === 'adjusted' && (
        <>
          <DataTable aria-label={text.table} columns={columns} rows={rows} />
          {isDraft ? (
            <div>
              <Button variant="secondary" onPress={save} isDisabled={busy !== null}>
                {busy === 'save' ? text.saving : text.save}
              </Button>
            </div>
          ) : (
            <p className="target-adjust__note">{text.notDraft}</p>
          )}
        </>
      )}

      {message && (
        <p
          className={`target-adjust__message target-adjust__message--${message.tone}`}
          role={message.tone === 'error' ? 'alert' : 'status'}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}
