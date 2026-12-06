import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { E48Screen } from './E48Screen';
import type { E48Pending, E48ScreenProps } from './E48Screen';

const TITLE = 'Delete account';
const SECTION_TITLE = 'Account deletion';
const START_LABEL = 'Start deletion';
const CANCEL_LABEL = 'Cancel deletion';
const EMPTY_TITLE = 'No deletion request';

function makeProps(overrides: Partial<E48ScreenProps> = {}): E48ScreenProps {
  return {
    title: TITLE,
    sectionTitle: SECTION_TITLE,
    startLabel: START_LABEL,
    cancelLabel: CANCEL_LABEL,
    onStart: vi.fn(),
    onCancel: vi.fn(),
    confirm: {
      isOpen: false,
      onOpenChange: vi.fn(),
      title: 'Confirm deletion',
      body: 'This step cannot be undone.',
      cancelLabel: 'Keep account',
      confirmLabel: 'Delete account',
      onConfirm: vi.fn(),
    },
    stepUp: {
      isOpen: false,
      onOpenChange: vi.fn(),
      title: 'Verify your identity',
      body: 'Enter the code to continue.',
      actionLabel: 'Verify',
      onVerify: vi.fn(),
      closeLabel: 'Close',
    },
    ...overrides,
  };
}

const PENDING: E48Pending = {
  statusLabel: 'Status',
  status: 'Scheduled',
  purgeAtLabel: 'Purge date',
  purgeAt: '2027-03-01',
  requestedAtLabel: 'Requested at',
  requestedAt: '2026-03-01',
};

describe('E48Screen', () => {
  it('E48Screen shows the start button in the empty state', () => {
    const props = makeProps({ state: { kind: 'empty', title: EMPTY_TITLE } });
    const { getByRole, getByText } = render(<E48Screen {...props} />);

    expect(getByText(EMPTY_TITLE)).toBeTruthy();
    expect(getByRole('button', { name: START_LABEL })).toBeTruthy();
  });

  it('E48Screen shows the purge date in the pending state', () => {
    const props = makeProps({ pending: PENDING });
    const { getByText } = render(<E48Screen {...props} />);

    expect(getByText(PENDING.purgeAtLabel)).toBeTruthy();
    expect(getByText(PENDING.purgeAt)).toBeTruthy();
  });

  it('E48Screen calls onCancel from the cancel button', () => {
    const props = makeProps({ pending: PENDING });
    const { getByRole } = render(<E48Screen {...props} />);

    fireEvent.click(getByRole('button', { name: CANCEL_LABEL }));

    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });
});
