import { useEffect, useState, type CSSProperties } from 'react';
import { withUnit } from '../../i18n/numbers';
import { ApiError } from '../../api/errors';
import { Button, SegmentedControl, StateView, SummaryCard } from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import { BATCHES_HASH, brewDayHash, fermentationHash, vesselHash } from '../../shell/screenLinks';
import { EntryDialog } from './EntryDialog';
import { PlanDialog } from './PlanDialog';
import { getTankPlan, type TankPlan, type TankPlanEntry, type TankPlanVessel } from './api';
import { addDays, bar, dayIndex, lanes, type Bar } from './layout';
import { tankPlanText } from './text';
import './tankPlan.css';
import { List, ListItem, TextLink } from '../../kit/Elements/Elements';

type Filter = 'all' | 'fermenter' | 'brite' | 'free' | 'problem';
type Load =
  { kind: 'loading' } | { kind: 'error' } | { kind: 'denied' } | { kind: 'ready'; plan: TankPlan };

export interface TankPlanScreenProps {
  workspaceId: string;
  /** Module access and permission `recipe.view`. */
  allowed: boolean;
  /** Writable module and permission `batch.plan`. */
  canPlan: boolean;
}

export function TankPlanScreen({ workspaceId, allowed, canPlan }: TankPlanScreenProps) {
  const text = tankPlanText();
  if (!allowed) return <StateView kind="error" title={text.denied} />;
  return <Plan key={workspaceId} workspaceId={workspaceId} canPlan={canPlan} />;
}

