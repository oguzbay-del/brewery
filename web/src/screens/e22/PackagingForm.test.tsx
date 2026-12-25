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

import { E22Route } from './E22Route';

const batch = { id: 'b1', code: 'B-0001', name: 'House IPA' };
const keg = { id: 't1', name: 'Keg 30 L' };
const run = {
  id: 'run-1',
  batch_id: 'b1',
  package_type_id: 't1',
  planned_volume: 100.5,
  filled_count: 0,
  filled_volume: 0,
  loss_volume: 0,
  container_ids: [],
  operator_id: 'u1',
  created_at: '2026-12-03T09:00:00Z',
};

type Post = { key: string; body: unknown };
let posts: Post[] = [];
let answers: unknown[] = [];
let batches: unknown = { items: [batch], next_cursor: null };

beforeEach(() => {
  posts = [];
  answers = [];
  batches = { items: [batch], next_cursor: null };
  apiFetch.mockImplementation((path: string, options: RequestInit & { body?: unknown }) => {
    if (path.includes('/cip-runs')) return Promise.resolve({ items: [], next_cursor: null });
    if (path.includes('/batches')) {
      return batches instanceof Error ? Promise.reject(batches) : Promise.resolve(batches);
    }
    if (path.endsWith('/package-types')) return Promise.resolve({ items: [keg] });
    posts.push({
      key: (options.headers as Record<string, string>)['idempotency-key']!,
      body: options.body,
    });
    const answer = answers.shift() ?? run;
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });
});
afterEach(() => {
  cleanup();
  apiFetch.mockReset();
});

async function choose(label: string, option: string) {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(label) }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

const submit = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Save the packaging run' }));
const typeVolume = (value: string) =>
  fireEvent.change(screen.getByLabelText('Planned volume (L)'), { target: { value } });

async function fill(volume = '100,5') {
  render(<E22Route workspaceId="w1" canWrite />);
  await choose('Batch', 'B-0001 · House IPA');
  await choose('Package type', 'Keg 30 L');
  typeVolume(volume);
}

const problem = (status: number, extra: object = {}) =>
  new ApiError(status, { code: 'x', ...extra } as never);

describe('E22 packaging run form', () => {
  it('sends the contract body with a key and shows the stored run', async () => {
    await fill();
    submit();
    expect(await screen.findByText('The packaging run is saved.')).toBeTruthy();
    expect(posts).toEqual([
      {
        key: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
        body: { batch_id: 'b1', package_type_id: 't1', planned_volume: 100.5 },
      },
    ]);
    expect(screen.getByText('run-1')).toBeTruthy();
    expect(screen.getByText('100.5 L')).toBeTruthy();
  });

  it('sends the same key again after a lost answer, and a new key after a success', async () => {
    answers = [new TypeError('network'), problem(503)];
    await fill();
    submit();
    expect(await screen.findByText(/No answer from the server/)).toBeTruthy();
    submit();
    await waitFor(() => expect(posts).toHaveLength(2));
    await waitFor(() => submit());
    expect(await screen.findByText('The packaging run is saved.')).toBeTruthy();
    expect(new Set(posts.map((post) => post.key)).size).toBe(1);
    typeVolume('100,5');
    submit();
    await waitFor(() => expect(posts).toHaveLength(4));
    expect(posts[3]!.key).not.toBe(posts[0]!.key);
  });

  it.each([
    [403, 'You do not have permission to record packaging.'],
    [404, /was not found/],
    [409, /because of a conflict/],
    [422, /refused the values/],
  ])('shows the state of %i and takes a new key', async (status, message) => {
    answers = [problem(status, { errors: [{ field: '/planned_volume', code: 'invalid_value' }] })];
    await fill();
    submit();
    expect(await screen.findByText(message)).toBeTruthy();
    submit();
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]!.key).not.toBe(posts[0]!.key);
  });

  it('sends nothing without the fields', async () => {
    render(<E22Route workspaceId="w1" canWrite />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save the packaging run' }));
    expect(screen.getAllByText('This field is required.')).toHaveLength(2);
    expect(screen.getByText('Enter a number greater than zero.')).toBeTruthy();
    expect(posts).toEqual([]);
  });

  it('shows no form without the write permission', async () => {
    render(<E22Route workspaceId="w1" canWrite={false} />);
    expect(await screen.findByText('No CIP run yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save the packaging run' })).toBeNull();
    expect(apiFetch.mock.calls.some(([path]) => String(path).includes('/batches'))).toBe(false);
  });

  it('shows the load error and the permission state of the lists', async () => {
    batches = problem(500);
    render(<E22Route workspaceId="w1" canWrite />);
    expect(await screen.findByText(/Could not load the batches/)).toBeTruthy();
    batches = problem(403);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/You cannot view the batches/)).toBeTruthy();
  });
});
