import { useEffect, useState, type FormEvent } from 'react';
import { StaleVersionError } from '../api/errors';
import {
  createDevice,
  deleteDevice,
  listDevices,
  rotateDeviceKey,
  type Device,
  type NewDevice,
} from './api';
import DeviceKeyDialog from './DeviceKeyDialog';
import { deviceText } from './text';
import './devices.css';

const kinds = ['ispindel', 'rapt', 'tilt', 'other'] as const;

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: Device[] };

export interface DevicesScreenProps {
  workspaceId: string;
}

function DevicesScreenForWorkspace({ workspaceId }: DevicesScreenProps) {
  const strings = deviceText();
  // The list shows the name of a kind; a code that this client does not know stays as it is.
  const kindName = (code: string) => {
    const known = kinds.find((item) => item === code);
    return known ? strings[known] : code;
  };
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<NewDevice['kind']>('ispindel');
  const [keyState, setKeyState] = useState<{
    key: string;
    url: string | null;
  } | null>(null);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    listDevices(workspaceId, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', items: result.items });
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, reload]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) return;
    setStale(false);
    try {
      const result = await createDevice(workspaceId, { name: name.trim(), kind });
      setName('');
      setKeyState({ key: result.ingest_key, url: result.ingest_url ?? null });
      setReload((value) => value + 1);
    } catch (caught) {
      if (caught instanceof StaleVersionError) setStale(true);
      else setState({ kind: 'error' });
    }
  }

  async function remove(device: Device) {
    if (!window.confirm(strings.confirmRemove)) return;
    setStale(false);
    try {
      await deleteDevice(workspaceId, device.id, device.version);
      setReload((value) => value + 1);
    } catch (caught) {
      if (caught instanceof StaleVersionError) setStale(true);
      else setState({ kind: 'error' });
    }
  }

  async function rotate(device: Device) {
    setStale(false);
    try {
      const result = await rotateDeviceKey(workspaceId, device.id, device.version);
      setKeyState({ key: result.ingest_key, url: result.ingest_url ?? null });
      setReload((value) => value + 1);
    } catch (caught) {
      if (caught instanceof StaleVersionError) setStale(true);
      else setState({ kind: 'error' });
    }
  }

  function retry() {
    setStale(false);
    setReload((value) => value + 1);
  }

  return (
    <section className="devices" data-testid="devices-screen" data-state={state.kind}>
      <h1>{strings.title}</h1>
      {stale && <p role="alert">{strings.stale}</p>}
      <form className="devices__add" onSubmit={add} noValidate>
        <label htmlFor="device-name">{strings.name}</label>
        <input
          id="device-name"
          value={name}
          maxLength={200}
          onChange={(event) => setName(event.target.value)}
        />
        <label htmlFor="device-kind">{strings.kind}</label>
        <select
          id="device-kind"
          value={kind}
          onChange={(event) => setKind(event.target.value as NewDevice['kind'])}
        >
          <option value="ispindel">{strings.ispindel}</option>
          <option value="rapt">{strings.rapt}</option>
          <option value="tilt">{strings.tilt}</option>
          <option value="other">{strings.other}</option>
        </select>
        <button type="submit">{strings.add}</button>
      </form>
      {state.kind === 'loading' && <p role="status">{strings.loading}</p>}
      {state.kind === 'error' && (
        <div role="alert">
          <p>{strings.error}</p>
          <button type="button" onClick={retry}>
            {strings.retry}
          </button>
        </div>
      )}
      {state.kind === 'ready' &&
        (state.items.length === 0 ? (
          <p>{strings.empty}</p>
        ) : (
          <ul className="devices__list">
            {state.items.map((device) => (
              <li key={device.id}>
                <strong>{device.name}</strong>
                <span>{kindName(device.kind)}</span>
                <button type="button" onClick={() => void rotate(device)}>
                  {strings.rotate}
                </button>
                <button type="button" onClick={() => void remove(device)}>
                  {strings.remove}
                </button>
              </li>
            ))}
          </ul>
        ))}
      {keyState && (
        <DeviceKeyDialog
          deviceKey={keyState.key}
          ingestUrl={keyState.url}
          strings={strings}
          onClose={() => setKeyState(null)}
        />
      )}
    </section>
  );
}

export default function DevicesScreen({ workspaceId }: DevicesScreenProps) {
  return <DevicesScreenForWorkspace key={workspaceId} workspaceId={workspaceId} />;
}
