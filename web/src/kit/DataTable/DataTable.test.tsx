import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { StateView } from '../StateView/StateView';
import { DataTable, type DataTableColumn, type Selection, type SortDescriptor } from './DataTable';

interface Tank {
  id: string;
  name: string;
  volume: number;
}

const rows: Tank[] = [
  { id: 'a', name: 'FV2', volume: 300 },
  { id: 'b', name: 'FV1', volume: 1200 },
];

const columns: DataTableColumn<Tank>[] = [
  { id: 'name', header: 'Tank', isRowHeader: true, sortable: true, render: (r) => r.name },
  { id: 'volume', header: 'Volume', numeric: true, sortable: true, render: (r) => r.volume },
];

function Sortable() {
  const [sort, setSort] = useState<SortDescriptor>({ column: 'name', direction: 'ascending' });
  const sorted = [...rows].sort((x, y) => {
    const key = sort.column as keyof Tank;
    const order = x[key] < y[key] ? -1 : 1;
    return sort.direction === 'ascending' ? order : -order;
  });
  return (
    <DataTable
      aria-label="Tanks"
      columns={columns}
      rows={sorted}
      sortDescriptor={sort}
      onSortChange={setSort}
    />
  );
}

describe('DataTable', () => {
  it('renders an accessible grid with column and row headers', () => {
    render(<DataTable aria-label="Tanks" columns={columns} rows={rows} />);
    expect(screen.getByRole('grid', { name: 'Tanks' })).toBeVisible();
    expect(screen.getAllByRole('columnheader')).toHaveLength(2);
    expect(screen.getByRole('rowheader', { name: 'FV2' })).toBeVisible();
    expect(screen.getByRole('gridcell', { name: '1200' })).toHaveAttribute('data-numeric', 'true');
  });

  it('marks sortable columns and updates aria-sort when sorted', () => {
    render(<Sortable />);
    const volume = screen.getByRole('columnheader', { name: /Volume/ });
    expect(screen.getByRole('columnheader', { name: /Tank/ })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    expect(
      within(screen.getAllByRole('row').slice(1)[0] as HTMLElement).getByRole('rowheader'),
    ).toHaveTextContent('FV1');

    fireEvent.click(volume);
    expect(volume).toHaveAttribute('aria-sort', 'ascending');
    expect(
      within(screen.getAllByRole('row').slice(1)[0] as HTMLElement).getByRole('rowheader'),
    ).toHaveTextContent('FV2');
  });

  it('does not render a sort button for a column that is not sortable', () => {
    render(
      <DataTable
        aria-label="Tanks"
        columns={[{ id: 'name', header: 'Tank', render: (r) => r.name }]}
        rows={rows}
      />,
    );
    expect(screen.getByRole('columnheader')).not.toHaveAttribute('data-allows-sorting');
  });

  it('adds a selection checkbox column and reports selection', () => {
    const onSelectionChange = vi.fn();
    render(
      <DataTable
        aria-label="Tanks"
        columns={columns}
        rows={rows}
        selectionMode="multiple"
        selectAllLabel="Select all tanks"
        selectRowLabel={(r) => `Select ${r.name}`}
        onSelectionChange={onSelectionChange}
      />,
    );
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    fireEvent.click(screen.getByRole('checkbox', { name: /Select FV1/ }));
    expect([...(onSelectionChange.mock.calls.at(-1)?.[0] as Set<string>)]).toEqual(['b']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all tanks' }));
    expect((onSelectionChange.mock.calls.at(-1)?.[0] as Selection) === 'all').toBe(true);
  });

  it('uses the first data column as the row header when selection is enabled', () => {
    render(
      <DataTable
        aria-label="Tanks"
        columns={[{ id: 'name', header: 'Tank', render: (row) => row.name }]}
        rows={rows}
        selectionMode="multiple"
        selectAllLabel="Select all tanks"
        selectRowLabel={(row) => `Select ${row.name}`}
      />,
    );
    expect(screen.getByRole('rowheader', { name: 'FV2' })).toBeVisible();
  });

  it('shows selected rows from selectedKeys', () => {
    render(
      <DataTable
        aria-label="Tanks"
        columns={columns}
        rows={rows}
        selectionMode="multiple"
        selectedKeys={new Set(['a'])}
        selectAllLabel="Select all tanks"
        selectRowLabel={(r) => `Select ${r.name}`}
      />,
    );
    expect(screen.getByRole('checkbox', { name: /Select FV2/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Select FV1/ })).not.toBeChecked();
  });

  it('has no selection column by default', () => {
    render(<DataTable aria-label="Tanks" columns={columns} rows={rows} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('renders the emptyState prop when there are no rows', () => {
    render(
      <DataTable
        aria-label="Tanks"
        columns={columns}
        rows={[]}
        emptyState={<StateView kind="empty" title="No tanks" description="Add one." />}
      />,
    );
    expect(screen.getByRole('heading', { name: 'No tanks' })).toBeVisible();
    expect(screen.getByText('Add one.')).toBeVisible();
  });

  it('does not render the emptyState when rows exist', () => {
    render(
      <DataTable
        aria-label="Tanks"
        columns={columns}
        rows={rows}
        emptyState={<StateView kind="empty" title="No tanks" />}
      />,
    );
    expect(screen.queryByText('No tanks')).toBeNull();
  });
});
