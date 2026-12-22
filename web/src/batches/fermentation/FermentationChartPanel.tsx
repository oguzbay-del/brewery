import { useEffect, useMemo, useState } from 'react';
import type { TargetSegment } from './chartModel';
import { fermentationChartText } from './chartText';
import { FermentationChart, type TargetState } from './FermentationChart';
import type { Measurement } from './api';
import { loadTargetSegments } from './profileApi';

export interface FermentationChartPanelProps {
  workspaceId: string;
  batchId: string;
  measurements: Measurement[];
  locale: string;
}

type TargetLoad = { key: string; state: TargetState; segments: TargetSegment[] };

const noSegments: TargetSegment[] = [];

/** Loads the profile target of the batch and draws the chart of the given measurements. */
export function FermentationChartPanel({
  workspaceId,
  batchId,
  measurements,
  locale,
}: FermentationChartPanelProps) {
  const key = JSON.stringify([workspaceId, batchId]);
  const [target, setTarget] = useState<TargetLoad>({ key, state: 'loading', segments: [] });

  useEffect(() => {
    const controller = new AbortController();
    loadTargetSegments(workspaceId, batchId, controller.signal).then(
      (segments) => {
        if (controller.signal.aborted) return;
        setTarget({ key, state: segments.length > 0 ? 'ready' : 'missing', segments });
      },
      () => {
        if (controller.signal.aborted) return;
        setTarget({ key, state: 'error', segments: [] });
      },
    );
    return () => controller.abort();
  }, [workspaceId, batchId, key]);

  const current = target.key === key ? target : { key, state: 'loading' as const, segments: [] };
  const text = useMemo(() => fermentationChartText(locale), [locale]);

  return (
    <FermentationChart
      measurements={measurements}
      segments={current.segments.length > 0 ? current.segments : noSegments}
      targetState={current.state}
      text={text}
      locale={locale}
    />
  );
}
