import { useState } from 'react';
import { ApiError } from '../../api/errors';
import { Callout } from '../../kit';
import type { ModuleAccess } from '../../modules/ModulesProvider';
import type { WorkspaceMode } from '../../workspace/useWorkspace';
import { publishVersion, submitForReview } from './api';
import type { E02Text } from './text';
import { Heading } from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

export type PublishOutcome = 'approved' | 'in_review';
type Step = 'publish' | 'review';

/**
 * The steps the user can take on a draft. Home mode publishes with `recipe.edit`. Business mode
 * sends the draft to the approval box (E20) with `recipe.edit`; an approver
 * (`recipe.approve`) can also publish directly, as `recipe_version_publish` allows.
 * A session without a permission list leaves the check to the server.
 */
export function availableSteps(
  mode: WorkspaceMode | undefined,
  permissions: readonly string[] | undefined,
): Step[] {
  const can = (permission: string) => !permissions || permissions.includes(permission);
  if (mode === 'business') {
    const steps: Step[] = [];
    if (can('recipe.edit')) steps.push('review');
    if (permissions?.includes('recipe.approve')) steps.push('publish');
    return steps;
  }
  return can('recipe.edit') ? ['publish'] : [];
}

function failure(error: unknown, text: E02Text): { message: string; reload: boolean } {
  if (error instanceof ApiError) {
    if (error.status === 412) return { message: text.publishConflict, reload: true };
    if (error.status === 403) return { message: text.publishDenied, reload: false };
    if (error.status === 409) return { message: text.notDraft, reload: true };
    if (error.status === 422 && error.errors.some((issue) => issue.field === '/fermentables')) {
      return { message: text.needFermentable, reload: false };
    }
  }
  return { message: text.publishFailed, reload: false };
}

export interface PublishPanelProps {
  workspaceId: string;
  versionId: string;
  /** The `ETag` of the last saved state of the draft. */
  etag: string;
  mode: WorkspaceMode | undefined;
  permissions: readonly string[] | undefined;
  moduleAccess: ModuleAccess;
  text: E02Text;
  onDone: (outcome: PublishOutcome) => void;
  onReload: () => void;
}

export function PublishPanel({
  workspaceId,
  versionId,
  etag,
  mode,
  permissions,
  moduleAccess,
  text,
  onDone,
  onReload,
}: PublishPanelProps) {
  const [pending, setPending] = useState<Step | null>(null);
  const [error, setError] = useState<{ message: string; reload: boolean } | null>(null);
  const steps = availableSteps(mode, permissions);
  if (steps.length === 0) return null;
  const disabled = moduleAccess !== 'on' || pending !== null;

  function run(step: Step): void {
    if (pending) return;
    setPending(step);
    setError(null);
    const request =
      step === 'publish'
        ? publishVersion(workspaceId, versionId, etag).then(() => 'approved' as const)
        : submitForReview(workspaceId, versionId, etag).then(() => 'in_review' as const);
    request.then(
      (outcome) => {
        setPending(null);
        onDone(outcome);
      },
      (caught: unknown) => {
        setPending(null);
        setError(failure(caught, text));
      },
    );
  }

  return (
    <section className="e02__publish" aria-label={text.publishHeading}>
      <Heading level={2}>{text.publishHeading}</Heading>
      <p>{text.publishHint}</p>
      {mode === 'business' && <p>{text.reviewHint}</p>}
      {error && (
        <Callout
          tone="error"
          title={error.message}
          action={
            error.reload ? (
              <Button variant="secondary" type="button" onClick={onReload}>
                {text.reload}
              </Button>
            ) : undefined
          }
        >
          {null}
        </Callout>
      )}
      <div className="e02__publish-actions">
        {steps.includes('review') && (
          <Button
            variant="primary"
            type="button"
            isDisabled={disabled}
            onClick={() => run('review')}
          >
            {pending === 'review' ? text.submitting : text.submitReview}
          </Button>
        )}
        {steps.includes('publish') && (
          <Button
            // One primary action: the review step when the user has both.
            variant={steps.includes('review') ? 'secondary' : 'primary'}
            type="button"
            isDisabled={disabled}
            onClick={() => run('publish')}
          >
            {pending === 'publish'
              ? text.publishing
              : mode === 'business'
                ? text.approveAndPublish
                : text.publish}
          </Button>
        )}
      </div>
    </section>
  );
}
