import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import {
  listEquipment,
  proposeCalibration,
  updateEquipmentEfficiency,
  type CalibrationResponse,
  type Equipment,
} from './api';
import { ApiState, FormError } from './ApiState';
import { formatPercent, web06Text } from './text';

interface Observation {
  wort_volume_l: string;
  wort_extract_p: string;
  malt_kg: string;
  measured_hot: boolean;
}

const emptyObservation = (): Observation => ({
  wort_volume_l: '',
  wort_extract_p: '',
  malt_kg: '',
  measured_hot: false,
});

export interface CalibrationScreenProps {
  workspaceId: string;
  canWrite?: boolean;
}

export function CalibrationScreen({ workspaceId, canWrite = true }: CalibrationScreenProps) {
  const strings = web06Text();
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [selectedId, setSelectedId] = useState('');
  const [rows, setRows] = useState<Observation[]>([emptyObservation(), emptyObservation()]);
  const [proposal, setProposal] = useState<CalibrationResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    listEquipment(workspaceId, null, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        setEquipment(result.items);
        setCursor(result.next_cursor);
        setSelectedId((value) =>
          result.items.some((item) => item.id === value) ? value : (result.items[0]?.id ?? ''),
        );
        setState('ready');
      },
      () => !controller.signal.aborted && setState('error'),
    );
    return () => controller.abort();
  }, [workspaceId, reload]);

  const observations = rows.map((row) => ({
    wort_volume_l: Number(row.wort_volume_l),
    wort_extract_p: Number(row.wort_extract_p),
    malt_kg: Number(row.malt_kg),
    ...(row.measured_hot ? { measured_hot: true } : {}),
  }));

  const loadMore = async (): Promise<void> => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await listEquipment(workspaceId, cursor);
      const unique = new Map([...equipment, ...page.items].map((item) => [item.id, item]));
      setEquipment([...unique.values()]);
      setCursor(page.next_cursor === cursor ? null : page.next_cursor);
    } catch {
      setError(strings.loadError);
    } finally {
      setLoadingMore(false);
    }
  };

  const requestProposal = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (busy || denied || !canWrite) return;
    if (
      !selectedId ||
      observations.length < 1 ||
      observations.some(
        (row) =>
          !Number.isFinite(row.wort_volume_l) ||
          row.wort_volume_l <= 0 ||
          !Number.isFinite(row.wort_extract_p) ||
          row.wort_extract_p <= 0 ||
          !Number.isFinite(row.malt_kg) ||
          row.malt_kg <= 0,
      )
    ) {
      setError(strings.formError);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await proposeCalibration(workspaceId, selectedId, { observations });
      setProposal(result);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) setDenied(true);
      setError(
        cause instanceof ApiError && cause.status === 403 ? strings.denied : strings.loadError,
      );
    } finally {
      setBusy(false);
    }
  };

  const apply = async (): Promise<void> => {
    const selected = equipment.find((item) => item.id === selectedId);
    const efficiencyPercent = proposal?.proposal?.efficiency_pct;
    if (!selected || efficiencyPercent === undefined || busy || denied || !canWrite) return;
    setBusy(true);
    try {
      const updated = await updateEquipmentEfficiency(workspaceId, selected, efficiencyPercent);
      setEquipment((items) => items.map((item) => (item.id === updated.id ? updated : item)));
      setProposal(null);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) {
        setDenied(true);
        setError(strings.denied);
      } else if (cause instanceof ApiError && cause.status === 412) {
        setProposal(null);
        setState('loading');
        setReload((value) => value + 1);
        setError(strings.loadError);
      } else {
        setError(strings.loadError);
      }
    } finally {
      setBusy(false);
    }
  };

  const selected = equipment.find((item) => item.id === selectedId);

  return (
    <section className="web06-screen" aria-labelledby="calibration-heading">
      <header className="web06-screen__header">
        <h1 id="calibration-heading">{strings.calibration}</h1>
        <p>{strings.calibrationBody}</p>
      </header>
      {state !== 'ready' ? (
        <ApiState kind={state} onRetry={() => setReload((value) => value + 1)} />
      ) : equipment.length === 0 ? (
        <ApiState kind="empty" />
      ) : (
        <div className="web06-grid">
          <form className="web06-form" onSubmit={requestProposal}>
            <div className="web06-field">
              <label htmlFor="web06-calibration-equipment">{strings.equipment}</label>
              <select
                id="web06-calibration-equipment"
                value={selectedId}
                disabled={busy || denied || !canWrite}
                onChange={(event) => {
                  setProposal(null);
                  setSelectedId(event.target.value);
                }}
              >
                {equipment.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.efficiency_pct}%
                  </option>
                ))}
              </select>
            </div>
            {rows.map((row, index) => (
              <fieldset className="web06-form" key={index}>
                <legend>
                  {strings.observations} {index + 1}
                </legend>
                <label>
                  {strings.wortVolume}
                  <input
                    type="number"
                    min="0.0001"
                    step="any"
                    value={row.wort_volume_l}
                    disabled={busy || denied || !canWrite}
                    onChange={(event) => {
                      setRows((items) =>
                        items.map((item, rowIndex) =>
                          rowIndex === index
                            ? { ...item, wort_volume_l: event.target.value }
                            : item,
                        ),
                      );
                    }}
                  />
                </label>
                <label>
                  {strings.wortExtract}
                  <input
                    type="number"
                    min="0.0001"
                    step="any"
                    value={row.wort_extract_p}
                    disabled={busy || denied || !canWrite}
                    onChange={(event) => {
                      setRows((items) =>
                        items.map((item, rowIndex) =>
                          rowIndex === index
                            ? { ...item, wort_extract_p: event.target.value }
                            : item,
                        ),
                      );
                    }}
                  />
                </label>
                <label>
                  {strings.maltWeight}
                  <input
                    type="number"
                    min="0.0001"
                    step="any"
                    value={row.malt_kg}
                    disabled={busy || denied || !canWrite}
                    onChange={(event) => {
                      setRows((items) =>
                        items.map((item, rowIndex) =>
                          rowIndex === index ? { ...item, malt_kg: event.target.value } : item,
                        ),
                      );
                    }}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={row.measured_hot}
                    disabled={busy || denied || !canWrite}
                    onChange={(event) => {
                      setRows((items) =>
                        items.map((item, rowIndex) =>
                          rowIndex === index
                            ? { ...item, measured_hot: event.target.checked }
                            : item,
                        ),
                      );
                    }}
                  />
                  {strings.measuredHot}
                </label>
              </fieldset>
            ))}
            <div className="web06-actions">
              <button
                type="button"
                disabled={busy || rows.length >= 20 || denied || !canWrite}
                onClick={() => setRows((items) => [...items, emptyObservation()])}
              >
                {strings.addObservation}
              </button>
              <button
                type="submit"
                className="web06-button-primary"
                disabled={busy || denied || !canWrite}
              >
                {strings.propose}
              </button>
            </div>
            {cursor && (
              <button type="button" disabled={busy || loadingMore} onClick={() => void loadMore()}>
                {strings.loadMore}
              </button>
            )}
            {error && <FormError>{error}</FormError>}
          </form>
          <section className="web06-panel" aria-labelledby="calibration-result-heading">
            <h2 id="calibration-result-heading">{strings.proposed}</h2>
            {!proposal ? (
              <ApiState kind="empty" />
            ) : proposal.proposal &&
              proposal.proposal.efficiency_pct !== undefined &&
              proposal.proposal.spread_pct !== undefined &&
              proposal.proposal.based_on !== undefined ? (
              <>
                <p>
                  {strings.current}: {formatPercent(proposal.current_efficiency_pct)}
                </p>
                <p>
                  <strong>{formatPercent(proposal.proposal.efficiency_pct)}</strong> ·{' '}
                  {proposal.proposal.based_on} {strings.observations} · {strings.spread}{' '}
                  {formatPercent(proposal.proposal.spread_pct)}
                </p>
                <button
                  type="button"
                  className="web06-button-primary"
                  disabled={busy || denied || !canWrite || !selected}
                  onClick={() => void apply()}
                >
                  {strings.applyProposal}
                </button>
              </>
            ) : (
              <FormError>
                {proposal.reason === 'too_few_observations' ? strings.tooFew : strings.inconsistent}
              </FormError>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
