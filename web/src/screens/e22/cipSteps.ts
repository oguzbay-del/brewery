import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';

export type CipStepBody = components['schemas']['CipStep'];

/** The step names that the catalogue has a text for (`ui.cip.step_<kind>`). */
export const CIP_STEP_KINDS = ['pre_rinse', 'caustic', 'rinse', 'acid', 'sanitizer'] as const;

/** The limit of `CipRunBody.steps`. */
export const CIP_STEPS_MAX = 30;

export interface CipStepRow {
  id: string;
  kind: string;
  startedAt: string;
  endedAt: string;
  temperature: string;
  concentration: string;
}

/**
 * A row is valid when it has a name and a time span inside the run, as the server demands.
 * `runStart` and `runEnd` are the values of the run fields of the form.
 */
export function stepValid(row: CipStepRow, runStart: string, runEnd: string): boolean {
  const start = Date.parse(row.startedAt);
  const end = Date.parse(row.endedAt);
  if (row.kind === '' || Number.isNaN(start) || Number.isNaN(end) || end < start) return false;
  return !(start < Date.parse(runStart)) && !(end > Date.parse(runEnd));
}