/** A `YYYY-MM-DD` value as text. UTC keeps the day. */
export function formatDay(locale: string, date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

export function batchHref(entry: TankPlanEntry): string {
  if (entry.stage === 'brewing') return brewDayHash(entry.batch_id);
  if (entry.stage === 'fermenting' || entry.stage === 'conditioning') {
    return fermentationHash(entry.batch_id);
  }
  return BATCHES_HASH;
}

function position({ left, width }: Bar, lane: number): CSSProperties {
  return { left: `${left}%`, width: `${width}%`, '--lane': lane } as CSSProperties;
}

function Plan({ workspaceId, canPlan }: { workspaceId: string; canPlan: boolean }) {
  const text = tankPlanText();
  const [weeks, setWeeks] = useState(4);
  const [from, setFrom] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<TankPlanEntry | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getTankPlan(workspaceId, from, weeks * 7, controller.signal).then(
      (plan) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', plan });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && (error.status === 401 || error.status === 403);
        setLoad({ kind: denied ? 'denied' : 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, from, weeks, attempt]);

  const reload = () => setAttempt((value) => value + 1);

  if (load.kind === 'loading') {
    return <StateView kind="loading" title={text.loading} />;
  }
  if (load.kind === 'denied') return <StateView kind="error" title={text.denied} />;
  if (load.kind === 'error') {
    return (
      <StateView
        kind="error"
        title={text.error}
        action={
          <Button
            variant="secondary"
            onPress={() => {
              setLoad({ kind: 'loading' });
              reload();
            }}
          >
            {text.retry}
          </Button>
        }
      />
    );
  }

  const { plan } = load;
  const { summary } = plan;
  const day = (date: string) => formatDay(text.locale, date, { day: 'numeric', month: 'short' });
  const number = new Intl.NumberFormat(text.locale, { maximumFractionDigits: 0 });
  const vesselName = (id: string) =>
    plan.vessels.find((vessel) => vessel.vessel_id === id)?.name ?? '';
  const open = new Set(plan.entries.filter((e) => e.open).map((e) => e.vessel_id));
  const clashing = new Set(plan.conflicts.map((c) => c.vessel_id));
  const shown = plan.vessels.filter((vessel: TankPlanVessel) => {
    if (filter === 'free') return !open.has(vessel.vessel_id);
    if (filter === 'problem') return clashing.has(vessel.vessel_id);
    return filter === 'all' || vessel.kind === filter;
  });
  const dates = Array.from({ length: plan.days }, (_, i) => addDays(plan.from, i));
  const todayAt = dayIndex(plan.from, plan.today);
  const firstConflict = plan.conflicts[0];

  return (
    <section className="tank-plan">
      <PageHeader
        title={text.title}
        description={`${day(plan.from)} – ${day(addDays(plan.from, plan.days - 1))}`}
        actions={
          canPlan && plan.vessels.length > 0 ? (
            <Button onPress={() => setAdding(true)}>{text.add}</Button>
          ) : undefined
        }
      />
      <div className="tank-plan__cards">
        <SummaryCard
          label={text.occupied}
          value={`${summary.occupied_count} / ${summary.vessel_count}`}
          description={text.emptyCount(summary.vessel_count - summary.occupied_count)}
        />
        <SummaryCard
          label={text.fill}
          value={new Intl.NumberFormat(text.locale, { style: 'percent' }).format(
            summary.fill_percent / 100,
          )}
          description={text.volume(
            number.format(summary.occupied_volume_l),
            number.format(summary.capacity_l),
          )}
        />
        <SummaryCard
          label={text.freeSoon}
          value={String(summary.free_soon.length)}
          description={summary.free_soon.join(', ') || text.none}
        />
        <SummaryCard
          label={text.conflicts}
          value={String(plan.conflicts.length)}
          description={
            firstConflict
              ? `${vesselName(firstConflict.vessel_id)} · ${day(firstConflict.start_date)}`
              : text.none
          }
        />
      </div>
      <div className="tank-plan__controls">
        <SegmentedControl
          label={text.filterLabel}
          value={filter}
          onChange={(value) => setFilter(value as Filter)}
          options={(Object.keys(text.filters) as Filter[]).map((value) => ({
            value,
            label: text.filters[value],
          }))}
        />
        <SegmentedControl
          label={text.rangeLabel}
          value={String(weeks)}
          onChange={(value) => setWeeks(Number(value))}
          options={[2, 4, 8].map((count) => ({ value: String(count), label: text.weeks(count) }))}
        />
        <div className="tank-plan__steps">
          <Button variant="secondary" size="sm" onPress={() => setFrom(addDays(plan.from, -7))}>
            {text.earlier}
          </Button>
          <Button variant="secondary" size="sm" onPress={() => setFrom(null)}>
            {text.today}
          </Button>
          <Button variant="secondary" size="sm" onPress={() => setFrom(addDays(plan.from, 7))}>
            {text.later}
          </Button>
        </div>
      </div>
      {plan.vessels.length === 0 && <StateView kind="empty" title={text.empty} />}
      {plan.vessels.length > 0 && shown.length === 0 && (
        <StateView kind="empty" title={text.noMatch} />
      )}
      {shown.length > 0 && (
        // The chart is wider than a narrow screen. The keyboard must reach the scroll area.
        <div className="tank-plan__scroll" tabIndex={0} role="region" aria-label={text.title}>
          <div className="tank-plan__chart" style={{ '--days': plan.days } as CSSProperties}>
            <div className="tank-plan__row tank-plan__row--head" aria-hidden="true">
              <span className="tank-plan__vessel">{text.vessel}</span>
              <div className="tank-plan__track">
                {dates.map((date) => (
                  <span
                    key={date}
                    className="tank-plan__day"
                    data-today={date === plan.today || undefined}
                  >
                    {plan.days <= 28 && (
                      <small>{formatDay(text.locale, date, { weekday: 'narrow' })}</small>
                    )}
                    {(plan.days <= 28 || dayIndex(plan.from, date) % 7 === 0) &&
                      formatDay(text.locale, date, { day: 'numeric' })}
                  </span>
                ))}
              </div>
            </div>
            <List className="tank-plan__rows">
              {shown.map((vessel) => {
                const placed = lanes(plan.entries.filter((e) => e.vessel_id === vessel.vessel_id));
                const laneCount = Math.max(1, ...placed.map((p) => p.lane + 1));
                return (
                  <ListItem key={vessel.vessel_id} className="tank-plan__row">
                    <span className="tank-plan__vessel">
                      <TextLink href={vesselHash(vessel.vessel_id)}>{vessel.name}</TextLink>
                      <small>
                        {text.kinds[vessel.kind] ?? vessel.kind} ·{' '}
                        {withUnit(number.format(vessel.capacity_l), 'L')}
                      </small>
                    </span>
                    <div
                      className="tank-plan__track"
                      style={{ '--lanes': laneCount } as CSSProperties}
                    >
                      {todayAt >= 0 && todayAt < plan.days && (
                        <span
                          className="tank-plan__now"
                          style={{ left: `${((todayAt + 0.5) / plan.days) * 100}%` }}
                        />
                      )}
                      {plan.cleanings
                        .filter((c) => c.vessel_id === vessel.vessel_id)
                        .map((cleaning) => {
                          const at = bar(plan.from, plan.days, cleaning.date, cleaning.date);
                          return (
                            at && (
                              <span
                                key={cleaning.date}
                                className="tank-plan__cip"
                                style={position(at, 0)}
                                title={`${text.cleaning} · ${day(cleaning.date)}`}
                              >
                                {text.cleaningShort}
                              </span>
                            )
                          );
                        })}
                      {placed.map(({ entry, lane }) => (
                        <EntryBars
                          key={entry.occupancy_id}
                          entry={entry}
                          lane={lane}
                          plan={plan}
                          onSelect={setSelected}
                        />
                      ))}
                      {plan.conflicts
                        .filter((c) => c.vessel_id === vessel.vessel_id)
                        .map((conflict) => {
                          const at = bar(
                            plan.from,
                            plan.days,
                            conflict.start_date,
                            conflict.end_date,
                          );
                          return (
                            at && (
                              <span
                                key={conflict.occupancy_ids.join()}
                                className="tank-plan__clash"
                                style={position(at, 0)}
                              />
                            )
                          );
                        })}
                    </div>
                  </ListItem>
                );
              })}
            </List>
          </div>
        </div>
      )}
      {plan.conflicts.length > 0 && (
        <List className="tank-plan__conflicts" aria-label={text.conflicts}>
          {plan.conflicts.map((conflict) => (
            <ListItem key={conflict.occupancy_ids.join()}>
              <strong>
                {text.conflict} · {vesselName(conflict.vessel_id)}
              </strong>{' '}
              {day(conflict.start_date)} – {day(addDays(conflict.end_date, -1))}
              {conflict.occupancy_ids.map((id) => {
                const entry = plan.entries.find((e) => e.occupancy_id === id);
                return (
                  entry && (
                    <Button key={id} variant="plain" size="sm" onPress={() => setSelected(entry)}>
                      {entry.batch_name}
                    </Button>
                  )
                );
              })}
            </ListItem>
          ))}
        </List>
      )}
      <List className="tank-plan__legend" aria-label={text.legend}>
        {['brewing', 'fermenting', 'conditioning', 'packaging'].map((stage) => (
          <ListItem key={stage} data-stage={stage}>
            {text.stages[stage]}
          </ListItem>
        ))}
        <ListItem data-stage="estimate">{text.estimate}</ListItem>
        <ListItem data-stage="plan">{text.planned}</ListItem>
        <ListItem data-stage="cip">{text.cleaning}</ListItem>
        <ListItem data-stage="clash">{text.conflict}</ListItem>
      </List>
      {selected && (
        <EntryDialog
          workspaceId={workspaceId}
          entry={selected}
          vesselName={vesselName(selected.vessel_id)}
          canPlan={canPlan}
          onClose={() => setSelected(null)}
          onRemoved={() => {
            setSelected(null);
            reload();
          }}
        />
      )}
      {adding && (
        <PlanDialog
          workspaceId={workspaceId}
          vessels={plan.vessels}
          today={plan.today}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            reload();
          }}
        />
      )}
    </section>
  );
}

