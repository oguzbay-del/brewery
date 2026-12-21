import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import { Button } from '../../kit';
import { getCalculationExplanation, type CalculationExplanation, type ExplainMetric } from './api';
import { E51Screen } from './E51Screen';
import { e51Text } from './text';

export interface E51RouteProps {
  workspaceId: string;
  versionId: string;
  metric?: ExplainMetric;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; value: CalculationExplanation }
  | { kind: 'error' | 'permission' };

export function E51Route(props: E51RouteProps) {
  return (
    <E51RouteContent
      key={JSON.stringify([props.workspaceId, props.versionId, props.metric])}
      {...props}
    />
  );
}

function E51RouteContent({ workspaceId, versionId, metric }: E51RouteProps) {
  const text = e51Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getCalculationExplanation(workspaceId, versionId, metric, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', value });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoad({
            kind: error instanceof ApiError && error.status === 403 ? 'permission' : 'error',
          });
        }
      });
    return () => controller.abort();
  }, [workspaceId, versionId, metric, attempt]);

  const heading = { title: text.title, description: text.description };
  switch (load.kind) {
    case 'loading':
      return <E51Screen {...heading} kind="loading" status={{ title: text.loading }} />;
    case 'permission':
      return <E51Screen {...heading} kind="permission" status={{ title: text.forbidden }} />;
    case 'error':
      return (
        <E51Screen
          {...heading}
          kind="error"
          status={{
            title: text.failed,
            action: (
              <Button
                onPress={() => {
                  setLoad({ kind: 'loading' });
                  setAttempt((current) => current + 1);
                }}
              >
                {text.retry}
              </Button>
            ),
          }}
        />
      );
    case 'ready':
      return load.value.metrics.length ? (
        <E51Screen {...heading} kind="ready" calculation={load.value} />
      ) : (
        <E51Screen {...heading} kind="empty" status={{ title: text.empty }} />
      );
  }
}
