import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

function fillValidForm() {
  fireEvent.change(screen.getByLabelText(/ui\.yeast\.batch/), {
    target: { value: 'active' },
  });
  fireEvent.change(screen.getByLabelText(/ui\.yeast\.harvested_at/), {
    target: { value: '2026-01-02T03:04' },
  });
  fireEvent.change(screen.getByLabelText(/ui\.yeast\.amount/), {
    target: { value: '250' },
  });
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

    const select = screen.getByLabelText(/ui\.yeast\.batch/);
    const labels = within(select)
      .getAllByRole('option')
      .map((option) => option.textContent);

    expect(labels).toContain('B1 · Active batch');
    expect(labels).not.toContain('P1 · Planned batch');
    expect(labels).not.toContain('C1 · Cancelled batch');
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

    fireEvent.change(screen.getByLabelText(/ui\.yeast\.batch/), {
      target: { value: 'active' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'ui.yeast.harvest' }));

    expect(await screen.findByText('ui.yeast.required')).toBeTruthy();
    expect(createHarvest).not.toHaveBeenCalled();
  });

  it('reuses the idempotency key on a retry and uses a new key after a change', async () => {
    createHarvest.mockRejectedValueOnce(new Error('network'));
    createHarvest.mockResolvedValueOnce(undefined as never);
    createHarvest.mockRejectedValueOnce(new Error('network'));

    renderForm();
    fillValidForm();

    fireEvent.click(screen.getByRole('button', { name: 'ui.yeast.harvest' }));
    await screen.findByText('ui.yeast.save_error');

    const firstCall = createHarvest.mock.calls[0];
    expect(firstCall).toBeDefined();
    if (!firstCall) return;
    const firstKey = firstCall[3].idempotencyKey;

    fireEvent.click(screen.getByRole('button', { name: 'ui.yeast.harvest' }));
    await screen.findByText('ui.yeast.saved');

    const secondCall = createHarvest.mock.calls[1];
    expect(secondCall).toBeDefined();
    if (!secondCall) return;
    expect(secondCall[3].idempotencyKey).toBe(firstKey);

    fireEvent.change(screen.getByLabelText(/ui\.yeast\.amount/), {
      target: { value: '300' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'ui.yeast.harvest' }));

    await waitFor(() => expect(createHarvest).toHaveBeenCalledTimes(3));

    const thirdCall = createHarvest.mock.calls[2];
    expect(thirdCall).toBeDefined();
    if (!thirdCall) return;
    expect(thirdCall[3].idempotencyKey).not.toBe(firstKey);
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
