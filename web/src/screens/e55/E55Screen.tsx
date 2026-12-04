import type { ReactNode } from 'react';
import { StateView, StatusBadge, SummaryCard, type StatusTone } from '../../kit';
import './E55Screen.css';

export interface E55ScreenState {
  kind: 'loading' | 'empty' | 'error' | 'forbidden';
  title: string;
  description?: string;
  action?: ReactNode;
}

export interface E55Task {
  id: string;
  title: string;
  time: string;
  status: { tone: StatusTone; label: string };
}

export interface E55Tank {
  id: string;
  name: string;
  value: string;
  unit?: string;
  description?: string;
  status: { tone: StatusTone; label: string };
}

export interface E55ScreenProps {
  title: string;
  description?: string;
  /** When set, replaces the content with a loading, empty, error or permission state. */
  state?: E55ScreenState;
  tasksHeading: string;
  tasks: E55Task[];
  tasksEmptyTitle: string;
  tanksHeading: string;
  tanks: E55Tank[];
  tanksEmptyTitle: string;
}

export function E55Screen(props: E55ScreenProps) {
  const { state } = props;

  return (
    <div className="screen-e55">
      <header className="screen-e55__header">
        <h1>{props.title}</h1>
        {props.description && <p>{props.description}</p>}
      </header>
      {state ? (
        <StateView
          kind={state.kind === 'forbidden' ? 'error' : state.kind}
          title={state.title}
          description={state.description}
          action={state.action}
        />
      ) : (
        <>
          <section className="screen-e55__section" aria-labelledby="screen-e55-tanks">
            <h2 id="screen-e55-tanks">{props.tanksHeading}</h2>
            {props.tanks.length === 0 ? (
              <StateView kind="empty" title={props.tanksEmptyTitle} />
            ) : (
              <ul className="screen-e55__tanks">
                {props.tanks.map((tank) => (
                  <li key={tank.id}>
                    <SummaryCard
                      label={tank.name}
                      value={tank.value}
                      unit={tank.unit}
                      description={tank.description}
                    />
                    <StatusBadge tone={tank.status.tone} label={tank.status.label} />
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="screen-e55__section" aria-labelledby="screen-e55-tasks">
            <h2 id="screen-e55-tasks">{props.tasksHeading}</h2>
            {props.tasks.length === 0 ? (
              <StateView kind="empty" title={props.tasksEmptyTitle} />
            ) : (
              <ul className="screen-e55__tasks">
                {props.tasks.map((task) => (
                  <li key={task.id}>
                    <span>{task.time}</span>
                    <strong>{task.title}</strong>
                    <StatusBadge tone={task.status.tone} label={task.status.label} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
