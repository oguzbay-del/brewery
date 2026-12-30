import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TradeDenied, TradeRecordList, TradeRecords } from './TradeRecords';
import { tradeSettingsText } from './texts';

const texts = tradeSettingsText('en').state;

afterEach(cleanup);

describe('TradeRecords', () => {
  it('TradeRecords shows the loading view while a read runs', () => {
    render(
      <TradeRecords
        label="Warehouses"
        state={{ status: 'loading' }}
        onRetry={() => undefined}
        texts={texts}
        hasRecords={false}
      >
        <p>records</p>
      </TradeRecords>,
    );

    expect(screen.getByRole('region', { name: 'Warehouses' })).toBeInTheDocument();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByText('records')).not.toBeInTheDocument();
  });

  it('TradeRecords shows the error view and calls the retry action', () => {
    const onRetry = vi.fn();

    render(
      <TradeRecords
        label="Warehouses"
        state={{ status: 'error' }}
        onRetry={onRetry}
        texts={texts}
        hasRecords={false}
      >
        <p>records</p>
      </TradeRecords>,
    );

    expect(screen.getByText('The data did not load')).toBeInTheDocument();
    expect(screen.getByText('Check the connection and try again.')).toBeInTheDocument();

    screen.getByRole('button', { name: 'Try again' }).click();

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('TradeRecords shows the records when the ready state has records', () => {
    render(
      <TradeRecords
        label="Warehouses"
        state={{ status: 'ready', items: [{ id: 'wh-1' }] }}
        onRetry={() => undefined}
        texts={texts}
        hasRecords
      >
        <p>DEPO-1</p>
      </TradeRecords>,
    );

    expect(screen.getByText('DEPO-1')).toBeInTheDocument();
    expect(screen.queryByText('No records')).not.toBeInTheDocument();
  });

  it('TradeRecords shows the empty view when the ready state has no record', () => {
    render(
      <TradeRecords
        label="Purchase items"
        state={{ status: 'ready', items: [] }}
        onRetry={() => undefined}
        texts={texts}
        hasRecords={false}
      >
        <p>HAM-1</p>
      </TradeRecords>,
    );

    expect(screen.getByText('No records')).toBeInTheDocument();
    expect(screen.getByText('This list has no record to show.')).toBeInTheDocument();
    expect(screen.queryByText('HAM-1')).not.toBeInTheDocument();
  });
});

describe('TradeDenied', () => {
  it('TradeDenied names its region and states the missing permission', () => {
    render(<TradeDenied label="Finished products" texts={texts} />);

    expect(screen.getByRole('region', { name: 'Finished products' })).toBeInTheDocument();
    expect(screen.getByText('This section is closed')).toBeInTheDocument();
    expect(screen.getByText('A trade permission is needed to read this list.')).toBeInTheDocument();
  });
});

describe('TradeRecordList', () => {
  it('TradeRecordList shows one block of labelled values per record', () => {
    render(
      <TradeRecordList
        records={[
          {
            id: 'wh-1',
            fields: [
              { key: 'code', label: 'Code', value: 'DEPO-1' },
              { key: 'name', label: 'Name', value: 'Main store' },
            ],
          },
          {
            id: 'wh-2',
            fields: [{ key: 'code', label: 'Code', value: 'DEPO-2' }],
          },
        ]}
      />,
    );

    expect(screen.getByText('DEPO-1')).toBeInTheDocument();
    expect(screen.getByText('Main store')).toBeInTheDocument();
    expect(screen.getAllByText('DEPO-2')).toHaveLength(1);
    expect(screen.getAllByText('Code')).toHaveLength(2);
  });

  it('TradeRecordList draws no record block when the list has no record', () => {
    const { container } = render(<TradeRecordList records={[]} />);

    expect(container.textContent).toBe('');
  });
});
