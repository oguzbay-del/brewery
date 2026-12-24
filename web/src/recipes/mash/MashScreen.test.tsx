import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { MashScreen, type MashScreenLabels } from './MashScreen';
import {
  createMashProfile,
  deleteMashProfile,
  listMashProfiles,
  updateMashProfile,
  type MashProfile,
} from './api';
import { listYeasts } from './starterApi';
import { starterLabels } from './starterLabels.fixture';

vi.mock('./starterApi', () => ({
  listYeasts: vi.fn(),
  calculateYeastStarter: vi.fn(),
}));

vi.mock('./api', () => ({
  listMashProfiles: vi.fn(),
  createMashProfile: vi.fn(),
  updateMashProfile: vi.fn(),
  deleteMashProfile: vi.fn(),
}));

const labels: MashScreenLabels = {
  title: 'Mash',
  profiles: 'Mash profiles',
  newProfile: 'New profile',
  loading: 'Loading',
  empty: 'No mash profiles',
  error: 'Mash request failed',
  retry: 'Retry',
  loadMore: 'Load more',
  name: 'Name',
  notes: 'Notes',
  biab: 'Brew in a bag',
  grainTemperature: 'Grain temperature',
  spargeTemperature: 'Sparge temperature',
  targetPh: 'Target pH',
  steps: 'Steps',
  addStep: 'Add step',
  removeStep: 'Remove step',
  moveStepUp: 'Move step up',
  moveStepDown: 'Move step down',
  stepName: 'Step name',
  kind: 'Kind',
  kinds: {
    infusion: 'Infusion',
    decoction: 'Decoction',
    temperature: 'Temperature',
  },
  temperature: 'Temperature',
  duration: 'Duration',
  ramp: 'Ramp',
  infusionVolume: 'Infusion volume',
  infusionTemperature: 'Infusion temperature',
  save: 'Save',
  saving: 'Saving',
  delete: 'Delete',
  deleting: 'Deleting',
  edit: 'Edit',
  cancel: 'Cancel',
  readOnly: 'Read only',
};

const profile: MashProfile = {
  id: 'mash-1',
  version: 3,
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
  name: 'Single infusion',
  notes: 'Pale ale',
  biab: false,
  grain_temp_c: 20,
  sparge_temp_c: 76,
  target_ph: 5.4,
  steps: [
    {
      name: 'Saccharification',
      kind: 'infusion',
      temp_c: 66,
      time_min: 60,
      ramp_min: 0,
      infusion_l: 15,
      infusion_temp_c: 72,
    },
  ],
};

const pendingProfile = () => {
  let resolve!: (value: MashProfile) => void;
  const promise = new Promise<MashProfile>((done) => (resolve = done));
  return { promise, resolve };
};

const pending = () => {
  let resolve!: (value: { items: MashProfile[]; next_cursor: string | null }) => void;
  const promise = new Promise<{ items: MashProfile[]; next_cursor: string | null }>(
    (done) => (resolve = done),
  );
  return { promise, resolve };
};

beforeEach(() => {
  vi.mocked(listMashProfiles).mockReset();
  vi.mocked(createMashProfile).mockReset();
  vi.mocked(updateMashProfile).mockReset();
  vi.mocked(deleteMashProfile).mockReset();
});

afterEach(() => cleanup());

it('shows loading and lists existing mash profiles', async () => {
  const request = pending();
  vi.mocked(listMashProfiles).mockReturnValue(request.promise);
  render(<MashScreen workspaceId="ws" canWrite labels={labels} />);
  expect(screen.getByText('Loading')).toBeInTheDocument();
  await act(async () => request.resolve({ items: [profile], next_cursor: null }));
  fireEvent.click(screen.getByRole('button', { name: 'Single infusion' }));
  expect(screen.getByRole('heading', { name: 'Single infusion' })).toBeInTheDocument();
  expect(screen.getByText(/^Infusion · 66\s?°C · 60\s?(min|dk\.)$/)).toBeInTheDocument();
});

