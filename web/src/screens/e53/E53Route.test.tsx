import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
});
