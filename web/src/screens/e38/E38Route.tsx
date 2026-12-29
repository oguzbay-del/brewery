import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatGravity, formatNumber } from '../../i18n/numbers';
import { Button } from '../../kit';
import { ApiError } from '../../api/errors';
import { E38Screen, type E38MetricRow, type E38ScreenState } from './E38Screen';
import { listGuideStyles, listStyleMappings, type Style, type StyleMapping } from './api';
import { e38Text, type E38Text } from './text';

export interface E38RouteProps {
  workspaceId: string;
  bjcpGuideId: string;
  baGuideId: string;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; bjcp: Style[]; ba: Style[]; mappings: StyleMapping[] }
  | { kind: 'failed'; status: number | null };

function range(
  min: number | null | undefined,
  max: number | null | undefined,
  format: (value: number) => string = (value) => formatNumber(value),
): string {
  if (min == null && max == null) return '';
  const show = (value: number | null | undefined) => (value == null ? '' : format(value));
  return `${show(min)}–${show(max)}`;
}

function rowsFor(text: E38Text, bjcp: Style | undefined, ba: Style | undefined): E38MetricRow[] {
  const metrics: [string, (s: Style) => string][] = [
    [text.og, (s) => range(s.og_min_sg, s.og_max_sg, formatGravity)],
    [text.fg, (s) => range(s.fg_min_sg, s.fg_max_sg, formatGravity)],
    [text.ibu, (s) => range(s.ibu_min, s.ibu_max)],
    [text.srm, (s) => range(s.srm_min, s.srm_max)],
    [text.abv, (s) => range(s.abv_min_pct, s.abv_max_pct)],
    [text.co2, (s) => range(s.co2_min_vols, s.co2_max_vols)],
  ];
  return metrics
    .map(([metric, read], index) => ({
      id: String(index),
      metric,
      bjcp: bjcp ? read(bjcp) : '',
      ba: ba ? read(ba) : '',
    }))
    .filter((row) => row.bjcp !== '' || row.ba !== '');
}

export function E38Route(props: E38RouteProps) {
  return (
    <E38RouteContent
      key={JSON.stringify([props.workspaceId, props.bjcpGuideId, props.baGuideId])}
      {...props}
    />
  );
}

function E38RouteContent({ workspaceId, bjcpGuideId, baGuideId }: E38RouteProps) {
  const text = e38Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<string>('');

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listGuideStyles(workspaceId, bjcpGuideId, controller.signal),
      listGuideStyles(workspaceId, baGuideId, controller.signal),
      listStyleMappings(workspaceId, bjcpGuideId, baGuideId, controller.signal),
    ])
      .then(([bjcp, ba, mappings]) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'ready', bjcp: bjcp.items, ba: ba.items, mappings: mappings.items });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      });
    return () => controller.abort();
  }, [workspaceId, bjcpGuideId, baGuideId, attempt]);

  const retry = useCallback(() => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const bjcpStyles = useMemo(() => (load.kind === 'ready' ? load.bjcp : []), [load]);
  const styleId = bjcpStyles.some((s) => s.id === selected) ? selected : (bjcpStyles[0]?.id ?? '');
  const options = useMemo(
    () => bjcpStyles.map((s) => ({ label: s.name, value: s.id })),
    [bjcpStyles],
  );

  const rows = useMemo(() => {
    if (load.kind !== 'ready') return [];
    const bjcp = load.bjcp.find((s) => s.id === styleId);
    const mapping = load.mappings.find((m) => m.from_style_id === styleId);
    const ba = mapping ? load.ba.find((s) => s.id === mapping.to_style_id) : undefined;
    return rowsFor(text, bjcp, ba);
  }, [load, styleId, text]);

  let state: E38ScreenState | undefined;
  if (load.kind === 'loading') state = { kind: 'loading', title: text.loading };
  else if (load.kind === 'failed') {
    state =
      load.status === 403
        ? { kind: 'forbidden', title: text.forbiddenTitle }
        : {
            kind: 'error',
            title: text.errorTitle,
            action: <Button onPress={retry}>{text.retry}</Button>,
          };
  } else if (load.bjcp.length === 0) state = { kind: 'empty', title: text.emptyTitle };

  return (
    <E38Screen
      title={text.title}
      description={text.description}
      state={state}
      styleLabel={text.style}
      styleOptions={options}
      styleId={styleId}
      onStyleChange={setSelected}
      metricHeader={text.metric}
      bjcpHeader={text.bjcp}
      baHeader={text.ba}
      tableLabel={text.table}
      rows={rows}
      emptyTitle={text.rowsEmpty}
    />
  );
}
