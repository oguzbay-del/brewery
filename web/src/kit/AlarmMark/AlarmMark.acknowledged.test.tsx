import { render, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AlarmMark } from './AlarmMark';

describe('AlarmMark acknowledged', () => {
  it('sets data-acknowledged to "true" when the prop is absent', () => {
    const { container } = render(<AlarmMark level={2} label="Uyarı" />);
    const root = container.querySelector('.kit-alarm');
    expect(root).toHaveAttribute('data-acknowledged', 'true');
  });

  it('sets data-acknowledged to "false" when the prop is false', () => {
    const { container } = render(<AlarmMark level={2} label="Uyarı" acknowledged={false} />);
    const root = container.querySelector('.kit-alarm');
    expect(root).toHaveAttribute('data-acknowledged', 'false');
  });

  it('shows the label when the prop is absent or false', () => {
    const absent = render(<AlarmMark level={2} label="Uyarı" />);
    expect(within(absent.container).getByText('Uyarı')).toBeVisible();

    const acknowledged = render(<AlarmMark level={2} label="Uyarı" acknowledged={false} />);
    expect(within(acknowledged.container).getByText('Uyarı')).toBeVisible();
  });
});
