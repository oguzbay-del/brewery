import { useCallback, useEffect, useState } from 'react';
import { Button, Callout } from '../../kit';
import { ApiError } from '../../api/errors';
import { listAlertRules, listMembers, listRoles, listShifts } from './api';
import type { AlertRule, Member, Role, ShiftList } from './api';
import { ApiState } from './ApiState';
import { EscalationPanel } from './EscalationPanel';
import { ShiftsPanel } from './ShiftsPanel';
import { web06Text } from './text';

export interface OnCallSectionProps {
  workspaceId: string;
  business: boolean;
  canManage: boolean;
  canWrite: boolean;
  /** The user has `batch.record`, which a change of an alert rule also needs. */
  canRecord: boolean;
  userId?: string;
  /** Time zone of a new shift. */
  timezone: string;
}

interface Data {
  /** `null` when the user cannot read the rules. */
  rules: AlertRule[] | null;
  shifts: ShiftList;
  /** `null` when the list was not read. */
  members: Member[] | null;
  roles: Role[] | null;
}

/** Shifts and escalation of the workspace (E57, Business). */
export function OnCallSection({ business, ...props }: OnCallSectionProps) {
  const strings = web06Text();
  if (!business) return <Callout tone="info" title={strings.businessOnly} />;
  return <OnCallData {...props} />;
}

function OnCallData({
  workspaceId,
  canManage,
  canWrite,
  canRecord,
  userId,
  timezone,
}: Omit<OnCallSectionProps, 'business'>) {
  const strings = web06Text();
  const editable = canManage && canWrite;
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      // A refusal of the rules must not hide the shifts.
      listAlertRules(workspaceId, signal).catch((cause: unknown) => {
        if (cause instanceof ApiError && cause.status === 403) return null;
        throw cause;
      }),
      listShifts(workspaceId, signal),
      // A refusal of these lists must not hide the shifts and the chains.
      canManage ? listMembers(workspaceId, signal).catch(() => null) : null,
      canManage ? listRoles(workspaceId, signal).catch(() => null) : null,
    ]).then(
      ([rules, shifts, members, roles]) => {
        if (signal.aborted) return;
        setData({ rules, shifts, members, roles });
        setFailed(false);
      },
      () => !signal.aborted && setFailed(true),
    );
    return () => controller.abort();
  }, [workspaceId, canManage, reload]);

  const refresh = useCallback(() => setReload((value) => value + 1), []);

  // A failed refresh keeps the panels and their drafts.
  if (!data) return <ApiState kind={failed ? 'error' : 'loading'} onRetry={refresh} />;
  return (
    <>
      {failed && (
        <Callout
          tone="warning"
          title={strings.refreshFailed}
          action={
            <Button variant="secondary" onPress={refresh}>
              {strings.retry}
            </Button>
          }
        />
      )}
      {!canManage && <Callout tone="info" title={strings.manageNeeded} />}
      {!canWrite && <Callout tone="info" title={strings.readOnlyModule} />}
      {canManage && (!data.members || !data.roles) && (
        <Callout tone="warning" title={strings.targetsUnavailable} />
      )}
      <ShiftsPanel
        workspaceId={workspaceId}
        list={data.shifts}
        members={data.members ?? []}
        roles={data.roles ?? []}
        userId={userId}
        timezone={timezone}
        editable={editable}
        onChanged={refresh}
      />
      {data.rules ? (
        <EscalationPanel
          workspaceId={workspaceId}
          rules={data.rules}
          shifts={data.shifts.shifts}
          members={data.members ?? []}
          roles={data.roles ?? []}
          userId={userId}
          editable={editable && canRecord}
          recordNeeded={editable && !canRecord}
          onChanged={refresh}
        />
      ) : (
        <Callout tone="info" title={strings.rulesDenied} />
      )}
    </>
  );
}
