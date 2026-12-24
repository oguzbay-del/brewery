import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({
  listIngredients: vi.fn(),
  createIngredient: vi.fn(),
  listEquipment: vi.fn(),
  proposeCalibration: vi.fn(),
  updateEquipmentEfficiency: vi.fn(),
  getCalibrationSuggestion: vi.fn(),
  listBatches: vi.fn(),
  getNotificationPreferences: vi.fn(),
  putNotificationPreferences: vi.fn(),
  listPackageTypes: vi.fn(),
  createPackageType: vi.fn(),
}));

vi.mock('./api', () => api);

import { CalibrationScreen } from './CalibrationScreen';
import { CustomIngredientScreen } from './CustomIngredientScreen';
import { NotificationRoutingScreen } from './NotificationRoutingScreen';
import { OperatorScreen } from './OperatorScreen';
import { PackageTypesScreen } from './PackageTypesScreen';

const noSuggestion = {
  equipment_id: 'eq-1',
  equipment_version: 3,
  current_efficiency_pct: 72,
  suggested_efficiency_pct: null,
  batches_used: 1,
  can_suggest: false,
  reason: 'not_enough_batches',
};
const suggestion = (version: number, pct: number) => ({
  ...noSuggestion,
  equipment_version: version,
  suggested_efficiency_pct: pct,
  batches_used: 3,
  can_suggest: true,
  reason: null,
});

beforeEach(() => {
  localStorage.setItem('demleme.locale', 'en');
  for (const mock of Object.values(api)) mock.mockReset();
  api.listIngredients.mockResolvedValue({ items: [], next_cursor: null });
  api.listEquipment.mockResolvedValue({
    items: [{ id: 'eq-1', name: 'House', efficiency_pct: 72, version: 3 }],
    next_cursor: null,
  });
  api.listBatches.mockResolvedValue({ items: [], next_cursor: null });
  api.getCalibrationSuggestion.mockResolvedValue(noSuggestion);
  api.getNotificationPreferences.mockResolvedValue({
    timezone: 'Europe/London',
    push_enabled: true,
    email_enabled: false,
    daily_summary: true,
    summary_time: '17:30',
    quiet_start: '22:00',
    quiet_end: '07:00',
  });
  api.listPackageTypes.mockResolvedValue({ items: [] });
});

afterEach(cleanup);

