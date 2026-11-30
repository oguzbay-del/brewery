import { useEffect, useState } from 'react';
import { listEquipment, type Equipment } from './api';
import EquipmentWizard from './EquipmentWizard';
import { equipmentText } from './text';
import './equipment.css';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: Equipment[] };

export interface EquipmentScreenProps {
  workspaceId: string;
}

export default function EquipmentScreen({ workspaceId }: EquipmentScreenProps) {
  const strings = equipmentText();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const [wizardOpen, setWizardOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    listEquipment(workspaceId, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', items: result.items });
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, reload]);

  return (
    <section className="equipment" data-testid="equipment-screen" data-state={state.kind}>
      <header className="equipment__header">
        <h1>{strings.title}</h1>
        <p>{strings.subtitle}</p>
      </header>
      {state.kind === 'loading' && <p role="status">{strings.loading}</p>}
      {state.kind === 'error' && (
        <div role="alert">
          <p>{strings.error}</p>
          <button type="button" onClick={() => setReload((value) => value + 1)}>
            {strings.retry}
          </button>
        </div>
      )}
      {state.kind === 'ready' && (
        <>
          {wizardOpen ? (
            <EquipmentWizard
              workspaceId={workspaceId}
              strings={strings}
              onCreated={() => {
                setWizardOpen(false);
                setState({ kind: 'loading' });
                setReload((value) => value + 1);
              }}
              onCancel={() => setWizardOpen(false)}
            />
          ) : (
            <button type="button" onClick={() => setWizardOpen(true)}>
              {strings.openWizard}
            </button>
          )}
          {state.items.length === 0 ? (
            <p>{strings.empty}</p>
          ) : (
            <ul className="equipment__list">
              {state.items.map((item) => (
                <li key={item.id}>
                  <strong>{item.name ?? strings.title}</strong>
                  {item.is_default && <span>{strings.defaultLabel}</span>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
