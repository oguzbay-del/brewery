import type { ReactNode } from 'react';
import {
  Button,
  DataTable,
  NumberField,
  SegmentedControl,
  SelectField,
  StateView,
  SummaryCard,
  type DataTableColumn,
} from '../../kit';
import './E47Screen.css';
import { Form, Heading } from '../../kit/Elements/Elements';

export interface E47ScreenState {
  kind: 'loading' | 'empty' | 'error' | 'forbidden';
  title: string;
  description?: string;
  action?: ReactNode;
}

export type E47Mode = 'factor' | 'volume';
export type E47EquipmentMode = 'target' | 'ratio';

/** The option value of "no equipment change". An equipment id is never this text. */
export const NO_EQUIPMENT = 'none';

export interface E47EquipmentProps {
  label: string;
  noneLabel: string;
  modeLabel: string;
  targetModeLabel: string;
  ratioModeLabel: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  mode: E47EquipmentMode;
  onModeChange: (mode: E47EquipmentMode) => void;
}

/** Scaled values come from the server. The client does not compute or round them. */
export interface E47Line {
  id: string;
  name: string;
  original: string;
  scaled: string;
}

export interface E47ScreenProps {
  title: string;
  description?: string;
  /** When set, replaces the content with a loading, empty, error or permission state. */
  state?: E47ScreenState;
  modeLabel: string;
  factorModeLabel: string;
  volumeModeLabel: string;
  mode: E47Mode;
  onModeChange: (mode: E47Mode) => void;
  factorLabel: string;
  volumeLabel: string;
  volumeUnit: string;
  value: number | null;
  onValueChange: (value: number | null) => void;
  valueError?: string;
  /** Target equipment. Not shown when the workspace has no profile. */
  equipment?: E47EquipmentProps;
  previewLabel: string;
  onPreview: () => void;
  isPreviewing?: boolean;
  tableLabel: string;
  nameHeader: string;
  originalHeader: string;
  scaledHeader: string;
  lines: E47Line[];
  summary?: { label: string; value: string; unit?: string };
  /** The values of the recipe before and after the scaling, after a preview. */
  totals?: { label: string; nameHeader: string; rows: E47Line[] };
  emptyTitle: string;
}

export function E47Screen(props: E47ScreenProps) {
  const { state, mode, equipment } = props;
  const columns: DataTableColumn<E47Line>[] = [
    { id: 'name', header: props.nameHeader, isRowHeader: true, render: (line) => line.name },
    {
      id: 'original',
      header: props.originalHeader,
      numeric: true,
      render: (line) => line.original,
    },
    { id: 'scaled', header: props.scaledHeader, numeric: true, render: (line) => line.scaled },
  ];

  return (
    <div className="screen-e47">
      <header className="screen-e47__header">
        <Heading level={1}>{props.title}</Heading>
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
          <Form
            className="screen-e47__form"
            onSubmit={(event) => {
              event.preventDefault();
              props.onPreview();
            }}
          >
            <SegmentedControl
              label={props.modeLabel}
              options={[
                { value: 'factor', label: props.factorModeLabel },
                { value: 'volume', label: props.volumeModeLabel },
              ]}
              value={mode}
              onChange={(next) => props.onModeChange(next as E47Mode)}
            />
            <NumberField
              label={mode === 'factor' ? props.factorLabel : props.volumeLabel}
              unit={mode === 'volume' ? props.volumeUnit : undefined}
              value={props.value ?? Number.NaN}
              onChange={(value) => props.onValueChange(Number.isNaN(value) ? null : value)}
              errorMessage={props.valueError}
              isInvalid={Boolean(props.valueError)}
            />
            {equipment && (
              <SelectField
                label={equipment.label}
                options={[
                  { value: NO_EQUIPMENT, label: equipment.noneLabel },
                  ...equipment.options,
                ]}
                value={equipment.value}
                onChange={equipment.onChange}
              />
            )}
            {equipment && equipment.value !== NO_EQUIPMENT && (
              <SegmentedControl
                label={equipment.modeLabel}
                options={[
                  { value: 'target', label: equipment.targetModeLabel },
                  { value: 'ratio', label: equipment.ratioModeLabel },
                ]}
                value={equipment.mode}
                onChange={(next) => equipment.onModeChange(next as E47EquipmentMode)}
              />
            )}
            <div>
              <Button type="submit" isDisabled={props.isPreviewing}>
                {props.previewLabel}
              </Button>
            </div>
          </Form>
          {props.summary && <SummaryCard {...props.summary} />}
          {props.totals && (
            <DataTable
              aria-label={props.totals.label}
              columns={[
                { ...columns[0]!, header: props.totals.nameHeader },
                columns[1]!,
                columns[2]!,
              ]}
              rows={props.totals.rows}
            />
          )}
          <DataTable
            aria-label={props.tableLabel}
            columns={columns}
            rows={props.lines}
            emptyState={<StateView kind="empty" title={props.emptyTitle} />}
          />
        </>
      )}
    </div>
  );
}
