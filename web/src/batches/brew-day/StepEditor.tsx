import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { newUuid } from '../../api/client';
import { ApiError } from '../../api/errors';
import { resolveLocale } from '../../i18n/catalog';
import { Button, Dialog, Icon, SelectField, TextField } from '../../kit';
import { Form } from '../../kit/Elements/Elements';
import { parseAmount } from '../amounts';
import { batchStepName } from '../stepNames';
import {
  addBrewDayStep,
  listBrewDaySteps,
  reorderBrewDaySteps,
  type BrewDayStep,
  type BrewDaySteps,
  type NewBrewDayStep,
} from './api';
import { stepEditText, type StepEditText } from './stepEditText';

const START = 'start';
const NAME_MAX = 200;
const DURATION_MAX_MIN = 43_200;

interface Props {
  workspaceId: string;
  batchId: string;
  /** In their order. */
  steps: BrewDayStep[];
  /** The step that the new step follows by default. */
  activeStepId?: string;
  onSteps: (steps: BrewDayStep[]) => void;
  /** Tells the host that a write is in progress. */
  onBusy?: (busy: boolean) => void;
  /** Draws the list. `moves` gives the buttons of a row while the order is open. */
  children: (moves: (step: BrewDayStep) => ReactNode) => ReactNode;
}

function failureText(cause: unknown, text: StepEditText): string {
  if (!(cause instanceof ApiError)) return text.error;
  if (cause.status === 403) return text.forbidden;
  if (cause.status === 409) {
    return cause.errors.some((item) => item.code === 'batch_closed') ? text.closed : text.stale;
  }
  return cause.status === 400 || cause.status === 422 ? text.rejected : text.error;
}

/** A new step can go only behind the last step that started. */
function firstFreePlace(steps: BrewDayStep[]): number {
  return steps.reduce((place, step, index) => (step.status === 'pending' ? place : index + 1), 0);
}

