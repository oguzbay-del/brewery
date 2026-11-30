import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '../api/errors';
import { useWorkspace } from '../workspace';
import DeviceKeyDialog from './DeviceKeyDialog';
import { createDevice, deleteDevice, ifMatchFor, listDevices, rotateDeviceKey } from './api';
import type { Device, DeviceKey, DeviceKind } from './api';
import { getDevicesText } from './text';
import type { DevicesText } from './text';
import './devices.css';

type ListState =
  | { status: 'idle' }
  | { status: 'ready'; requestId: string; devices: Device[] }
  | { status: 'error'; requestId: string; message: string };

interface WorkspaceLike {
  workspace?: { id?: string | null } | null;
  workspaceId?: string | null;
}

function readWorkspaceId(value: unknown): string {
  if (typeof value !== 'object' || value === null) return '';
  const candidate = value as WorkspaceLike;
  if (typeof candidate.workspaceId === 'string' && candidate.workspaceId !== '') {
    return candidate.workspaceId;
  }
  const id = candidate.workspace?.id;
  return typeof id === 'string' ? id : '';
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function describeError(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.message) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function kindLabel(kind: DeviceKind, text: DevicesText): string {
  return kind === 'rapt' ? text.kindRapt : text.kindIspindel;
}

export default function DevicesScreen() {
  const text = getDevicesText();
  const workspace = useWorkspace();
  const workspaceId = readWorkspaceId(workspace);

  const [reloadToken, setReloadToken] = useState(0);
  const [listState, setListState] = useState<ListState>({ status: 'idle' });
  const [name, setName] = useState('');
  const [kind, setKind] = useState<DeviceKind>('ispindel');
  const [formError, setFormError] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyDeviceId, setBusyDeviceId] = useState<string | null>(null);
  const [pendingRemovalId, setPendingRemovalId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [activeKey, setActiveKey] = useState<DeviceKey | null>(null);

  const requestId = `${workspaceId}#${reloadToken}`;

  useEffect(() => {
    if (workspaceId === '') return undefined;
    const controller = new AbortController();
    const currentRequestId = `${workspaceId}#${reloadToken}`;

    const load = async () => {
      try {
        const loaded = await listDevices(workspaceId, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setListState({ status: 'ready', requestId: currentRequestId, devices: loaded });
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) return;
        setListState({
          status: 'error',
          requestId: currentRequestId,
          message: describeError(error, text.requestFailed),
        });
      }
    };

    void load();
    return () => controller.abort();
  }, [workspaceId, reloadToken, text.requestFailed]);

  const reload = useCallback(() => {
    setReloadToken((token) => token + 1);
  }, []);

  const hasWorkspace = workspaceId !== '';
  const settled = listState.status !== 'idle' && listState.requestId === requestId;
  const loading = hasWorkspace && !settled;
  const devices =
    listState.status === 'ready' && listState.requestId === requestId ? listState.devices : [];
  const loadError =
    listState.status === 'error' && listState.requestId === requestId ? listState.message : '';

  const submitCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError(text.nameRequired);
      return;
    }
    setFormError('');
    setActionError('');
    setCreating(true);
    try {
      const created = await createDevice(workspaceId, { name: trimmed, kind });
      setActiveKey(created);
      setName('');
      setKind('ispindel');
      reload();
    } catch (error) {
      setActionError(describeError(error, text.requestFailed));
    } finally {
      setCreating(false);
    }
  };

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitCreate();
  };

  const confirmRemoval = async (device: Device) => {
    setActionError('');
    setBusyDeviceId(device.id);
    try {
      await deleteDevice(workspaceId, device.id, { ifMatch: ifMatchFor(device) });
      setPendingRemovalId(null);
      reload();
    } catch (error) {
      setActionError(describeError(error, text.requestFailed));
    } finally {
      setBusyDeviceId(null);
    }
  };

  const rotateKey = async (device: Device) => {
    setActionError('');
    setBusyDeviceId(device.id);
    try {
      const rotated = await rotateDeviceKey(workspaceId, device.id, {
        ifMatch: ifMatchFor(device),
      });
      setActiveKey({
        ...rotated,
        deviceId: rotated.deviceId ?? device.id,
        deviceName: rotated.deviceName ?? device.name,
      });
    } catch (error) {
      setActionError(describeError(error, text.requestFailed));
    } finally {
      setBusyDeviceId(null);
    }
  };

  if (!hasWorkspace) {
    return (
      <section className="devices">
        <header className="devices__header">
          <h1 className="devices__title">{text.title}</h1>
          <p className="devices__subtitle">{text.subtitle}</p>
        </header>
        <p className="devices__hint" role="status">
          {text.workspaceMissing}
        </p>
      </section>
    );
  }

  return (
    <section className="devices">
      <header className="devices__header">
        <h1 className="devices__title">{text.title}</h1>
        <p className="devices__subtitle">{text.subtitle}</p>
      </header>

      <form className="devices-form" onSubmit={handleCreate} aria-label={text.addTitle}>
        <div className="devices-form__field">
          <label className="devices-form__label" htmlFor="devices-name">
            {text.nameLabel}
          </label>
          <input
            id="devices-name"
            className="devices-form__input"
            type="text"
            value={name}
            placeholder={text.namePlaceholder}
            onChange={(event) => setName(event.target.value)}
            disabled={creating}
          />
        </div>
        <div className="devices-form__field">
          <label className="devices-form__label" htmlFor="devices-kind">
            {text.kindLabel}
          </label>
          <select
            id="devices-kind"
            className="devices-form__select"
            value={kind}
            onChange={(event) => setKind(event.target.value === 'rapt' ? 'rapt' : 'ispindel')}
            disabled={creating}
          >
            <option value="ispindel">{text.kindIspindel}</option>
            <option value="rapt">{text.kindRapt}</option>
          </select>
        </div>
        <button
          type="submit"
          className="devices-button devices-button--primary"
          disabled={creating}
        >
          {creating ? text.addPending : text.addSubmit}
        </button>
        {formError ? (
          <p className="devices-form__error" role="alert">
            {formError}
          </p>
        ) : null}
      </form>

      {actionError ? (
        <p className="devices__action-error" role="alert">
          {actionError}
        </p>
      ) : null}

      <div className="devices__body">
        {loading ? (
          <p className="devices__state" data-testid="devices-loading" role="status">
            {text.loading}
          </p>
        ) : null}

        {!loading && loadError ? (
          <div
            className="devices__state devices__state--error"
            data-testid="devices-error"
            role="alert"
          >
            <p>{text.errorTitle}</p>
            <p className="devices__error-detail">{loadError}</p>
            <button type="button" className="devices-button" onClick={reload}>
              {text.retry}
            </button>
          </div>
        ) : null}

        {!loading && !loadError && devices.length === 0 ? (
          <div className="devices__state devices__state--empty" data-testid="devices-empty">
            <h2>{text.emptyTitle}</h2>
            <p>{text.emptyBody}</p>
          </div>
        ) : null}

        {!loading && !loadError && devices.length > 0 ? (
          <ul className="devices-list" data-testid="devices-list" aria-label={text.listTitle}>
            {devices.map((device) => {
              const busy = busyDeviceId === device.id;
              const confirming = pendingRemovalId === device.id;
              return (
                <li key={device.id} className="devices-list__item">
                  <div className="devices-list__info">
                    <h3 className="devices-list__name">{device.name}</h3>
                    <p className="devices-list__meta">
                      <span>{kindLabel(device.kind, text)}</span>
                      <span>
                        {device.lastSeenAt
                          ? text.lastSeen(device.lastSeenAt)
                          : text.statusNeverSeen}
                      </span>
                    </p>
                  </div>
                  <div className="devices-list__actions">
                    {confirming ? (
                      <>
                        <span className="devices-list__confirm">
                          {text.removeConfirm(device.name)}
                        </span>
                        <button
                          type="button"
                          className="devices-button devices-button--danger"
                          onClick={() => void confirmRemoval(device)}
                          disabled={busy}
                        >
                          {busy ? text.removePending : text.removeConfirmAction}
                        </button>
                        <button
                          type="button"
                          className="devices-button"
                          onClick={() => setPendingRemovalId(null)}
                          disabled={busy}
                        >
                          {text.removeCancel}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="devices-button"
                          aria-label={`${text.rotate}: ${device.name}`}
                          onClick={() => void rotateKey(device)}
                          disabled={busy}
                        >
                          {busy ? text.rotatePending : text.rotate}
                        </button>
                        <button
                          type="button"
                          className="devices-button devices-button--danger"
                          aria-label={`${text.remove}: ${device.name}`}
                          onClick={() => setPendingRemovalId(device.id)}
                          disabled={busy}
                        >
                          {text.remove}
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>

      {activeKey ? (
        <DeviceKeyDialog deviceKey={activeKey} text={text} onClose={() => setActiveKey(null)} />
      ) : null}
    </section>
  );
}
