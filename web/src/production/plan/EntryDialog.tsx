import { useState } from 'react';
import { Button, Callout, Dialog } from '../../kit';
import { batchHref, formatDay } from './TankPlanScreen';
import { removePlannedPlacement, type TankPlanEntry } from './api';
import { tankPlanText } from './text';
import { TextLink } from '../../kit/Elements/Elements';

/** The details of one entry. A planned entry can be removed here. */
export function EntryDialog({
  workspaceId,
  entry,
  vesselName,
  canPlan,
  onClose,
  onRemoved,
}: {
  workspaceId: string;
  entry: TankPlanEntry;
  vesselName: string;
  canPlan: boolean;
  onClose: () => void;
  onRemoved: () => void;
}) {
  const text = tankPlanText();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const day = (date: string) =>
    formatDay(text.locale, date, { day: 'numeric', month: 'long', year: 'numeric' });

  function remove() {
    setPending(true);
    setFailed(false);
    removePlannedPlacement(workspaceId, entry.vessel_id, entry.occupancy_id).then(onRemoved, () => {
      setPending(false);
      setFailed(true);
    });
  }

  return (
    <Dialog
      title={`${entry.batch_name} · ${vesselName}`}
      closeLabel={text.close}
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <div className="tank-plan__form">
        <p>
          {entry.planned ? text.planned : (text.stages[entry.stage] ?? entry.stage)}
          {entry.volume_l != null &&
            ` · ${new Intl.NumberFormat(text.locale).format(entry.volume_l)}\u00a0L`}
        </p>
        <p>
          {day(entry.start_date)} –{' '}
          {entry.end_known
            ? `${day(entry.end_date)}${entry.open ? ` (${text.estimate})` : ''}`
            : text.unknownEnd}
        </p>
        {failed && <Callout tone="error" title={text.removeError} />}
        <p>
          <TextLink href={batchHref(entry)}>{text.openBatch}</TextLink>
        </p>
        {entry.planned && canPlan && (
          <Button variant="destructive" isDisabled={pending} onPress={remove}>
            {text.remove}
          </Button>
        )}
      </div>
    </Dialog>
  );
}
