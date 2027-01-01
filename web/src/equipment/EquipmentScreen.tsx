import { useCallback, useEffect, useState } from 'react';
import { DeletedNotice, RecordDelete } from '../components/record/RecordDelete';
import { RecordEdit, type RecordField } from '../components/record/RecordEdit';
import { useTranslate } from '../i18n/useText';
import { ModuleWriteButton } from '../modules/ModuleGate';
import { deleteEquipment, listEquipment, updateEquipment, type Equipment } from './api';
import EquipmentWizard from './EquipmentWizard';
import { equipmentText } from './text';
import './equipment.css';
import { Heading, List, ListItem } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

const MODULE_ID = 'core';

type State =
  | { workspaceId: string; kind: 'loading' }
  | { workspaceId: string; kind: 'error' }
  | { workspaceId: string; kind: 'ready'; items: Equipment[] };

export interface EquipmentScreenProps {
  workspaceId: string;
  /** Permission `settings.equipment`: edit and delete a profile. */
  canManage?: boolean;
}

function editFields(t: ReturnType<typeof useTranslate>): RecordField[] {
  const label = (key: string) => t(`ui.equipment_edit.${key}`);
  return [
    { name: 'name', label: label('name'), type: 'text', maxLength: 200 },
    { name: 'batch_volume_l', label: label('batch_volume'), type: 'number', min: 0.0001 },
    { name: 'efficiency_pct', label: label('efficiency'), type: 'number', min: 0, max: 100 },
    { name: 'boil_time_min', label: label('boil_time'), type: 'number', min: 0 },
    { name: 'boil_off_l_per_h', label: label('boil_off'), type: 'number', min: 0 },
    { name: 'trub_loss_l', label: label('trub_loss'), type: 'number', min: 0 },
    { name: 'fermenter_loss_l', label: label('fermenter_loss'), type: 'number', min: 0 },
    {
      name: 'mash_tun_volume_l',
      label: label('mash_tun_volume'),
      type: 'number',
      min: 0.0001,
      nullable: true,
    },
    { name: 'notes', label: label('notes'), type: 'notes', nullable: true },
    { name: 'is_default', label: label('is_default'), type: 'checkbox' },
  ];
}

export default function EquipmentScreen({ workspaceId, canManage = false }: EquipmentScreenProps) {
  const strings = equipmentText();
  const translate = useTranslate();
  const [deleted, setDeleted] = useState<{ workspaceId: string; name: string } | null>(null);
  const [state, setState] = useState<State>({ workspaceId, kind: 'loading' });
  const [wizardOpen, setWizardOpen] = useState(false);
  const [created, setCreated] = useState<Equipment | null>(null);
  const [manageDenied, setManageDenied] = useState(false);

  const load = useCallback((): (() => void) => {
    const controller = new AbortController();
    listEquipment(workspaceId, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) {
          setState({ workspaceId, kind: 'ready', items: result.items });
        }
      },
      () => {
        if (!controller.signal.aborted) {
          setState({ workspaceId, kind: 'error' });
        }
      },
    );
    return () => controller.abort();
  }, [workspaceId]);

  useEffect(() => {
    const cleanup = load();
    return cleanup;
  }, [load]);

  const onForbidden = useCallback(() => setManageDenied(true), []);

  const current: State =
    state.workspaceId === workspaceId ? state : { workspaceId, kind: 'loading' };

  return (
    <section className="equipment" data-testid="equipment-screen" data-state={current.kind}>
      <header className="equipment__header">
        <Heading level={1}>{strings.title}</Heading>
        <p>{strings.subtitle}</p>
      </header>
      {current.kind === 'loading' && <p role="status">{strings.loading}</p>}
      {current.kind === 'error' && (
        <div role="alert">
          <p>{strings.error}</p>
          <Button
            variant="secondary"
            type="button"
            onClick={() => {
              load();
            }}
          >
            {strings.retry}
          </Button>
        </div>
      )}
      {current.kind === 'ready' && (
        <>
          {created && (
            <div className="equipment__created" role="status">
              <p>
                {strings.created} <strong>{created.name ?? strings.title}</strong>
              </p>
              <Button variant="secondary" type="button" onClick={() => setCreated(null)}>
                {strings.close}
              </Button>
            </div>
          )}
          {deleted?.workspaceId === workspaceId && <DeletedNotice name={deleted.name} />}
          {wizardOpen ? (
            <EquipmentWizard
              workspaceId={workspaceId}
              strings={strings}
              onCreated={(equipment) => {
                setWizardOpen(false);
                setCreated(equipment);
                setState((prev) =>
                  prev.workspaceId === workspaceId && prev.kind === 'ready'
                    ? {
                        workspaceId,
                        kind: 'ready',
                        items: [
                          equipment,
                          ...prev.items.filter((item) => item.id !== equipment.id),
                        ],
                      }
                    : prev,
                );
              }}
              onCancel={() => setWizardOpen(false)}
              onForbidden={onForbidden}
            />
          ) : (
            !manageDenied && (
              <ModuleWriteButton moduleId={MODULE_ID} onClick={() => setWizardOpen(true)}>
                {strings.openWizard}
              </ModuleWriteButton>
            )
          )}
          {current.items.length === 0 ? (
            <p>{strings.empty}</p>
          ) : (
            <List className="equipment__list">
              {current.items.map((item) => (
                <ListItem key={item.id}>
                  <strong>{item.name ?? strings.title}</strong>
                  {item.is_default && <span>{strings.defaultLabel}</span>}
                  {canManage && (
                    <>
                      <RecordEdit
                        moduleId={MODULE_ID}
                        name={item.name ?? strings.title}
                        fields={editFields(translate)}
                        record={item}
                        save={(patch, version) =>
                          updateEquipment(workspaceId, item.id, patch, version)
                        }
                        onSaved={load}
                        onStale={load}
                      />
                      <RecordDelete
                        moduleId={MODULE_ID}
                        name={item.name ?? strings.title}
                        body={translate('ui.record.body_restore')}
                        remove={() => deleteEquipment(workspaceId, item.id, item.version)}
                        onDeleted={() => {
                          setDeleted({ workspaceId, name: item.name ?? strings.title });
                          setCreated((value) => (value?.id === item.id ? null : value));
                          load();
                        }}
                        onStale={load}
                      />
                    </>
                  )}
                </ListItem>
              ))}
            </List>
          )}
        </>
      )}
    </section>
  );
}
