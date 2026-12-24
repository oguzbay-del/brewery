import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

import FermentationHandoffSheet from './FermentationHandoffSheet';

const fetchMock = vi.fn();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Answers the batch read and the writes; `failMove` fails the first transition. */
function server(stage = 'brewing', failMove = false) {
  let fail = failMove;
  let current = { id: 'b-1', stage, version: 3 };
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (url.endsWith('/measurements')) return Promise.resolve(json({ created: 2 }));
    if (url.endsWith('/transitions')) {
      if (fail) {
        fail = false;
        return Promise.resolve(json({ code: 'internal' }, 500));
      }
      const { to_stage } = JSON.parse(String(init?.body)) as { to_stage: string };
      current = { ...current, stage: to_stage, version: current.version + 1 };
    }
    return Promise.resolve(json(current));
  });
}

function calls(suffix: string) {
  return fetchMock.mock.calls.filter(([url]) => String(url).endsWith(suffix));
}

function open(stage = 'brewing', onMoved = vi.fn()) {
  render(
    <FermentationHandoffSheet workspaceId="ws-1" batchId="b-1" stage={stage} onMoved={onMoved} />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Move to fermentation' }));
  return onMoved;
}

function fill(og: string, volume: string) {
  fireEvent.change(screen.getByLabelText('Actual original gravity (SG)'), {
    target: { value: og },
  });
  fireEvent.change(screen.getByLabelText('Volume into the fermenter (L)'), {
    target: { value: volume },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('FermentationHandoffSheet', () => {
  it('records OG and volume, then moves the batch', async () => {
    server();
    const onMoved = open();
    fill('1,052', '19.5');
    expect(await screen.findByText('The batch is now in fermentation.')).toBeInTheDocument();
    const body = JSON.parse(String(calls('/measurements')[0]![1].body)) as {
      items: { kind: string; value: number }[];
    };
    expect(body.items.map((item) => [item.kind, item.value])).toEqual([
      ['sg', 1.052],
      ['volume_l', 19.5],
    ]);
    expect(calls('/transitions').map(([, init]) => init.body)).toEqual([
      '{"to_stage":"fermenting"}',
    ]);
    expect(onMoved).toHaveBeenCalledWith(expect.objectContaining({ stage: 'fermenting' }));
  });

  it('starts the brew day first for a planned batch', async () => {
    server('planned');
    open('planned');
    fill('1.052', '19');
    await screen.findByText('The batch is now in fermentation.');
    expect(calls('/transitions').map(([, init]) => init.body)).toEqual([
      '{"to_stage":"brewing"}',
      '{"to_stage":"fermenting"}',
    ]);
  });

  it('keeps the values after a failed move and does not send the readings twice', async () => {
    server('brewing', true);
    open();
    fill('1.052', '19');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The batch could not move to fermentation. Try again.',
    );
    expect(screen.getByText('The readings are saved.')).toBeInTheDocument();
    expect(screen.getByLabelText('Actual original gravity (SG)')).toHaveValue('1.052');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('The batch is now in fermentation.');
    expect(calls('/measurements')).toHaveLength(1);
  });

  it('sends the same IDs again after failed readings and keeps the values', async () => {
    fetchMock.mockResolvedValue(json({ code: 'internal' }, 500));
    open();
    fill('1.052', '19');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The readings could not be saved. The batch did not move.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls('/measurements')).toHaveLength(2));
    expect(calls('/measurements')[1]![1].body).toBe(calls('/measurements')[0]![1].body);
    expect(screen.getByLabelText('Volume into the fermenter (L)')).toHaveValue('19');
  });

  it('refuses text that is not a number before a request', () => {
    open();
    fill('abc', '19');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the gravity as a number');
    fill('1.052', '0');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a volume above zero.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('offers nothing after fermentation started', () => {
    const { container } = render(
      <FermentationHandoffSheet
        workspaceId="ws-1"
        batchId="b-1"
        stage="fermenting"
        onMoved={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
