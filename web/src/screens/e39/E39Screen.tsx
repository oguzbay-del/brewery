import { useState } from 'react';
import { Button, Callout, SelectField, StateView, TextField } from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import './E39Screen.css';
import { Form } from '../../kit/Elements/Elements';

export type E39Mode = 'transfer' | 'split' | 'merge';
export type E39Status = 'ready' | 'loading' | 'empty' | 'error' | 'forbidden';

export interface E39Vessel {
  id: string;
  label: string;
}

export interface E39Request {
  mode: E39Mode;
  sourceIds: string[];
  destinationIds: string[];
  volumeLiters: string;
  lossLiters: string;
  note: string;
}

export interface E39Text {
  title: string;
  description: string;
  modeLabel: string;
  modeOptions: Record<E39Mode, string>;
  sourceLabel: string;
  secondSourceLabel: string;
  destinationLabel: string;
  secondDestinationLabel: string;
  volumeLabel: string;
  volumeError: string;
  lossLabel: string;
  lossError: string;
  noteLabel: string;
  placeholder: string;
  submit: string;
  submitting: string;
  sameVesselError: string;
  loadingTitle: string;
  emptyTitle: string;
  emptyDescription: string;
  errorTitle: string;
  errorDescription: string;
  retry: string;
  forbiddenTitle: string;
  forbiddenDescription: string;
  blockedTitle: string;
  blockedDescription: string;
  successTitle: string;
}

export interface E39ScreenProps {
  text: E39Text;
  status: E39Status;
  vessels: E39Vessel[];
  /** False while no backend operation exists for tank movements. */
  apiAvailable: boolean;
  submitting?: boolean;
  succeeded?: boolean;
  onSubmit?: (request: E39Request) => void;
  onRetry?: () => void;
  liveTwoVesselContract?: boolean;
  locked?: boolean;
}

const MODES: E39Mode[] = ['transfer', 'split', 'merge'];

export function E39Screen({
  text,
  status,
  vessels,
  apiAvailable,
  submitting = false,
  succeeded = false,
  onSubmit,
  onRetry,
  liveTwoVesselContract = false,
  locked = false,
}: E39ScreenProps) {
  const [mode, setMode] = useState<E39Mode>('transfer');
  const [source, setSource] = useState<string | null>(null);
  const [source2, setSource2] = useState<string | null>(null);
  const [dest, setDest] = useState<string | null>(null);
  const [dest2, setDest2] = useState<string | null>(null);
  const [volume, setVolume] = useState('');
  const [loss, setLoss] = useState('');
  const [note, setNote] = useState('');
  const [attempted, setAttempted] = useState(false);

  const header = <PageHeader title={text.title} description={text.description} />;

  if (status === 'loading') {
    return (
      <div className="e39">
        {header}
        <StateView kind="loading" title={text.loadingTitle} />
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className="e39">
        {header}
        <StateView
          kind="error"
          title={text.errorTitle}
          description={text.errorDescription}
          action={onRetry && <Button onPress={onRetry}>{text.retry}</Button>}
        />
      </div>
    );
  }
  if (status === 'forbidden') {
    return (
      <div className="e39">
        {header}
        <StateView
          kind="error"
          title={text.forbiddenTitle}
          description={text.forbiddenDescription}
        />
      </div>
    );
  }
  if (status === 'empty' || vessels.length === 0) {
    return (
      <div className="e39">
        {header}
        <StateView kind="empty" title={text.emptyTitle} description={text.emptyDescription} />
      </div>
    );
  }

  const options = vessels.map((v) => ({ value: v.id, label: v.label }));
  // The server merges one source tank into one target tank.
  const needsSecondSource = mode === 'merge' && !liveTwoVesselContract;
  const sources = needsSecondSource ? [source, source2] : [source];
  const needsSecondDestination = mode === 'split' && !liveTwoVesselContract;
  const dests = needsSecondDestination ? [dest, dest2] : [dest];
  const picked = [...sources, ...dests].filter((x): x is string => !!x);
  const duplicate = new Set(picked).size !== picked.length;
  const volumeValid =
    /^\d+([.,]\d+)?$/.test(volume.trim()) && Number(volume.trim().replace(',', '.')) > 0;
  const volumeNumber = volumeValid ? Number(volume.trim().replace(',', '.')) : NaN;
  const lossText = loss.trim();
  const lossNumber = Number(lossText.replace(',', '.'));
  const lossValid =
    lossText === '' ||
    (/^\d+([.,]\d+)?$/.test(lossText) &&
      Number.isFinite(lossNumber) &&
      lossNumber >= 0 &&
      (!volumeValid || lossNumber <= volumeNumber));
  const complete = sources.every(Boolean) && dests.every(Boolean);
  const canSubmit =
    apiAvailable && !locked && !submitting && complete && !duplicate && volumeValid && lossValid;

  const submit = () => {
    setAttempted(true);
    if (!canSubmit) return;
    onSubmit?.({
      mode,
      sourceIds: sources.filter((x): x is string => !!x),
      destinationIds: dests.filter((x): x is string => !!x),
      volumeLiters: volume.trim(),
      lossLiters: loss.trim(),
      note,
    });
  };

  return (
    <div className="e39">
      {header}
      {!apiAvailable && (
        <Callout tone="warning" title={text.blockedTitle}>
          {text.blockedDescription}
        </Callout>
      )}
      {succeeded && <Callout tone="success" title={text.successTitle} />}
      {attempted && duplicate && <Callout tone="error" title={text.sameVesselError} />}
      <Form
        className="e39-form"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <SelectField
          label={text.modeLabel}
          value={mode}
          onChange={(v) => setMode(v as E39Mode)}
          isDisabled={locked || submitting}
          options={MODES.map((m) => ({ value: m, label: text.modeOptions[m] }))}
        />
        <div className="e39-row">
          <SelectField
            label={text.sourceLabel}
            placeholder={text.placeholder}
            value={source}
            onChange={setSource}
            options={options}
            isDisabled={locked || submitting}
          />
          {needsSecondSource && (
            <SelectField
              label={text.secondSourceLabel}
              placeholder={text.placeholder}
              value={source2}
              onChange={setSource2}
              options={options}
              isDisabled={locked || submitting}
            />
          )}
        </div>
        <div className="e39-row">
          <SelectField
            label={text.destinationLabel}
            placeholder={text.placeholder}
            value={dest}
            onChange={setDest}
            options={options}
            isDisabled={locked || submitting}
          />
          {needsSecondDestination && (
            <SelectField
              label={text.secondDestinationLabel}
              placeholder={text.placeholder}
              value={dest2}
              onChange={setDest2}
              options={options}
              isDisabled={locked || submitting}
            />
          )}
        </div>
        <TextField
          label={text.volumeLabel}
          value={volume}
          onChange={setVolume}
          isDisabled={locked || submitting}
          inputMode="decimal"
          isInvalid={attempted && !volumeValid}
          errorMessage={text.volumeError}
        />
        <TextField
          label={text.lossLabel}
          value={loss}
          onChange={setLoss}
          isDisabled={locked || submitting}
          inputMode="decimal"
          isInvalid={!lossValid}
          errorMessage={text.lossError}
        />
        <TextField
          label={text.noteLabel}
          value={note}
          onChange={setNote}
          isDisabled={locked || submitting}
        />
        <div className="e39-actions">
          <Button type="submit" isDisabled={!canSubmit}>
            {submitting ? text.submitting : text.submit}
          </Button>
        </div>
      </Form>
    </div>
  );
}
