import { useEffect, useState } from 'react';
import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import { ApiError } from '../../api/errors';
import { RecordDelete } from '../../components/record/RecordDelete';
import { RecordEdit } from '../../components/record/RecordEdit';
import { useLocale } from '../../i18n/locale';
import { useTranslate } from '../../i18n/useText';
import { Button, type StatusTone } from '../../kit';
import { vesselCipHash } from '../../shell/screenLinks';
import { E49Screen } from './E49Screen';
import { e49Text } from './text';

type Vessel = components['schemas']['Vessel'];
type History = components['schemas']['ChangeHistoryList'];

export interface E49RouteProps {
  workspaceId: string;
  vesselId: string;
  /** Permission `settings.equipment`: edit and delete the tank. */
  canManage?: boolean;
  onDeleted?: () => void;
}

type Load =
  | { kind: 'loading' | 'empty' | 'error' | 'permission' }
  | { kind: 'ready'; vessel: Vessel; history: History };

const TONES: Record<string, StatusTone> = {
  dirty: 'warning',
  cleaning: 'info',
  clean: 'success',
  sanitized: 'success',
};

export function E49Route(props: E49RouteProps) {
  return <E49Content key={`${props.workspaceId}:${props.vesselId}`} {...props} />;
}

function E49Content({
  workspaceId,
  vesselId,
  canManage = false,
  onDeleted = () => undefined,
}: E49RouteProps) {
  const translate = useTranslate();
  const locale = useLocale();
  const text = e49Text(translate);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const base = `/v1/workspaces/${encodeURIComponent(workspaceId)}/vessels/${encodeURIComponent(vesselId)}`;
    Promise.all([
      apiFetch<Vessel>(base, { signal }),
      apiFetch<History>(`${base}/history`, { signal }),
    ]).then(
      ([vessel, history]) => {
        if (!signal.aborted) setLoad({ kind: 'ready', vessel, history });
      },
      (error: unknown) => {
        if (signal.aborted) return;
        const status = error instanceof ApiError ? error.status : 0;
        setLoad({ kind: status === 403 ? 'permission' : status === 404 ? 'empty' : 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, vesselId, attempt]);

  if (load.kind !== 'ready') {
    const titles = {
      loading: text.loading,
      empty: text.notFound,
      permission: text.denied,
      error: text.error,
    };
    const retry = () => {
      setLoad({ kind: 'loading' });
      setAttempt((value) => value + 1);
    };
    return (
      <E49Screen
        title={text.title}
        kind={load.kind}
        status={{
          title: titles[load.kind],
          action: load.kind === 'error' ? <Button onPress={retry}>{text.retry}</Button> : undefined,
        }}
      />
    );
  }

  const { vessel, history } = load;
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/vessels/${encodeURIComponent(vesselId)}`;
  const name = vessel.name || vessel.code || text.title;
  const reload = () => setAttempt((value) => value + 1);
  const number = (value: number | null | undefined) =>
    value === null || value === undefined ? '—' : value.toLocaleString(locale);
  return (
    <E49Screen
      title={text.title}
      kind="ready"
      vessel={{
        name,
        details: [vessel.code, text.kind(vessel.kind)].filter(Boolean).join(' · '),
        // The batch list has no vessel filter, so the screen shows no batch.
        batch: '',
        status: {
          tone: TONES[vessel.cleaning_status ?? ''] ?? 'neutral',
          label: text.status(vessel.cleaning_status),
        },
        metrics: [
          { label: text.capacity, value: number(vessel.capacity_l), unit: 'L' },
          { label: text.pressure, value: number(vessel.max_pressure_bar), unit: 'bar' },
        ],
      }}
      management={
        canManage && (
          <>
            <RecordEdit
              moduleId="production"
              name={name}
              fields={[
                { name: 'code', label: text.field('code'), type: 'text', maxLength: 50 },
                { name: 'name', label: text.field('name'), type: 'text', maxLength: 200 },
                {
                  name: 'kind',
                  label: text.field('kind'),
                  type: 'select',
                  options: text.kinds.map((kind) => ({ value: kind, label: text.kind(kind) })),
                },
                {
                  name: 'capacity_l',
                  label: translate('ui.tank_edit.capacity'),
                  type: 'number',
                  min: 0.0001,
                },
                {
                  name: 'max_pressure_bar',
                  label: translate('ui.tank_edit.pressure'),
                  type: 'number',
                  min: 0.0001,
                  nullable: true,
                },
                { name: 'notes', label: text.field('notes'), type: 'notes', nullable: true },
              ]}
              record={vessel}
              save={(patch, version) =>
                apiFetch<Vessel>(path, {
                  method: 'PATCH',
                  contentType: 'application/merge-patch+json',
                  body: patch,
                  ifMatch: `"${version}"`,
                })
              }
              onSaved={reload}
              onStale={reload}
            />
            <RecordDelete
              moduleId="production"
              name={name}
              body={translate('ui.record.body_tank')}
              remove={() =>
                apiFetch<void>(path, { method: 'DELETE', ifMatch: `"${vessel.version}"` })
              }
              onDeleted={onDeleted}
              onStale={reload}
            />
          </>
        )
      }
      groups={[
        {
          id: 'maintenance',
          title: text.history,
          labels: {
            label: text.historyRecord,
            date: text.historyDate,
            detail: text.historyChanged,
          },
          rows: history.items.map((entry) => ({
            id: entry.id,
            label: text.version(entry.record_version),
            date: new Date(entry.created_at).toLocaleDateString(locale, { dateStyle: 'medium' }),
            detail: Object.keys((entry.previous_value ?? {}) as object)
              .map(text.field)
              .join(', '),
          })),
        },
      ]}
      // Cleaning opens the CIP form (E22). The other actions have no web screen for a tank yet.
      actions={(['measure', 'transfer', 'clean', 'print'] as const).map((id) => ({
        id,
        label: text[id],
        onPress: () => {
          if (id === 'clean') window.location.hash = vesselCipHash(vesselId);
        },
        disabled: id !== 'clean',
      }))}
    />
  );
}
