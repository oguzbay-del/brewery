import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

const gate = vi.hoisted(() => ({ readOnly: false }));

const api = vi.hoisted(() => ({
  listEquipment: vi.fn(),
  createEquipmentWizard: vi.fn(),
  updateEquipment: vi.fn(),
  deleteEquipment: vi.fn(),
}));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));
vi.mock('../modules/ModuleGate', () => ({
  ModuleWriteButton: (props: { moduleId: string; onClick?: () => void; children?: ReactNode }) => (
    <button
      type="button"
      data-module={props.moduleId}
      disabled={gate.readOnly}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  ),
}));

import { ApiError } from '../api/errors';
import EquipmentScreen from './EquipmentScreen';

function apiError(status: number, problem: Record<string, unknown>): ApiError {
  return new ApiError(status, problem as never);
}

beforeEach(() => {
  gate.readOnly = false;
  api.listEquipment.mockReset();
  api.createEquipmentWizard.mockReset();
  api.updateEquipment.mockReset();
  api.deleteEquipment.mockReset();
});

afterEach(() => cleanup());

describe('EquipmentScreen', () => {
  it('shows loading state', () => {
    api.listEquipment.mockReturnValue(new Promise(() => {}));
    render(<EquipmentScreen workspaceId="ws-1" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading equipment.');
  });

  it('shows an empty state', async () => {
    api.listEquipment.mockResolvedValue({ items: [], next_cursor: null });
    render(<EquipmentScreen workspaceId="ws-1" />);
    expect(await screen.findByText('No equipment profiles.')).toBeInTheDocument();
  });

  it('shows loaded profiles and default label', async () => {
    api.listEquipment.mockResolvedValue({
      items: [{ id: 'eq-1', name: 'Brew house', is_default: true }],
      next_cursor: null,
    });
    render(<EquipmentScreen workspaceId="ws-1" />);
    expect(await screen.findByText('Brew house')).toBeInTheDocument();
    expect(screen.getByText('Default')).toBeInTheDocument();
  });

  it('shows an error and retries', async () => {
    api.listEquipment
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    render(<EquipmentScreen workspaceId="ws-1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Equipment could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(api.listEquipment).toHaveBeenCalledTimes(2));
  });

  it('opens the wizard and creates equipment', async () => {
    api.listEquipment.mockResolvedValue({ items: [], next_cursor: null });
    api.createEquipmentWizard.mockResolvedValue({ id: 'eq-1', name: 'My house' });
    render(<EquipmentScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create with wizard' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'My house' } });
    fireEvent.change(screen.getByLabelText('Method'), { target: { value: 'biab' } });
    fireEvent.change(screen.getByLabelText('Batch volume (L)'), { target: { value: '18' } });
    fireEvent.change(screen.getByLabelText('Kettle volume (L)'), { target: { value: '24' } });
    fireEvent.change(screen.getByLabelText('Efficiency (%)'), { target: { value: '70' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create equipment' }));
    await waitFor(() =>
      expect(api.createEquipmentWizard).toHaveBeenCalledWith(
        'ws-1',
        expect.objectContaining({
          method: 'biab',
          name: 'My house',
          batch_volume_l: 18,
          kettle_volume_l: 24,
          efficiency_pct: 70,
        }),
      ),
    );
  });

  it('rejects invalid required volumes', async () => {
    api.listEquipment.mockResolvedValue({ items: [], next_cursor: null });
    render(<EquipmentScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create with wizard' }));
    fireEvent.change(screen.getByLabelText('Batch volume (L)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create equipment' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter valid values');
  });

  it('shows a server field error next to the matching control', async () => {
    api.listEquipment.mockResolvedValue({ items: [], next_cursor: null });
    api.createEquipmentWizard.mockRejectedValue(
      apiError(422, {
        type: '/errors/validation_failed',
        title: 'Validation failed',
        status: 422,
        code: 'validation_failed',
        errors: [{ field: '/batch_volume_l', code: 'out_of_range' }],
      }),
    );
    render(<EquipmentScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create with wizard' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create equipment' }));
    const batchInput = screen.getByLabelText('Batch volume (L)');
    await waitFor(() => expect(batchInput).toHaveAttribute('aria-invalid', 'true'));
    const describedBy = batchInput.getAttribute('aria-describedby');
    expect(describedBy).not.toBeNull();
    const errorNode = describedBy ? document.getElementById(describedBy) : null;
    expect(errorNode).toHaveTextContent('Please enter a valid value.');
  });

  it('disables the create action when the module is read only', async () => {
    gate.readOnly = true;
    api.listEquipment.mockResolvedValue({ items: [], next_cursor: null });
    render(<EquipmentScreen workspaceId="ws-1" />);
    const button = await screen.findByRole('button', { name: 'Create with wizard' });
    expect(button).toBeDisabled();
  });

  it('shows the created profile returned by the wizard', async () => {
    api.listEquipment.mockResolvedValue({ items: [], next_cursor: null });
    api.createEquipmentWizard.mockResolvedValue({ id: 'eq-1', name: 'Wizard house' });
    render(<EquipmentScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create with wizard' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create equipment' }));
    const notice = await screen.findByRole('status');
    expect(within(notice).getByText('Wizard house')).toBeInTheDocument();
    const row = screen.getByRole('listitem');
    expect(within(row).getByText('Wizard house')).toBeInTheDocument();
  });

  describe('edit and delete', () => {
    const item = {
      id: 'eq-1',
      name: 'Brew house',
      batch_volume_l: 20,
      efficiency_pct: 72,
      boil_time_min: 60,
      boil_off_l_per_h: 3,
      trub_loss_l: 1,
      fermenter_loss_l: 0,
      mash_tun_volume_l: 30,
      notes: null,
      is_default: false,
      version: 4,
    };

    it('shows no edit or delete without the permission', async () => {
      api.listEquipment.mockResolvedValue({ items: [item], next_cursor: null });
      render(<EquipmentScreen workspaceId="ws-1" />);
      await screen.findByText('Brew house');
      expect(screen.queryByRole('button', { name: /^(Edit|Delete)/ })).not.toBeInTheDocument();
    });

    it('saves only the changed fields with the version', async () => {
      api.listEquipment.mockResolvedValue({ items: [item], next_cursor: null });
      api.updateEquipment.mockResolvedValue(item);
      render(<EquipmentScreen workspaceId="ws-1" canManage />);
      fireEvent.click(await screen.findByRole('button', { name: 'Edit: Brew house' }));
      fireEvent.change(screen.getByLabelText('Boil time (min)'), { target: { value: '75' } });
      fireEvent.change(screen.getByLabelText('Mash tun volume (L)'), { target: { value: '' } });
      fireEvent.click(screen.getByLabelText('Default profile'));
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(api.listEquipment).toHaveBeenCalledTimes(2));
      expect(api.updateEquipment).toHaveBeenCalledWith(
        'ws-1',
        'eq-1',
        { boil_time_min: 75, mash_tun_volume_l: null, is_default: true },
        4,
      );
    });

    it('deletes after the confirmation and links to Recently deleted', async () => {
      api.listEquipment
        .mockResolvedValueOnce({ items: [item], next_cursor: null })
        .mockResolvedValue({ items: [], next_cursor: null });
      api.deleteEquipment.mockResolvedValue(undefined);
      render(<EquipmentScreen workspaceId="ws-1" canManage />);
      fireEvent.click(await screen.findByRole('button', { name: 'Delete: Brew house' }));
      const dialog = await screen.findByRole('dialog', { name: 'Delete Brew house?' });
      expect(api.deleteEquipment).not.toHaveBeenCalled();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
      expect(await screen.findByText(/Brew house was deleted/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Open Recently deleted' })).toHaveAttribute(
        'href',
        '#/settings/data',
      );
      expect(api.deleteEquipment).toHaveBeenCalledWith('ws-1', 'eq-1', 4);
      expect(await screen.findByText('No equipment profiles.')).toBeInTheDocument();
    });
  });

  it('does not keep the old workspace list when the workspace changes', async () => {
    api.listEquipment.mockImplementation((targetWorkspaceId: string) => {
      if (targetWorkspaceId === 'ws-1') {
        return Promise.resolve({ items: [{ id: 'eq-1', name: 'Old house' }], next_cursor: null });
      }
      return new Promise<never>(() => {
        /* never resolves */
      });
    });
    const { rerender } = render(<EquipmentScreen workspaceId="ws-1" />);
    expect(await screen.findByText('Old house')).toBeInTheDocument();
    rerender(<EquipmentScreen workspaceId="ws-2" />);
    expect(await screen.findByRole('status')).toHaveTextContent('Loading equipment.');
    expect(screen.queryByText('Old house')).not.toBeInTheDocument();
  });
});
