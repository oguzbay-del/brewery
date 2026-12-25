import { useEffect, useState } from 'react';
import { useTranslate } from '../../i18n/useText';
import { Button, StateView } from '../../kit';
import {
  isAccessError,
  listStyleGuides,
  type StyleGuide,
} from '../../recipes/style-comparison/api';
import { E38Route } from './E38Route';

export interface StyleGuideCompareRouteProps {
  workspaceId: string;
  /** Guide ids from the link. When both are present, the host does not read the guide list. */
  bjcpGuideId?: string;
  baGuideId?: string;
}

interface GuidePair {
  bjcp: string;
  ba: string;
}

const BJCP_NAME = /\bbjcp\b/i;
const BA_NAME = /\bbrewers association\b|^ba\b/i;

/** The newest edition of the guide whose name matches. */
function newestGuide(guides: StyleGuide[], name: RegExp): StyleGuide | undefined {
  return guides
    .filter((guide) => name.test(guide.name))
    .sort((left, right) => (right.year ?? 0) - (left.year ?? 0))[0];
}

export function findGuidePair(guides: StyleGuide[]): GuidePair | null {
  const bjcp = newestGuide(guides, BJCP_NAME);
  const ba = newestGuide(guides, BA_NAME);
  return bjcp && ba ? { bjcp: bjcp.id, ba: ba.id } : null;
}

type Load =
  | { key: string; kind: 'ready'; pair: GuidePair | null }
  | { key: string; kind: 'failed'; access: boolean };

/**
 * E38: finds the BJCP and Brewers Association guides in the workspace guide list, then
 * compares the two guides.
 */
export default function StyleGuideCompareRoute({
  workspaceId,
  bjcpGuideId,
  baGuideId,
}: StyleGuideCompareRouteProps) {
  if (bjcpGuideId && baGuideId) {
    return <E38Route workspaceId={workspaceId} bjcpGuideId={bjcpGuideId} baGuideId={baGuideId} />;
  }
  return <StyleGuidePairLoader workspaceId={workspaceId} />;
}

function StyleGuidePairLoader({ workspaceId }: { workspaceId: string }) {
  const translate = useTranslate();
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load | null>(null);
  const key = JSON.stringify([workspaceId, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    listStyleGuides(workspaceId, controller.signal).then(
      (guides) => {
        if (!controller.signal.aborted)
          setLoad({ key, kind: 'ready', pair: findGuidePair(guides) });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setLoad({ key, kind: 'failed', access: isAccessError(error) });
        }
      },
    );
    return () => controller.abort();
  }, [workspaceId, key]);

  const current = load?.key === key ? load : null;
  if (!current) {
    return <StateView kind="loading" title={translate('ui.style_comparison.loading')} />;
  }
  if (current.kind === 'failed') {
    return current.access ? (
      <StateView kind="error" title={translate('ui.style_comparison.access')} />
    ) : (
      <StateView
        kind="error"
        title={translate('ui.style_comparison.error')}
        action={
          <Button variant="secondary" onPress={() => setAttempt((value) => value + 1)}>
            {translate('ui.style_comparison.retry')}
          </Button>
        }
      />
    );
  }
  if (!current.pair) {
    return <StateView kind="empty" title={translate('ui.style_comparison.empty_guides')} />;
  }
  return (
    <E38Route
      workspaceId={workspaceId}
      bjcpGuideId={current.pair.bjcp}
      baGuideId={current.pair.ba}
    />
  );
}
