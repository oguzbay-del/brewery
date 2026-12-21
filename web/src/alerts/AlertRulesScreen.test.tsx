import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listAlertRules: vi.fn(),
  createAlertRule: vi.fn(),
  updateAlertRule: vi.fn(),
  deleteAlertRule: vi.fn(),
}));
const locale = vi.hoisted(() => ({ value: 'en' as 'en' | 'tr' }));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => locale.value }));

import AlertRulesScreen from './AlertRulesScreen';
import { ApiError } from '../api/errors';
import type { AlertRule } from './api';

function editButton(index: number): HTMLElement {
  const buttons = screen.getAllByRole('button', { name: 'Edit' });
  const button = buttons.find((_, position) => position === index);
  if (!button) {
    throw new Error(`The test needs an edit button at index ${index}.`);
  }
  return button;
}

beforeEach(() => {
  api.listAlertRules.mockReset();
  api.createAlertRule.mockReset();
  api.updateAlertRule.mockReset();
  api.deleteAlertRule.mockReset();
  locale.value = 'en';
  vi.stubGlobal(
    'confirm',
    vi.fn(() => true),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('AlertRulesScreen', () => {
  it('shows loading state', () => {
    api.listAlertRules.mockReturnValue(new Promise(() => {}));
    render(<AlertRulesScreen workspaceId="ws-1" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading alert rules.');
  });

  it('shows empty state', async () => {
    api.listAlertRules.mockResolvedValue([]);
    render(<AlertRulesScreen workspaceId="ws-1" />);
    expect(await screen.findByText('No alert rules.')).toBeInTheDocument();
  });

  it('shows ready rules', async () => {
    api.listAlertRules.mockResolvedValue([
      { id: 'r-1', name: 'Too warm', condition: {}, priority: 1, enabled: true, version: 2 },
    ]);
    render(<AlertRulesScreen workspaceId="ws-1" />);
    expect(await screen.findByText('Too warm')).toBeInTheDocument();
    expect(screen.getByText('Enabled')).toBeInTheDocument();
  });

  it('keeps loading and empty states available in Turkish', async () => {
    locale.value = 'tr';
    let resolveRequest!: (items: AlertRule[]) => void;
    api.listAlertRules.mockReturnValue(
      new Promise<AlertRule[]>((resolve) => {
        resolveRequest = resolve;
      }),
    );

    render(<AlertRulesScreen workspaceId="ws-1" />);

    expect(screen.getByRole('status')).toHaveTextContent('Uyari kurallari yukleniyor.');
    await act(async () => {
      resolveRequest([]);
    });
    expect(screen.getByText('Uyari kurali yok.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kural olustur' })).toBeInTheDocument();
  });

  it('ignores a stale response after the workspace changes', async () => {
    let resolveFirstRequest!: (items: AlertRule[]) => void;
    const firstRequest = new Promise<AlertRule[]>((resolve) => {
      resolveFirstRequest = resolve;
    });
    const currentRule = {
      id: 'r-2',
      name: 'Current workspace rule',
      condition: {},
      priority: 1,
      enabled: true,
      version: 1,
    };
    const staleRule = {
      id: 'r-1',
      name: 'Previous workspace rule',
      condition: {},
      priority: 1,
      enabled: true,
      version: 1,
    };
    api.listAlertRules.mockReturnValueOnce(firstRequest).mockResolvedValueOnce([currentRule]);
    const { rerender } = render(<AlertRulesScreen workspaceId="ws-1" />);
    const firstSignal = api.listAlertRules.mock.calls[0]?.[1] as AbortSignal | undefined;

    rerender(<AlertRulesScreen workspaceId="ws-2" />);
    expect(await screen.findByText('Current workspace rule')).toBeInTheDocument();
    expect(firstSignal?.aborted).toBe(true);

    await act(async () => {
      resolveFirstRequest([staleRule]);
    });
    expect(screen.queryByText('Previous workspace rule')).not.toBeInTheDocument();
  });

  it('removes the previous workspace screen while the next workspace loads', async () => {
    api.listAlertRules
      .mockResolvedValueOnce([
        {
          id: 'r-1',
          name: 'Previous workspace rule',
          condition: {},
          priority: 1,
          enabled: true,
          version: 1,
        },
      ])
      .mockReturnValueOnce(new Promise(() => {}));
    const { rerender } = render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));

    rerender(<AlertRulesScreen workspaceId="ws-2" />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading alert rules.');
    expect(screen.queryByText('Previous workspace rule')).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Edit rule' })).not.toBeInTheDocument();
  });

  it('aborts an active request when the screen unmounts', () => {
    api.listAlertRules.mockReturnValue(new Promise(() => {}));
    const { unmount } = render(<AlertRulesScreen workspaceId="ws-1" />);
    const signal = api.listAlertRules.mock.calls[0]?.[1] as AbortSignal | undefined;

    unmount();

    expect(signal?.aborted).toBe(true);
  });

  it('shows an accessible error and recovers after retry', async () => {
    api.listAlertRules.mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce([
      {
        id: 'r-1',
        name: 'Recovered rule',
        condition: {},
        priority: 1,
        enabled: true,
        version: 1,
      },
    ]);
    render(<AlertRulesScreen workspaceId="ws-1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Alert rules could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Recovered rule')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.listAlertRules).toHaveBeenCalledTimes(2);
  });

  it('reports a permission failure as an accessible load error', async () => {
    api.listAlertRules.mockRejectedValue(new ApiError(403, null));

    render(<AlertRulesScreen workspaceId="ws-1" />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Alert rules could not be loaded.');
    expect(screen.queryByText('No alert rules.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toHaveAttribute('type', 'button');
  });

  it('keeps the full long rule name available as text', async () => {
    const longName =
      'Notify the brewer when fermentation temperature remains above the target range for an extended period';
    api.listAlertRules.mockResolvedValue([
      { id: 'r-1', name: longName, condition: {}, priority: 1, enabled: true, version: 1 },
    ]);

    render(<AlertRulesScreen workspaceId="ws-1" />);

    expect(await screen.findByText(longName)).toBeInTheDocument();
  });

  it('creates a rule', async () => {
    api.listAlertRules.mockResolvedValue([]);
    api.createAlertRule.mockResolvedValue({ id: 'r-1' });
    render(<AlertRulesScreen workspaceId="ws-1" />);
    await screen.findByText('No alert rules.');
    fireEvent.click(screen.getByRole('button', { name: 'Create rule' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Too warm' } });
    fireEvent.change(screen.getByLabelText('Measurement'), { target: { value: 'temp_c' } });
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '22' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.createAlertRule).toHaveBeenCalledWith(
        'ws-1',
        expect.objectContaining({
          name: 'Too warm',
          priority: 2,
          condition: expect.objectContaining({ measurement: 'temp_c', value: 22 }),
        }),
      ),
    );
  });

  it('keeps the rule form and its controls keyboard reachable', async () => {
    api.listAlertRules.mockResolvedValue([]);
    api.createAlertRule.mockResolvedValue({ id: 'r-1' });
    render(<AlertRulesScreen workspaceId="ws-1" />);
    const create = await screen.findByRole('button', { name: 'Create rule' });
    create.focus();

    expect(create).toHaveFocus();
    expect(create.tabIndex).toBe(0);
    fireEvent.click(create);

    const name = screen.getByLabelText('Name');
    name.focus();
    fireEvent.change(name, { target: { value: 'Too warm' } });
    const form = screen.getByRole('form', { name: 'Create rule' });
    const save = screen.getByRole('button', { name: 'Save' });
    expect(name).toHaveFocus();
    expect(save).toHaveAttribute('type', 'submit');
    save.focus();
    expect(save).toHaveFocus();

    fireEvent.submit(form);

    await waitFor(() => expect(api.createAlertRule).toHaveBeenCalledTimes(1));
  });

  it('returns to the list after the form is cancelled', async () => {
    api.listAlertRules.mockResolvedValue([]);
    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create rule' }));

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('form', { name: 'Create rule' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create rule' })).toBeInTheDocument();
    expect(screen.getByText('No alert rules.')).toBeInTheDocument();
  });

  it('keeps the form open when a write permission request fails', async () => {
    api.listAlertRules.mockResolvedValue([]);
    api.createAlertRule.mockRejectedValue(new ApiError(403, null));
    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create rule' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Too warm' } });

    fireEvent.submit(screen.getByRole('form', { name: 'Create rule' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Alert rules could not be loaded.');
    expect(screen.getByLabelText('Name')).toHaveValue('Too warm');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('edits a rule', async () => {
    const rule = {
      id: 'r-1',
      name: 'Too warm',
      condition: {},
      priority: 1,
      enabled: true,
      version: 2,
    };
    api.listAlertRules.mockResolvedValue([rule]);
    api.updateAlertRule.mockResolvedValue(rule);
    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Too hot' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateAlertRule).toHaveBeenCalled());
  });

  it('shows the values of the rule in the edit form', async () => {
    api.listAlertRules.mockResolvedValue([
      {
        id: 'r-1',
        name: 'Too warm',
        condition: {
          schema_version: 1,
          measurement: 'gravity',
          op: 'gte',
          value: 1.06,
          cooldown_min: 30,
        },
        priority: 1,
        enabled: true,
        version: 4,
      },
    ]);

    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));

    expect(screen.getByRole('form', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Too warm');
    expect(screen.getByLabelText('Measurement')).toHaveValue('gravity');
    expect(screen.getByLabelText('Value')).toHaveValue(1.06);
  });

  it('shows the new values after a successful edit', async () => {
    const original = {
      id: 'r-1',
      name: 'Too warm',
      condition: {},
      priority: 1,
      enabled: true,
      version: 2,
    };
    const updated = {
      id: 'r-1',
      name: 'Too hot',
      condition: {},
      priority: 2,
      enabled: true,
      version: 3,
    };
    api.listAlertRules.mockResolvedValueOnce([original]).mockResolvedValueOnce([updated]);
    api.updateAlertRule.mockResolvedValue(updated);

    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Too hot' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Too hot')).toBeInTheDocument();
    expect(screen.queryByText('Too warm')).not.toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(api.updateAlertRule).toHaveBeenCalledWith(
      'ws-1',
      'r-1',
      expect.objectContaining({ name: 'Too hot' }),
      2,
    );
  });

  it('shows the values of the rule that the user selects', async () => {
    api.listAlertRules.mockResolvedValue([
      { id: 'r-1', name: 'Too warm', condition: {}, priority: 1, enabled: true, version: 2 },
      { id: 'r-2', name: 'Too cold', condition: {}, priority: 3, enabled: true, version: 2 },
    ]);

    render(<AlertRulesScreen workspaceId="ws-1" />);
    await screen.findAllByRole('button', { name: 'Edit' });

    fireEvent.click(editButton(0));
    expect(screen.getByLabelText('Name')).toHaveValue('Too warm');
    fireEvent.click(editButton(1));
    expect(screen.getByLabelText('Name')).toHaveValue('Too cold');
  });

  it('keeps the edit form open when the rule version is stale', async () => {
    const { StaleVersionError } = await import('../api/errors');
    api.listAlertRules.mockResolvedValue([
      { id: 'r-1', name: 'Too warm', condition: {}, priority: 1, enabled: true, version: 2 },
    ]);
    api.updateAlertRule.mockRejectedValue(new StaleVersionError(412, null));

    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Too hot' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('Changed by someone else. Reload the rules.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Too hot');
  });

  it('keeps the edit form open when the update fails', async () => {
    api.listAlertRules.mockResolvedValue([
      { id: 'r-1', name: 'Too warm', condition: {}, priority: 1, enabled: true, version: 2 },
    ]);
    api.updateAlertRule.mockRejectedValue(new ApiError(403, null));

    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Alert rules could not be loaded.');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('removes a rule after confirmation', async () => {
    const rule = {
      id: 'r-1',
      name: 'Too warm',
      condition: {},
      priority: 1,
      enabled: true,
      version: 2,
    };
    api.listAlertRules.mockResolvedValueOnce([rule]).mockResolvedValueOnce([]);
    api.deleteAlertRule.mockResolvedValue(undefined);
    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(api.deleteAlertRule).toHaveBeenCalledWith('ws-1', 'r-1', 2));
    expect(await screen.findByText('No alert rules.')).toBeInTheDocument();
  });

  it('does not remove when confirmation is rejected', async () => {
    vi.stubGlobal(
      'confirm',
      vi.fn(() => false),
    );
    api.listAlertRules.mockResolvedValue([
      { id: 'r-1', name: 'Too warm', condition: {}, priority: 1, enabled: true, version: 2 },
    ]);
    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(api.deleteAlertRule).not.toHaveBeenCalled();
  });

  it('shows the stale version message', async () => {
    const { StaleVersionError } = await import('../api/errors');
    const rule = {
      id: 'r-1',
      name: 'Too warm',
      condition: {},
      priority: 1,
      enabled: true,
      version: 2,
    };
    api.listAlertRules.mockResolvedValue([rule]);
    api.deleteAlertRule.mockRejectedValue(new StaleVersionError(412, null));
    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(
      await screen.findByText('Changed by someone else. Reload the rules.'),
    ).toBeInTheDocument();
  });

  it('reloads stale alert-rule rows on retry without resending delete until confirmed again', async () => {
    const { StaleVersionError } = await import('../api/errors');
    const staleRule = {
      id: 'r-1',
      name: 'Too warm',
      condition: {},
      priority: 1,
      enabled: true,
      version: 2,
    };
    const freshRule = { ...staleRule, version: 3 };
    let resolveRefresh!: (items: (typeof freshRule)[]) => void;
    const pendingRefresh = new Promise<(typeof freshRule)[]>((resolve) => {
      resolveRefresh = resolve;
    });
    api.listAlertRules
      .mockResolvedValueOnce([staleRule])
      .mockReturnValueOnce(pendingRefresh)
      .mockResolvedValueOnce([]);
    api.deleteAlertRule
      .mockRejectedValueOnce(new StaleVersionError(412, null))
      .mockResolvedValueOnce(undefined);

    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Changed by someone else. Reload the rules.');
    const retryButton = screen.getByRole('button', { name: 'Retry' });
    expect(retryButton).toHaveAttribute('type', 'button');
    expect(api.deleteAlertRule).toHaveBeenCalledTimes(1);

    fireEvent.click(retryButton);

    await waitFor(() => expect(api.listAlertRules).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.deleteAlertRule).toHaveBeenCalledTimes(1);

    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
    expect(api.deleteAlertRule).toHaveBeenCalledTimes(1);

    await act(async () => resolveRefresh([freshRule]));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(api.deleteAlertRule).toHaveBeenCalledWith('ws-1', 'r-1', 3));
    expect(await screen.findByText('No alert rules.')).toBeInTheDocument();
  });

  it('shows an accessible error when the remove request fails', async () => {
    api.listAlertRules.mockResolvedValue([
      { id: 'r-1', name: 'Too warm', condition: {}, priority: 1, enabled: true, version: 2 },
    ]);
    api.deleteAlertRule.mockRejectedValue(new ApiError(500, null));

    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Alert rules could not be loaded.');
    expect(screen.queryByText('Too warm')).not.toBeInTheDocument();
  });

  it('disables the remove button while the delete request is pending', async () => {
    api.listAlertRules.mockResolvedValue([
      { id: 'r-1', name: 'Too warm', condition: {}, priority: 1, enabled: true, version: 2 },
    ]);
    let finish!: () => void;
    api.deleteAlertRule.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );

    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));

    expect(api.deleteAlertRule).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled();

    await act(async () => {
      finish();
    });
  });

  it('validates required fields', async () => {
    api.listAlertRules.mockResolvedValue([]);
    render(<AlertRulesScreen workspaceId="ws-1" />);
    await screen.findByText('No alert rules.');
    fireEvent.click(screen.getByRole('button', { name: 'Create rule' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Alert rules could not be loaded.');
  });
});
