import type { ReactNode } from 'react';
import { Button, StateView } from '../../kit';
import type { TradeSettingsStateText } from './texts';
import type { TradeLoadState } from './useTradeCollection';

export interface TradeDeniedProps {
  /** Name of the region, which screen readers read. */
  label: string;
  texts: TradeSettingsStateText;
}

/** The view of a screen that the user has no permission to read. */
export function TradeDenied({ label, texts }: TradeDeniedProps) {
  return (
    <div className="trade-settings__state" role="region" aria-label={label}>
      <StateView kind="empty" title={texts.deniedTitle} description={texts.deniedBody} />
    </div>
  );
}

export interface TradeRecordsProps {
  /** Name of the region, which screen readers read. */
  label: string;
  state: TradeLoadState<unknown>;
  onRetry: () => void;
  texts: TradeSettingsStateText;
  /** False when the list has no record. The empty view then takes the place of the records. */
  hasRecords: boolean;
  children: ReactNode;
}

/** Shows the loading, error and empty views, and the records when they are present. */
export function TradeRecords({
  label,
  state,
  onRetry,
  texts,
  hasRecords,
  children,
}: TradeRecordsProps) {
  if (state.status === 'loading') {
    return (
      <div className="trade-settings__state" role="region" aria-label={label}>
        <StateView kind="loading" title={texts.loading} />
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="trade-settings__state" role="region" aria-label={label}>
        <StateView
          kind="error"
          title={texts.errorTitle}
          description={texts.errorBody}
          action={<Button onClick={onRetry}>{texts.retry}</Button>}
        />
      </div>
    );
  }
  return (
    <div className="trade-settings__records" role="region" aria-label={label}>
      {hasRecords ? (
        children
      ) : (
        <StateView kind="empty" title={texts.emptyTitle} description={texts.emptyBody} />
      )}
    </div>
  );
}

/** One labelled value of a record. */
export interface TradeRecordField {
  key: string;
  label: string;
  value: string;
}

/** One record of a list, ready to draw. */
export interface TradeRecordRow {
  id: string;
  fields: TradeRecordField[];
}

export interface TradeRecordListProps {
  records: TradeRecordRow[];
}

/** Draws the records of one list. Each record is one block of labelled values. */
export function TradeRecordList({ records }: TradeRecordListProps) {
  return (
    <div className="trade-record-list">
      {records.map((record) => (
        <div className="trade-record" key={record.id}>
          {record.fields.map((field) => (
            <p className="trade-record__field" key={field.key}>
              <span className="trade-record__label">{field.label}</span>
              <span className="trade-record__value">{field.value}</span>
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}
