import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listEquipment: vi.fn(),
  createEquipmentWizard: vi.fn(),
}));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));

import EquipmentScreen from './EquipmentScreen';

beforeEach(() => {
  api.listEquipment.mockReset();
  api.createEquipmentWizard.mockReset();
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
});
