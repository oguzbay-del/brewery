import { cleanup, render, screen, within } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { PrimaryAction, PrimaryActionProvider } from './PrimaryAction';

afterEach(cleanup);

function Shell({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <>
      <header>
        <div data-testid="slot" ref={setSlot} />
      </header>
      <PrimaryActionProvider slot={slot}>
        <main>{children}</main>
      </PrimaryActionProvider>
    </>
  );
}

describe('PrimaryAction', () => {
  it('puts the action of the page in the slot of the shell, and only there', () => {
    render(
      <Shell>
        <PrimaryAction href="#/recipes/new">New recipe</PrimaryAction>
      </Shell>,
    );
    const link = screen.getByRole('link', { name: 'New recipe' });
    expect(screen.getByTestId('slot')).toContainElement(link);
    expect(within(screen.getByRole('main')).queryByRole('link')).not.toBeInTheDocument();
    expect(link).toHaveAttribute('href', '#/recipes/new');
    expect(link).toHaveAttribute('data-variant', 'primary');
  });

  it('leaves the slot empty for a page without an action, also after a page change', () => {
    const { rerender } = render(<Shell>text</Shell>);
    expect(screen.getByTestId('slot')).toBeEmptyDOMElement();
    rerender(
      <Shell>
        <PrimaryAction href="#/a">A</PrimaryAction>
      </Shell>,
    );
    expect(screen.getByTestId('slot')).not.toBeEmptyDOMElement();
    rerender(<Shell>text</Shell>);
    expect(screen.getByTestId('slot')).toBeEmptyDOMElement();
  });

  it('shows the action at its own place without a shell', () => {
    render(
      <main>
        <PrimaryAction href="#/a">A</PrimaryAction>
      </main>,
    );
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'A' })).toBeInTheDocument();
  });
});
