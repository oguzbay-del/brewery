import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import EmptiedDialog from './EmptiedDialog';
import type { StageActionText } from './text';

vi.mock('../kit', () => ({
  Dialog: function MockDialog({ title, children }: { title: string; children: ReactNode }) {
    return (
      <div role="dialog" aria-label={title}>
        {children}
      </div>
    );
  },
}));

const text = {
  emptiedTitle: 'Complete batch',
  emptiedBack: 'Back',
  emptiedInvalid: 'Enter a valid time',
  emptiedLabel: 'Emptied at',
  emptiedHint: 'Leave empty to use now',
  emptiedClear: 'Clear',
  next: { packaging: 'Pack' },
} as unknown as StageActionText;

type EmptiedDialogProps = Parameters<typeof EmptiedDialog>[0];

function renderDialog(overrides: Partial<EmptiedDialogProps> = {}) {
  const props: EmptiedDialogProps = {
    text,
    value: '2026-01-02T03:04',
    fieldError: null,
    error: null,
    pending: false,
    onChange: vi.fn(),
    onSubmit: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };

  render(
    <EmptiedDialog
      text={props.text}
      value={props.value}
      fieldError={props.fieldError}
      error={props.error}
      pending={props.pending}
      onChange={props.onChange}
      onSubmit={props.onSubmit}
      onClose={props.onClose}
    />,
  );

  return {
    onChange: props.onChange,
    onSubmit: props.onSubmit,
    onClose: props.onClose,
  };
}

afterEach(cleanup);

describe('EmptiedDialog', () => {
  it('submits the dialog with a time', () => {
    const { onSubmit } = renderDialog();

    fireEvent.click(screen.getByRole('button', { name: text.next.packaging }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('submits the dialog with an empty time field', () => {
    const { onSubmit } = renderDialog({ value: '' });

    fireEvent.click(screen.getByRole('button', { name: text.next.packaging }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('does not submit an invalid time and shows the invalid text', async () => {
    const { onSubmit } = renderDialog({ value: 'not-a-date' });

    fireEvent.click(screen.getByRole('button', { name: text.next.packaging }));

    expect(onSubmit).not.toHaveBeenCalled();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(text.emptiedInvalid);
  });

  it('clears the time from the clear button', () => {
    const { onChange } = renderDialog();

    fireEvent.click(screen.getByRole('button', { name: text.emptiedClear }));

    expect(onChange).toHaveBeenCalledWith('');
  });

  it('shows the server error text', () => {
    renderDialog({ error: 'Server says no' });

    expect(screen.getByRole('alert').textContent).toBe('Server says no');
  });
});
