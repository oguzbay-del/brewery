import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E39Screen, type E39ScreenProps, type E39Text } from './E39Screen';

const text: E39Text = {
  title: 'T-title',
  description: 'T-desc',
  modeLabel: 'T-mode',
  modeOptions: { transfer: 'T-transfer', split: 'T-split', merge: 'T-merge' },
  sourceLabel: 'T-source',
  secondSourceLabel: 'T-source2',
  destinationLabel: 'T-dest',
  secondDestinationLabel: 'T-dest2',
  volumeLabel: 'T-volume',
  volumeError: 'T-volume-error',
  lossLabel: 'T-loss',
  lossError: 'T-loss-error',
  noteLabel: 'T-note',
  placeholder: 'T-pick',
  submit: 'T-submit',
  submitting: 'T-submitting',
  sameVesselError: 'T-same',
  loadingTitle: 'T-loading',
  emptyTitle: 'T-empty',
  emptyDescription: 'T-empty-desc',
  errorTitle: 'T-error',
  errorDescription: 'T-error-desc',
  retry: 'T-retry',
  forbiddenTitle: 'T-forbidden',
  forbiddenDescription: 'T-forbidden-desc',
  blockedTitle: 'T-blocked',
  blockedDescription: 'T-blocked-desc',
  successTitle: 'T-success',
};

const vessels = [
  { id: 'a', label: 'V-a' },
  { id: 'b', label: 'V-b' },
];

function setup(props: Partial<E39ScreenProps> = {}) {
  return render(<E39Screen text={text} status="ready" vessels={vessels} apiAvailable {...props} />);
}

function choose(label: string, option: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
  fireEvent.click(screen.getByRole('option', { name: option }));
}

function fillForm(volume: string, loss: string) {
  choose('T-source', 'V-a');
  choose('T-dest', 'V-b');
  fireEvent.change(screen.getByRole('textbox', { name: 'T-volume' }), {
    target: { value: volume },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'T-loss' }), { target: { value: loss } });
}

afterEach(cleanup);

describe('E39Screen', () => {
  it('renders the form from props', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'T-title' })).toBeTruthy();
    expect(screen.getAllByText('T-source').length).toBeGreaterThan(0);
    expect(screen.queryByText('T-source2')).toBeNull();
  });

  it('renders loading, empty, error and forbidden states', () => {
    const onRetry = vi.fn();
    const { rerender } = setup({ status: 'loading' });
    expect(screen.getByText('T-loading')).toBeTruthy();
    rerender(<E39Screen text={text} status="empty" vessels={[]} apiAvailable />);
    expect(screen.getByText('T-empty')).toBeTruthy();
    rerender(
      <E39Screen text={text} status="error" vessels={vessels} apiAvailable onRetry={onRetry} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'T-retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(<E39Screen text={text} status="forbidden" vessels={vessels} apiAvailable />);
    expect(screen.getByText('T-forbidden')).toBeTruthy();
  });

  it('shows the blocked notice and disables submit when API is unavailable', () => {
    const onSubmit = vi.fn();
    setup({ apiAvailable: false, onSubmit });
    expect(screen.getByText('T-blocked')).toBeTruthy();
    expect(screen.getByText('T-blocked-desc')).toBeTruthy();
    const button = screen.getByRole('button', { name: 'T-submit' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('does not submit an incomplete form', () => {
    const onSubmit = vi.fn();
    setup({ onSubmit });
    fireEvent.click(screen.getByRole('button', { name: 'T-submit' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows success and submitting labels', () => {
    setup({ succeeded: true, submitting: true });
    expect(screen.getByText('T-success')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'T-submitting' })).toBeTruthy();
  });

  it('renders the optional loss field and sends its text', () => {
    const onSubmit = vi.fn();
    setup({ onSubmit });
    expect(screen.getAllByText('T-loss').length).toBeGreaterThan(0);
    fillForm('5', '1,5');
    fireEvent.click(screen.getByRole('button', { name: 'T-submit' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ volumeLiters: '5', lossLiters: '1,5' });
  });

  it('blocks a loss larger than the volume and shows the loss error', () => {
    const onSubmit = vi.fn();
    setup({ onSubmit });
    fillForm('5', '6');
    const button = screen.getByRole('button', { name: 'T-submit' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(button.closest('form') as HTMLFormElement);
    expect(screen.getByText('T-loss-error')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('accepts an empty loss', () => {
    const onSubmit = vi.fn();
    setup({ onSubmit });
    fillForm('5', '');
    expect((screen.getByRole('button', { name: 'T-submit' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    fireEvent.click(screen.getByRole('button', { name: 'T-submit' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ lossLiters: '' });
  });
});
