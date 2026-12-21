import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({ createWaterProfile: vi.fn() }));
vi.mock('./api', () => api);

import { E53Route } from './E53Route';
import { e53Text } from './text';

const text = e53Text('en');

function fill(label: string, value: string): void {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}

function submit(): void {
  fireEvent.click(screen.getByRole('button', { name: text.submit }));
}

function sentKeys(): unknown[] {
  return api.createWaterProfile.mock.calls.map((call) => call[2]);
}

async function waitForSubmitEnabled(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByRole('button', { name: text.submit })).toBeEnabled();
  });
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E53Route', () => {
  it('rejects an empty name without a request', async () => {
    render(<E53Route workspaceId="w" />);
    submit();
    expect(await screen.findByText(text.nameRequired)).toBeInTheDocument();
    expect(api.createWaterProfile).not.toHaveBeenCalled();
  });

  it('creates a source profile with only the entered ions and an idempotency key', async () => {
    api.createWaterProfile.mockResolvedValue({ id: 'p1' });
    const onSaved = vi.fn();
    render(<E53Route workspaceId="w" onSaved={onSaved} />);
    fill(text.name, 'Tap');
    fill(text.calcium, '50');
    submit();
    expect(await screen.findByText(text.saved)).toBeInTheDocument();
    expect(api.createWaterProfile).toHaveBeenCalledWith(
      'w',
      { kind: 'source', name: 'Tap', calcium_mg_l: 50 },
      expect.any(String),
    );
    expect(onSaved).toHaveBeenCalledWith({ id: 'p1' });
  });

  it('maps 422 field issues to the name and ion fields', async () => {
    api.createWaterProfile.mockRejectedValue(
      Object.assign(new ApiError(422, null), {
        errors: [{ field: '/calcium_mg_l', code: 'out_of_range' }],
      }),
    );
    render(<E53Route workspaceId="w" />);
    fill(text.name, 'Tap');
    submit();
    expect(await screen.findByText(text.invalidValue)).toBeInTheDocument();
  });

  it('shows a form error on a server failure', async () => {
    api.createWaterProfile.mockRejectedValue(new ApiError(500, null));
    render(<E53Route workspaceId="w" />);
    fill(text.name, 'Tap');
    submit();
    expect(await screen.findByText(text.saveError)).toBeInTheDocument();
  });

  it('shows the forbidden state on 403', async () => {
    api.createWaterProfile.mockRejectedValue(new ApiError(403, null));
    render(<E53Route workspaceId="w" />);
    fill(text.name, 'Tap');
    submit();
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
  });

  it('uses a fresh idempotency key when a rejected payload is corrected', async () => {
    api.createWaterProfile
      .mockRejectedValueOnce(
        Object.assign(new ApiError(422, null), {
          errors: [{ field: '/calcium_mg_l', code: 'out_of_range' }],
        }),
      )
      .mockResolvedValueOnce({ id: 'p1' });
    render(<E53Route workspaceId="w" />);
    fill(text.name, 'Tap');
    submit();
    expect(await screen.findByText(text.invalidValue)).toBeInTheDocument();
    await waitForSubmitEnabled();
    fill(text.calcium, '50');
    submit();
    expect(await screen.findByText(text.saved)).toBeInTheDocument();
    expect(api.createWaterProfile).toHaveBeenCalledTimes(2);
    expect(api.createWaterProfile).toHaveBeenNthCalledWith(
      1,
      'w',
      { kind: 'source', name: 'Tap' },
      expect.any(String),
    );
    expect(api.createWaterProfile).toHaveBeenNthCalledWith(
      2,
      'w',
      { kind: 'source', name: 'Tap', calcium_mg_l: 50 },
      expect.any(String),
    );
    const keys = sentKeys();
    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it('keeps the idempotency key for an unchanged retry after a field rejection', async () => {
    api.createWaterProfile.mockRejectedValue(
      Object.assign(new ApiError(422, null), {
        errors: [{ field: '/calcium_mg_l', code: 'out_of_range' }],
      }),
    );
    render(<E53Route workspaceId="w" />);
    fill(text.name, 'Tap');
    fill(text.calcium, '50');
    submit();
    expect(await screen.findByText(text.invalidValue)).toBeInTheDocument();
    await waitForSubmitEnabled();
    // The rejected field stays invalid until the user edits it. Restore the
    // exact rejected value with an intermediate edit so the retry is unchanged.
    fill(text.calcium, '60');
    fill(text.calcium, '50');
    submit();
    expect(await screen.findByText(text.invalidValue)).toBeInTheDocument();
    expect(api.createWaterProfile).toHaveBeenCalledTimes(2);
    expect(api.createWaterProfile).toHaveBeenNthCalledWith(
      1,
      'w',
      { kind: 'source', name: 'Tap', calcium_mg_l: 50 },
      expect.any(String),
    );
    expect(api.createWaterProfile).toHaveBeenNthCalledWith(
      2,
      'w',
      { kind: 'source', name: 'Tap', calcium_mg_l: 50 },
      expect.any(String),
    );
    const keys = sentKeys();
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it('does not rotate the key after a rejected payload, a 5xx retry and a correction', async () => {
    api.createWaterProfile
      .mockRejectedValueOnce(
        Object.assign(new ApiError(422, null), {
          errors: [{ field: '/calcium_mg_l', code: 'out_of_range' }],
        }),
      )
      .mockRejectedValueOnce(new ApiError(500, null))
      .mockResolvedValueOnce({ id: 'p1' });
    render(<E53Route workspaceId="w" />);
    fill(text.name, 'Tap');
    fill(text.calcium, '50');
    submit();
    expect(await screen.findByText(text.invalidValue)).toBeInTheDocument();
    await waitForSubmitEnabled();
    // Clear the rejected field error while restoring the exact rejected value.
    fill(text.calcium, '60');
    fill(text.calcium, '50');
    submit();
    expect(await screen.findByText(text.saveError)).toBeInTheDocument();
    await waitForSubmitEnabled();
    fill(text.calcium, '60');
    submit();
    expect(await screen.findByText(text.saved)).toBeInTheDocument();
    expect(api.createWaterProfile).toHaveBeenCalledTimes(3);
    expect(api.createWaterProfile).toHaveBeenNthCalledWith(
      1,
      'w',
      { kind: 'source', name: 'Tap', calcium_mg_l: 50 },
      expect.any(String),
    );
    expect(api.createWaterProfile).toHaveBeenNthCalledWith(
      2,
      'w',
      { kind: 'source', name: 'Tap', calcium_mg_l: 50 },
      expect.any(String),
    );
    expect(api.createWaterProfile).toHaveBeenNthCalledWith(
      3,
      'w',
      { kind: 'source', name: 'Tap', calcium_mg_l: 60 },
      expect.any(String),
    );
    const keys = sentKeys();
    expect(keys).toHaveLength(3);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
  });

  it('does not rotate the idempotency key after an ambiguous server failure', async () => {
    api.createWaterProfile.mockRejectedValue(new ApiError(500, null));
    render(<E53Route workspaceId="w" />);
    fill(text.name, 'Tap');
    submit();
    expect(await screen.findByText(text.saveError)).toBeInTheDocument();
    await waitForSubmitEnabled();
    fill(text.calcium, '50');
    submit();
    await waitFor(() => expect(api.createWaterProfile).toHaveBeenCalledTimes(2));
    const keys = sentKeys();
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });
});
