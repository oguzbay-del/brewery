import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listAlertRules: vi.fn(),
  createAlertRule: vi.fn(),
  updateAlertRule: vi.fn(),
  deleteAlertRule: vi.fn(),
}));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));

import AlertRulesScreen from './AlertRulesScreen';
import type { AlertRule } from './api';

beforeEach(() => {
  api.listAlertRules.mockReset();
  api.createAlertRule.mockReset();
  api.updateAlertRule.mockReset();
  api.deleteAlertRule.mockReset();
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

  it('removes a rule after confirmation', async () => {
    const rule = {
      id: 'r-1',
      name: 'Too warm',
      condition: {},
      priority: 1,
      enabled: true,
      version: 2,
    };
    api.listAlertRules.mockResolvedValue([rule]);
    api.deleteAlertRule.mockResolvedValue(undefined);
    render(<AlertRulesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(api.deleteAlertRule).toHaveBeenCalledWith('ws-1', 'r-1', 2));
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
