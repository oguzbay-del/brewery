import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E64Screen, type E64ScreenProps } from './E64Screen';

afterEach(cleanup);

function props(overrides: Partial<E64ScreenProps> = {}): E64ScreenProps {
  return {
    title: 'Invite',
    workspaceLabel: 'Workspace',
    workspaceName: 'Brewery A',
    roleLabel: 'Role',
    roleName: 'Brewer',
    acceptLabel: 'Accept',
    onAccept: vi.fn(),
    ...overrides,
  };
}

describe('E64Screen', () => {
  it('accepts the invite', () => {
    const p = props();
    render(<E64Screen {...p} />);
    expect(screen.getByText('Brewery A')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(p.onAccept).toHaveBeenCalledTimes(1);
  });

  it('shows the PIN field only for a shared device and reports input', () => {
    const onChange = vi.fn();
    render(<E64Screen {...props({ pin: { label: 'PIN', value: '', onChange } })} />);
    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '1234' } });
    expect(onChange).toHaveBeenCalledWith('1234');
  });

  it('hides accept for an expired invite', () => {
    render(<E64Screen {...props({ expired: { title: 'Invite expired' } })} />);
    expect(screen.getByText('Invite expired')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  });

  it('disables accept while accepting', () => {
    render(<E64Screen {...props({ isAccepting: true })} />);
    expect(screen.getByRole('button', { name: 'Accept' })).toBeDisabled();
  });

  it.each(['loading', 'empty', 'error', 'forbidden'] as const)('renders %s state only', (kind) => {
    render(<E64Screen {...props({ state: { kind, title: `state-${kind}` } })} />);
    expect(screen.getByText(`state-${kind}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  });
});
