import { useEffect, useState } from 'react';
import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import { ApiError } from '../../api/errors';
import { useLocale, useTranslate } from '../../i18n/useText';
import { Button } from '../../kit/Button/Button';

type RecipeCost = components['schemas']['RecipeCost'];

type CostState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'denied' }
  | { kind: 'ready'; cost: RecipeCost };

export interface CostLineProps {
  workspaceId: string;
  versionId: string;
  /** The permission list of the member. A list without `cost.view` hides the line. */
  permissions?: readonly string[];
  /** Changes after a saved draft. The server then calculates the cost again. */
  refreshKey?: string;
}

function CostRequest({ workspaceId, versionId }: Pick<CostLineProps, 'workspaceId' | 'versionId'>) {
  const locale = useLocale();
  const translate = useTranslate();
  const [state, setState] = useState<CostState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}/cost`;
    apiFetch<RecipeCost>(path, { method: 'POST', signal: controller.signal }).then(
      (cost) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', cost });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && error.status === 403;
        setState({ kind: denied ? 'denied' : 'error' });
      },
    );
    return () => controller.abort();
  }, [attempt, versionId, workspaceId]);

  if (state.kind === 'denied') return null;
  if (state.kind === 'loading') {
    return <p role="status">{translate('ui.recipe_cost.loading')}</p>;
  }
  if (state.kind === 'error') {
    return (
      <div role="alert" className="e02__retry">
        <p>{translate('ui.recipe_cost.error')}</p>
        <Button
          variant="secondary"
          type="button"
          onClick={() => {
            setState({ kind: 'loading' });
            setAttempt((value) => value + 1);
          }}
        >
          {translate('ui.recipe_cost.retry')}
        </Button>
      </div>
    );
  }

  const { cost_per_l: perLitre, currency, estimated, unpriced } = state.cost;
  // The server sends money as decimal text. The client only formats it.
  const amount =
    perLitre != null && currency
      ? new Intl.NumberFormat(locale, { style: 'currency', currency }).format(Number(perLitre))
      : null;
  return (
    <div className="e02__cost">
      <p className="e02__cost-line">
        <span>{translate('ui.recipe_cost.label')}</span> <span aria-hidden="true">·</span>{' '}
        <strong>
          {amount === null
            ? translate('ui.recipe_cost.no_prices')
            : translate('ui.recipe_cost.per_litre', { amount })}
        </strong>
        {amount !== null && estimated && (
          <span className="e02__cost-mark">{translate('ui.recipe_cost.estimated')}</span>
        )}
      </p>
      {unpriced.length > 0 && (
        <p className="e02__cost-note">
          {unpriced.length === 1
            ? translate('ui.recipe_cost.unpriced_one')
            : translate('ui.recipe_cost.unpriced', { count: unpriced.length })}
        </p>
      )}
    </div>
  );
}

/**
 * The cost per litre of one recipe version (E02). The server calculates the cost and checks the
 * permission: a member without `cost.view` makes no request and sees nothing.
 */
export function CostLine({ workspaceId, versionId, permissions, refreshKey }: CostLineProps) {
  if (permissions && !permissions.includes('cost.view')) return null;
  return (
    <CostRequest
      key={JSON.stringify([workspaceId, versionId, refreshKey ?? null])}
      workspaceId={workspaceId}
      versionId={versionId}
    />
  );
}
