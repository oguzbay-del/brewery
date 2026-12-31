import { useLocale } from '../../i18n/locale';
import {
  HeaderCell,
  PlainTable,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from '../../kit/Elements/Elements';
import type { VersionInput } from './api';
import { editSessionText } from './editSessionText';

export interface ConflictRow {
  field: string;
  yours: unknown;
  theirs: unknown;
}

/** One row for each field that the server names in `conflicting_fields` and the user changed. */
export function conflictRows(
  current: { conflicting_fields: string[] } & Record<string, unknown>,
  changes: VersionInput,
): ConflictRow[] {
  const mine = changes as Record<string, unknown>;
  return current.conflicting_fields
    .filter((field) => field in mine)
    .map((field) => ({ field, yours: mine[field], theirs: current[field] }));
}

/** A value as text. A line section shows one "name amount" part for each line. */
function show(value: unknown, empty: string): string {
  if (value === null || value === undefined || value === '') return empty;
  if (Array.isArray(value)) {
    if (value.length === 0) return empty;
    return value
      .map((line: Record<string, unknown>) =>
        [
          line['name'] ?? line['agent'],
          line['amount_kg'] === undefined ? line['amount'] : `${String(line['amount_kg'])} kg`,
          line['time_min'] === undefined ? undefined : `${String(line['time_min'])} min`,
        ]
          .filter((part) => part !== undefined && part !== null)
          .join(' '),
      )
      .join('; ');
  }
  if (typeof value === 'object') {
    const name = (value as Record<string, unknown>)['name'];
    return typeof name === 'string' && name ? name : empty;
  }
  return String(value);
}

export function ConflictDifferences({
  rows,
  fieldLabel,
}: {
  rows: ConflictRow[];
  fieldLabel: (field: string) => string | null;
}) {
  const text = editSessionText(useLocale());
  return (
    <PlainTable aria-label={text.differences}>
      <TableHead>
        <TableRow>
          <HeaderCell scope="col">{text.field}</HeaderCell>
          <HeaderCell scope="col">{text.yours}</HeaderCell>
          <HeaderCell scope="col">{text.theirs}</HeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.field}>
            <HeaderCell scope="row">
              {fieldLabel(row.field) ?? text.sections[row.field] ?? row.field}
            </HeaderCell>
            <TableCell>{show(row.yours, text.empty)}</TableCell>
            <TableCell>{show(row.theirs, text.empty)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </PlainTable>
  );
}
