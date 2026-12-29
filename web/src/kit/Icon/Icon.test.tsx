import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '../Button/Button';
import { Icon, ICON_NAMES } from './Icon';

describe('Icon', () => {
  it('has the brewing icons', () => {
    expect(ICON_NAMES).toEqual(
      expect.arrayContaining([
        'tank',
        'fermenter',
        'hop',
        'hydrometer',
        'grain',
        'water',
        'yeast',
        'kettle',
        'bottle',
        'keg',
        'cip',
      ]),
    );
  });

  it.each(ICON_NAMES)('draws %s in the text color with its own shape', (name) => {
    const { container } = render(<Icon name={name} />);
    const icon = container.querySelector('svg');

    expect(icon).toHaveAttribute('stroke', 'currentColor');
    expect(icon).toHaveAttribute('fill', 'none');
    expect(icon?.childElementCount).toBeGreaterThan(0);
    // A shape must not carry its own color.
    expect(icon?.innerHTML).not.toMatch(/fill=|stroke=|style=/);
  });

  it('shares a drawing only between names that mean the same object', () => {
    const names = new Map<string, string[]>();
    for (const name of ICON_NAMES) {
      const { container, unmount } = render(<Icon name={name} />);
      const drawing = container.querySelector('svg')?.innerHTML ?? '';
      unmount();
      names.set(drawing, [...(names.get(drawing) ?? []), name]);
    }
    const shared = [...names.values()].filter((group) => group.length > 1);

    // ADR-0021: the owner chose one drawing for each of these objects.
    expect(shared.map((group) => group.sort().join(' ')).sort()).toEqual([
      'cip cleaning',
      'container keg',
      'fermenter tank tank-plan',
    ]);
  });

  it.each([
    { size: 16, stroke: '1.75' },
    { size: 20, stroke: '1.75' },
    { size: 24, stroke: '1.5' },
  ] as const)('draws the $size px size', ({ size, stroke }) => {
    const { container } = render(<Icon name="tank" size={size} />);
    const icon = container.querySelector('svg');

    expect(icon).toHaveAttribute('width', String(size));
    expect(icon).toHaveAttribute('height', String(size));
    expect(icon).toHaveAttribute('stroke-width', stroke);
  });

  it('is hidden from assistive technology without a label', () => {
    const { container } = render(<Icon name="hop" />);

    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('is an image with a name when it has a label', () => {
    render(<Icon name="hop" label="Şerbetçiotu" />);

    expect(screen.getByRole('img', { name: 'Şerbetçiotu' })).not.toHaveAttribute('aria-hidden');
  });

  it('takes its name from the button in an icon-only button', () => {
    render(
      <Button iconOnly aria-label="Ara">
        <Icon name="search" />
      </Button>,
    );
    expect(screen.getByRole('button', { name: 'Ara' })).toBeVisible();

    // The type check fails when an icon-only button has no accessible name.
    // @ts-expect-error aria-label is missing
    const unnamed = <Button iconOnly>{<Icon name="search" />}</Button>;
    expect(unnamed).toBeDefined();
  });
});
