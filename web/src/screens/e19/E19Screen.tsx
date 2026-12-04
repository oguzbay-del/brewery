import { Button, Callout, StateView, StatusBadge, SummaryCard } from '../../kit';
import './E19Screen.css';

export type E19ScreenState = 'ready' | 'loading' | 'error' | 'permission';

/** One open step of a batch planned for the day (API: production_today, TodayItem). */
export interface E19Step {
  id: string;
  batchCode: string;
  batchName: string;
  stageLabel: string;
  kindLabel: string;
  name: string;
  status: 'pending' | 'running';
  statusLabel: string;
  /** Preformatted planned time range; omit when the step has no plan. */
  timeLabel?: string;
}

export interface E19ScreenText {
  title: string;
  description: string;
  dateLabel: string;
  summaryTotalLabel: string;
  summaryRunningLabel: string;
  summaryPendingLabel: string;
  listHeading: string;
  openStepLabel: string;
  retryLabel: string;
  loadingTitle: string;
  loadingDescription: string;
  emptyTitle: string;
  emptyDescription: string;
  errorTitle: string;
  errorDescription: string;
  permissionTitle: string;
  permissionDescription: string;
}

export interface E19ScreenProps {
  state: E19ScreenState;
  text: E19ScreenText;
  /** Preformatted date of the production day. */
  dateValue: string;
  steps: readonly E19Step[];
  /** Preformatted counts, so number formatting stays with the caller. */
  totalValue: string;
  runningValue: string;
  pendingValue: string;
  onOpenStep?: (step: E19Step) => void;
  onRetry?: () => void;
}

export function E19Screen({
  state,
  text,
  dateValue,
  steps,
  totalValue,
  runningValue,
  pendingValue,
  onOpenStep,
  onRetry,
}: E19ScreenProps) {
  return (
    <div className="e19-screen" data-screen="E19">
      <header className="e19-header">
        <h1>{text.title}</h1>
        <p>{text.description}</p>
        <p className="e19-date">
          <span>{text.dateLabel}</span> <time>{dateValue}</time>
        </p>
      </header>
      {state === 'loading' && (
        <StateView kind="loading" title={text.loadingTitle} description={text.loadingDescription} />
      )}
      {state === 'error' && (
        <StateView
          kind="error"
          title={text.errorTitle}
          description={text.errorDescription}
          action={
            onRetry && (
              <Button variant="secondary" onPress={onRetry}>
                {text.retryLabel}
              </Button>
            )
          }
        />
      )}
      {state === 'permission' && (
        <Callout tone="warning" title={text.permissionTitle}>
          {text.permissionDescription}
        </Callout>
      )}
      {state === 'ready' && steps.length === 0 && (
        <StateView kind="empty" title={text.emptyTitle} description={text.emptyDescription} />
      )}
      {state === 'ready' && steps.length > 0 && (
        <>
          <div className="e19-summary">
            <SummaryCard label={text.summaryTotalLabel} value={totalValue} />
            <SummaryCard label={text.summaryRunningLabel} value={runningValue} />
            <SummaryCard label={text.summaryPendingLabel} value={pendingValue} />
          </div>
          <section className="e19-list-section" aria-labelledby="e19-list-heading">
            <h2 id="e19-list-heading">{text.listHeading}</h2>
            <ul className="e19-list">
              {steps.map((step) => (
                <li key={step.id} className="e19-step" data-status={step.status}>
                  <div className="e19-step-main">
                    <strong>{step.name}</strong>
                    <span>
                      {step.batchCode} · {step.batchName}
                    </span>
                    <span>
                      {step.stageLabel} · {step.kindLabel}
                    </span>
                    {step.timeLabel && <span>{step.timeLabel}</span>}
                  </div>
                  <div className="e19-step-side">
                    <StatusBadge
                      tone={step.status === 'running' ? 'info' : 'neutral'}
                      label={step.statusLabel}
                    />
                    {onOpenStep && (
                      <Button variant="secondary" size="sm" onPress={() => onOpenStep(step)}>
                        {text.openStepLabel}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