describe('WEB-06 feature screens', () => {
  it('creates a workspace ingredient and reuses the same retry key', async () => {
    api.createIngredient.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({
      id: 'ingredient-1',
      name: 'Local malt',
      kind: 'fermentable',
      source: 'user',
    });
    render(<CustomIngredientScreen workspaceId="ws-1" />);
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'Local malt' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(api.createIngredient).toHaveBeenCalledTimes(2));
    expect(api.createIngredient.mock.calls[1]![2]).toBe(api.createIngredient.mock.calls[0]![2]);
    expect(await screen.findByText('Local malt')).toBeInTheDocument();
  });

  it('follows ingredient cursors and removes duplicate ids', async () => {
    api.listIngredients
      .mockResolvedValueOnce({ items: [], next_cursor: 'next-1' })
      .mockResolvedValueOnce({
        items: [
          { id: 'i-1', name: 'Malt A', kind: 'fermentable', source: 'user' },
          { id: 'i-1', name: 'Malt A', kind: 'fermentable', source: 'user' },
        ],
        next_cursor: null,
      });
    render(<CustomIngredientScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findAllByText('Malt A')).toHaveLength(1);
  });

  it('deduplicates an idempotent ingredient-create retry', async () => {
    const ingredient = {
      id: 'ingredient-1',
      name: 'Local malt',
      kind: 'fermentable',
      source: 'user',
    };
    api.listIngredients.mockResolvedValue({
      items: [ingredient],
      next_cursor: null,
    });
    api.createIngredient.mockResolvedValue(ingredient);
    render(<CustomIngredientScreen workspaceId="ws-1" />);
    expect(await screen.findAllByText('Local malt')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Local malt' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(api.createIngredient).toHaveBeenCalledTimes(1));
    expect(screen.getAllByText('Local malt')).toHaveLength(1);
  });

  it('shows the manual brewhouse yield and sends no equipment update', async () => {
    api.proposeCalibration.mockResolvedValue({
      current_efficiency_pct: 72,
      proposal: { efficiency_pct: 75, spread_pct: 1, based_on: 2 },
      reason: null,
      observations: [],
    });
    render(<CalibrationScreen workspaceId="ws-1" />);
    const inputs = await screen.findAllByRole('spinbutton');
    for (const input of inputs) {
      fireEvent.change(input, { target: { value: input === inputs[0] ? '20' : '1' } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Calculate brewhouse yield' }));
    expect(await screen.findByText('75.0%')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Brewhouse yield' })).toBeInTheDocument();
    expect(screen.getByText(/is not the recipe efficiency/)).toBeInTheDocument();
    expect(await screen.findByText(/three completed batches/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Apply/ })).not.toBeInTheDocument();
    expect(api.updateEquipmentEfficiency).not.toHaveBeenCalled();
  });

  it('applies the suggestion of the server with its equipment version', async () => {
    api.getCalibrationSuggestion.mockResolvedValue(suggestion(3, 68.4));
    api.updateEquipmentEfficiency.mockResolvedValue({
      id: 'eq-1',
      name: 'House',
      efficiency_pct: 68.4,
      version: 4,
    });
    render(<CalibrationScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Apply suggestion' }));
    await waitFor(() =>
      expect(api.updateEquipmentEfficiency).toHaveBeenCalledWith(
        'ws-1',
        expect.objectContaining({ id: 'eq-1', version: 3 }),
        68.4,
      ),
    );
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
  });

  it('renders operator batches by supported stage and uses the host callback', async () => {
    const onOpenBatch = vi.fn();
    api.listBatches.mockResolvedValue({
      items: [
        { id: 'done', code: 'B-1', name: 'Done', stage: 'completed' },
        { id: 'active', code: 'B-2', name: 'Active', stage: 'fermenting' },
      ],
      next_cursor: null,
    });
    render(<OperatorScreen workspaceId="ws-1" onOpenBatch={onOpenBatch} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open batch' }));
    expect(onOpenBatch).toHaveBeenCalledWith('active');
    expect(screen.queryByText('Done')).not.toBeInTheDocument();
  });

  it('loads later operator pages when the first page has no active batch', async () => {
    api.listBatches
      .mockResolvedValueOnce({
        items: [{ id: 'done', code: 'B-1', name: 'Done', stage: 'completed' }],
        next_cursor: 'next/1',
      })
      .mockResolvedValueOnce({
        items: [{ id: 'active', code: 'B-2', name: 'Active', stage: 'fermenting' }],
        next_cursor: null,
      });
    render(<OperatorScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Active')).toBeInTheDocument();
    expect(api.listBatches).toHaveBeenLastCalledWith('ws-1', 'next/1');
  });

  it('keeps only documented notification preference controls and saves them', async () => {
    api.putNotificationPreferences.mockResolvedValue({
      timezone: 'UTC',
      push_enabled: false,
      email_enabled: false,
      daily_summary: true,
      summary_time: '18:00',
      quiet_start: null,
      quiet_end: null,
    });
    render(<NotificationRoutingScreen workspaceId="ws-1" />);
    fireEvent.change(await screen.findByLabelText('Time zone'), { target: { value: 'UTC' } });
    fireEvent.click(screen.getByLabelText('Push'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.putNotificationPreferences).toHaveBeenCalledWith(
        'ws-1',
        expect.objectContaining({ timezone: 'UTC', push_enabled: false }),
      ),
    );
    expect(screen.queryByLabelText(/shift/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/escalation/i)).not.toBeInTheDocument();
  });

  it('uses the documented flag to clear quiet hours', async () => {
    api.putNotificationPreferences.mockResolvedValue({
      timezone: 'Europe/London',
      push_enabled: true,
      email_enabled: false,
      daily_summary: true,
      summary_time: '17:30',
      quiet_start: null,
      quiet_end: null,
    });
    render(<NotificationRoutingScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Clear quiet hours' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.putNotificationPreferences).toHaveBeenCalledWith(
        'ws-1',
        expect.objectContaining({ clear_quiet_hours: true }),
      ),
    );
    const body = api.putNotificationPreferences.mock.calls[0]![1];
    expect(body).not.toHaveProperty('quiet_start');
    expect(body).not.toHaveProperty('quiet_end');
  });

  it('reads the suggestion again after a stale apply and does not apply it itself', async () => {
    api.getCalibrationSuggestion
      .mockResolvedValueOnce(suggestion(3, 68.4))
      .mockResolvedValue(suggestion(4, 70));
    api.updateEquipmentEfficiency.mockRejectedValue(new ApiError(412, null));
    render(<CalibrationScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Apply suggestion' }));
    expect(await screen.findByText('70.0%')).toBeInTheDocument();
    expect(screen.getByText(/The equipment changed/)).toBeInTheDocument();
    expect(api.updateEquipmentEfficiency).toHaveBeenCalledTimes(1);
  });

  it('creates a package type from validated server fields', async () => {
    api.createPackageType.mockResolvedValue({
      id: 'p-1',
      kind: 'keg',
      name: 'Keg 20 L',
      volume_l: 20,
      single_use: false,
      system: false,
    });
    render(<PackageTypesScreen workspaceId="ws-1" />);
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Keg 20 L' } });
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'keg' } });
    fireEvent.change(screen.getByLabelText('Volume (L)'), { target: { value: '20' } });
    fireEvent.click(screen.getByLabelText('Single use'));
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() =>
      expect(api.createPackageType).toHaveBeenCalledWith(
        'ws-1',
        expect.objectContaining({ kind: 'keg', name: 'Keg 20 L', volume_l: 20 }),
        expect.any(String),
      ),
    );
    expect(await screen.findByText('Keg 20 L')).toBeInTheDocument();
  });

  it('deduplicates an idempotent package-type retry', async () => {
    const packageType = {
      id: 'p-1',
      kind: 'keg',
      name: 'Keg 20 L',
      volume_l: 20,
      single_use: false,
      system: false,
    };
    api.listPackageTypes.mockResolvedValue({ items: [packageType] });
    api.createPackageType.mockResolvedValue(packageType);
    render(<PackageTypesScreen workspaceId="ws-1" />);
    expect(await screen.findAllByText('Keg 20 L')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Keg 20 L' } });
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'keg' } });
    fireEvent.change(screen.getByLabelText('Volume (L)'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(api.createPackageType).toHaveBeenCalledTimes(1));
    expect(screen.getAllByText('Keg 20 L')).toHaveLength(1);
  });

  it('keeps package writes unavailable without permission', async () => {
    render(<PackageTypesScreen workspaceId="ws-1" canWrite={false} />);
    expect(await screen.findByLabelText('Name')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
  });
});
