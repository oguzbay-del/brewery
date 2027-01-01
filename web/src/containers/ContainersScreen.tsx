import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../api/errors';
import { resolveLocale } from '../i18n/catalog';
import { useText, useTranslate } from '../i18n/useText';
import { ModuleWriteButton } from '../modules/ModuleGate';
import { containerLabelHash } from '../shell/screenLinks';
import { useWorkspace } from '../workspace/useWorkspace';
import {
  CONTAINER_STATUSES,
  createContainers,
  getContainer,
  listContainers,
  listPackageTypes,
  printLabels,
  retireContainer,
  scanResolve,
  type Container,
  type ContainerDetail,
  type ContainerList,
  type PackageType,
  type PaperSize,
} from './api';
import { KegCardEdit, KegCardFacts, KegMaintenance } from './KegCard';
import { useDetailNames } from './detailNames';
import { scanTexts } from './scanTexts';
import { StatusForm } from './StatusForm';
import './containers.css';
import {
  DescList,
  Detail as KitDetail,
  HeaderCell,
  Heading,
  Input,
  Label,
  List,
  ListItem,
  Option,
  PlainTable,
  SelectBox,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Term,
  TextLink,
} from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

const MODULE_ID = 'production';

type ScanState =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'not_found' }
  | { status: 'other' }
  | { status: 'error' }
  | { status: 'found'; container: Container; code: string; canChange: boolean };

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403 && error.code === 'forbidden';
}

