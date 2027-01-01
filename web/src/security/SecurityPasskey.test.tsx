import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listSessions: vi.fn(),
  revokeSession: vi.fn(),
  listIdentities: vi.fn(),
  unlinkIdentity: vi.fn(),
  listPasskeys: vi.fn(),
  deletePasskey: vi.fn(),
}));
const passkey = vi.hoisted(() => ({
  canRegisterPasskey: vi.fn(() => true),
  registerPasskey: vi.fn(),
}));
const runStepUp = vi.hoisted(() => vi.fn());

vi.mock('./api', () => api);
vi.mock('./passkey', () => passkey);
vi.mock('../screens/e48/api', () => ({ runStepUp }));
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));

import { ApiError } from '../api/errors';
import SecurityScreen from './SecurityScreen';

const stepUp = () =>
  new ApiError(403, { code: 'step_up_required', status: 403, errors: [] } as never);

beforeEach(() => {
  api.listSessions.mockResolvedValue({ items: [], next_cursor: null });
  api.listIdentities.mockResolvedValue({ items: [], next_cursor: null });
  api.listPasskeys.mockResolvedValue({ items: [], next_cursor: null });
});

afterEach(() => {
  cleanup();
  passkey.registerPasskey.mockReset();
  runStepUp.mockReset();
});

describe('SecurityScreen passkeys', () => {
  it('adds a passkey with the given name', async () => {
    passkey.registerPasskey.mockResolvedValue(undefined);
    render(<SecurityScreen />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' Laptop ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add passkey' }));
    await waitFor(() => expect(passkey.registerPasskey).toHaveBeenCalledWith('Laptop'));
    expect(await screen.findByText('The passkey is added.')).toBeInTheDocument();
  });

  it('runs the second step and repeats the change', async () => {
    passkey.registerPasskey.mockRejectedValueOnce(stepUp()).mockResolvedValue(undefined);
    runStepUp.mockResolvedValue(undefined);
    render(<SecurityScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Add passkey' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Verify with passkey' }));
    expect(await screen.findByText('The passkey is added.')).toBeInTheDocument();
    expect(passkey.registerPasskey).toHaveBeenCalledTimes(2);
  });

  it('does not repeat the change when the second step fails', async () => {
    passkey.registerPasskey.mockRejectedValue(stepUp());
    runStepUp.mockRejectedValue(new Error('cancelled'));
    render(<SecurityScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Add passkey' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Verify with passkey' }));
    expect(await screen.findByText(/Verification did not succeed/)).toBeInTheDocument();
    expect(passkey.registerPasskey).toHaveBeenCalledTimes(1);
  });
});
