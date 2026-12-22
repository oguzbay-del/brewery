import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client';
import { useText } from '../i18n/useText';
import { useWorkspace } from '../workspace/useWorkspace';
import ActualAmounts from './ActualAmounts';
import BatchListScreen from './BatchListScreen';

interface SessionWorkspace {
  id: string;
  permissions?: unknown;
}

interface BatchSession {
  workspaces: SessionWorkspace[];
}

function useBatchRecordPermission(workspaceId: string): boolean {
  const [permission, setPermission] = useState<{
    workspaceId: string;
    allowed: boolean;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<BatchSession>('/v1/me/session', { signal: controller.signal }).then(
      (session) => {
        if (controller.signal.aborted) return;
        const selected = session.workspaces.find((workspace) => workspace.id === workspaceId);
        setPermission({
          workspaceId,
          allowed:
            Array.isArray(selected?.permissions) && selected.permissions.includes('batch.record'),
        });
      },
      () => {
        if (!controller.signal.aborted) setPermission({ workspaceId, allowed: false });
      },
    );
    return () => controller.abort();
  }, [workspaceId]);

  return permission?.workspaceId === workspaceId ? permission.allowed : false;
}

function readSelectedBatchId(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('batch');
}

function useSelectedBatchId(): string | null {
  const [batchId, setBatchId] = useState<string | null>(readSelectedBatchId);

  useEffect(() => {
    const update = () => setBatchId(readSelectedBatchId());
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);

  return batchId;
}

export default function BatchRoute() {
  const workspace = useWorkspace();
  const loading = useText('ui.modules.loading');
  const empty = useText('ui.modules.empty');
  const error = useText('ui.connected_apps.error_title');

  if (workspace.status === 'loading') return <p role="status">{loading}</p>;
  if (workspace.status === 'empty') return <p>{empty}</p>;
  if (workspace.status === 'error') return <p role="alert">{error}</p>;
  return <ReadyBatchRoute workspaceId={workspace.workspaceId} />;
}

function ReadyBatchRoute({ workspaceId }: { workspaceId: string }) {
  const workspaceCanRecord = useBatchRecordPermission(workspaceId);
  const selectedBatchId = useSelectedBatchId();
  return (
    <>
      <BatchListScreen
        key={workspaceId}
        workspaceId={workspaceId}
        workspaceCanRecord={workspaceCanRecord}
      />
      {selectedBatchId !== null ? (
        <ActualAmounts key={selectedBatchId} workspaceId={workspaceId} batchId={selectedBatchId} />
      ) : null}
    </>
  );
}