function formatTime(value: string): string {
  return new Date(value).toLocaleString(resolveLocale(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function StatusBadge({ status }: { status: string }) {
  const t = useTranslate();
  return (
    <span className={`containers__badge containers__badge--${status}`}>
      {t(`ui.containers.status_${status}`)}
    </span>
  );
}

interface Permissions {
  /** Set when the API answered 403 `forbidden` for a manage action. Then the screen hides them. */
  manageDenied: boolean;
  onForbidden: () => void;
}

function EventRow({
  event,
  who,
}: {
  event: ContainerDetail['events'][number];
  /** The name of the user. `undefined` when the screen has no member list. */
  who?: string;
}) {
  const t = useTranslate();
  const label = t(`ui.containers.event_${event.event_type}`);
  const change =
    event.old_status || event.new_status
      ? ` (${event.old_status ? t(`ui.containers.status_${event.old_status}`) : '–'} → ${
          event.new_status ? t(`ui.containers.status_${event.new_status}`) : '–'
        })`
      : '';
  return (
    <TableRow>
      <TableCell>
        {label}
        {change}
      </TableCell>
      <TableCell>{event.note ?? ''}</TableCell>
      {who !== undefined && <TableCell>{who}</TableCell>}
      <TableCell>{formatTime(event.occurred_at)}</TableCell>
    </TableRow>
  );
}

function RetireForm({
  workspaceId,
  container,
  permissions,
  onDone,
}: {
  workspaceId: string;
  container: Container;
  permissions: Permissions;
  onDone: () => void;
}) {
  const noteLabel = useText('ui.containers.retire_note');
  const retireLabel = useText('ui.containers.retire');
  const failed = useText('ui.containers.action_error');
  const noteId = useId();
  const [note, setNote] = useState('');
  const [error, setError] = useState(false);

  if (permissions.manageDenied || container.status === 'retired') return null;

  const retire = (): void => {
    setError(false);
    retireContainer(workspaceId, container.id, note.trim()).then(onDone, (cause: unknown) => {
      if (isForbidden(cause)) permissions.onForbidden();
      else setError(true);
    });
  };

  return (
    <div className="containers__retire">
      <Label htmlFor={noteId}>{noteLabel}</Label>
      <Input id={noteId} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
      <ModuleWriteButton moduleId={MODULE_ID} onClick={retire}>
        {retireLabel}
      </ModuleWriteButton>
      {error && <p role="alert">{failed}</p>}
    </div>
  );
}

function Detail({
  workspaceId,
  id,
  permissions,
  onClose,
  onChanged,
}: {
  workspaceId: string;
  id: string;
  permissions: Permissions;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useTranslate();
  const title = useText('ui.containers.detail');
  const closeLabel = useText('ui.containers.close_detail');
  const loading = useText('ui.containers.loading');
  const failed = useText('ui.containers.error');
  const eventsTitle = useText('ui.containers.events');
  const eventsEmpty = useText('ui.containers.events_empty');
  const colEvent = useText('ui.containers.col_event');
  const colNote = useText('ui.containers.col_note');
  const colWhen = useText('ui.containers.col_when');
  const statusLabel = useText('ui.containers.status');
  const typeLabel = useText('ui.containers.package_type');
  const [state, setState] = useState<
    | { id: string; status: 'ready'; detail: ContainerDetail }
    | { id: string; status: 'error' }
    | null
  >(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getContainer(workspaceId, id, controller.signal).then(
      (detail) => {
        if (!controller.signal.aborted) setState({ id, status: 'ready', detail });
      },
      () => {
        if (!controller.signal.aborted) setState({ id, status: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, id, reload]);

  const workspace = useWorkspace();
  const codes = workspace.status === 'ready' ? workspace.permissions : undefined;
  const canManage =
    !permissions.manageDenied && (codes === undefined || codes.includes('container.manage'));
  const refresh = () => {
    setReload((value) => value + 1);
    onChanged();
  };

  const current = state?.id === id ? state : null;
  const loaded = current?.status === 'ready' ? current.detail : null;
  const { users, lotCode } = useDetailNames(workspaceId, loaded?.container.last_lot_id);
  const named = Object.keys(users).length > 0;
  // The history is newest first, so the first match is the latest one.
  const filled = loaded?.events.find((event) => event.event_type === 'fill');
  const cleaned = loaded?.events.find((event) => event.new_status === 'clean');
  const byUser = (userId: string | null | undefined) =>
    userId && users[userId] ? ` · ${users[userId]}` : '';

  return (
    <section className="containers__detail" aria-labelledby="containers-detail-heading">
      <div className="containers__row">
        <Heading level={2} id="containers-detail-heading">
          {title}
        </Heading>
        <Button variant="secondary" type="button" onClick={onClose}>
          {closeLabel}
        </Button>
      </div>
      {!current && <p role="status">{loading}</p>}
      {current?.status === 'error' && <p role="alert">{failed}</p>}
      {current?.status === 'ready' && (
        <>
          <DescList className="containers__facts">
            <Term>{t('ui.containers.serial')}</Term>
            <KitDetail className="containers__mono">
              {current.detail.container.serial_number}
            </KitDetail>
            <Term>{typeLabel}</Term>
            <KitDetail>{current.detail.container.package_type_name}</KitDetail>
            <Term>{statusLabel}</Term>
            <KitDetail>
              <StatusBadge status={current.detail.container.status} />
            </KitDetail>
            <KegCardFacts container={current.detail.container} />
            {lotCode && (
              <>
                <Term>{t('ui.containers.content_lot')}</Term>
                <KitDetail className="containers__mono">{lotCode}</KitDetail>
              </>
            )}
            {filled && (
              <>
                <Term>{t('ui.containers.filled_on')}</Term>
                <KitDetail>{formatTime(filled.occurred_at)}</KitDetail>
              </>
            )}
            {cleaned && (
              <>
                <Term>{t('ui.containers.last_cleaned')}</Term>
                <KitDetail>
                  {formatTime(cleaned.occurred_at)}
                  {byUser(cleaned.user_id)}
                </KitDetail>
              </>
            )}
          </DescList>
          <p>
            <TextLink href={containerLabelHash(current.detail.container.id)}>
              {t('ui.containers.label_info')}
            </TextLink>
          </p>
          {canManage && (
            <KegCardEdit
              key={`card-${current.detail.container.id}`}
              workspaceId={workspaceId}
              container={current.detail.container}
              onForbidden={permissions.onForbidden}
              onDone={refresh}
            />
          )}
          <KegMaintenance
            key={`maintenance-${current.detail.container.id}`}
            workspaceId={workspaceId}
            container={current.detail.container}
            canManage={canManage}
            onForbidden={permissions.onForbidden}
            onDone={refresh}
          />
          <Heading level={3}>{eventsTitle}</Heading>
          {current.detail.events.length === 0 ? (
            <p>{eventsEmpty}</p>
          ) : (
            <div className="containers__scroll">
              <PlainTable>
                <TableHead>
                  <TableRow>
                    <HeaderCell scope="col">{colEvent}</HeaderCell>
                    <HeaderCell scope="col">{colNote}</HeaderCell>
                    {named && <HeaderCell scope="col">{t('ui.containers.col_who')}</HeaderCell>}
                    <HeaderCell scope="col">{colWhen}</HeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {current.detail.events.map((event) => (
                    <EventRow
                      key={event.id}
                      event={event}
                      who={named ? (users[event.user_id ?? ''] ?? '') : undefined}
                    />
                  ))}
                </TableBody>
              </PlainTable>
            </div>
          )}
          <StatusForm
            key={current.detail.container.id}
            workspaceId={workspaceId}
            container={current.detail.container}
            onDone={refresh}
          />
          <RetireForm
            workspaceId={workspaceId}
            container={current.detail.container}
            permissions={permissions}
            onDone={refresh}
          />
        </>
      )}
    </section>
  );
}

function CreateForm({
  workspaceId,
  permissions,
  onCreated,
}: {
  workspaceId: string;
  permissions: Permissions;
  onCreated: () => void;
}) {
  const title = useText('ui.containers.create_title');
  const typeLabel = useText('ui.containers.package_type');
  const prefixLabel = useText('ui.containers.prefix');
  const countLabel = useText('ui.containers.count');
  const createLabel = useText('ui.containers.create');
  const noTypes = useText('ui.containers.package_types_empty');
  const failed = useText('ui.containers.action_error');
  const typeId = useId();
  const prefixId = useId();
  const countId = useId();
  const [types, setTypes] = useState<PackageType[] | null>(null);
  const [packageTypeId, setPackageTypeId] = useState('');
  const [prefix, setPrefix] = useState('KEG-');
  const [count, setCount] = useState('1');
  const [error, setError] = useState(false);

  useEffect(() => {
    if (permissions.manageDenied) return;
    const controller = new AbortController();
    listPackageTypes(workspaceId, controller.signal).then(
      ({ items }) => {
        if (controller.signal.aborted) return;
        setTypes(items);
        setPackageTypeId((current) => current || items[0]?.id || '');
      },
      () => {
        if (!controller.signal.aborted) setTypes([]);
      },
    );
    return () => controller.abort();
  }, [workspaceId, permissions.manageDenied]);

  if (permissions.manageDenied) return null;

  const create = (): void => {
    setError(false);
    const parsed = Number.parseInt(count, 10);
    if (!packageTypeId || !prefix || !Number.isInteger(parsed) || parsed < 1) {
      setError(true);
      return;
    }
    createContainers(workspaceId, { package_type_id: packageTypeId, prefix, count: parsed }).then(
      onCreated,
      (cause: unknown) => {
        if (isForbidden(cause)) permissions.onForbidden();
        else setError(true);
      },
    );
  };

  return (
    <section className="containers__create" aria-labelledby="containers-create-heading">
      <Heading level={2} id="containers-create-heading">
        {title}
      </Heading>
      {types && types.length === 0 && <p>{noTypes}</p>}
      <div className="containers__form">
        <Label htmlFor={typeId}>{typeLabel}</Label>
        <SelectBox
          id={typeId}
          value={packageTypeId}
          onChange={(e) => setPackageTypeId(e.target.value)}
        >
          {(types ?? []).map((type) => (
            <Option key={type.id} value={type.id}>
              {type.name}
            </Option>
          ))}
        </SelectBox>
        <Label htmlFor={prefixId}>{prefixLabel}</Label>
        <Input
          id={prefixId}
          value={prefix}
          maxLength={90}
          onChange={(e) => setPrefix(e.target.value)}
        />
        <Label htmlFor={countId}>{countLabel}</Label>
        <Input
          id={countId}
          type="number"
          min={1}
          max={500}
          value={count}
          onChange={(e) => setCount(e.target.value)}
        />
        <ModuleWriteButton moduleId={MODULE_ID} onClick={create}>
          {createLabel}
        </ModuleWriteButton>
      </div>
      {error && <p role="alert">{failed}</p>}
    </section>
  );
}

function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function ContainersForWorkspace({ workspaceId }: { workspaceId: string }) {
  const t = useTranslate();
  const loading = useText('ui.containers.loading');
  const failed = useText('ui.containers.error');
  const empty = useText('ui.containers.empty');
  const countsTitle = useText('ui.containers.status_counts');
  const allLabel = useText('ui.containers.filter_all');
  const moreLabel = useText('ui.containers.load_more');
  const serialLabel = useText('ui.containers.serial');
  const statusLabel = useText('ui.containers.status');
  const typeLabel = useText('ui.containers.package_type');
  const paperLabel = useText('ui.containers.paper');
  const printLabel = useText('ui.containers.print_labels');
  const printNone = useText('ui.containers.print_none');
  const printFailed = useText('ui.containers.print_error');
  const a4 = useText('ui.containers.paper_a4');
  const letter = useText('ui.containers.paper_letter');
  const paperId = useId();
  const scanCodeId = useId();
  const texts = scanTexts();

  const [filter, setFilter] = useState<string | null>(null);
  const [page, setPage] = useState<
    { key: string; state: 'ready'; data: ContainerList } | { key: string; state: 'error' } | null
  >(null);
  const [counts, setCounts] = useState<ContainerList['status_counts'] | null>(null);
  const [more, setMore] = useState<Container[]>([]);
  const [moreCursor, setMoreCursor] = useState<string | null | undefined>(undefined);
  const [reload, setReload] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detailId, setDetailId] = useState<string | null>(null);
  const [paper, setPaper] = useState<PaperSize>('a4');
  const [printMessage, setPrintMessage] = useState<string | null>(null);
  const [manageDenied, setManageDenied] = useState(false);
  const [scanCode, setScanCode] = useState('');
  const [scan, setScan] = useState<ScanState | null>(null);
  const [scanPrintError, setScanPrintError] = useState(false);
  const generation = useRef(0);
  const scanGeneration = useRef(0);

  const key = `${workspaceId}|${filter ?? ''}|${reload}`;

  useEffect(() => {
    generation.current += 1;
    const controller = new AbortController();
    listContainers(workspaceId, { status: filter ?? undefined }, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setMore([]);
        setMoreCursor(undefined);
        setLoadingMore(false);
        setMoreFailed(false);
        setCounts(data.status_counts);
        setPage({ key, state: 'ready', data });
      },
      () => {
        if (!controller.signal.aborted) setPage({ key, state: 'error' });
      },
    );
    return () => {
      generation.current += 1;
      controller.abort();
    };
  }, [workspaceId, filter, key]);

  const permissions: Permissions = {
    manageDenied,
    onForbidden: useCallback(() => setManageDenied(true), []),
  };

  const refresh = (): void => {
    generation.current += 1;
    setReload((value) => value + 1);
  };

  const runScan = (): void => {
    scanGeneration.current += 1;
    const requestGeneration = scanGeneration.current;
    const code = scanCode.trim();
    if (!code) {
      setScanPrintError(false);
      setScan({ status: 'empty' });
      return;
    }
    setScanPrintError(false);
    setScan({ status: 'loading' });
    scanResolve(workspaceId, code).then(
      (resolution) => {
        if (requestGeneration !== scanGeneration.current) return;
        if (resolution.kind === 'container' && resolution.container) {
          setScan({
            status: 'found',
            container: resolution.container,
            code,
            canChange: resolution.actions.includes('change_status'),
          });
        } else {
          setScan({ status: 'other' });
        }
      },
      (cause: unknown) => {
        if (requestGeneration !== scanGeneration.current) return;
        const notFound = cause instanceof ApiError && cause.status === 404;
        setScan({ status: notFound ? 'not_found' : 'error' });
      },
    );
  };

  const printScanned = (container: Container): void => {
    setScanPrintError(false);
    printLabels(workspaceId, [container.id], paper).then(
      (blob) => downloadBlob(blob, 'label.pdf'),
      (cause: unknown) => {
        if (isForbidden(cause)) permissions.onForbidden();
        else setScanPrintError(true);
      },
    );
  };

  const scanned = scan?.status === 'found' ? scan.container : null;

  const current = page?.key === key ? page : null;
  if (!current && !page) return <p role="status">{loading}</p>;

  const data = current?.state === 'ready' ? current.data : null;
  const items = data ? [...data.items, ...more] : [];
  const nextCursor = moreCursor === undefined ? (data?.next_cursor ?? null) : moreCursor;

  const showMore = (): void => {
    if (!nextCursor || loadingMore) return;
    const requestGeneration = generation.current;
    setLoadingMore(true);
    setMoreFailed(false);
    listContainers(workspaceId, { status: filter ?? undefined, cursor: nextCursor }).then(
      (next) => {
        if (requestGeneration !== generation.current) return;
        setMore((existing) => [...existing, ...next.items]);
        setMoreCursor(next.next_cursor ?? null);
        setLoadingMore(false);
      },
      () => {
        if (requestGeneration !== generation.current) return;
        setLoadingMore(false);
        setMoreFailed(true);
      },
    );
  };

  const toggle = (id: string): void =>
    setSelected((existing) => {
      const next = new Set(existing);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const changeFilter = (value: string | null): void => {
    if (value === filter) return;
    generation.current += 1;
    setSelected(new Set());
    setFilter(value);
  };

  const print = (): void => {
    setPrintMessage(null);
    const visibleSelectedIds = items
      .filter((container) => selected.has(container.id))
      .map((container) => container.id);
    if (visibleSelectedIds.length === 0) {
      setPrintMessage(printNone);
      return;
    }
    printLabels(workspaceId, visibleSelectedIds, paper).then(
      (blob) => downloadBlob(blob, 'labels.pdf'),
      (cause: unknown) => {
        if (isForbidden(cause)) permissions.onForbidden();
        else setPrintMessage(printFailed);
      },
    );
  };

  return (
    <div className="containers">
      {!current && <p role="status">{loading}</p>}
      {current?.state === 'error' && <p role="alert">{failed}</p>}

      <section className="containers__scan" aria-labelledby="containers-scan-heading">
        <Heading level={2} id="containers-scan-heading">
          {texts.title}
        </Heading>
        <div className="containers__form">
          <Label htmlFor={scanCodeId}>{texts.codeLabel}</Label>
          <Input
            id={scanCodeId}
            value={scanCode}
            autoComplete="off"
            onChange={(event) => setScanCode(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                runScan();
              }
            }}
          />
          <Button variant="secondary" type="button" onClick={runScan}>
            {texts.submit}
          </Button>
        </div>
        <div aria-live="polite">
          {scan?.status === 'loading' && <p>{texts.loading}</p>}
          {scan?.status === 'empty' && <p>{texts.empty}</p>}
          {scan?.status === 'not_found' && <p>{texts.notFound}</p>}
          {scan?.status === 'other' && <p>{texts.otherKind}</p>}
          {scan?.status === 'error' && <p role="alert">{texts.error}</p>}
        </div>
        {scanned && (
          <section className="containers__scan-card" aria-labelledby="containers-scan-card-heading">
            <Heading level={3} id="containers-scan-card-heading">
              {texts.resultTitle}
            </Heading>
            <DescList className="containers__facts">
              <Term>{serialLabel}</Term>
              <KitDetail className="containers__mono">{scanned.serial_number}</KitDetail>
              <Term>{typeLabel}</Term>
              <KitDetail>{scanned.package_type_name}</KitDetail>
              <Term>{statusLabel}</Term>
              <KitDetail>
                <StatusBadge status={scanned.status} />
              </KitDetail>
              <Term>{paperLabel}</Term>
              <KitDetail>{paper === 'letter' ? letter : a4}</KitDetail>
            </DescList>
            {!manageDenied && (
              <ModuleWriteButton moduleId={MODULE_ID} onClick={() => printScanned(scanned)}>
                {texts.print}
              </ModuleWriteButton>
            )}
            {scanPrintError && <p role="alert">{printFailed}</p>}
            {scan?.status === 'found' && scan.canChange && (
              <StatusForm
                key={scanned.id}
                workspaceId={workspaceId}
                code={scan.code}
                container={scanned}
                onDone={(container) => {
                  setScan({ ...scan, container });
                  refresh();
                }}
              />
            )}
          </section>
        )}
      </section>

      {counts && (
        <section aria-labelledby="containers-counts-heading">
          <Heading level={2} id="containers-counts-heading" className="containers__visually-hidden">
            {countsTitle}
          </Heading>
          <List className="containers__counts">
            <ListItem>
              <Button
                variant="secondary"
                type="button"
                aria-pressed={filter === null}
                onClick={() => changeFilter(null)}
              >
                {allLabel}
              </Button>
            </ListItem>
            {CONTAINER_STATUSES.map((status) => {
              const count = counts.find((entry) => entry.status === status)?.count ?? 0;
              return (
                <ListItem key={status}>
                  <Button
                    variant="secondary"
                    type="button"
                    aria-pressed={filter === status}
                    onClick={() => changeFilter(status)}
                  >
                    {t(`ui.containers.status_${status}`)} <b>{count}</b>
                  </Button>
                </ListItem>
              );
            })}
          </List>
        </section>
      )}
      {data && (
        <>
          {!manageDenied && (
            <div className="containers__row">
              <Label htmlFor={paperId}>{paperLabel}</Label>
              <SelectBox
                id={paperId}
                value={paper}
                onChange={(e) => setPaper(e.target.value === 'letter' ? 'letter' : 'a4')}
              >
                <Option value="a4">{a4}</Option>
                <Option value="letter">{letter}</Option>
              </SelectBox>
              <ModuleWriteButton moduleId={MODULE_ID} onClick={print}>
                {printLabel}
              </ModuleWriteButton>
              {printMessage && <p role="alert">{printMessage}</p>}
            </div>
          )}

          {items.length === 0 ? (
            <p>{empty}</p>
          ) : (
            <div className="containers__scroll">
              <PlainTable>
                <TableHead>
                  <TableRow>
                    {!manageDenied && (
                      <HeaderCell scope="col">
                        <span className="containers__visually-hidden">{printLabel}</span>
                      </HeaderCell>
                    )}
                    <HeaderCell scope="col">{serialLabel}</HeaderCell>
                    <HeaderCell scope="col">{typeLabel}</HeaderCell>
                    <HeaderCell scope="col">{statusLabel}</HeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {items.map((container) => (
                    <TableRow key={container.id}>
                      {!manageDenied && (
                        <TableCell>
                          <Label className="containers__select">
                            <Input
                              type="checkbox"
                              aria-label={t('ui.containers.select_one', {
                                serial: container.serial_number,
                              })}
                              checked={selected.has(container.id)}
                              onChange={() => toggle(container.id)}
                            />
                          </Label>
                        </TableCell>
                      )}
                      <TableCell>
                        <Button
                          variant="plain"
                          type="button"
                          className="containers__link containers__mono"
                          aria-expanded={detailId === container.id}
                          onClick={() => setDetailId(container.id)}
                        >
                          {container.serial_number}
                        </Button>
                      </TableCell>
                      <TableCell>{container.package_type_name}</TableCell>
                      <TableCell>
                        <StatusBadge status={container.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </PlainTable>
            </div>
          )}
          {moreFailed && <p role="alert">{failed}</p>}
          {nextCursor && (
            <Button variant="secondary" type="button" onClick={showMore} isDisabled={loadingMore}>
              {moreLabel}
            </Button>
          )}
        </>
      )}

      {detailId && (
        <Detail
          workspaceId={workspaceId}
          id={detailId}
          permissions={permissions}
          onClose={() => setDetailId(null)}
          onChanged={refresh}
        />
      )}

      <CreateForm workspaceId={workspaceId} permissions={permissions} onCreated={refresh} />
    </div>
  );
}

/** The "Fıçılar" screen: kegs with status counts, a detail view with the event log, label print. */
export function ContainersScreen() {
  const workspace = useWorkspace();
  const loading = useText('ui.containers.loading');
  const failed = useText('ui.containers.error');
  const empty = useText('ui.modules.empty');

  if (workspace.status === 'loading') return <p role="status">{loading}</p>;
  if (workspace.status === 'empty') return <p>{empty}</p>;
  if (workspace.status === 'error') return <p role="alert">{failed}</p>;
  return <ContainersForWorkspace key={workspace.workspaceId} workspaceId={workspace.workspaceId} />;
}
