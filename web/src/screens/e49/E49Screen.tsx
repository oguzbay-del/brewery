import { useId, type ReactNode } from 'react';
import {
  StateView,
  type StateViewProps,
  Button,
  DataTable,
  StatusBadge,
  SummaryCard,
  type StatusBadgeProps,
  type SummaryCardProps,
} from '../../kit';
import './E49Screen.css';
import { Heading } from '../../kit/Elements/Elements';

/** One row of a vessel history group. */
interface RecordRow {
  id: string;
  label: string;
  detail: string;
  date: string;
}

/** One history group of the vessel screen. */
interface RecordGroup {
  id: 'plan' | 'cip' | 'batchHistory' | 'maintenance';
  title: string;
  labels: { label: string; detail: string; date: string };
  rows: RecordRow[];
}

/** Vessel detail as `vessels_get` returns it; the caller formats the text. */
export interface E49Vessel {
  name: string;
  details: string;
  batch: string;
  status: StatusBadgeProps;
  metrics: SummaryCardProps[];
}

export type E49ScreenProps = {
  title: string;
  description?: string;
} & (
  | {
      kind: 'ready';
      vessel: E49Vessel;
      groups: RecordGroup[];
      /** Edit and delete of the tank record. */
      management?: ReactNode;
      actions: Array<{
        id: 'measure' | 'transfer' | 'clean' | 'print';
        label: string;
        onPress: () => void;
        disabled?: boolean;
      }>;
    }
  | { kind: 'loading' | 'empty' | 'error' | 'permission'; status: Omit<StateViewProps, 'kind'> }
);

export function E49Screen(props: E49ScreenProps) {
  const titleId = useId();
  const { title, description } = props;

  return (
    <section className="e49-screen" aria-labelledby={titleId}>
      <header>
        <Heading level={1} id={titleId}>
          {title}
        </Heading>
        {description && <p>{description}</p>}
      </header>
      {props.kind === 'ready' ? (
        <>
          <section className="e49-panel">
            <Heading level={2}>{props.vessel.name}</Heading>
            <p>{props.vessel.details}</p>
            <StatusBadge {...props.vessel.status} />
            <p>{props.vessel.batch}</p>
            <div className="e49-actions">
              {props.actions.map((action) => (
                <Button
                  key={action.id}
                  variant="secondary"
                  onPress={action.onPress}
                  isDisabled={action.disabled}
                >
                  {action.label}
                </Button>
              ))}
            </div>
            {props.management && <div className="e49-actions">{props.management}</div>}
            <div className="e49-metrics">
              {props.vessel.metrics.map((metric) => (
                <SummaryCard key={metric.label} {...metric} />
              ))}
            </div>
          </section>
          {props.groups.map((group) => (
            <section className="e49-panel" key={group.id}>
              <Heading level={2}>{group.title}</Heading>
              <DataTable
                aria-label={group.title}
                rows={group.rows}
                columns={[
                  { id: 'label', header: group.labels.label, render: (row) => row.label },
                  { id: 'date', header: group.labels.date, render: (row) => row.date },
                  { id: 'detail', header: group.labels.detail, render: (row) => row.detail },
                ]}
              />
            </section>
          ))}
        </>
      ) : (
        <StateView {...props.status} kind={props.kind === 'permission' ? 'error' : props.kind} />
      )}
    </section>
  );
}
