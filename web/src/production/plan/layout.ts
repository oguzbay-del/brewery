import type { TankPlanEntry } from './api';

/** Placement of bars on the day grid. These are screen positions only. */
const DAY_MS = 86_400_000;

/** Days from `from` to `date`, both `YYYY-MM-DD`. */
export function dayIndex(from: string, date: string): number {
  return Math.round((Date.parse(date) - Date.parse(from)) / DAY_MS);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export interface Bar {
  /** Position and width in percent of the range. */
  left: number;
  width: number;
}

/** The part of `[start, end)` that is in the range, or `null`. At least one day wide. */
export function bar(from: string, days: number, start: string, end: string): Bar | null {
  const first = dayIndex(from, start);
  const last = Math.max(dayIndex(from, end), first + 1);
  const left = Math.max(first, 0);
  const right = Math.min(last, days);
  if (right <= left) return null;
  return { left: (left / days) * 100, width: ((right - left) / days) * 100 };
}

/**
 * The lane of each entry, so that two entries of one vessel do not hide each other. An entry goes
 * into the first lane that is free on its first day.
 */
export function lanes(entries: TankPlanEntry[]): { entry: TankPlanEntry; lane: number }[] {
  const ends: string[] = [];
  return [...entries]
    .sort(
      (a, b) => a.start_date.localeCompare(b.start_date) || Number(a.planned) - Number(b.planned),
    )
    .map((entry) => {
      const free = ends.findIndex((end) => end <= entry.start_date);
      const lane = free === -1 ? ends.length : free;
      ends[lane] = entry.end_date;
      return { entry, lane };
    });
}
