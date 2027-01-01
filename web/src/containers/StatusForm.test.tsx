import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import type { ReactNode } from 'react';
import { changeStatus, type Container } from './api';
import { StatusForm } from './StatusForm';

vi.mock('./api', () => ({ changeStatus: vi.fn() }));
vi.mock('../modules/ModuleGate', () => ({
  ModuleWriteButton: ({ onClick, children }: { onClick?: () => void; children: ReactNode }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));

const change = vi.mocked(changeStatus);
const container: Container = {
  id: 'k1',
  ownership: 'own',
  serial_number: 'KEG-0001',
  package_type_id: 'p1',
  package_type_name: 'Keg 30 L',
  package_kind: 'keg',
  volume_l: 30,
  status: 'clean',
  version: 1,
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-02T10:00:00Z',
};

function setup(status = 'clean') {
  const onDone = vi.fn();
  render(
    <StatusForm
      workspaceId="w"
      code="QR-TOKEN"
      container={{ ...container, status }}
      onDone={onDone}
    />,
  );
  return onDone;
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Change status' }));

describe('StatusForm', () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(cleanup);

  it('offers no present status, no fill and no retire', () => {
    setup();
    const values = screen.getAllByRole<HTMLOptionElement>('option').map((option) => option.value);
    expect(values).toEqual(['out', 'dirty', 'maintenance']);
  });

  it('sends the scanned code, the status and the note', async () => {
    const changed = { ...container, status: 'maintenance' };
    change.mockResolvedValueOnce(changed);
    const onDone = setup();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'maintenance' } });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' valve ' } });
    submit();
    expect(await screen.findByText('The status is changed.')).toBeInTheDocument();
    expect(change).toHaveBeenCalledWith('w', {
      code: 'QR-TOKEN',
      status: 'maintenance',
      note: 'valve',
    });
    expect(onDone).toHaveBeenCalledWith(changed);
  });

  it('sends one request for two clicks and no empty note', async () => {
    change.mockResolvedValueOnce({ ...container, status: 'out' });
    setup();
    submit();
    submit();
    expect(await screen.findByText('The status is changed.')).toBeInTheDocument();
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith('w', { code: 'QR-TOKEN', status: 'out' });
  });

  it('shows why a change was refused', async () => {
    change.mockRejectedValueOnce(new ApiError(403, null));
    const onDone = setup();
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('permission');
    change.mockRejectedValueOnce(new ApiError(409, null));
    submit();
    await vi.waitFor(() => expect(screen.getByRole('alert')).not.toHaveTextContent('permission'));
    expect(onDone).not.toHaveBeenCalled();
  });

  it('shows nothing for a retired keg', () => {
    setup('retired');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});
