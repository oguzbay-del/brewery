import { useId } from 'react';
import {
  StateView,
  type StateViewProps,
  Button,
  SummaryCard,
  type SummaryCardProps,
} from '../../kit';
import './E03Screen.css';

interface Addition {
  id: string;
  name: string;
  timing: string;
  amount: string;
  bitterness?: string;
}

interface Phase {
  id: string;
  title: string;
  detail: string;
  additions: Addition[];
}

export type E03ScreenProps = {
  title: string;
  description?: string;
} & (
  | {
      kind: 'ready';
      total: SummaryCardProps;
      phases: Phase[];
      moveEarlierLabel: (addition: Addition) => string;
      moveLaterLabel: (addition: Addition) => string;
      onMove?: (phaseId: string, additionId: string, direction: 'earlier' | 'later') => void;
      onDropAddition?: (phaseId: string, additionId: string, beforeId: string) => void;
    }
  | { kind: 'loading' | 'empty' | 'error' | 'permission'; status: Omit<StateViewProps, 'kind'> }
);

export function E03Screen(props: E03ScreenProps) {
  const titleId = useId();
  const { title, description } = props;

  return (
    <section className="e03-screen" aria-labelledby={titleId}>
      <header>
        <h1 id={titleId}>{title}</h1>
        {description && <p>{description}</p>}
      </header>
      {props.kind === 'ready' ? (
        <>
          <SummaryCard {...props.total} />
          {props.phases.map((phase) => (
            <section key={phase.id} className="e03-panel">
              <header>
                <h2>{phase.title}</h2>
                <p>{phase.detail}</p>
              </header>
              <ol className="e03-timeline">
                {phase.additions.map((addition, index) => (
                  <li
                    key={addition.id}
                    draggable={!!props.onDropAddition}
                    onDragStart={(event) => {
                      event.dataTransfer.setData('application/x-gristora-addition', addition.id);
                      event.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(event) => {
                      if (
                        props.onDropAddition &&
                        event.dataTransfer.types.includes('application/x-gristora-addition')
                      ) {
                        event.preventDefault();
                      }
                    }}
                    onDrop={(event) => {
                      const id = event.dataTransfer.getData('application/x-gristora-addition');
                      if (props.onDropAddition && id && id !== addition.id) {
                        event.preventDefault();
                        props.onDropAddition(phase.id, id, addition.id);
                      }
                    }}
                  >
                    <p>{addition.timing}</p>
                    <strong>{addition.name}</strong>
                    <p>{addition.amount}</p>
                    {addition.bitterness && <p>{addition.bitterness}</p>}
                    {props.onMove && (
                      <div className="e03-actions">
                        <Button
                          variant="secondary"
                          isDisabled={index === 0}
                          onPress={() => props.onMove?.(phase.id, addition.id, 'earlier')}
                        >
                          {props.moveEarlierLabel(addition)}
                        </Button>
                        <Button
                          variant="secondary"
                          isDisabled={index === phase.additions.length - 1}
                          onPress={() => props.onMove?.(phase.id, addition.id, 'later')}
                        >
                          {props.moveLaterLabel(addition)}
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </>
      ) : (
        <StateView {...props.status} kind={props.kind === 'permission' ? 'error' : props.kind} />
      )}
    </section>
  );
}
