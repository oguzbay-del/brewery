import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import { parseTargetSteps } from '../../batches/fermentation/chartModel';
import { formatNumber, withUnit } from '../../i18n/numbers';
import { Button, Callout, DataTable, SelectField } from '../../kit';
import { Heading, TextLink } from '../../kit/Elements/Elements';
import { listFermentationProfiles, type FermentationProfile } from '../../screens/e27/api';
import { fermentationProfileHash } from '../../shell/screenLinks';
import { setRecipeFermentationProfile } from './api';
import { useRecipeFermentationText, type RecipeFermentationText } from './text';
import './fermentation.css';

export interface RecipeFermentationPanelProps {
  workspaceId: string;
  versionId: string;
  etag: string;
  /** The `fermentation_snapshot` of the draft. */
  snapshot: unknown;
  canEdit: boolean;
  /** The draft has a new version on the server. */
  onSaved: () => void;
}

type Load =
  { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: FermentationProfile[] };

function snapshotText(snapshot: unknown, key: 'name' | 'profile_id'): string | null {
  if (typeof snapshot !== 'object' || snapshot === null) return null;
  const value = (snapshot as Record<string, unknown>)[key];
  return typeof value === 'string' && value !== '' ? value : null;
}

function errorText(error: unknown, text: RecipeFermentationText): string {
  if (!(error instanceof ApiError)) return text.failed;
  if (error.status === 403) return text.forbidden;
  if (error.status === 409) return text.notDraft;
  if (error.status === 412) return text.conflict;
  if (error.errors.some((issue) => issue.code === 'profile_without_steps')) return text.noSteps;
  if (error.errors.some((issue) => issue.field === '/profile_id')) return text.gone;
  return text.failed;
}

/** The Fermentation tab of the recipe editor (E27): copies a saved profile into the draft. */
export function RecipeFermentationPanel({
  workspaceId,
  versionId,
  etag,
  snapshot,
  canEdit,
  onSaved,
}: RecipeFermentationPanelProps) {
  const text = useRecipeFermentationText();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; title: string } | null>(
    null,
  );

  useEffect(() => {
    if (!canEdit) return;
    const controller = new AbortController();
    listFermentationProfiles(workspaceId, controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', items });
      },
      () => {
        if (!controller.signal.aborted) setLoad({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, canEdit, attempt]);

  const steps = parseTargetSteps(snapshot);
  const items = load.kind === 'ready' ? load.items : [];
  const attachedId = snapshotText(snapshot, 'profile_id');
  const wanted = picked ?? attachedId;
  const selected = items.some((item) => item.id === wanted) ? wanted : null;

  function save(profileId: string | null): void {
    setIsSaving(true);
    setFeedback(null);
    setRecipeFermentationProfile(workspaceId, versionId, profileId, etag)
      .then(
        () => {
          setPicked(null);
          setFeedback({ tone: 'success', title: profileId ? text.attached : text.removed });
          onSaved();
        },
        (error: unknown) => setFeedback({ tone: 'error', title: errorText(error, text) }),
      )
      .finally(() => setIsSaving(false));
  }

  return (
    <section className="recipe-fermentation" aria-label={text.current}>
      <Heading level={2}>{snapshotText(snapshot, 'name') ?? text.unnamed}</Heading>
      {steps.length > 0 ? (
        <DataTable
          aria-label={text.current}
          rows={steps.map((step, index) => ({ ...step, id: index }))}
          columns={[
            {
              id: 'name',
              header: text.step,
              isRowHeader: true,
              render: (row) => row.name || String(row.id + 1),
            },
            {
              id: 'temperature',
              header: text.temperature,
              numeric: true,
              render: (row) => withUnit(formatNumber(row.tempC), '°C'),
            },
            {
              id: 'duration',
              header: text.duration,
              numeric: true,
              render: (row) => text.days(formatNumber(row.days, { maximumFractionDigits: 1 })),
            },
          ]}
        />
      ) : (
        <p>{text.none}</p>
      )}
      {feedback && <Callout tone={feedback.tone} title={feedback.title} />}
      {canEdit && (
        <>
          <p className="recipe-fermentation__hint">{text.hint}</p>
          {load.kind === 'loading' && <p role="status">{text.loading}</p>}
          {load.kind === 'error' && (
            <Callout
              tone="error"
              title={text.listError}
              action={
                <Button
                  variant="secondary"
                  onPress={() => {
                    setLoad({ kind: 'loading' });
                    setAttempt((value) => value + 1);
                  }}
                >
                  {text.retry}
                </Button>
              }
            />
          )}
          {load.kind === 'ready' && items.length === 0 && <p>{text.noProfiles}</p>}
          {items.length > 0 && (
            <SelectField
              label={text.picker}
              value={selected}
              options={items.map((item) => ({ value: item.id, label: item.name ?? item.id }))}
              onChange={setPicked}
              isDisabled={isSaving}
            />
          )}
          <div className="recipe-fermentation__actions">
            {items.length > 0 && (
              <Button
                variant="primary"
                isDisabled={!selected || isSaving}
                onPress={() => save(selected)}
              >
                {isSaving ? text.saving : text.attach}
              </Button>
            )}
            {steps.length > 0 && (
              <Button variant="secondary" isDisabled={isSaving} onPress={() => save(null)}>
                {text.remove}
              </Button>
            )}
            <TextLink href={fermentationProfileHash()}>{text.openProfiles}</TextLink>
          </div>
        </>
      )}
    </section>
  );
}
