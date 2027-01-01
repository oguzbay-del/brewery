import { useCallback, useId, useState } from 'react';
import { ApiError } from '../api/errors';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button } from '../kit/Button/Button';
import {
  Detail,
  Heading,
  Input,
  Label,
  List,
  ListItem,
  Option,
  SelectBox,
  Term,
} from '../kit/Elements/Elements';
import { ModuleWriteButton } from '../modules/ModuleGate';
import { useLoad, useSubmit } from '../trade/hooks';
import { changedFields, errorKey, today } from '../trade/support';
import {
  closeMaintenance,
  CONNECTION_TYPES,
  listMaintenance,
  MAINTENANCE_KINDS,
  openMaintenance,
  OWNERSHIPS,
  updateContainer,
  type Container,
  type ContainerCard,
} from './api';

const MODULE_ID = 'production';

interface FormProps {
  workspaceId: string;
  container: Container;
  /** The server refused the right to manage kegs. */
  onForbidden: () => void;
  onDone: () => void;
}

/** The card fields of a keg, for the description list of the detail. */
export function KegCardFacts({ container }: { container: Container }) {
  const t = useTranslate();
  const locale = useLocale();
  return (
    <>
      {container.connection_type && (
        <>
          <Term>{t('ui.containers.connection_type')}</Term>
          <Detail>{t(`ui.containers.connection_${container.connection_type}`)}</Detail>
        </>
      )}
      {container.ownership && (
        <>
          <Term>{t('ui.containers.ownership')}</Term>
          <Detail>{t(`ui.containers.ownership_${container.ownership}`)}</Detail>
        </>
      )}
      {container.purchased_on && (
        <>
          <Term>{t('ui.containers.purchased_on')}</Term>
          <Detail>{formatDay(container.purchased_on, locale)}</Detail>
        </>
      )}
    </>
  );
}

/** Runs one write of the detail. A 403 `forbidden` hides the manage actions of the screen. */
function useKegWrite({ onForbidden, onDone }: Pick<FormProps, 'onForbidden' | 'onDone'>) {
  const submit = useSubmit();
  const save = (write: () => Promise<unknown>) =>
    submit.run(async () => {
      try {
        return await write();
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 403 && cause.code === 'forbidden') {
          onForbidden();
        }
        throw cause;
      }
    });
  const send = async (write: () => Promise<unknown>) => {
    if (await save(write)) onDone();
  };
  return { ...submit, send };
}

function WriteFailure({ error }: { error: unknown }) {
  const t = useTranslate();
  return error ? <p role="alert">{t(errorKey(error))}</p> : null;
}

function CardForm({
  workspaceId,
  container,
  onCancel,
  ...rest
}: FormProps & { onCancel: () => void }) {
  const t = useTranslate();
  const write = useKegWrite(rest);
  const ids = useId();
  const [connection, setConnection] = useState(container.connection_type ?? '');
  const [ownership, setOwnership] = useState(container.ownership);
  const [purchasedOn, setPurchasedOn] = useState(container.purchased_on ?? '');
  const save = () => {
    const before: ContainerCard = {
      connection_type: container.connection_type ?? null,
      ownership: container.ownership,
      purchased_on: container.purchased_on ?? null,
    };
    const changes = changedFields(before, {
      connection_type: connection || null,
      ownership,
      purchased_on: purchasedOn || null,
    });
    if (Object.keys(changes).length === 0) onCancel();
    else void write.send(() => updateContainer(workspaceId, container, changes));
  };
  return (
    <div className="containers__form" role="group" aria-label={t('ui.containers.edit_card')}>
      <Label htmlFor={`${ids}-connection`}>{t('ui.containers.connection_type')}</Label>
      <SelectBox
        id={`${ids}-connection`}
        value={connection}
        disabled={write.busy}
        onChange={(event) => setConnection(event.target.value)}
      >
        <Option value="">{t('ui.containers.connection_none')}</Option>
        {CONNECTION_TYPES.map((value) => (
          <Option key={value} value={value}>
            {t(`ui.containers.connection_${value}`)}
          </Option>
        ))}
      </SelectBox>
      <Label htmlFor={`${ids}-ownership`}>{t('ui.containers.ownership')}</Label>
      <SelectBox
        id={`${ids}-ownership`}
        value={ownership}
        disabled={write.busy}
        onChange={(event) => setOwnership(event.target.value)}
      >
        {OWNERSHIPS.map((value) => (
          <Option key={value} value={value}>
            {t(`ui.containers.ownership_${value}`)}
          </Option>
        ))}
      </SelectBox>
      <Label htmlFor={`${ids}-purchased`}>{t('ui.containers.purchased_on')}</Label>
      <Input
        id={`${ids}-purchased`}
        type="date"
        max={today()}
        value={purchasedOn}
        disabled={write.busy}
        onChange={(event) => setPurchasedOn(event.target.value)}
      />
      <ModuleWriteButton moduleId={MODULE_ID} onClick={save}>
        {t('ui.purchasing.save')}
      </ModuleWriteButton>
      <Button variant="secondary" type="button" isDisabled={write.busy} onClick={onCancel}>
        {t('ui.purchasing.close_form')}
      </Button>
      <WriteFailure error={write.error} />
    </div>
  );
}

