import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

vi.mock('../../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  apiFetch,
}));

import { productionBoardLabels } from '../../i18n/productScreenLabels';
import ProductionBoard from './ProductionBoard';

const labels = productionBoardLabels((key) => key);
let vessels: { id: string; name: string }[] = [];
let posts: { key: string; body: unknown }[] = [];
let answers: unknown[] = [];

beforeEach(() => {
  vessels = [];
  posts = [];
  answers = [];
  apiFetch.mockImplementation(
    (path: string, options: { body?: unknown; idempotencyKey?: string }) => {
      if (path.endsWith('/production/board')) {
        return Promise.resolve({ columns: [], unassigned_vessels: [...vessels] });
      }
      posts.push({ key: options.idempotencyKey!, body: options.body });
      const answer = answers.shift();
      if (answer instanceof Error) return Promise.reject(answer);
      vessels.push({ id: 'v1', name: 'FV-9' });
      return Promise.resolve({ id: 'v1' });
    },
  );
});
afterEach(() => {
  cleanup();
  apiFetch.mockReset();
});

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save the tank' }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function open() {
  render(<ProductionBoard workspaceId="w1" allowed canAddTank labels={labels} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add a tank' }));
}

async function fill() {
  await open();
  type('Tank code', ' FV-9 ');
  type('Capacity (L)', '1000,5');
}

const problem = (status: number, extra: object = {}) =>
  new ApiError(status, { code: 'x', ...extra } as never);

describe('AddTankForm', () => {
  it('sends the contract body and reads the board again', async () => {
    await fill();
    save();
    expect(await screen.findByText('Tank saved: FV-9')).toBeTruthy();
    expect(await screen.findByText('FV-9')).toBeTruthy();
    expect(posts).toEqual([
      {
        key: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
        body: { code: 'FV-9', kind: 'fermenter', capacity_l: 1000.5 },
      },
    ]);
  });

  it('keeps the key after a lost answer', async () => {
    answers = [new TypeError('network')];
    await fill();
    save();
    expect(await screen.findByText(/No answer from the server/)).toBeTruthy();
    save();
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]!.key).toBe(posts[0]!.key);
  });

  it.each([
    [403, 'You do not have permission to add a tank.'],
    [409, 'Another tank already uses this code.'],
    [422, /refused the values/],
  ])('shows the state of %i and takes a new key', async (status, message) => {
    answers = [problem(status, { errors: [{ field: '/capacity_l', code: 'out_of_range' }] })];
    await fill();
    save();
    expect(await screen.findByText(message)).toBeTruthy();
    save();
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]!.key).not.toBe(posts[0]!.key);
  });

  it('sends nothing with an empty code or capacity', async () => {
    await open();
    save();
    expect(screen.getByText('Enter a code of 1 to 50 characters.')).toBeTruthy();
    expect(screen.getByText('Enter a number greater than zero.')).toBeTruthy();
    expect(posts).toEqual([]);
  });

  it('shows no button without the permission', async () => {
    render(<ProductionBoard workspaceId="w1" allowed labels={labels} />);
    expect(await screen.findByText('ui.production_board.vessels')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add a tank' })).toBeNull();
  });
});
