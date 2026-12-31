import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { listFermentationProfiles, type FermentationProfile } from '../../screens/e27/api';
import { setRecipeFermentationProfile } from './api';
import { RecipeFermentationPanel } from './RecipeFermentationPanel';

vi.mock('../../screens/e27/api', () => ({ listFermentationProfiles: vi.fn() }));
vi.mock('./api', () => ({ setRecipeFermentationProfile: vi.fn() }));

const profile = { id: 'p-1', name: 'Ale with rest', version: 1, steps: [] } as unknown;
const snapshot = {
  schema_version: 1,
  profile_id: 'p-1',
  name: 'Ale with rest',
  steps: [
    { name: 'Primary', temp_c: 19, days: 4, ramp_min: 0 },
    { name: 'Rest', temp_c: 21, days: 1.5, ramp_min: 0 },
  ],
};

function show(props: { snapshot?: unknown; canEdit?: boolean } = {}) {
  const onSaved = vi.fn();
  render(
    <RecipeFermentationPanel
      workspaceId="ws"
      versionId="v-1"
      etag={'"3"'}
      snapshot={props.snapshot ?? null}
      canEdit={props.canEdit ?? true}
      onSaved={onSaved}
    />,
  );
  return onSaved;
}

async function pick(name: string) {
  fireEvent.click(await screen.findByRole('button', { name: /Saved profile/ }));
  fireEvent.click(await screen.findByRole('option', { name }));
}

beforeEach(() => {
  vi.mocked(listFermentationProfiles)
    .mockReset()
    .mockResolvedValue([profile as FermentationProfile]);
  vi.mocked(setRecipeFermentationProfile).mockReset().mockResolvedValue({});
});
afterEach(cleanup);

describe('RecipeFermentationPanel', () => {
  it('attaches the selected profile with the ETag of the draft', async () => {
    const onSaved = show();
    expect(screen.getByText('The draft has no fermentation profile.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Use this profile' })).toBeDisabled();

    await pick('Ale with rest');
    fireEvent.click(screen.getByRole('button', { name: 'Use this profile' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(setRecipeFermentationProfile).toHaveBeenCalledWith('ws', 'v-1', 'p-1', '"3"');
    expect(await screen.findByText('The profile is in the draft.')).toBeInTheDocument();
  });

  it('shows the steps of the draft and removes the profile', async () => {
    const onSaved = show({ snapshot });
    expect(screen.getByRole('heading', { name: 'Ale with rest' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'Rest' })).toHaveTextContent(/21\s°C1\.5\sdays/);

    fireEvent.click(screen.getByRole('button', { name: 'Remove the profile' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(setRecipeFermentationProfile).toHaveBeenCalledWith('ws', 'v-1', null, '"3"');
  });

  it.each([
    [412, '/', 'version_mismatch', 'The draft changed elsewhere. Load it again and try again.'],
    [422, '/profile_id', 'profile_without_steps', /This profile has no steps/],
    [422, '/profile_id', 'not_found', /This profile is deleted/],
  ])('explains a %i answer (%s %s)', async (status, field, code, message) => {
    vi.mocked(setRecipeFermentationProfile).mockRejectedValue(
      new ApiError(status, { code: 'validation_failed', errors: [{ field, code }] } as never),
    );
    const onSaved = show();
    await pick('Ale with rest');
    fireEvent.click(screen.getByRole('button', { name: 'Use this profile' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('only shows the steps without the edit permission', () => {
    show({ snapshot, canEdit: false });
    expect(screen.getByText('Primary')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(listFermentationProfiles).not.toHaveBeenCalled();
  });

  it('loads the saved profiles again after an error', async () => {
    vi.mocked(listFermentationProfiles).mockRejectedValueOnce(new Error('offline'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /Saved profile/ })).toBeInTheDocument();
  });
});
