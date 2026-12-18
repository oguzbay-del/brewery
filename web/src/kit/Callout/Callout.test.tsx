import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Callout, type CalloutTone } from './Callout';

const tones: CalloutTone[] = ['info', 'success', 'warning', 'error'];

describe('Callout', () => {
  it('sets data-tone for each tone', () => {
    for (const tone of tones) {
      const { container, unmount } = render(
        <Callout tone={tone} title="Ölçüm">
          Gövde metni
        </Callout>,
      );

      expect(container.querySelector('.kit-callout')).toHaveAttribute('data-tone', tone);

      unmount();
    }
  });

  it('renders the action outside the status region', () => {
    render(
      <Callout
        tone="error"
        title="Kayıt başarısız"
        action={
          <button type="button" onClick={() => undefined}>
            Retry
          </button>
        }
      >
        Yeniden deneyin.
      </Callout>,
    );

    const button = screen.getByRole('button', { name: 'Retry' });
    expect(button).toBeVisible();

    const status = screen.getByRole('status');
    expect(status).not.toContainElement(button);
    expect(within(status).queryByRole('button')).not.toBeInTheDocument();
  });

  it('omits the body and the action when they are not given', () => {
    const { container } = render(<Callout tone="info" title="Bilgi" />);

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Bilgi');
    expect(container.querySelector('.kit-callout-action')).toBeNull();

    const text = container.querySelector('.kit-callout-text');
    expect(text).not.toBeNull();
    expect(text?.querySelector('div')).toBeNull();
  });
});
