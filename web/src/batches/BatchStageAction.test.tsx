import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Batch } from './api';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

import BatchStageAction from './BatchStageAction';

const batch = { id: 'b-1', stage: 'planned', version: 3 } as Batch;
const fetchMock = vi.fn();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** The write requests; the CSRF session read is not one of them. */
function writes() {
  return fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/transitions'));
}

function show(stage: Batch['stage'] = 'planned', onChanged = vi.fn()) {
  render(
    <BatchStageAction
      workspaceId="ws-1"
      batch={{ ...batch, stage }}
      stageName={stage}
      canRecord
      onChanged={onChanged}
    />,
  );
  return onChanged;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('BatchStageAction', () => {
  it('has no stage action for a batch on hold and links to its deviations', () => {
    render(
      <BatchStageAction
        workspaceId="ws-1"
        batch={{ ...batch, stage: 'brewing', on_hold: true }}
        stageName="Brewing"
        canRecord
        onChanged={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('link', { name: 'Open the deviation' })).toHaveAttribute(
      'href',
      '#/batches/b-1/deviations',
    );
  });

  it('sends the next stage with If-Match and gives the new batch back', async () => {
    fetchMock.mockResolvedValue(json({ ...batch, stage: 'brewing', version: 4 }));
    const onChanged = show();
    fireEvent.click(screen.getByRole('button', { name: 'Start brew day' }));
    await waitFor(() =>
      expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ stage: 'brewing' })),
    );
    const [url, init] = writes()[0]!;
    expect(url).toBe('/v1/workspaces/ws-1/batches/b-1/transitions');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"to_stage":"brewing"}');
    expect((init.headers as Headers).get('If-Match')).toBe('"3"');
  });

  it.each([
    ['planned', 'Start brew day'],
    ['brewing', 'Start fermentation'],
    ['fermenting', 'Start conditioning'],
    ['conditioning', 'Start packaging'],
    ['packaging', 'Complete batch'],
  ] as const)('shows the next stage of %s', (stage, name) => {
    show(stage);
    expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel batch' })).toBeInTheDocument();
  });

  it.each(['completed', 'cancelled'] as const)('has no action for a %s batch', (stage) => {
    show(stage);
    expect(screen.getByText(`Current stage: ${stage}`)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows nothing without the record permission', () => {
    const { container } = render(
      <BatchStageAction
        workspaceId="ws-1"
        batch={batch}
        stageName="planned"
        canRecord={false}
        onChanged={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('cancels only after a confirmation', async () => {
    fetchMock.mockResolvedValue(json({ ...batch, stage: 'cancelled' }));
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel batch' }));
    expect(writes()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Keep the batch' }));
    expect(writes()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel batch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel the batch' }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]![1].body).toBe('{"to_stage":"cancelled"}');
  });

  it.each([
    [409, 'conflict', 'This stage change is not possible. The batch was loaded again.'],
    [412, 'precondition_failed', 'The batch changed. It was loaded again. Try again.'],
  ])('shows a message and reads the batch again on %i', async (status, code, message) => {
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(
        url.endsWith('/transitions')
          ? json({ code }, status)
          : json({ ...batch, stage: 'brewing', version: 9 }),
      ),
    );
    const onChanged = show();
    fireEvent.click(screen.getByRole('button', { name: 'Start brew day' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    await waitFor(() =>
      expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ version: 9 })),
    );
  });

  it('shows the permission message on 403', async () => {
    fetchMock.mockResolvedValue(json({ code: 'forbidden' }, 403));
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Start brew day' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You do not have permission to change the batch stage.',
    );
  });
});