it('creates a profile from explicit form values without calculating data', async () => {
  vi.mocked(listMashProfiles).mockResolvedValue({ items: [], next_cursor: null });
  const saved = { ...profile, id: 'created', name: 'Short mash' };
  vi.mocked(createMashProfile).mockResolvedValue(saved);
  render(<MashScreen workspaceId="ws" canWrite labels={labels} />);
  fireEvent.click(await screen.findByRole('button', { name: 'New profile' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
    target: { value: 'Short mash' },
  });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Temperature' }), {
    target: { value: '68' },
  });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Duration' }), {
    target: { value: '45' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(createMashProfile).toHaveBeenCalled());
  expect(createMashProfile).toHaveBeenCalledWith(
    'ws',
    expect.objectContaining({
      name: 'Short mash',
      steps: [expect.objectContaining({ temp_c: 68, time_min: 45, ramp_min: 0 })],
    }),
    expect.any(String),
  );
  expect(await screen.findByRole('heading', { name: 'Short mash' })).toBeInTheDocument();
});

it('reorders steps before saving the profile', async () => {
  vi.mocked(listMashProfiles).mockResolvedValue({ items: [], next_cursor: null });
  vi.mocked(createMashProfile).mockResolvedValue(profile);
  render(<MashScreen workspaceId="ws" canWrite labels={labels} />);
  fireEvent.click(await screen.findByRole('button', { name: 'New profile' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
    target: { value: 'Two-step mash' },
  });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Temperature' }), {
    target: { value: '64' },
  });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Duration' }), {
    target: { value: '30' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Step name' }), {
    target: { value: 'First' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add step' }));
  const stepNames = screen.getAllByRole('textbox', { name: 'Step name' });
  fireEvent.change(stepNames[1]!, { target: { value: 'Second' } });
  const temperatures = screen.getAllByRole('spinbutton', { name: 'Temperature' });
  fireEvent.change(temperatures[1]!, { target: { value: '72' } });
  const durations = screen.getAllByRole('spinbutton', { name: 'Duration' });
  fireEvent.change(durations[1]!, { target: { value: '15' } });
  fireEvent.click(screen.getAllByRole('button', { name: 'Move step up' })[1]!);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(createMashProfile).toHaveBeenCalled());
  expect(createMashProfile).toHaveBeenCalledWith(
    'ws',
    expect.objectContaining({
      steps: [
        expect.objectContaining({ name: 'Second', temp_c: 72, time_min: 15 }),
        expect.objectContaining({ name: 'First', temp_c: 64, time_min: 30 }),
      ],
    }),
    expect.any(String),
  );
});

it('keeps the draft and retries a failed create with the same idempotency key', async () => {
  vi.mocked(listMashProfiles).mockResolvedValue({ items: [], next_cursor: null });
  vi.mocked(createMashProfile)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(profile);
  render(<MashScreen workspaceId="ws" canWrite labels={labels} />);
  fireEvent.click(await screen.findByRole('button', { name: 'New profile' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
    target: { value: 'Retry mash' },
  });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Temperature' }), {
    target: { value: '65' },
  });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Duration' }), {
    target: { value: '50' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Mash request failed');
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Retry mash');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(createMashProfile).toHaveBeenCalledTimes(2));
  const firstKey = vi.mocked(createMashProfile).mock.calls[0]?.[2];
  const retryKey = vi.mocked(createMashProfile).mock.calls[1]?.[2];
  expect(firstKey).toEqual(expect.any(String));
  expect(retryKey).toBe(firstKey);
  expect(await screen.findByRole('heading', { name: 'Single infusion' })).toBeInTheDocument();
});

async function openNewProfileWithName(name: string) {
  fireEvent.click(await screen.findByRole('button', { name: 'New profile' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: name } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Temperature' }), {
    target: { value: '65' },
  });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Duration' }), {
    target: { value: '50' },
  });
}

