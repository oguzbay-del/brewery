import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StatusBadge } from './StatusBadge';

const cases = [
  { tone: 'neutral', label: 'Taslak' },
  { tone: 'info', label: 'Bilgi' },
  { tone: 'success', label: 'Hazır' },
  { tone: 'warning', label: 'Gecikmiş' },
  { tone: 'error', label: 'Hata' },
] as const;

describe('StatusBadge', () => {
  afterEach(cleanup);

  it('sets data-tone for each tone', () => {
    for (const { tone, label } of cases) {
      const { container, unmount } = render(<StatusBadge tone={tone} label={label} />);
      const badge = container.querySelector('.kit-status-badge');

      expect(badge).toHaveAttribute('data-tone', tone);
      expect(screen.getByText(label)).toBeVisible();
      unmount();
    }
  });

  it('uses a different icon shape for each tone', () => {
    const neutral = render(<StatusBadge tone="neutral" label="Taslak" />);
    const neutralBadge = neutral.container.querySelector('.kit-status-badge');

    expect(neutralBadge?.querySelector('circle')).toBeInTheDocument();
    expect(neutralBadge?.querySelector('path')).toBeNull();
    neutral.unmount();

    const shapes = (['info', 'success', 'warning', 'error'] as const).map((tone) => {
      const { container, unmount } = render(<StatusBadge tone={tone} label={tone} />);
      const shape = container.querySelector('.kit-status-badge path')?.getAttribute('d') ?? null;
      unmount();
      return shape;
    });

    expect(shapes.every((shape) => shape !== null)).toBe(true);
    expect(new Set(shapes).size).toBe(shapes.length);
  });

  it('hides the icon from assistive technology', () => {
    const { container } = render(<StatusBadge tone="info" label="Bilgi" />);
    const badge = container.querySelector('.kit-status-badge');
    const icon = badge?.querySelector('svg');

    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(badge?.textContent).toBe('Bilgi');
  });
});