/**
 * The bar of one entry. A batch that is in the vessel has two parts: solid until today, light for
 * the expected days.
 */
function EntryBars({
  entry,
  lane,
  plan,
  onSelect,
}: {
  entry: TankPlanEntry;
  lane: number;
  plan: TankPlan;
  onSelect: (entry: TankPlanEntry) => void;
}) {
  const text = tankPlanText();
  const solidEnd = entry.open ? addDays(plan.today, 1) : entry.end_date;
  const main = bar(plan.from, plan.days, entry.start_date, solidEnd);
  const rest =
    entry.open && entry.end_date > solidEnd
      ? bar(plan.from, plan.days, solidEnd, entry.end_date)
      : null;
  const stage = entry.planned ? text.planned : (text.stages[entry.stage] ?? entry.stage);
  const day = (date: string) => formatDay(text.locale, date, { day: 'numeric', month: 'short' });
  const until = entry.end_known ? day(entry.end_date) : text.unknownEnd;
  const label = `${entry.batch_name}, ${stage}, ${day(entry.start_date)} – ${until}`;
  // The name goes on the wider part, so that it can be read.
  const nameOnRest = rest !== null && (main === null || rest.width > main.width);
  const content = (
    <>
      <span>{entry.batch_name}</span>
      <small>{stage}</small>
    </>
  );
  return (
    <>
      {main && (
        <span
          className="tank-plan__slot"
          data-stage={entry.planned ? 'plan' : entry.stage}
          style={position(main, lane)}
        >
          <Button variant="plain" aria-label={label} onPress={() => onSelect(entry)}>
            {!nameOnRest && content}
          </Button>
        </span>
      )}
      {rest && (
        <span
          className="tank-plan__slot"
          data-stage={entry.stage}
          data-estimate
          style={position(rest, lane)}
        >
          <Button
            variant="plain"
            aria-label={`${text.estimate}: ${label}`}
            onPress={() => onSelect(entry)}
          >
            {nameOnRest && content}
          </Button>
        </span>
      )}
    </>
  );
}