it('uses a new payload and key after a confirmed rejection', async () => {
  vi.mocked(listMashProfiles).mockResolvedValue({ items: [], next_cursor: null });
  vi.mocked(createMashProfile)
    .mockRejectedValueOnce(new ApiError(422, null))
    .mockResolvedValueOnce(profile);
  render(<MashScreen workspaceId="ws" canWrite labels={labels} />);
  await openNewProfileWithName('Bad name');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Mash request failed');
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
    target: { value: 'Fixed name' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(createMashProfile).toHaveBeenCalledTimes(2));
  const [firstCall, retryCall] = vi.mocked(createMashProfile).mock.calls;
  expect(retryCall?.[1]).toMatchObject({ name: 'Fixed name' });
  expect(retryCall?.[2]).not.toBe(firstCall?.[2]);
});

it('blocks an edited draft while an uncertain create is unconfirmed and retries the same values', async () => {
  vi.mocked(listMashProfiles).mockResolvedValue({ items: [], next_cursor: null });
  vi.mocked(createMashProfile)
    .mockRejectedValueOnce(new ApiError(503, null))
    .mockResolvedValueOnce(profile);
  render(<MashScreen workspaceId="ws" canWrite labels={labels} />);
  await openNewProfileWithName('Sent name');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Mash request failed');
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
    target: { value: 'Edited name' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(createMashProfile).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
    target: { value: 'Sent name' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(createMashProfile).toHaveBeenCalledTimes(2));
  const [firstCall, retryCall] = vi.mocked(createMashProfile).mock.calls;
  expect(retryCall?.[1]).toEqual(firstCall?.[1]);
  expect(retryCall?.[2]).toBe(firstCall?.[2]);
});

it('reuses the same key and payload after cancel and reopen', async () => {
  vi.mocked(listMashProfiles).mockResolvedValue({ items: [], next_cursor: null });
  vi.mocked(createMashProfile)
    .mockRejectedValueOnce(new Error('lost response'))
    .mockResolvedValueOnce(profile);
  render(<MashScreen workspaceId="ws" canWrite labels={labels} />);
  await openNewProfileWithName('Lost mash');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Mash request failed');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await openNewProfileWithName('Lost mash');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(createMashProfile).toHaveBeenCalledTimes(2));
  const [firstCall, retryCall] = vi.mocked(createMashProfile).mock.calls;
  expect(retryCall?.[1]).toEqual(firstCall?.[1]);
  expect(retryCall?.[2]).toBe(firstCall?.[2]);
});

it('blocks a different payload after cancel while the create outcome is unconfirmed', async () => {
  vi.mocked(listMashProfiles).mockResolvedValue({ items: [], next_cursor: null });
  vi.mocked(createMashProfile).mockRejectedValueOnce(new Error('lost response'));
  render(<MashScreen workspaceId="ws" canWrite labels={labels} />);
  await openNewProfileWithName('Lost mash');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Mash request failed');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await openNewProfileWithName('Other mash');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(createMashProfile).toHaveBeenCalledTimes(1);
});

it('ignores a second submit while a create is in flight', async () => {
  vi.mocked(listMashProfiles).mockResolvedValue({ items: [], next_cursor: null });
  const request = pendingProfile();
  vi.mocked(createMashProfile).mockReturnValueOnce(request.promise);
  render(<MashScreen workspaceId="ws" canWrite labels={labels} />);
  await openNewProfileWithName('Once');
  const form = screen.getByRole('button', { name: 'Save' }).closest('form');
  if (!form) throw new Error('editor form missing');
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(createMashProfile).toHaveBeenCalledTimes(1);
  await act(async () => request.resolve(profile));
});

it('allows retry after a failed delete', async () => {
  vi.mocked(listMashProfiles).mockResolvedValue({ items: [profile], next_cursor: null });
  vi.mocked(deleteMashProfile).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce();
  render(<MashScreen workspaceId="ws" canWrite labels={labels} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Single infusion' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Mash request failed');
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(deleteMashProfile).toHaveBeenCalledTimes(2));
  expect(await screen.findAllByText('No mash profiles')).toHaveLength(2);
});

