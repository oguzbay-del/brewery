import { useState, type FormEvent } from 'react';
import { createBackwardPlan } from './api';
import type { BackwardPlanResult } from './api';
import type { CalendarText } from './text';

interface Props {
  workspaceId: string;
  strings: CalendarText;
}

export default function BackwardPlanForm({ workspaceId, strings }: Props) {
  const [recipeVersionId, setRecipeVersionId] = useState('');
  const [readyDate, setReadyDate] = useState('');
  const [result, setResult] = useState<BackwardPlanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setResult(null);
    const recipeVersion = recipeVersionId.trim();
    if (!recipeVersion || !readyDate) {
      setError(strings.error);
      return;
    }
    setSubmitting(true);
    try {
      setResult(
        await createBackwardPlan(workspaceId, {
          recipe_version_id: recipeVersion,
          ready_date: readyDate,
        }),
      );
    } catch {
      setError(strings.error);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="calendar__plan">
      <h2>{strings.planTitle}</h2>
      <form onSubmit={submit} noValidate>
        <label htmlFor="calendar-version">{strings.recipeVersion}</label>
        <input
          id="calendar-version"
          value={recipeVersionId}
          onChange={(event) => setRecipeVersionId(event.target.value)}
        />
        <label htmlFor="calendar-ready">{strings.readyDate}</label>
        <input
          id="calendar-ready"
          type="date"
          value={readyDate}
          onChange={(event) => setReadyDate(event.target.value)}
        />
        <button type="submit" disabled={submitting}>
          {strings.plan}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {result && (
        <dl aria-label={strings.planTitle}>
          <dt>{strings.brewDate}</dt>
          <dd>{result.brew_date}</dd>
          <dt>{strings.fermentationDays}</dt>
          <dd>{result.fermentation_days}</dd>
          <dt>{strings.conditioningDays}</dt>
          <dd>{result.conditioning_days}</dd>
        </dl>
      )}
    </section>
  );
}
