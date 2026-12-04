import type { ReactNode } from 'react';
import { Button, Callout, DataTable, StateView, StatusBadge, TextField } from '../../kit';
import type { DataTableColumn, StatusTone } from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import './E22Screen.css';

export interface E22CipStep {
  id: string;
  name: string;
  concentration: string;
  temperature: string;
  duration: string;
}

export interface E22PackageLine {
  id: string;
  format: string;
  count: string;
  volume: string;
}

export interface E22Fact {
  id: string;
  label: string;
  value: string;
  tone?: StatusTone;
}

export interface E22CipRecord {
  subtitle: string;
  steps: E22CipStep[];
  facts: E22Fact[];
}

export interface E22PackageRecord {
  subtitle: string;
  lines: E22PackageLine[];
  facts: E22Fact[];
  lotCode: string;
}

export interface E22Text {
  title: string;
  description: string;
  cipTitle: string;
  packageTitle: string;
  cipTableLabel: string;
  packageTableLabel: string;
  stepColumn: string;
  concentrationColumn: string;
  temperatureColumn: string;
  durationColumn: string;
  formatColumn: string;
  countColumn: string;
  volumeColumn: string;
  cipEmptyTitle: string;
  cipEmptyDescription: string;
  packageEmptyTitle: string;
  packageEmptyDescription: string;
  lotLabel: string;
  labelInfoAction: string;
  printAction: string;
  cleanTankTitle: string;
  cleanTankNote: string;
  loadingTitle: string;
  loadingDescription: string;
  errorTitle: string;
  errorDescription: string;
  retryAction: string;
  permissionTitle: string;
  permissionDescription: string;
}

export interface E22ScreenProps {
  text: E22Text;
  state: 'ready' | 'loading' | 'error' | 'permission';
  cip?: E22CipRecord | null;
  packaging?: E22PackageRecord | null;
  onRetry?: () => void;
  onLotCodeChange?: (value: string) => void;
  onLabelInfo?: () => void;
  onPrint?: () => void;
}

function Facts({ facts }: { facts: E22Fact[] }): ReactNode {
  return (
    <dl className="e22-facts">
      {facts.map((fact) => (
        <div key={fact.id} className="e22-fact">
          <dt>{fact.label}</dt>
          <dd>{fact.tone ? <StatusBadge tone={fact.tone} label={fact.value} /> : fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function E22Screen({
  text,
  state,
  cip,
  packaging,
  onRetry,
  onLotCodeChange,
  onLabelInfo,
  onPrint,
}: E22ScreenProps) {
  const header = <PageHeader title={text.title} description={text.description} />;

  if (state === 'loading') {
    return (
      <div className="e22-screen">
        {header}
        <StateView kind="loading" title={text.loadingTitle} description={text.loadingDescription} />
      </div>
    );
  }
  if (state === 'error') {
    return (
      <div className="e22-screen">
        {header}
        <StateView
          kind="error"
          title={text.errorTitle}
          description={text.errorDescription}
          action={onRetry ? <Button onPress={onRetry}>{text.retryAction}</Button> : undefined}
        />
      </div>
    );
  }
  if (state === 'permission') {
    return (
      <div className="e22-screen">
        {header}
        <Callout tone="warning" title={text.permissionTitle}>
          {text.permissionDescription}
        </Callout>
      </div>
    );
  }

  const cipColumns: DataTableColumn<E22CipStep>[] = [
    { id: 'name', header: text.stepColumn, isRowHeader: true, render: (r) => r.name },
    { id: 'conc', header: text.concentrationColumn, numeric: true, render: (r) => r.concentration },
    { id: 'temp', header: text.temperatureColumn, numeric: true, render: (r) => r.temperature },
    { id: 'dur', header: text.durationColumn, numeric: true, render: (r) => r.duration },
  ];
  const packageColumns: DataTableColumn<E22PackageLine>[] = [
    { id: 'format', header: text.formatColumn, isRowHeader: true, render: (r) => r.format },
    { id: 'count', header: text.countColumn, numeric: true, render: (r) => r.count },
    { id: 'volume', header: text.volumeColumn, numeric: true, render: (r) => r.volume },
  ];

  return (
    <div className="e22-screen">
      {header}
      <div className="e22-grid">
        <section className="e22-panel" aria-labelledby="e22-cip-title">
          {cip?.subtitle && <p className="e22-subtitle">{cip.subtitle}</p>}
          <h2 id="e22-cip-title" className="e22-panel-title">
            {text.cipTitle}
          </h2>
          <DataTable
            aria-label={text.cipTableLabel}
            columns={cipColumns}
            rows={cip?.steps ?? []}
            emptyState={
              <StateView
                kind="empty"
                title={text.cipEmptyTitle}
                description={text.cipEmptyDescription}
              />
            }
          />
          {cip && cip.steps.length > 0 && <Facts facts={cip.facts} />}
          <Callout tone="info" title={text.cleanTankTitle}>
            {text.cleanTankNote}
          </Callout>
        </section>
        <section className="e22-panel" aria-labelledby="e22-package-title">
          {packaging?.subtitle && <p className="e22-subtitle">{packaging.subtitle}</p>}
          <h2 id="e22-package-title" className="e22-panel-title">
            {text.packageTitle}
          </h2>
          <DataTable
            aria-label={text.packageTableLabel}
            columns={packageColumns}
            rows={packaging?.lines ?? []}
            emptyState={
              <StateView
                kind="empty"
                title={text.packageEmptyTitle}
                description={text.packageEmptyDescription}
              />
            }
          />
          {packaging && packaging.lines.length > 0 && (
            <>
              <TextField
                label={text.lotLabel}
                value={packaging.lotCode}
                onChange={onLotCodeChange}
                isReadOnly={!onLotCodeChange}
              />
              <Facts facts={packaging.facts} />
              <div className="e22-actions">
                <Button variant="secondary" size="sm" onPress={onLabelInfo}>
                  {text.labelInfoAction}
                </Button>
                <Button variant="secondary" size="sm" onPress={onPrint}>
                  {text.printAction}
                </Button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
