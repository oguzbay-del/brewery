import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageHeader } from './PageHeader';

describe('PageHeader', () => {
  it('renders a named level-one heading by default without optional slots', () => {
    const { container } = render(<PageHeader title="Recipes" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Recipes' })).toBeVisible();
    expect(container.querySelector('.kit-page-header-description')).not.toBeInTheDocument();
    expect(container.querySelector('.kit-page-header-actions')).not.toBeInTheDocument();
  });

  it('renders the requested heading level and caller-provided slots', () => {
    render(
      <PageHeader
        title="Batch details"
        level={2}
        description="Current status"
        actions={<button type="button">Edit batch</button>}
      />,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Batch details' })).toBeVisible();
    expect(screen.getByText('Current status')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Edit batch' })).toBeVisible();
  });
});