/** E04: adds a step to the brew day of the batch and changes the order of the waiting steps. */
export function StepEditor({
  workspaceId,
  batchId,
  steps,
  activeStepId,
  onSteps,
  onBusy,
  children,
}: Props) {
  const text = stepEditText();
  const [adding, setAdding] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [name, setName] = useState('');
  const [duration, setDuration] = useState('');
  const [place, setPlace] = useState(START);
  const [showErrors, setShowErrors] = useState(false);
  const busy = useRef(false);
  const attempt = useRef<{ payload: string; key: string } | null>(null);
  const focusAfterMove = useRef<{ id: string; up: boolean } | null>(null);
  const root = useRef<HTMLDivElement>(null);

  // The row moves in the document, so the focus goes back to the button of the same step.
  useEffect(() => {
    const target = focusAfterMove.current;
    if (!target || pending) return;
    focusAfterMove.current = null;
    const buttons = root.current?.querySelectorAll<HTMLButtonElement>(
      `[data-move="${target.id}"] button`,
    );
    const wanted = buttons?.[target.up ? 0 : 1];
    (wanted?.disabled ? buttons?.[target.up ? 1 : 0] : wanted)?.focus();
  }, [steps, pending]);

  const free = firstFreePlace(steps);
  const places = [
    ...(free === 0 ? [{ value: START, label: text.atStart }] : []),
    ...steps
      .slice(Math.max(free - 1, 0))
      .map((step) => ({ value: step.id, label: text.after(batchStepName(step)) })),
  ];

  const trimmed = name.trim();
  const nameInvalid = trimmed === '' || [...trimmed].length > NAME_MAX;
  const minutes = duration.trim() === '' ? null : parseAmount(duration, resolveLocale());
  const durationInvalid =
    duration.trim() !== '' && (minutes === null || minutes <= 0 || minutes > DURATION_MAX_MIN);

  async function run(write: () => Promise<BrewDaySteps>): Promise<BrewDaySteps | null> {
    if (busy.current) return null;
    busy.current = true;
    setPending(true);
    onBusy?.(true);
    setError(null);
    setMessage('');
    try {
      const result = await write();
      onSteps(result.items);
      return result;
    } catch (cause) {
      setError(failureText(cause, text));
      if (cause instanceof ApiError && cause.status === 409) {
        // Without this read the old list stays, and the next try gets the same answer.
        await listBrewDaySteps(workspaceId, batchId).then(
          (result) => onSteps(result.items),
          () => undefined,
        );
      }
      return null;
    } finally {
      busy.current = false;
      setPending(false);
      onBusy?.(false);
    }
  }

  function openAdd() {
    setName('');
    setDuration('');
    setShowErrors(false);
    setError(null);
    const preferred = places.find((item) => item.value === activeStepId) ?? places[0];
    setPlace(preferred?.value ?? START);
    setAdding(true);
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (nameInvalid || durationInvalid) {
      setShowErrors(true);
      return;
    }
    const chosen = places.some((item) => item.value === place) ? place : places[0]?.value;
    const body: NewBrewDayStep = {
      name: trimmed,
      duration_min: minutes,
      after_step_id: chosen === undefined || chosen === START ? null : chosen,
    };
    // A repeat of the same request keeps its key, so the server adds the step once.
    const payload = JSON.stringify(body);
    if (attempt.current?.payload !== payload) attempt.current = { payload, key: newUuid() };
    const { key } = attempt.current;
    const result = await run(async () => {
      await addBrewDayStep(workspaceId, batchId, body, key);
      attempt.current = null;
      return listBrewDaySteps(workspaceId, batchId);
    });
    if (result) setAdding(false);
  }

  async function move(step: BrewDayStep, up: boolean) {
    const from = steps.findIndex((item) => item.id === step.id);
    const to = up ? from - 1 : from + 1;
    const ids = steps.map((item) => item.id);
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    focusAfterMove.current = { id: step.id, up };
    const result = await run(() => reorderBrewDaySteps(workspaceId, batchId, ids));
    if (result) setMessage(text.moved(batchStepName(step), to + 1));
  }

  function moves(step: BrewDayStep): ReactNode {
    if (!ordering || step.status !== 'pending') return null;
    const index = steps.findIndex((item) => item.id === step.id);
    const label = batchStepName(step);
    const movable = (other: BrewDayStep | undefined) => other?.status === 'pending';
    return (
      <div className="brew-day__moves" data-move={step.id}>
        <Button
          variant="secondary"
          size="sm"
          iconOnly
          aria-label={text.moveUp(label)}
          isDisabled={pending || !movable(steps[index - 1])}
          onPress={() => void move(step, true)}
        >
          <Icon name="move-up" />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          iconOnly
          aria-label={text.moveDown(label)}
          isDisabled={pending || !movable(steps[index + 1])}
          onPress={() => void move(step, false)}
        >
          <Icon name="move-down" />
        </Button>
      </div>
    );
  }

  const canOrder = steps.some(
    (step, index) => step.status === 'pending' && steps[index + 1]?.status === 'pending',
  );

  return (
    <div className="brew-day__editor" ref={root}>
      <div className="brew-day__editor-actions">
        <Button variant="secondary" isDisabled={pending} onPress={openAdd}>
          {text.add}
        </Button>
        {(canOrder || ordering) && (
          <Button
            variant="secondary"
            aria-pressed={ordering}
            onPress={() => {
              setError(null);
              setMessage('');
              setOrdering((value) => !value);
            }}
          >
            {ordering ? text.orderDone : text.order}
          </Button>
        )}
      </div>
      <p role="status" className="brew-day__editor-message">
        {message}
      </p>
      {error !== null && !adding && <p role="alert">{error}</p>}
      {children(moves)}
      <Dialog
        title={text.addTitle}
        closeLabel={text.cancel}
        isOpen={adding}
        onOpenChange={setAdding}
      >
        <Form className="brew-day__add-form" noValidate onSubmit={(event) => void add(event)}>
          <TextField
            label={text.name}
            value={name}
            onChange={setName}
            isRequired
            isInvalid={showErrors && nameInvalid}
            errorMessage={text.nameRequired}
          />
          <TextField
            label={text.duration}
            inputMode="decimal"
            value={duration}
            onChange={setDuration}
            isInvalid={showErrors && durationInvalid}
            errorMessage={text.durationInvalid}
          />
          <SelectField label={text.place} options={places} value={place} onChange={setPlace} />
          {pending && <p role="status">{text.saving}</p>}
          {error !== null && <p role="alert">{error}</p>}
          <Button variant="primary" type="submit" isDisabled={pending}>
            {text.save}
          </Button>
        </Form>
      </Dialog>
    </div>
  );
}
