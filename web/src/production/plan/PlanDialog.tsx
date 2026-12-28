import { parseDate, type CalendarDate } from '@internationalized/date';
import { useEffect, useRef, useState } from 'react';
import { newUuid } from '../../api/client';
import { ApiError } from '../../api/errors';
import { Button, Callout, DatePicker, Dialog, NumberField, SelectField } from '../../kit';
import { getOpenBatches, planPlacement, type PlanBatch, type TankPlanVessel } from './api';
import { tankPlanText } from './text';
import { Form } from '../../kit/Elements/Elements';

/** Plans one batch for one vessel. The server checks the values. */
export function PlanDialog({
  workspaceId,
  vessels,
  today,
  onClose,
  onSaved,
}: {
  workspaceId: string;
  vessels: TankPlanVessel[];
  today: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const text = tankPlanText();
  const [batches, setBatches] = useState<PlanBatch[] | null | 'error'>(null);
  const [vessel, setVessel] = useState<string | null>(null);
  const [batch, setBatch] = useState<string | null>(null);
  const [startsOn, setStartsOn] = useState<CalendarDate | null>(() => parseDate(today));
  const [endsOn, setEndsOn] = useState<CalendarDate | null>(() =>
    parseDate(today).add({ days: 14 }),
  );
  const [volume, setVolume] = useState(Number.NaN);
  const [attempted, setAttempted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The same request keeps its key until the server gives a clear answer.
  const request = useRef<{ signature: string; key: string } | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    getOpenBatches(workspaceId, controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) setBatches(items);
      },
      () => {
        if (!controller.signal.aborted) setBatches('error');
      },
    );
    return () => controller.abort();
  }, [workspaceId]);

  async function submit() {
    setAttempted(true);
    if (busy.current || !vessel || !batch || !startsOn || !endsOn) return;
    const body = {
      batch_id: batch,
      starts_on: startsOn.toString(),
      ends_on: endsOn.toString(),
      ...(Number.isNaN(volume) ? {} : { volume_l: volume }),
    };
    const signature = JSON.stringify([vessel, body]);
    if (request.current?.signature !== signature) {
      request.current = { signature, key: newUuid() };
    }
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await planPlacement(workspaceId, vessel, body, request.current.key);
      onSaved();
    } catch (cause) {
      if (cause instanceof ApiError) {
        if (cause.errors.some((issue) => issue.code === 'work_already_committed')) {
          onSaved();
          return;
        }
        // A new key only after a clear answer: else a retry could save the plan two times.
        if (cause.status < 500 && cause.code !== 'idempotency_in_progress') {
          request.current = null;
        }
        const known = cause.errors.map((issue) => text.errors[issue.code]).filter(Boolean);
        setError(known.join(' ') || text.saveError);
      } else {
        setError(text.saveError);
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const dateLabels = {
    openLabel: text.openCalendar,
    previousLabel: text.previousMonth,
    nextLabel: text.nextMonth,
  };

  return (
    <Dialog
      title={text.add}
      closeLabel={text.close}
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Form
        className="tank-plan__form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {batches === 'error' && <Callout tone="error" title={text.error} />}
        {Array.isArray(batches) && batches.length === 0 && (
          <Callout tone="info" title={text.noBatch} />
        )}
        <SelectField
          label={text.batch}
          placeholder={text.chooseBatch}
          options={
            Array.isArray(batches)
              ? batches.map((item) => ({ value: item.id, label: item.label }))
              : []
          }
          value={batch}
          onChange={setBatch}
          isInvalid={attempted && !batch}
          errorMessage={text.required}
        />
        <SelectField
          label={text.vessel}
          placeholder={text.chooseVessel}
          options={vessels.map((item) => ({ value: item.vessel_id, label: item.name }))}
          value={vessel}
          onChange={setVessel}
          isInvalid={attempted && !vessel}
          errorMessage={text.required}
        />
        <DatePicker
          {...dateLabels}
          label={text.startsOn}
          value={startsOn}
          onChange={(value) => setStartsOn(value as CalendarDate | null)}
          isInvalid={attempted && !startsOn}
          errorMessage={text.required}
        />
        <DatePicker
          {...dateLabels}
          label={text.endsOn}
          description={text.endsOnHint}
          value={endsOn}
          onChange={(value) => setEndsOn(value as CalendarDate | null)}
          isInvalid={attempted && !endsOn}
          errorMessage={text.required}
        />
        <NumberField label={text.plannedVolume} value={volume} onChange={setVolume} />
        {error && <Callout tone="error" title={error} />}
        <Button type="submit" isDisabled={pending}>
          {pending ? text.saving : text.save}
        </Button>
      </Form>
    </Dialog>
  );
}