it('updates and deletes a selected profile with stale-version fields', async () => {
  const updated = { ...profile, name: 'Updated mash', version: 4 };
  vi.mocked(listMashProfiles).mockResolvedValue({ items: [profile], next_cursor: null });
  vi.mocked(updateMashProfile).mockResolvedValue(updated);
  vi.mocked(deleteMashProfile).mockResolvedValue();
  render(<MashScreen workspaceId="ws" canWrite labels={labels} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Single infusion' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
    target: { value: 'Updated mash' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(updateMashProfile).toHaveBeenCalledWith('ws', profile, expect.any(Object)),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Updated mash' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(deleteMashProfile).toHaveBeenCalledWith('ws', updated));
  expect(await screen.findAllByText('No mash profiles')).toHaveLength(2);
});

it('keeps profile data readable and write controls disabled in read-only mode', async () => {
  vi.mocked(listMashProfiles).mockResolvedValue({ items: [profile], next_cursor: null });
  render(<MashScreen workspaceId="ws" canWrite={false} labels={labels} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Single infusion' }));
  expect(screen.getByRole('button', { name: 'New profile' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled();
  expect(screen.queryByRole('textbox', { name: 'Name' })).not.toBeInTheDocument();
});

it('appends profile pages and keeps the first response when IDs repeat', async () => {
  vi.mocked(listMashProfiles)
    .mockResolvedValueOnce({ items: [profile], next_cursor: 'next' })
    .mockResolvedValueOnce({
      items: [
        { ...profile, name: 'Duplicate' },
        { ...profile, id: 'mash-2', name: 'Second profile' },
      ],
      next_cursor: null,
    });
  render(<MashScreen workspaceId="ws" canWrite labels={labels} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
  expect(await screen.findByRole('button', { name: 'Second profile' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Single infusion' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Duplicate' })).not.toBeInTheDocument();
  expect(listMashProfiles).toHaveBeenLastCalledWith(
    'ws',
    { cursor: 'next' },
    expect.any(AbortSignal),
  );
});

it('retries load errors and aborts an obsolete workspace request', async () => {
  const obsolete = pending();
  vi.mocked(listMashProfiles)
    .mockRejectedValueOnce(new Error('offline'))
    .mockReturnValueOnce(obsolete.promise)
    .mockResolvedValueOnce({ items: [profile], next_cursor: null });
  const view = render(<MashScreen workspaceId="old" canWrite labels={labels} />);
  expect(await screen.findByText('Mash request failed')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  const obsoleteSignal = vi.mocked(listMashProfiles).mock.calls[1]?.[2];
  view.rerender(<MashScreen workspaceId="new" canWrite labels={labels} />);
  expect(obsoleteSignal?.aborted).toBe(true);
  await act(async () => obsolete.resolve({ items: [], next_cursor: null }));
  expect(await screen.findByRole('button', { name: 'Single infusion' })).toBeInTheDocument();
});

it('binds the E13 yeast starter section when its labels are given', async () => {
  vi.mocked(listMashProfiles).mockResolvedValue({ items: [profile], next_cursor: null });
  vi.mocked(listYeasts).mockResolvedValue({ items: [], next_cursor: null });
  render(
    <MashScreen
      workspaceId="workspace-1"
      canWrite
      labels={{ ...labels, starter: starterLabels }}
      locale="en"
    />,
  );
  expect(await screen.findByRole('heading', { name: 'Yeast starter' })).toBeInTheDocument();
  expect(await screen.findByText('No yeasts')).toBeInTheDocument();
  expect(listYeasts).toHaveBeenCalledWith('workspace-1', expect.anything());
});

it('shows the empty-steps text for a profile without steps', async () => {
  vi.mocked(listMashProfiles).mockResolvedValue({
    items: [{ ...profile, steps: [] }],
    next_cursor: null,
  });
  render(
    <MashScreen
      workspaceId="workspace-1"
      canWrite
      labels={{ ...labels, emptySteps: 'No mash steps yet.' }}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Single infusion' }));
  expect(screen.getByText('No mash steps yet.')).toBeInTheDocument();
});
