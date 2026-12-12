import { Button, Callout, StateView, StatusBadge } from '../../kit';
import './E19Screen.css';

export type E19ScreenState = 'ready' | 'loading' | 'error' | 'permission';

/** One brew day from the server Today aggregate (API: today_get, brew days). */
export interface E19BrewDay {
  id: string;
  /** Preformatted date of the brew day. */
  dateLabel: string;
  /** Preformatted summary, for example the number of batches. */
  summaryLabel: string;
}

/** One active batch from the server Today aggregate (API: today_get, active batches). */
export interface E19ActiveBatch {
  id: string;
  code: string;
  name: string;
  stageLabel: string;
}

/** One due step from the server Today aggregate (API: today_get, due steps). */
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
  brewDaysHeading: string;
  activeBatchesHeading: string;
  dueStepsHeading: string;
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
  brewDays: readonly E19BrewDay[];
  activeBatches: readonly E19ActiveBatch[];
  dueSteps: readonly E19Step[];
  onOpenStep?: (step: E19Step) => void;
  onRetry?: () => void;
}

export function E19Screen({
  state,
  text,
  dateValue,
  brewDays,
  activeBatches,
  dueSteps,
  onOpenStep,
  onRetry,
}: E19ScreenProps) {
  const isEmpty = brewDays.length === 0 && activeBatches.length === 0 && dueSteps.length === 0;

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
      {state === 'ready' && isEmpty && (
        <StateView kind="empty" title={text.emptyTitle} description={text.emptyDescription} />
      )}
      {state === 'ready' && brewDays.length > 0 && (
        <section className="e19-section" aria-labelledby="e19-brew-days">
          <h2 id="e19-brew-days">{text.brewDaysHeading}</h2>
          <ul className="e19-list">
            {brewDays.map((day) => (
              <li key={day.id} className="e19-brew-day">
                <strong>{day.dateLabel}</strong>
                <span>{day.summaryLabel}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {state === 'ready' && activeBatches.length > 0 && (
        <section className="e19-section" aria-labelledby="e19-batches">
          <h2 id="e19-batches">{text.activeBatchesHeading}</h2>
          <ul className="e19-list">
            {activeBatches.map((batch) => (
              <li key={batch.id} className="e19-active-batch">
                <div className="e19-step-main">
                  <strong>{batch.name}</strong>
                  <span>{batch.code}</span>
                </div>
                <span>{batch.stageLabel}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {state === 'ready' && dueSteps.length > 0 && (
        <section className="e19-section" aria-labelledby="e19-steps">
          <h2 id="e19-steps">{text.dueStepsHeading}</h2>
          <ul className="e19-list">
            {dueSteps.map((step) => (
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
      )}
    </div>
  );
}
