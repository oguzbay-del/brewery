import type { ReactNode } from 'react';
import {
  Cell,
  Checkbox,
  Column,
  Row,
  Table,
  TableBody,
  TableHeader,
  type Selection,
  type SortDescriptor,
} from 'react-aria-components';
import './DataTable.css';

export type { Selection, SortDescriptor };

export interface DataTableColumn<T> {
  id: string;
  header: string;
  render: (row: T) => ReactNode;
  /** Row header cell: names the row for assistive technology. One column should set it. */
  isRowHeader?: boolean;
  sortable?: boolean;
  /** Numeric columns are end-aligned and use tabular figures. */
  numeric?: boolean;
}

interface DataTableBaseProps<T extends { id: string | number }> {
  'aria-label': string;
  columns: DataTableColumn<T>[];
  rows: T[];
  /** `compact` is for pointer use, where many rows must fit. The default is `regular`. */
  density?: 'regular' | 'compact';
  sortDescriptor?: SortDescriptor;
  onSortChange?: (descriptor: SortDescriptor) => void;
  selectedKeys?: Selection;
  onSelectionChange?: (keys: Selection) => void;
  /** Rendered when `rows` is empty, for example a `StateView` with `kind="empty"`. */
  emptyState?: ReactNode;
}

/** Without selection, the selection labels are not used. */
interface DataTableNoSelectionProps {
  selectionMode?: 'none';
  selectAllLabel?: string;
}

/** With selection, every checkbox needs an accessible name from the text catalog. */
interface DataTableMultiSelectionProps<T extends { id: string | number }> {
  /** Adds a leading checkbox column. */
  selectionMode: 'multiple';
  /** Accessible name for the select-all checkbox (from the text catalog). */
  selectAllLabel: string;
  /** Accessible name for each row checkbox (from the text catalog). */
  selectRowLabel: (row: T) => string;
}

export type DataTableProps<T extends { id: string | number }> = DataTableBaseProps<T> &
  (DataTableNoSelectionProps | DataTableMultiSelectionProps<T>);

export function DataTable<T extends { id: string | number }>({
  columns,
  rows,
  emptyState,
  density = 'regular',
  ...props
}: DataTableProps<T>) {
  const selectionMode = props.selectionMode ?? 'none';
  const selectAllLabel = props.selectionMode === 'multiple' ? props.selectAllLabel : undefined;
  const selectRowLabel = props.selectionMode === 'multiple' ? props.selectRowLabel : undefined;
  const selectable = selectionMode === 'multiple';
  const rowHeaderId =
    columns.find((column) => column.isRowHeader)?.id ?? (selectable ? undefined : columns[0]?.id);

  return (
    <div className="kit-data-table-wrap" data-scroll-region>
      <Table
        aria-label={props['aria-label']}
        className="kit-data-table"
        data-density={density}
        selectionMode={selectionMode}
        selectedKeys={props.selectedKeys}
        onSelectionChange={props.onSelectionChange}
        sortDescriptor={props.sortDescriptor}
        onSortChange={props.onSortChange}
      >
        <TableHeader className="kit-data-table-head">
          {selectable && (
            <Column className="kit-data-table-select" width={44}>
              <Checkbox
                slot="selection"
                aria-label={selectAllLabel}
                className="kit-data-table-check"
              >
                <span className="kit-data-table-box" aria-hidden="true" />
              </Checkbox>
            </Column>
          )}
          {columns.map((column) => (
            <Column
              key={column.id}
              id={column.id}
              isRowHeader={column.id === rowHeaderId}
              allowsSorting={column.sortable}
              className="kit-data-table-column"
              data-numeric={column.numeric || undefined}
            >
              {({ allowsSorting, sortDirection }) => (
                <span className="kit-data-table-column-content">
                  <span className="kit-data-table-column-label">{column.header}</span>
                  {allowsSorting && (
                    <svg
                      className="kit-data-table-sort"
                      data-direction={sortDirection ?? 'none'}
                      aria-hidden="true"
                      focusable="false"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M12 5v14M6 13l6 6 6-6" />
                    </svg>
                  )}
                </span>
              )}
            </Column>
          ))}
        </TableHeader>
        <TableBody
          items={rows}
          // The table keeps a row until its object changes; a cell can also show other state.
          dependencies={[columns]}
          renderEmptyState={
            emptyState ? () => <div className="kit-data-table-empty">{emptyState}</div> : undefined
          }
        >
          {(row) => (
            <Row id={row.id} className="kit-data-table-row">
              {selectable && (
                <Cell className="kit-data-table-select">
                  <Checkbox
                    slot="selection"
                    aria-label={selectRowLabel?.(row)}
                    className="kit-data-table-check"
                  >
                    <span className="kit-data-table-box" aria-hidden="true" />
                  </Checkbox>
                </Cell>
              )}
              {columns.map((column) => (
                <Cell
                  key={column.id}
                  className="kit-data-table-cell"
                  data-numeric={column.numeric || undefined}
                >
                  {column.render(row)}
                </Cell>
              ))}
            </Row>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
