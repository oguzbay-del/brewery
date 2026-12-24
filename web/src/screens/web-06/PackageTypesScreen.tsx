import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { createPackageType, listPackageTypes } from './api';
import type { CreatePackageType, PackageType } from './api';
import { ApiState, FormError } from './ApiState';
import { formatLitres, web06Text } from './text';
import './web06.css';

export interface PackageTypesScreenProps {
  workspaceId: string;
  canWrite?: boolean;
}

const kinds = ['bottle', 'can', 'keg', 'cask'] as const;

export function PackageTypesScreen({ workspaceId, canWrite = true }: PackageTypesScreenProps) {
  const strings = web06Text();
  const [items, setItems] = useState<PackageType[]>([]);
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CreatePackageType['kind']>('bottle');
  const [volume, setVolume] = useState('');
  const [material, setMaterial] = useState('');
  const [tare, setTare] = useState('');
  const [singleUse, setSingleUse] = useState(true);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const intent = useRef<{ bodyKey: string; id: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listPackageTypes(workspaceId, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        setItems(result.items);
        setState('ready');
      },
      () => !controller.signal.aborted && setState('error'),
    );
    return () => controller.abort();
  }, [workspaceId, reload]);

  const kindLabels: Record<(typeof kinds)[number], string> = {
    bottle: strings.bottle,
    can: strings.can,
    keg: strings.keg,
    cask: strings.cask,
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const parsedVolume = Number(volume);
    const parsedTare = tare.trim() === '' ? undefined : Number(tare);
    if (
      busy ||
      denied ||
      !canWrite ||
      !name.trim() ||
      !Number.isFinite(parsedVolume) ||
      parsedVolume <= 0 ||
      (parsedTare !== undefined && (!Number.isFinite(parsedTare) || parsedTare < 0))
    ) {
      setError(strings.formError);
      return;
    }
    const body: CreatePackageType = {
      kind,
      name: name.trim(),
      volume_l: parsedVolume,
      single_use: singleUse,
      ...(material.trim() ? { material: material.trim() } : {}),
      ...(parsedTare !== undefined ? { tare_kg: parsedTare } : {}),
    };
    const bodyKey = JSON.stringify(body);
    if (!intent.current || intent.current.bodyKey !== bodyKey) {
      intent.current = { bodyKey, id: crypto.randomUUID() };
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createPackageType(workspaceId, body, intent.current.id);
      intent.current = null;
      setItems((current) => {
        const unique = new Map([...current, created].map((item) => [item.id, item]));
        return [...unique.values()];
      });
      setName('');
      setVolume('');
      setMaterial('');
      setTare('');
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) setDenied(true);
      setError(
        cause instanceof ApiError && cause.status === 403 ? strings.denied : strings.loadError,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="web06-screen" aria-labelledby="package-types-heading">
      <header className="web06-screen__header">
        <h1 id="package-types-heading">{strings.packageTypes}</h1>
        <p>{strings.packageTypesBody}</p>
      </header>
      {state !== 'ready' ? (
        <ApiState kind={state} onRetry={() => setReload((value) => value + 1)} />
      ) : (
        <div className="web06-grid">
          <form className="web06-form" onSubmit={submit}>
            <label>
              {strings.packageName}
              <input
                value={name}
                maxLength={200}
                disabled={busy || denied || !canWrite}
                onChange={(event) => {
                  intent.current = null;
                  setName(event.target.value);
                }}
              />
            </label>
            <label>
              {strings.packageKind}
              <select
                value={kind}
                disabled={busy || denied || !canWrite}
                onChange={(event) => {
                  intent.current = null;
                  setKind(event.target.value as CreatePackageType['kind']);
                }}
              >
                {kinds.map((value) => (
                  <option key={value} value={value}>
                    {kindLabels[value]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {strings.volume}
              <input
                type="number"
                min="0.0001"
                step="any"
                value={volume}
                disabled={busy || denied || !canWrite}
                onChange={(event) => {
                  intent.current = null;
                  setVolume(event.target.value);
                }}
              />
            </label>
            <label>
              {strings.material}
              <input
                value={material}
                maxLength={100}
                disabled={busy || denied || !canWrite}
                onChange={(event) => {
                  intent.current = null;
                  setMaterial(event.target.value);
                }}
              />
            </label>
            <label>
              {strings.tare}
              <input
                type="number"
                min="0"
                step="any"
                value={tare}
                disabled={busy || denied || !canWrite}
                onChange={(event) => {
                  intent.current = null;
                  setTare(event.target.value);
                }}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={singleUse}
                disabled={busy || denied || !canWrite}
                onChange={(event) => {
                  intent.current = null;
                  setSingleUse(event.target.checked);
                }}
              />
              {strings.singleUse}
            </label>
            <button
              type="submit"
              className="web06-button-primary"
              disabled={busy || denied || !canWrite}
            >
              {strings.create}
            </button>
            {error && <FormError>{error}</FormError>}
          </form>
          <ul className="web06-list">
            {items.map((item) => (
              <li key={item.id}>
                <strong>{item.name}</strong>
                <div className="web06-meta">
                  <span>{kindLabels[item.kind as (typeof kinds)[number]] ?? item.kind}</span>
                  <span>{formatLitres(item.volume_l)}</span>
                  {item.material && <span>{item.material}</span>}
                  <span>{item.system ? strings.system : strings.workspace}</span>
                </div>
              </li>
            ))}
            {items.length === 0 && (
              <li>
                <ApiState kind="empty" />
              </li>
            )}
          </ul>
        </div>
      )}
    </section>
  );
}
