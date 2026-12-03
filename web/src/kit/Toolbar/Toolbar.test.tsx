import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Toolbar } from './Toolbar';

afterEach(() => vi.restoreAllMocks());

describe('Toolbar', () => {
  it('moves extra actions to a named menu when space is limited', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 60,
    } as DOMRect);
    const first = vi.fn();
    const extra = vi.fn();
    render(
      <Toolbar
        label="Actions"
        moreLabel="More"
        primaryActions={[{ id: 'first', label: 'First', onAction: first }]}
        additionalActions={[{ id: 'extra', label: 'Extra', onAction: extra }]}
      />,
    );
    expect(screen.getByRole('toolbar', { name: 'Actions' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'First' }));
    expect(first).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Extra' }));
    expect(extra).toHaveBeenCalledOnce();
  });

  it('keeps additional actions visible in a wide vertical toolbar', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    render(
      <Toolbar
        label="Actions"
        moreLabel="More"
        orientation="vertical"
        primaryActions={[]}
        additionalActions={[{ id: 'extra', label: 'Extra', onAction: vi.fn() }]}
      />,
    );
    expect(screen.getByRole('toolbar', { name: 'Actions' })).toHaveAttribute(
      'aria-orientation',
      'vertical',
    );
    expect(screen.getByRole('button', { name: 'Extra' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
  });
});
