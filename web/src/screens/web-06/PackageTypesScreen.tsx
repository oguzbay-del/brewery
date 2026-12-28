import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { createPackageType, listPackageTypes } from './api';
import type { CreatePackageType, PackageType } from './api';
import { ApiState, FormError } from './ApiState';
import { formatLitres, web06Text } from './text';
import './web06.css';
import {
  Form,
  Heading,
  Input,
  Label,
  List,
  ListItem,
  Option,
  SelectBox,
} from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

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
        <Heading level={1} id="package-types-heading">
          {strings.packageTypes}
        </Heading>
        <p>{strings.packageTypesBody}</p>
      </header>
      {state !== 'ready' ? (
        <ApiState kind={state} onRetry={() => setReload((value) => value + 1)} />
      ) : (
        <div className="web06-grid">
          <Form className="web06-form" onSubmit={submit}>
            <Label>
              {strings.packageName}
              <Input
                value={name}
                maxLength={200}
                disabled={busy || denied || !canWrite}
                onChange={(event) => {
                  intent.current = null;
                  setName(event.target.value);
                }}
              />
            </Label>
            <Label>
              {strings.packageKind}
              <SelectBox
                value={kind}
                disabled={busy || denied || !canWrite}
                onChange={(event) => {
                  intent.current = null;
                  setKind(event.target.value as CreatePackageType['kind']);
                }}
              >
                {kinds.map((value) => (
                  <Option key={value} value={value}>
                    {kindLabels[value]}
                  </Option>
                ))}
              </SelectBox>
            </Label>
            <Label>
              {strings.volume}
              <Input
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
            </Label>
            <Label>
              {strings.material}
              <Input
                value={material}
                maxLength={100}
                disabled={busy || denied || !canWrite}
                onChange={(event) => {
                  intent.current = null;
                  setMaterial(event.target.value);
                }}
              />
            </Label>
            <Label>
              {strings.tare}
              <Input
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
            </Label>
            <Label>
              <Input
                type="checkbox"
                checked={singleUse}
                disabled={busy || denied || !canWrite}
                onChange={(event) => {
                  intent.current = null;
                  setSingleUse(event.target.checked);
                }}
              />
              {strings.singleUse}
            </Label>
            <Button
              variant="primary"
              type="submit"
              className="web06-button-primary"
              isDisabled={busy || denied || !canWrite}
            >
              {strings.create}
            </Button>
            {error && <FormError>{error}</FormError>}
          </Form>
          <List className="web06-list">
            {items.map((item) => (
              <ListItem key={item.id}>
                <strong>{item.name}</strong>
                <div className="web06-meta">
                  <span>{kindLabels[item.kind as (typeof kinds)[number]] ?? item.kind}</span>
                  <span>{formatLitres(item.volume_l)}</span>
                  {item.material && <span>{item.material}</span>}
                  <span>{item.system ? strings.system : strings.workspace}</span>
                </div>
              </ListItem>
            ))}
            {items.length === 0 && (
              <ListItem>
                <ApiState kind="empty" />
              </ListItem>
            )}
          </List>
        </div>
      )}
    </section>
  );
}
