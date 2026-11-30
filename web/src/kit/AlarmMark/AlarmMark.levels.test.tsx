import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AlarmMark } from './AlarmMark';

describe('AlarmMark levels', () => {
  it.each<1 | 2 | 3>([1, 2, 3])(
    'shows level %i with a hidden digit shape and a visible label',
    (level) => {
      const { container } = render(<AlarmMark level={level} label="x" />);

      const root = container.querySelector('.kit-alarm');
      expect(root).toHaveAttribute('data-level', String(level));

      const shape = container.querySelector('.kit-alarm-shape');
      expect(shape).toHaveAttribute('aria-hidden', 'true');
      expect(shape).toHaveTextContent(String(level));

      expect(screen.getByText('x')).toBeVisible();
    },
  );
});
