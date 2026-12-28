import { useCallback, useEffect, useState } from 'react';
import { ModuleWriteButton } from '../modules/ModuleGate';
import { listEquipment, type Equipment } from './api';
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
}

export default function EquipmentScreen({ workspaceId }: EquipmentScreenProps) {
  const strings = equipmentText();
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
                </ListItem>
              ))}
            </List>
          )}
        </>
      )}
    </section>
  );
}
