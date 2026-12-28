import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import {
  getCalibrationSuggestion,
  listEquipment,
  proposeCalibration,
  updateEquipmentEfficiency,
  type CalibrationResponse,
  type CalibrationSuggestion,
  type Equipment,
} from './api';
import { ApiState, FormError } from './ApiState';
import { formatPercent, web06Text } from './text';
import './web06.css';
import { ScreenTip } from '../../help/ScreenTip';
import {
  FieldSet,
  Form,
  Heading,
  Input,
  Label,
  Legend,
  Option,
  SelectBox,
} from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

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

  const patchEquipment = useCallback((id: string, patch: Partial<Equipment>): void => {
    setEquipment((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const selected = equipment.find((item) => item.id === selectedId);

  return (
    <section className="web06-screen" aria-labelledby="calibration-heading">
      <header className="web06-screen__header">
        <Heading level={1} id="calibration-heading">
          {strings.calibration}
        </Heading>
        <p>{strings.calibrationBody}</p>
      </header>
      {state !== 'ready' ? (
        <ApiState kind={state} onRetry={() => setReload((value) => value + 1)} />
      ) : equipment.length === 0 ? (
        <ApiState kind="empty" />
      ) : (
        <>
          <div className="web06-form">
            <div className="web06-field">
              <Label htmlFor="web06-calibration-equipment">{strings.equipment}</Label>
              <SelectBox
                id="web06-calibration-equipment"
                value={selectedId}
                disabled={busy}
                onChange={(event) => {
                  setProposal(null);
                  setSelectedId(event.target.value);
                }}
              >
                {equipment.map((item) => (
                  <Option key={item.id} value={item.id}>
                    {item.name}
                    {item.efficiency_pct == null ? '' : ` · ${formatPercent(item.efficiency_pct)}`}
                  </Option>
                ))}
              </SelectBox>
            </div>
          </div>
          {selected && (
            <SuggestionPanel
              key={`${workspaceId} ${selected.id}`}
              workspaceId={workspaceId}
              equipment={selected}
              canWrite={canWrite}
              onChange={patchEquipment}
            />
          )}
          <div className="web06-grid">
            <Form className="web06-form" onSubmit={requestProposal}>
              <Heading level={2}>{strings.manualMeasurement}</Heading>
              <p className="web06-hint">{strings.yieldNote}</p>
              {canWrite && !denied && <ScreenTip id="calibration-measurement" />}
              {rows.map((row, index) => (
                <FieldSet className="web06-form" key={index}>
                  <Legend>
                    {strings.observations} {index + 1}
                  </Legend>
                  <Label>
                    {strings.wortVolume}
                    <Input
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
                  </Label>
                  <Label>
                    {strings.wortExtract}
                    <Input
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
                  </Label>
                  <Label>
                    {strings.maltWeight}
                    <Input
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
                  </Label>
                  <Label>
                    <Input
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
                  </Label>
                </FieldSet>
              ))}
              <div className="web06-actions">
                <Button
                  variant="secondary"
                  type="button"
                  isDisabled={busy || rows.length >= 20 || denied || !canWrite}
                  onClick={() => setRows((items) => [...items, emptyObservation()])}
                >
                  {strings.addObservation}
                </Button>
                <Button
                  variant="primary"
                  type="submit"
                  className="web06-button-primary"
                  isDisabled={busy || denied || !canWrite}
                >
                  {strings.propose}
                </Button>
              </div>
              {cursor && (
                <Button
                  variant="secondary"
                  type="button"
                  isDisabled={busy || loadingMore}
                  onClick={() => void loadMore()}
                >
                  {strings.loadMore}
                </Button>
              )}
              {error && <FormError>{error}</FormError>}
            </Form>
            <section className="web06-panel" aria-labelledby="calibration-result-heading">
              <Heading level={2} id="calibration-result-heading">
                {strings.brewhouseYield}
              </Heading>
              {!proposal ? (
                <ApiState kind="empty" />
              ) : proposal.proposal &&
                proposal.proposal.efficiency_pct !== undefined &&
                proposal.proposal.spread_pct !== undefined &&
                proposal.proposal.based_on !== undefined ? (
                <p>
                  <strong>{formatPercent(proposal.proposal.efficiency_pct)}</strong> ·{' '}
                  {proposal.proposal.based_on} {strings.observations} · {strings.spread}{' '}
                  {formatPercent(proposal.proposal.spread_pct)}
                </p>
              ) : (
                <FormError>
                  {proposal.reason === 'too_few_observations'
                    ? strings.tooFew
                    : strings.inconsistent}
                </FormError>
              )}
            </section>
          </div>
        </>
      )}
    </section>
  );
}

function reasonText(reason: string | null | undefined): string {
  const strings = web06Text();
  switch (reason) {
    case 'no_equipment':
      return strings.reasonNoEquipment;
    case 'split_efficiency':
      return strings.reasonSplit;
    case 'inconsistent_batches':
      return strings.reasonInconsistent;
    case 'no_consistent_difference':
      return strings.reasonNoDifference;
    default:
      return strings.reasonNotEnough;
  }
}

/** The only value that can change the profile: the suggestion from completed batches (#1971). */
function SuggestionPanel({
  workspaceId,
  equipment,
  canWrite,
  onChange,
}: {
  workspaceId: string;
  equipment: Equipment;
  canWrite: boolean;
  onChange: (id: string, patch: Partial<Equipment>) => void;
}) {
  const strings = web06Text();
  const [answer, setAnswer] = useState<CalibrationSuggestion | null>(null);
  const [failure, setFailure] = useState<'error' | 'denied' | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [message, setMessage] = useState<{ tone: 'status' | 'alert'; text: string } | null>(null);
  const equipmentId = equipment.id;

  useEffect(() => {
    const controller = new AbortController();
    getCalibrationSuggestion(workspaceId, equipmentId, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        setAnswer(result);
        // The list shows the values that the suggestion compares with.
        if (result.equipment_version != null && result.current_efficiency_pct != null) {
          onChange(equipmentId, {
            version: result.equipment_version,
            efficiency_pct: result.current_efficiency_pct,
          });
        }
      },
      (cause: unknown) => {
        if (controller.signal.aborted) return;
        setFailure(cause instanceof ApiError && cause.status === 403 ? 'denied' : 'error');
      },
    );
    return () => controller.abort();
  }, [workspaceId, equipmentId, reload, onChange]);

  const readAgain = (): void => {
    setAnswer(null);
    setFailure(null);
    setReload((value) => value + 1);
  };

  const accept = async (version: number, efficiencyPercent: number): Promise<void> => {
    if (busy || denied || !canWrite) return;
    setBusy(true);
    setMessage(null);
    try {
      const updated = await updateEquipmentEfficiency(
        workspaceId,
        { ...equipment, version },
        efficiencyPercent,
      );
      onChange(equipmentId, updated);
      setMessage({ tone: 'status', text: strings.saved });
      readAgain();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 412) {
        // No silent accept: the user sees the new values first.
        setMessage({ tone: 'alert', text: strings.suggestionChanged });
        readAgain();
      } else if (cause instanceof ApiError && cause.status === 403) {
        setDenied(true);
        setMessage({ tone: 'alert', text: strings.denied });
      } else {
        setMessage({ tone: 'alert', text: strings.saveError });
      }
    } finally {
      setBusy(false);
    }
  };

  const suggested = answer?.can_suggest ? answer.suggested_efficiency_pct : null;
  const version = answer?.equipment_version;

  return (
    <section className="web06-panel" aria-labelledby="calibration-suggestion-heading">
      <Heading level={2} id="calibration-suggestion-heading">
        {strings.suggestionTitle}
      </Heading>
      {failure === 'denied' ? (
        <FormError>{strings.denied}</FormError>
      ) : failure ? (
        <ApiState kind="error" onRetry={readAgain} />
      ) : !answer ? (
        <ApiState kind="loading" />
      ) : suggested != null && version != null ? (
        <>
          {answer.current_efficiency_pct != null && (
            <p>
              {strings.current}: {formatPercent(answer.current_efficiency_pct)}
            </p>
          )}
          <p>
            {strings.suggested}: <strong>{formatPercent(suggested)}</strong> · {answer.batches_used}{' '}
            {strings.batchesUsed}
          </p>
          <Button
            variant="primary"
            type="button"
            className="web06-button-primary"
            isDisabled={busy || denied || !canWrite}
            onClick={() => void accept(version, suggested)}
          >
            {strings.applyProposal}
          </Button>
        </>
      ) : (
        <p>{reasonText(answer.reason)}</p>
      )}
      {message?.tone === 'alert' && <FormError>{message.text}</FormError>}
      {message?.tone === 'status' && <p role="status">{message.text}</p>}
    </section>
  );
}