/** Opens the form with the connection type, the owner and the day of purchase. */
export function KegCardEdit({ onDone, ...props }: FormProps) {
  const t = useTranslate();
  const [editing, setEditing] = useState(false);
  if (props.container.status === 'retired') return null;
  if (!editing) {
    return (
      <div>
        <ModuleWriteButton moduleId={MODULE_ID} onClick={() => setEditing(true)}>
          {t('ui.containers.edit_card')}
        </ModuleWriteButton>
      </div>
    );
  }
  return (
    <CardForm
      {...props}
      onCancel={() => setEditing(false)}
      onDone={() => {
        setEditing(false);
        onDone();
      }}
    />
  );
}

/** The form that opens a maintenance, or ends the open one. */
function MaintenanceForm({
  workspaceId,
  container,
  isOpen,
  ...rest
}: FormProps & { isOpen: boolean }) {
  const t = useTranslate();
  const write = useKegWrite(rest);
  const ids = useId();
  const [kind, setKind] = useState<string>(MAINTENANCE_KINDS[0]);
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);
  const save = () => {
    const value = text.trim();
    setMissing(!value);
    if (!value) return;
    const body = { kind, description: value };
    void write.send(() =>
      isOpen
        ? closeMaintenance(workspaceId, container.id, { result: value })
        : openMaintenance(workspaceId, container.id, body, write.keyFor(body)),
    );
  };
  return (
    <div className="containers__form">
      {!isOpen && (
        <>
          <Label htmlFor={`${ids}-kind`}>{t('ui.containers.maintenance_kind')}</Label>
          <SelectBox
            id={`${ids}-kind`}
            value={kind}
            disabled={write.busy}
            onChange={(event) => setKind(event.target.value)}
          >
            {MAINTENANCE_KINDS.map((value) => (
              <Option key={value} value={value}>
                {t(`ui.containers.maintenance_${value}`)}
              </Option>
            ))}
          </SelectBox>
        </>
      )}
      <Label htmlFor={`${ids}-text`}>
        {t(isOpen ? 'ui.containers.maintenance_result' : 'ui.containers.maintenance_description')}
      </Label>
      <Input
        id={`${ids}-text`}
        value={text}
        maxLength={1000}
        disabled={write.busy}
        aria-required
        aria-invalid={missing || undefined}
        aria-describedby={missing ? `${ids}-missing` : undefined}
        onChange={(event) => setText(event.target.value)}
      />
      <ModuleWriteButton moduleId={MODULE_ID} onClick={save}>
        {t(isOpen ? 'ui.containers.maintenance_close' : 'ui.containers.maintenance_open')}
      </ModuleWriteButton>
      {missing && (
        <p role="alert" id={`${ids}-missing`}>
          {t('ui.containers.maintenance_missing')}
        </p>
      )}
      <WriteFailure error={write.error} />
    </div>
  );
}

/** A maintenance starts on an empty keg that is in the brewery. */
const CAN_OPEN = ['clean', 'dirty', 'maintenance'];

/** The maintenance history of a keg, newest first. */
export function KegMaintenance({
  canManage,
  onDone,
  ...props
}: FormProps & { canManage: boolean }) {
  const { workspaceId, container } = props;
  const t = useTranslate();
  const locale = useLocale();
  const records = useLoad(
    useCallback(
      (signal: AbortSignal) => listMaintenance(workspaceId, container.id, signal),
      [workspaceId, container.id],
    ),
  );
  const isOpen = records.status === 'ready' && records.data.some((record) => !record.closed_at);
  return (
    <>
      <Heading level={3}>{t('ui.containers.maintenance')}</Heading>
      {records.status === 'loading' && <p role="status">{t('ui.containers.loading')}</p>}
      {records.status === 'error' && <p role="alert">{t('ui.containers.maintenance_error')}</p>}
      {records.status === 'ready' && (
        <>
          {records.data.length === 0 ? (
            <p>{t('ui.containers.maintenance_empty')}</p>
          ) : (
            <List className="containers__maintenance">
              {records.data.map((record) => (
                <ListItem key={record.id}>
                  <b>{t(`ui.containers.maintenance_${record.kind}`)}</b>
                  {` · ${formatDateTime(record.opened_at, locale)} – ${
                    record.closed_at
                      ? formatDateTime(record.closed_at, locale)
                      : t('ui.containers.maintenance_running')
                  }`}
                  <p>{record.description}</p>
                  {record.result && (
                    <p>{t('ui.containers.maintenance_done', { result: record.result })}</p>
                  )}
                </ListItem>
              ))}
            </List>
          )}
          {canManage && (isOpen || CAN_OPEN.includes(container.status)) && (
            <MaintenanceForm
              // The other step starts with empty fields.
              key={String(isOpen)}
              {...props}
              isOpen={isOpen}
              onDone={() => {
                records.reload();
                onDone();
              }}
            />
          )}
        </>
      )}
    </>
  );
}
