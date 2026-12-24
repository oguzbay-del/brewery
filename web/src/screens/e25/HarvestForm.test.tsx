import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '../../api/errors';
import { HarvestForm } from './HarvestForm';
import { createYeastHarvest } from './api';
import type { YeastData } from './data';

vi.mock('./api', () => ({
  createYeastHarvest: vi.fn(),
}));

vi.mock('../../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/client')>();
  let counter = 0;
  return {
    ...actual,
    newUuid: () => `test-key-${++counter}`,
  };
});

vi.mock('../../i18n/locale', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../i18n/locale')>();
  return {
    ...actual,
    useLocale: () => 'en',
  };
});

vi.mock('../../i18n/useText', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../i18n/useText')>();
  return {
    ...actual,
    useTranslate: () => (key: string) => key,
  };
});

type HarvestFormProps = Parameters<typeof HarvestForm>[0];

function makeData(): YeastData {
  return {
    batches: [
      { id: 'active', code: 'B1', name: 'Active batch', stage: 'mashing' },
      { id: 'planned', code: 'P1', name: 'Planned batch', stage: 'planned' },
      { id: 'cancelled', code: 'C1', name: 'Cancelled batch', stage: 'cancelled' },
    ],
    yeasts: [{ id: 'y1', name: 'House yeast' }],
    harvests: [{ id: 'h1', generation: 0, strain_id: null }],
  } as unknown as YeastData;
}

function renderForm(overrides: Partial<HarvestFormProps> = {}) {
  const props: HarvestFormProps = {
    workspaceId: 'ws-1',
    data: makeData(),
    canWrite: true,
    harvestLabel: (harvest) => harvest.id,
    onSaved: vi.fn(),
    ...overrides,
  };

  render(
    <HarvestForm
      workspaceId={props.workspaceId}
      data={props.data}
      batchId={props.batchId}
      canWrite={props.canWrite}
      harvestLabel={props.harvestLabel}
      onSaved={props.onSaved}
    />,
  );

  return { onSaved: props.onSaved };
}

// The kit SelectField is a button that opens a list box, not a native select.
const openBatchList = () =>
  fireEvent.click(screen.getByRole('button', { name: /ui\.yeast\.batch/ }));

function chooseActiveBatch() {
  openBatchList();
  fireEvent.click(screen.getByRole('option', { name: 'B1 · Active batch' }));
}

// The kit NumberField gives the value to its owner when it loses the focus.
function typeAmount(value: string) {
  const amount = screen.getByRole('textbox', { name: /ui\.yeast\.amount/ });
  fireEvent.change(amount, { target: { value } });
  fireEvent.blur(amount);
}

function fillValidForm() {
  chooseActiveBatch();
  fireEvent.change(screen.getByLabelText(/ui\.yeast\.harvested_at/), {
    target: { value: '2026-01-02T03:04' },
  });
  typeAmount('250');
}

function apiError(issue: { code?: string; field?: string }): ApiError {
  const error = new ApiError(400, null);
  Object.assign(error, { errors: [issue] });
  return error;
}

const createHarvest = vi.mocked(createYeastHarvest);

beforeEach(() => {
  vi.clearAllMocks();
  createHarvest.mockResolvedValue(undefined as never);
});

afterEach(cleanup);

describe('HarvestForm', () => {
  it('shows the read-only text and no form when the user cannot write', () => {
    renderForm({ canWrite: false });

    expect(screen.getByRole('status').textContent).toBe('ui.yeast.read_only');
    expect(screen.queryByRole('form')).toBeNull();
  });

  it('leaves planned and cancelled batches out of the batch list', () => {
    renderForm();

    openBatchList();
    const labels = screen.getAllByRole('option').map((option) => option.textContent);

    expect(labels).toEqual(['B1 · Active batch']);
  });

  it('sends automatic yeast and parent as null', async () => {
    const { onSaved } = renderForm();

    fillValidForm();
    fireEvent.click(screen.getByRole('button', { name: 'ui.yeast.harvest' }));

    await waitFor(() => expect(createHarvest).toHaveBeenCalledTimes(1));

    const call = createHarvest.mock.calls[0];
    expect(call).toBeDefined();
    if (!call) return;

    const [workspaceId, batchId, body, options] = call;
    expect(workspaceId).toBe('ws-1');
    expect(batchId).toBe('active');
    expect(body).toEqual({
      harvested_at: new Date('2026-01-02T03:04').toISOString(),
      amount_ml: 250,
      source_generation: 0,
      viability_pct: null,
      notes: null,
      strain_id: null,
      parent_harvest_id: null,
    });
    expect(options).toEqual({ idempotencyKey: expect.any(String) });

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  });

  it('asks for a missing amount and does not send a request', async () => {
    renderForm();

    chooseActiveBatch();
    fireEvent.click(screen.getByRole('button', { name: 'ui.yeast.harvest' }));

    expect(await screen.findByText('ui.yeast.required')).toBeTruthy();
    expect(createHarvest).not.toHaveBeenCalled();
  });

  it('reuses the idempotency key on a retry and uses a new key after a change', async () => {
    // The writes fail before the change: a success also drops the key.
    createHarvest.mockRejectedValueOnce(new Error('network'));
    createHarvest.mockRejectedValueOnce(new Error('network'));

    renderForm();
    fillValidForm();
    const submit = () => fireEvent.click(screen.getByRole('button', { name: 'ui.yeast.harvest' }));
    const keyOf = (index: number) => createHarvest.mock.calls[index]?.[3]?.idempotencyKey;

    submit();
    await screen.findByText('ui.yeast.save_error');
    const firstKey = keyOf(0);
    expect(firstKey).toEqual(expect.any(String));

    submit();
    await waitFor(() => expect(createHarvest).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).toBe(firstKey);
    await screen.findByText('ui.yeast.save_error');

    typeAmount('300');
    submit();
    await screen.findByText('ui.yeast.saved');
    expect(keyOf(2)).toEqual(expect.any(String));
    expect(keyOf(2)).not.toBe(firstKey);
  });

  it.each([
    ['business_only', 'ui.yeast.business_body'],
    ['invalid_state', 'ui.yeast.error_stage'],
    ['yeast_ambiguous', 'ui.yeast.error_choose_yeast'],
  ])('shows the text for the server code %s', async (code, expectedKey) => {
    createHarvest.mockRejectedValueOnce(apiError({ code }));

    renderForm();
    fillValidForm();

    fireEvent.click(screen.getByRole('button', { name: 'ui.yeast.harvest' }));

    expect(await screen.findByText(expectedKey)).toBeTruthy();
  });
});
