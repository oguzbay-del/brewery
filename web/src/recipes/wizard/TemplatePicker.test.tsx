import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

vi.mock('../../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

const templateApi = vi.hoisted(() => ({
  listRecipeTemplates: vi.fn(),
  copyRecipeTemplate: vi.fn(),
  TEMPLATE_PAGE_SIZE: 50,
}));
vi.mock('./templates', () => templateApi);

const draftApi = vi.hoisted(() => ({
  newIdempotencyKey: vi.fn(() => 'key-1'),
}));
vi.mock('../draft/api', () => draftApi);

import { TemplatePicker } from './TemplatePicker';

function template(id: string, name: string, complete = true) {
  return {
    id,
    name,
    summary: `${name} summary`,
    kind: 'all_grain',
    batch_volume_l: 20,
    source_og_sg: 1.05,
    source_fg_sg: 1.012,
    source_ibu: 30,
    source_srm: 15.5,
    complete,
    data_source: `diydog:${id}`,
    data_license: 'NOASSERTION',
  };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('TemplatePicker', () => {
  it('lists templates with the source values and marks an incomplete one', async () => {
    templateApi.listRecipeTemplates.mockResolvedValue({
      items: [template('t1', '5am Saint'), template('t2', 'Ship Wreck', false)],
      next_cursor: null,
    });
    render(<TemplatePicker workspaceId="w1" onCreated={vi.fn()} onBack={vi.fn()} />);

    expect(await screen.findByRole('heading', { name: '5am Saint' })).toBeTruthy();
    expect(screen.getAllByText('Source values: OG 1.050, 30 IBU')).toHaveLength(2);
    expect(
      screen.getAllByText('Some ingredients have no library values. They are in the recipe notes.'),
    ).toHaveLength(1);
    expect(screen.getByText('Templates come from the open BrewDog DIY Dog recipes.')).toBeTruthy();
    expect(templateApi.listRecipeTemplates).toHaveBeenCalledWith(
      'w1',
      { q: '' },
      expect.any(AbortSignal),
    );
  });

  it('searches by name after the typing stops', async () => {
    templateApi.listRecipeTemplates.mockResolvedValue({ items: [], next_cursor: null });
    render(<TemplatePicker workspaceId="w1" onCreated={vi.fn()} onBack={vi.fn()} />);
    await screen.findByText('No template matches the search.');

    fireEvent.change(screen.getByLabelText('Search templates by name'), {
      target: { value: 'saint' },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    await waitFor(() =>
      expect(templateApi.listRecipeTemplates).toHaveBeenLastCalledWith(
        'w1',
        { q: 'saint' },
        expect.any(AbortSignal),
      ),
    );
  });

  it('loads the next page with the cursor', async () => {
    templateApi.listRecipeTemplates
      .mockResolvedValueOnce({ items: [template('t1', 'A')], next_cursor: 'c1' })
      .mockResolvedValueOnce({ items: [template('t2', 'B')], next_cursor: null });
    render(<TemplatePicker workspaceId="w1" onCreated={vi.fn()} onBack={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));

    expect(await screen.findByRole('heading', { name: 'B' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'A' })).toBeTruthy();
    expect(templateApi.listRecipeTemplates).toHaveBeenLastCalledWith('w1', {
      q: '',
      cursor: 'c1',
    });
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('copies a template and reports the new recipe', async () => {
    templateApi.listRecipeTemplates.mockResolvedValue({
      items: [template('t1', '5am Saint')],
      next_cursor: null,
    });
    templateApi.copyRecipeTemplate.mockResolvedValue({ id: 'r1' });
    const onCreated = vi.fn();
    render(<TemplatePicker workspaceId="w1" onCreated={onCreated} onBack={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Copy 5am Saint to my recipes' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ id: 'r1' }));
    expect(templateApi.copyRecipeTemplate).toHaveBeenCalledWith('w1', 't1', 'key-1');
  });

  it('retries a failed copy with the same idempotency key', async () => {
    templateApi.listRecipeTemplates.mockResolvedValue({
      items: [template('t1', '5am Saint')],
      next_cursor: null,
    });
    templateApi.copyRecipeTemplate
      .mockRejectedValueOnce(new ApiError(500, null))
      .mockResolvedValueOnce({ id: 'r2' });
    const onCreated = vi.fn();
    render(<TemplatePicker workspaceId="w1" onCreated={onCreated} onBack={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Copy 5am Saint to my recipes' }));
    expect(await screen.findByText('The template could not be copied.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ id: 'r2' }));
    expect(draftApi.newIdempotencyKey).toHaveBeenCalledTimes(1);
    expect(templateApi.copyRecipeTemplate).toHaveBeenNthCalledWith(2, 'w1', 't1', 'key-1');
  });

  it('shows a permission error without a retry', async () => {
    templateApi.listRecipeTemplates.mockResolvedValue({
      items: [template('t1', '5am Saint')],
      next_cursor: null,
    });
    templateApi.copyRecipeTemplate.mockRejectedValue(new ApiError(403, null));
    render(<TemplatePicker workspaceId="w1" onCreated={vi.fn()} onBack={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Copy 5am Saint to my recipes' }));

    expect(await screen.findByText('Permission denied')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('shows a load error with a retry, and goes back to a blank recipe', async () => {
    templateApi.listRecipeTemplates
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ items: [template('t1', '5am Saint')], next_cursor: null });
    const onBack = vi.fn();
    render(<TemplatePicker workspaceId="w1" onCreated={vi.fn()} onBack={onBack} />);

    expect(await screen.findByText('Templates could not be loaded.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: '5am Saint' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Start a blank recipe' }));
    expect(onBack).toHaveBeenCalled();
  });
});
