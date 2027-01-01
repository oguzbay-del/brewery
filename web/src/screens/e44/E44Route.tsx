import { useCallback, useEffect, useMemo, useState } from 'react';
import { withUnit } from '../../i18n/numbers';
import { ApiError } from '../../api/errors';
import { getContainer, printLabels, type Container, type PaperSize } from '../../containers/api';
import { resolveLocale } from '../../i18n/catalog';
import { Button } from '../../kit';
import { E44Screen, type E44Field, type E44ScreenState } from './E44Screen';
import { e44Text, type E44RouteText } from './text';
import { TextLink } from '../../kit/Elements/Elements';

export interface E44RouteProps {
  workspaceId: string;
  containerId: string;
  /** Module access: printing needs write access to the Production module. */
  canWrite: boolean;
  locale?: 'tr' | 'en';
  /** The page size of the label sheet. The default follows the browser region. */
  paper?: PaperSize;
  /** Saves the label PDF. Tests replace it. */
  onDownload?: (blob: Blob, name: string) => void;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; container: Container }
  | { kind: 'failed'; status: number | null };

type Print = 'idle' | 'printing' | 'done' | 'failed' | 'forbidden';

/** US and Canada use US Letter. Other regions use A4. */
export function defaultPaper(language: string | undefined): PaperSize {
  return /-(US|CA)$/i.test(language ?? '') ? 'letter' : 'a4';
}

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Maps the container record to label fields. The values come from the server unchanged. */
export function labelFields(
  container: Container,
  text: E44RouteText,
  locale: 'tr' | 'en',
): E44Field[] {
  const volume = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(
    container.volume_l,
  );
  const updated = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const fields: E44Field[] = [
    { id: 'serial', label: text.serial, value: container.serial_number },
    { id: 'package_type', label: text.packageType, value: container.package_type_name },
    { id: 'package_kind', label: text.packageKind, value: container.package_kind },
    { id: 'volume', label: text.volume, value: withUnit(volume, 'L') },
    {
      id: 'status',
      label: text.status,
      value: text.statuses[container.status] ?? container.status,
    },
  ];
  if (container.last_lot_id) {
    fields.push({ id: 'last_lot', label: text.lastLot, value: container.last_lot_id });
  }
  const changed = new Date(container.updated_at);
  if (!Number.isNaN(changed.getTime())) {
    fields.push({ id: 'updated', label: text.updated, value: updated.format(changed) });
  }
  return fields;
}

/**
 * E44 / pane-lb: label information of one keg, with an explicit print action (label_print).
 * The key resets the load and print state when the workspace or the container changes, so
 * the label of the previous container can never be shown or printed for the new route.
 */
export function E44Route(props: E44RouteProps) {
  return <E44RouteBody key={`${props.workspaceId}/${props.containerId}`} {...props} />;
}

function E44RouteBody({
  workspaceId,
  containerId,
  canWrite,
  locale = resolveLocale(),
  paper = defaultPaper(globalThis.navigator?.language),
  onDownload = downloadBlob,
}: E44RouteProps) {
  const text = e44Text(locale);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [print, setPrint] = useState<Print>('idle');

  useEffect(() => {
    const controller = new AbortController();
    getContainer(workspaceId, containerId, controller.signal).then(
      (detail) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', container: detail.container });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      },
    );
    return () => controller.abort();
  }, [workspaceId, containerId, attempt]);

  const retry = useCallback(() => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  // Printing issues new codes on the server, so it runs only when the user presses the button.
  const onPrint = useCallback(() => {
    if (load.kind !== 'ready') return;
    setPrint('printing');
    printLabels(workspaceId, [load.container.id], paper).then(
      (blob) => {
        onDownload(blob, `label-${load.container.serial_number}.pdf`);
        setPrint('done');
      },
      (error: unknown) => {
        setPrint(error instanceof ApiError && error.status === 403 ? 'forbidden' : 'failed');
      },
    );
  }, [load, workspaceId, paper, onDownload]);

  const fields = useMemo(
    () => (load.kind === 'ready' ? labelFields(load.container, text, locale) : []),
    [load, text, locale],
  );

  let state: E44ScreenState | undefined;
  if (load.kind === 'loading') state = { kind: 'loading', title: text.loadingTitle };
  else if (load.kind === 'failed') {
    if (load.status === 403) state = { kind: 'forbidden', title: text.forbiddenTitle };
    else if (load.status === 404) state = { kind: 'empty', title: text.notFoundTitle };
    else {
      state = {
        kind: 'error',
        title: text.errorTitle,
        action: (
          <Button variant="secondary" onPress={retry}>
            {text.retry}
          </Button>
        ),
      };
    }
  }

  const printNotice =
    print === 'failed'
      ? { title: text.printErrorTitle }
      : print === 'forbidden'
        ? { title: text.printForbiddenTitle }
        : print === 'done'
          ? { title: text.printDoneTitle }
          : { title: text.printNoticeTitle, body: text.printNoticeBody };

  return (
    <>
      <p>
        <TextLink href="#/containers">{text.backToContainers}</TextLink>
      </p>
      <E44Screen
        title={text.title}
        description={text.description}
        state={state}
        fieldsLabel={text.fieldsLabel}
        fields={fields}
        printNotice={printNotice}
        printLabel={print === 'printing' ? text.printingLabel : text.printLabel}
        onPrint={onPrint}
        isPrinting={print === 'printing'}
        canPrint={canWrite && load.kind === 'ready'}
      />
    </>
  );
}
