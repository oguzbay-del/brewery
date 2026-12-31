import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  apiFetch,
}));

import { ProfileSnapshots } from './ProfileSnapshots';

const mash = {
  id: 'm1',
  name: 'Single infusion',
  version: 2,
  steps: [{ kind: 'infusion', temp_c: 66, time_min: 60, ramp_min: 0 }],
};
const fermentation = { id: 'f1', name: 'Ale', steps: [{ temp_c: 19, duration_min: 10080 }] };

function answer() {
  apiFetch.mockImplementation((path: string) =>
    Promise.resolve({
      items: path.includes('mash-profiles') ? [mash] : [fermentation],
      next_cursor: null,
    }),
  );
}

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
});

describe('ProfileSnapshots', () => {
  it('copies the chosen mash profile into the draft and clears absent fields', async () => {
    answer();
    const onChange = vi.fn();
    render(
      <ProfileSnapshots
        workspaceId="w1"
        draft={{}}
        disabled={false}
        locale="en"
        onChange={onChange}
      />,
    );
    fireEvent.change(await screen.findByRole('combobox', { name: 'Mash profile' }), {
      target: { value: 'm1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply: Mash profile' }));
    expect(onChange).toHaveBeenCalledWith({
      mash_snapshot: {
        name: 'Single infusion',
        biab: false,
        grain_temp_c: null,
        sparge_temp_c: null,
        target_ph: null,
        steps: mash.steps,
      },
    });
  });

  it('copies the fermentation profile and shows the name in the recipe', async () => {
    answer();
    const onChange = vi.fn();
    render(
      <ProfileSnapshots
        workspaceId="w1"
        draft={{ fermentation_snapshot: { name: 'Lager' } as never }}
        disabled={false}
        locale="en"
        onChange={onChange}
      />,
    );
    expect(await screen.findByText('In the recipe: Lager')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Fermentation profile' }), {
      target: { value: 'f1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply: Fermentation profile' }));
    expect(onChange).toHaveBeenCalledWith({
      fermentation_snapshot: { name: 'Ale', steps: fermentation.steps },
    });
  });

  it('offers a retry when the profiles do not load', async () => {
    apiFetch.mockRejectedValue(new Error('down'));
    render(
      <ProfileSnapshots
        workspaceId="w1"
        draft={{}}
        disabled={false}
        locale="en"
        onChange={vi.fn()}
      />,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Profiles could not be loaded.');
    answer();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('combobox', { name: 'Mash profile' })).toBeInTheDocument();
  });
});
