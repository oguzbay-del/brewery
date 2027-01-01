import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { createPackageType, deletePackageType, listPackageTypes, updatePackageType } from './api';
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
import { Dialog } from '../../kit';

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
  const [editing, setEditing] = useState<PackageType | null>(null);
  const [deleting, setDeleting] = useState<PackageType | null>(null);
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

  const clearForm = (): void => {
    intent.current = null;
    setEditing(null);
    setKind('bottle');
    setName('');
    setVolume('');
    setMaterial('');
    setTare('');
    setSingleUse(true);
  };

  const startEdit = (item: PackageType): void => {
    intent.current = null;
    setError(null);
    setEditing(item);
    setKind(item.kind as CreatePackageType['kind']);
    setName(item.name);
    setVolume(String(item.volume_l));
    setMaterial(item.material ?? '');
    setTare(item.tare_kg == null ? '' : String(item.tare_kg));
    setSingleUse(item.single_use);
  };

  const failed = (cause: unknown, inUse: string): void => {
    const status = cause instanceof ApiError ? cause.status : 0;
    if (status === 403) setDenied(true);
    if (status === 404 || status === 412) {
      clearForm();
      setReload((value) => value + 1);
      setError(strings.packageStale);
      return;
    }
    if (status === 403) setError(strings.denied);
    else if (status === 409) setError(inUse);
    else setError(status === 422 ? strings.formError : strings.saveError);
  };

  const remove = async (item: PackageType): Promise<void> => {
    setDeleting(null);
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await deletePackageType(workspaceId, item);
      setItems((current) => current.filter((row) => row.id !== item.id));
      if (editing?.id === item.id) clearForm();
    } catch (cause) {
      failed(cause, strings.packageInUse);
    } finally {
      setBusy(false);
    }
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
    if (editing) {
      setBusy(true);
      setError(null);
      try {
        const updated = await updatePackageType(workspaceId, editing, {
          ...body,
          material: body.material ?? null,
          tare_kg: body.tare_kg ?? null,
        });
        setItems((current) => current.map((row) => (row.id === updated.id ? updated : row)));
        clearForm();
      } catch (cause) {
        failed(cause, strings.packageFixed);
      } finally {
        setBusy(false);
      }
      return;
    }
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
      {deleting && (
        <Dialog
          variant="confirmation"
          title={strings.deletePackageTitle}
          cancelLabel={strings.cancel}
          confirmLabel={strings.deletePackage}
          isOpen
          onOpenChange={(open) => {
            if (!open) setDeleting(null);
          }}
          onConfirm={() => void remove(deleting)}
        >
          <p>{deleting.name}</p>
          <p>{strings.deletePackageBody}</p>
        </Dialog>
      )}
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
              {editing ? strings.save : strings.create}
            </Button>
            {editing && (
              <Button variant="secondary" type="button" isDisabled={busy} onClick={clearForm}>
                {strings.cancel}
              </Button>
            )}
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
                {!item.system && canWrite && (
                  <div className="web06-actions">
                    <Button
                      variant="secondary"
                      type="button"
                      aria-label={strings.editPackageNamed.replace('{name}', item.name)}
                      isDisabled={busy || denied}
                      onClick={() => startEdit(item)}
                    >
                      {strings.editPackage}
                    </Button>
                    <Button
                      variant="secondary"
                      type="button"
                      aria-label={strings.deletePackageNamed.replace('{name}', item.name)}
                      isDisabled={busy || denied}
                      onClick={() => setDeleting(item)}
                    >
                      {strings.deletePackage}
                    </Button>
                  </div>
                )}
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
