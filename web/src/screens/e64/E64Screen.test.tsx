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

  it('shows the join result and no accept button when accepted', () => {
    render(<E64Screen {...props({ accepted: { title: 'You joined the workspace.' } })} />);
    expect(screen.getByText('You joined the workspace.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  });

  it('shows the PIN form only for a shared device and reports input', () => {
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    render(
      <E64Screen
        {...props({
          accepted: { title: 'You joined the workspace.' },
          pinForm: {
            label: 'PIN',
            description: 'Set a six-digit PIN.',
            value: '',
            onChange,
            submitLabel: 'Save PIN',
            onSubmit,
          },
        })}
      />,
    );
    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '1234' } });
    expect(onChange).toHaveBeenCalledWith('1234');
    fireEvent.click(screen.getByRole('button', { name: 'Save PIN' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('disables the PIN form while saving and shows the result', () => {
    render(
      <E64Screen
        {...props({
          accepted: { title: 'You joined the workspace.' },
          pinForm: {
            label: 'PIN',
            value: '123456',
            onChange: vi.fn(),
            submitLabel: 'Save PIN',
            onSubmit: vi.fn(),
            isSaving: true,
            savedMessage: 'The PIN is saved.',
          },
        })}
      />,
    );
    expect(screen.getByText('The PIN is saved.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save PIN' })).toBeDisabled();
  });

  it('shows the PIN error', () => {
    render(
      <E64Screen
        {...props({
          accepted: { title: 'You joined the workspace.' },
          pinForm: {
            label: 'PIN',
            value: '123',
            onChange: vi.fn(),
            submitLabel: 'Save PIN',
            onSubmit: vi.fn(),
            error: 'Enter six digits.',
          },
        })}
      />,
    );
    expect(screen.getByText('Enter six digits.')).toBeInTheDocument();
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
