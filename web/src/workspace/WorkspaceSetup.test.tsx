import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { createWorkspace, type WorkspaceResponse } from './api';
import { workspaceSetupText } from './text';
import { defaultCountry, defaultRegion, WorkspaceSetup } from './WorkspaceSetup';

vi.mock('./api', () => ({ createWorkspace: vi.fn() }));

// The equipment wizard has its own tests; here it only has to call back.
vi.mock('../equipment/EquipmentWizard', async () => {
  const React = await import('react');
  return {
    default: ({
      workspaceId,
      onCreated,
      onCancel,
    }: {
      workspaceId: string;
      onCreated: (equipment: unknown) => void;
      onCancel: () => void;
    }) =>
      React.createElement(
        'div',
        { 'data-testid': 'equipment-wizard', 'data-workspace': workspaceId },
        React.createElement(
          'button',
          { type: 'button', onClick: () => onCreated({ id: 'eq-1' }) },
          'Create equipment',
        ),
        React.createElement('button', { type: 'button', onClick: onCancel }, 'Cancel wizard'),
      ),
  };
});

const text = workspaceSetupText('en');
const created: WorkspaceResponse = {
  id: 'ws-new',
  name: 'Garage brewery',
  mode: 'business',
  region: 'uk',
  country: 'GB',
  time_zone: 'Europe/London',
  created_at: '2026-12-21T10:00:00Z',
};

function fillName(value: string) {
  fireEvent.change(screen.getByRole('textbox', { name: text.name }), {
    target: { value },
  });
}

beforeEach(() => {
  vi.mocked(createWorkspace).mockReset();
});

afterEach(() => {
  cleanup();
  window.location.hash = '';
});

describe('WorkspaceSetup', () => {
  it('creates the workspace with the chosen values and then offers the equipment wizard', async () => {
    vi.mocked(createWorkspace).mockResolvedValue(created);
    const onDone = vi.fn();
    render(<WorkspaceSetup onDone={onDone} />);

    fillName('  Garage brewery  ');
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(text.modeBusiness) }));
    fireEvent.change(screen.getByRole('combobox', { name: text.country }), {
      target: { value: 'GB' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: text.timeZone }), {
      target: { value: 'Europe/London' },
    });
    // GB starts with the UK data region.
    expect(screen.getByRole('radio', { name: text.regionUk })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: text.create }));

    await screen.findByRole('heading', { name: text.equipmentTitle });
    expect(createWorkspace).toHaveBeenCalledTimes(1);
    const [body, key] = vi.mocked(createWorkspace).mock.calls[0] ?? [];
    expect(body).toEqual({
      name: 'Garage brewery',
      mode: 'business',
      region: 'uk',
      country: 'GB',
      time_zone: 'Europe/London',
    });
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    expect(screen.getByTestId('equipment-wizard')).toHaveAttribute('data-workspace', 'ws-new');

    fireEvent.click(screen.getByRole('button', { name: 'Create equipment' }));
    expect(onDone).toHaveBeenCalledWith(created);
  });

  it('lets the user skip the equipment step', async () => {
    vi.mocked(createWorkspace).mockResolvedValue(created);
    const onDone = vi.fn();
    render(<WorkspaceSetup onDone={onDone} />);
    fillName('Home');
    fireEvent.click(screen.getByRole('button', { name: text.create }));

    fireEvent.click(await screen.findByRole('button', { name: text.skip }));
    expect(onDone).toHaveBeenCalledWith(created);
  });

  it('opens the recipe list after the setup when no callback is given', async () => {
    vi.mocked(createWorkspace).mockResolvedValue(created);
    render(<WorkspaceSetup />);
    fillName('Home');
    fireEvent.click(screen.getByRole('button', { name: text.create }));

    fireEvent.click(await screen.findByRole('button', { name: text.skip }));
    expect(window.location.hash).toBe('#/recipes');
  });

  it('asks for a name before it sends a request', () => {
    render(<WorkspaceSetup />);
    fireEvent.click(screen.getByRole('button', { name: text.create }));

    expect(screen.getByText(text.nameRequired)).toBeInTheDocument();
    expect(createWorkspace).not.toHaveBeenCalled();
  });

  it('keeps the idempotency key when the user tries the same values again', async () => {
    vi.mocked(createWorkspace)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(created);
    render(<WorkspaceSetup onDone={vi.fn()} />);
    fillName('Home');
    fireEvent.click(screen.getByRole('button', { name: text.create }));

    expect(await screen.findByText(text.failed)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: text.create }));

    await screen.findByRole('heading', { name: text.equipmentTitle });
    const keys = vi.mocked(createWorkspace).mock.calls.map((call) => call[1]);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('shows the workspace limit message for a 409 workspace_limit answer', async () => {
    vi.mocked(createWorkspace).mockRejectedValue(
      new ApiError(409, {
        type: '/errors/conflict',
        title: 'Conflict',
        status: 409,
        code: 'conflict',
        request_id: 'r1',
        errors: [{ field: '/', code: 'workspace_limit' }],
      } as unknown as ConstructorParameters<typeof ApiError>[1]),
    );
    render(<WorkspaceSetup />);
    fillName('Home');
    fireEvent.click(screen.getByRole('button', { name: text.create }));

    await waitFor(() => expect(screen.getByText(text.limit)).toBeInTheDocument());
  });
});

describe('setup defaults', () => {
  it('takes the country from the browser language and the locale', () => {
    expect(defaultCountry('en-GB', 'en')).toBe('GB');
    expect(defaultCountry('tr', 'tr')).toBe('TR');
    expect(defaultCountry('en', 'en')).toBe('US');
    expect(defaultCountry('en-ZZ', 'en')).toBe('US');
  });

  it('starts the UK data region only for the United Kingdom', () => {
    expect(defaultRegion('GB')).toBe('uk');
    expect(defaultRegion('US')).toBe('us');
    expect(defaultRegion('TR')).toBe('us');
  });
});
