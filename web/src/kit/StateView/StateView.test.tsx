import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StateView } from './StateView';

describe('StateView', () => {
  it('empty and error kinds are not busy', () => {
    for (const kind of ['empty', 'error'] as const) {
      const { unmount } = render(<StateView kind={kind} title={`${kind} title`} />);

      const region = screen.getByRole('region', { name: `${kind} title` });

      expect(region).toHaveAttribute('data-kind', kind);
      expect(region).toHaveAttribute('aria-busy', 'false');

      unmount();
    }
  });

  it('renders the description and the action', () => {
    render(
      <StateView
        kind="empty"
        title="No batches"
        description="Add a batch to continue."
        action={<button type="button">Retry</button>}
      />,
    );

    const region = screen.getByRole('region', { name: 'No batches' });

    expect(screen.getByText('Add a batch to continue.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
    expect(region.querySelectorAll('p')).toHaveLength(1);
  });

  it('omits the description and the action when they are not given', () => {
    render(<StateView kind="empty" title="Nothing here" />);

    const region = screen.getByRole('region', { name: 'Nothing here' });

    expect(region).toHaveAccessibleName('Nothing here');
    expect(region.querySelectorAll('p')).toHaveLength(0);
    expect(region.querySelectorAll('button')).toHaveLength(0);
  });
});
