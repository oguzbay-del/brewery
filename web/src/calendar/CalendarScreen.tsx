import { useEffect, useMemo, useState } from 'react';
import { resolveLocale } from '../i18n/catalog';
import { formatDay } from '../i18n/dates';
import BackwardPlanForm from './BackwardPlanForm';
import { listCalendar, type CalendarEntry } from './api';
import { calendarText } from './text';
import './calendar.css';
import { Heading, Input, Label, List, ListItem } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: CalendarEntry[] };

export interface CalendarScreenProps {
  workspaceId: string;
}

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function todayRange() {
  const today = new Date();
  const toDate = new Date(today);
  toDate.setDate(toDate.getDate() + 30);
  return { from: toDateInputValue(today), to: toDateInputValue(toDate) };
}

export default function CalendarScreen({ workspaceId }: CalendarScreenProps) {
  const strings = calendarText();
  const locale = resolveLocale();
  const initial = useMemo(() => todayRange(), []);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [reload, setReload] = useState(0);
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    void listCalendar(workspaceId, from, to, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', items: result.items });
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, from, to, reload]);

  const groups = useMemo(() => {
    if (state.kind !== 'ready') return [];
    const grouped = new Map<string, CalendarEntry[]>();
    for (const entry of state.items) {
      const date = entry.planned_date ?? '';
      grouped.set(date, [...(grouped.get(date) ?? []), entry]);
    }
    return [...grouped.entries()].sort(([left], [right]) => left.localeCompare(right));
  }, [state]);

  return (
    <section
      className="calendar"
      data-testid="calendar-screen"
      data-state={state.kind}
      aria-busy={state.kind === 'loading'}
    >
      <Heading level={1}>{strings.title}</Heading>
      <div className="calendar__range">
        <Label htmlFor="calendar-from">{strings.from}</Label>
        <Input
          id="calendar-from"
          type="date"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        />
        <Label htmlFor="calendar-to">{strings.to}</Label>
        <Input
          id="calendar-to"
          type="date"
          value={to}
          onChange={(event) => setTo(event.target.value)}
        />
      </div>
      {state.kind === 'loading' && <p role="status">{strings.loading}</p>}
      {state.kind === 'error' && (
        <div role="alert">
          <p>{strings.error}</p>
          <Button variant="secondary" type="button" onClick={() => setReload((value) => value + 1)}>
            {strings.retry}
          </Button>
        </div>
      )}
      {state.kind === 'ready' &&
        (groups.length === 0 ? (
          <p>{strings.empty}</p>
        ) : (
          <div className="calendar__groups">
            {groups.map(([date, entries]) => (
              <section key={date} aria-label={date ? formatDay(date, locale) : strings.empty}>
                <Heading level={2}>{date ? formatDay(date, locale) : strings.empty}</Heading>
                <List card>
                  {entries.map((entry) => (
                    <ListItem key={entry.batch_id}>
                      <strong>{entry.name}</strong> <span>{entry.code}</span>
                    </ListItem>
                  ))}
                </List>
              </section>
            ))}
          </div>
        ))}
      <BackwardPlanForm workspaceId={workspaceId} strings={strings} />
    </section>
  );
}
