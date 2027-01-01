import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/errors';
import { useTranslate } from '../i18n/useText';
import { Button } from '../kit/Button/Button';
import { Dialog } from '../kit/Dialog/Dialog';
import { Form, Label, OptGroup, Option, SelectBox } from '../kit/Elements/Elements';
import { useModuleAccess } from '../modules/ModulesProvider';
import { updateDevice, type Device } from './api';
import type { PairingTarget, PairingTargets } from './pairing';

type Failure = 'denied' | 'stale' | 'closed' | 'gone' | 'failed';

function failureOf(error: unknown): Failure {
  if (!(error instanceof ApiError)) return 'failed';
  if (error.status === 403) return 'denied';
  if (error.status === 412) return 'stale';
  const codes = error.errors.map((issue) => issue.code);
  if (codes.includes('batch_closed')) return 'closed';
  if (codes.includes('reference_not_found')) return 'gone';
  return 'failed';
}

/** The select value: `batch:<id>`, `vessel:<id>` or empty for no pairing. */
function valueOf(device: Device): string {
  if (device.batch_id) return `batch:${device.batch_id}`;
  if (device.vessel_id) return `vessel:${device.vessel_id}`;
  return '';
}

/** E30: shows the tank or batch of a device and changes it (`device_update`). */
export function DevicePairing({
  workspaceId,
  device,
  targets,
  canPair,
  onChanged,
}: {
  workspaceId: string;
  device: Device;
  targets: PairingTargets;
  canPair: boolean;
  /** The device changed on the server; the host reads the list again. */
  onChanged: () => void;
}) {
  const t = useTranslate();
  const access = useModuleAccess('devices');
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const writable = canPair && (access === 'on' || access === 'unknown');
  const current = valueOf(device);
  const find = (list: 'batches' | 'vessels', id: string) =>
    targets.kind === 'ready' ? targets[list].find((target) => target.id === id)?.name : undefined;

  function status(): string {
    if (device.batch_id) {
      const name = find('batches', device.batch_id);
      return name ? t('ui.device_pairing.batch', { name }) : t('ui.device_pairing.unknown_batch');
    }
    if (device.vessel_id) {
      const name = find('vessels', device.vessel_id);
      return name ? t('ui.device_pairing.tank', { name }) : t('ui.device_pairing.unknown_tank');
    }
    return t('ui.device_pairing.none');
  }

  function save(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy) return;
    if (chosen === current) {
      setOpen(false);
      return;
    }
    const [kind, id] = chosen.split(':');
    setBusy(true);
    setFailure(null);
    // Both fields go in each request: the server refuses a device with a batch and a tank.
    updateDevice(
      workspaceId,
      device.id,
      {
        batch_id: kind === 'batch' ? id : null,
        vessel_id: kind === 'vessel' ? id : null,
      },
      device.version,
    )
      .then(
        () => {
          setOpen(false);
          onChanged();
        },
        (error: unknown) => {
          const next = failureOf(error);
          setFailure(next);
          // Each reading also changes the version, so the list gives the new one for the next try.
          if (next === 'stale') onChanged();
        },
      )
      .finally(() => setBusy(false));
  }

  const options = (list: PairingTarget[], kind: 'batch' | 'vessel') =>
    list
      .map((target) => ({ ...target, value: `${kind}:${target.id}` }))
      .filter((target) => target.open || target.value === current)
      .map((target) => (
        <Option key={target.value} value={target.value}>
          {target.name}
        </Option>
      ));

  if (!writable && !current) return null;
  return (
    <>
      <span>{status()}</span>
      {writable && (
        <Button
          variant="secondary"
          aria-label={t('ui.device_pairing.open_label', { name: device.name })}
          onPress={() => {
            setChosen(current);
            setFailure(null);
            setOpen(true);
          }}
        >
          {t('ui.device_pairing.open')}
        </Button>
      )}
      <Dialog
        title={t('ui.device_pairing.title', { name: device.name })}
        closeLabel={t('ui.device_pairing.cancel')}
        isOpen={open}
        onOpenChange={setOpen}
      >
        {targets.kind === 'loading' && <p role="status">{t('ui.device_pairing.loading')}</p>}
        {targets.kind === 'error' && (
          <div role="alert">
            <p>{t('ui.device_pairing.load_error')}</p>
            <Button variant="secondary" onPress={targets.retry}>
              {t('ui.device_pairing.retry')}
            </Button>
          </div>
        )}
        {targets.kind === 'ready' && (
          <Form onSubmit={save}>
            <Label>
              {t('ui.device_pairing.target')}
              <SelectBox
                value={chosen}
                disabled={busy}
                onChange={(event) => setChosen(event.target.value)}
              >
                <Option value="">{t('ui.device_pairing.none')}</Option>
                {/* A deleted target must not look like "Not paired". */}
                {current &&
                  !find(device.batch_id ? 'batches' : 'vessels', current.split(':')[1]!) && (
                    <Option value={current}>{status()}</Option>
                  )}
                {targets.vessels.length > 0 && (
                  <OptGroup label={t('ui.device_pairing.tanks')}>
                    {options(targets.vessels, 'vessel')}
                  </OptGroup>
                )}
                {targets.batches.length > 0 && (
                  <OptGroup label={t('ui.device_pairing.batches')}>
                    {options(targets.batches, 'batch')}
                  </OptGroup>
                )}
              </SelectBox>
            </Label>
            {failure && <p role="alert">{t(`ui.device_pairing.${failure}`)}</p>}
            <Button type="submit" variant="primary" isDisabled={busy}>
              {t('ui.device_pairing.save')}
            </Button>
          </Form>
        )}
      </Dialog>
    </>
  );
}
