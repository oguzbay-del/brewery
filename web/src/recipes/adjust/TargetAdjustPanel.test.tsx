import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const app = vi.hoisted(() => ({ locale: 'en' }));
vi.mock('../../i18n/catalog', () => ({ resolveLocale: () => app.locale }));

const api = vi.hoisted(() => ({
  adjustRecipeVersion: vi.fn(),
  getVersionWithEtag: vi.fn(),
  saveProposedAmounts: vi.fn(),
}));
vi.mock('./api', () => api);

import { TargetAdjustPanel } from './TargetAdjustPanel';
import { targetAdjustText } from './text';

const text = targetAdjustText();

const draft = {
  version: {
    status: 'draft',
    fermentables: [{ id: 'f1', name: 'Pale malt', amount_kg: 4.5 }],
    hops: [{ id: 'h1', name: 'Cascade', amount_kg: 0.03 }],
  },
  etag: '"v1"',
};

const adjusted = {
  target: 'og',
  value: 1.06,
  status: 'adjusted',
  reached: true,
  color_min_srm: null,
  color_max_srm: null,
  fermentables: [{ name: 'Pale malt', amount_kg: 5.123456 }],
  hops: [{ name: 'Cascade', amount_kg: 0.0287 }],
  summary: { og_sg: 1.06, ibu: 40.04, color_srm: 7.2, abv_pct: 6.1 },
};

function view(onSaved = vi.fn()) {
  render(<TargetAdjustPanel workspaceId="w" versionId="v" onSaved={onSaved} />);
  return onSaved;
}

async function previewOg(value: string): Promise<void> {
  const field = screen.getByLabelText(new RegExp(text.valueLabel.og));
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
  fireEvent.click(screen.getByRole('button', { name: text.preview }));
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  app.locale = 'en';
});

describe('TargetAdjustPanel', () => {
  it('sends the target to the server and shows the proposed amounts', async () => {
    api.getVersionWithEtag.mockResolvedValue(draft);
    api.adjustRecipeVersion.mockResolvedValue(adjusted);
    view();
    await previewOg('1.06');

    expect(await screen.findByText(text.status.adjusted)).toBeInTheDocument();
    expect(api.adjustRecipeVersion).toHaveBeenCalledWith('w', 'v', { target: 'og', value: 1.06 });
    expect(screen.getByText('4.5 kg')).toBeInTheDocument();
    expect(screen.getByText('5.123 kg')).toBeInTheDocument();
    expect(screen.getByText('0.029 kg')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
  });

  it.each([
    { locale: 'en', entry: '1.06', sg: '1.060', amounts: ['4.5 kg', '5.123 kg', '0.029 kg'] },
    { locale: 'tr', entry: '1,06', sg: '1,060', amounts: ['4,5 kg', '5,123 kg', '0,029 kg'] },
  ])('uses the $locale number format and three SG decimals', async (row) => {
    app.locale = row.locale;
    const localText = targetAdjustText();
    api.getVersionWithEtag.mockResolvedValue(draft);
    api.adjustRecipeVersion.mockResolvedValue(adjusted);
    view();
    const field = screen.getByLabelText(new RegExp(localText.valueLabel.og));
    fireEvent.change(field, { target: { value: row.entry } });
    fireEvent.blur(field);
    fireEvent.click(screen.getByRole('button', { name: localText.preview }));

    expect(await screen.findByText(row.sg, { selector: 'dd' })).toBeInTheDocument();
    expect(field).toHaveValue(row.sg);
    for (const amount of row.amounts) expect(screen.getByText(amount)).toBeInTheDocument();
    expect(api.adjustRecipeVersion).toHaveBeenCalledWith('w', 'v', { target: 'og', value: 1.06 });
  });

  it('saves the proposed amounts in the draft and reloads the version', async () => {
    api.getVersionWithEtag.mockResolvedValue(draft);
    api.adjustRecipeVersion.mockResolvedValue(adjusted);
    api.saveProposedAmounts.mockResolvedValue({});
    const onSaved = view();
    await previewOg('1.06');
    fireEvent.click(await screen.findByRole('button', { name: text.save }));

    expect(await screen.findByText(text.saved)).toBeInTheDocument();
    expect(api.saveProposedAmounts).toHaveBeenCalledWith('w', 'v', draft, adjusted);
    expect(api.getVersionWithEtag).toHaveBeenCalledTimes(2);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('shows the conflict text when the draft changed', async () => {
    api.getVersionWithEtag.mockResolvedValue(draft);
    api.adjustRecipeVersion.mockResolvedValue(adjusted);
    api.saveProposedAmounts.mockRejectedValue(
      new ApiError(412, { code: 'version_mismatch' } as never),
    );
    view();
    await previewOg('1.06');
    fireEvent.click(await screen.findByRole('button', { name: text.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.conflict);
  });

  it('offers no save for a published version', async () => {
    api.getVersionWithEtag.mockResolvedValue({
      ...draft,
      version: { ...draft.version, status: 'published' },
    });
    api.adjustRecipeVersion.mockResolvedValue(adjusted);
    view();
    await waitFor(() => expect(api.getVersionWithEtag).toHaveBeenCalled());
    await previewOg('1.06');
    expect(await screen.findByText(text.notDraft)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.save })).toBeNull();
  });

  it('shows the reachable colour range when the colour is out of range', async () => {
    api.getVersionWithEtag.mockResolvedValue(draft);
    api.adjustRecipeVersion.mockResolvedValue({
      ...adjusted,
      target: 'color',
      value: 120,
      status: 'out_of_range',
      reached: false,
      color_min_srm: 3.25,
      color_max_srm: 40.04,
    });
    view();
    fireEvent.click(screen.getByRole('radio', { name: text.targets.color }));
    const field = screen.getByLabelText(new RegExp(text.valueLabel.color));
    fireEvent.change(field, { target: { value: '120' } });
    fireEvent.blur(field);
    fireEvent.click(screen.getByRole('button', { name: text.preview }));

    expect(await screen.findByText(text.status.out_of_range)).toBeInTheDocument();
    expect(screen.getByText(text.range('3.3', '40').replace('\u00a0', ' '))).toBeInTheDocument();
    expect(api.adjustRecipeVersion).toHaveBeenCalledWith('w', 'v', {
      target: 'color',
      value: 120,
    });
    expect(screen.queryByRole('button', { name: text.save })).toBeNull();
  });

  it('asks for a value and maps a 422 to the range text', async () => {
    api.getVersionWithEtag.mockResolvedValue(draft);
    api.adjustRecipeVersion.mockRejectedValue(
      new ApiError(422, { code: 'validation_failed', errors: [] } as never),
    );
    view();
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(await screen.findByText(text.valueRequired)).toBeInTheDocument();
    expect(api.adjustRecipeVersion).not.toHaveBeenCalled();

    await previewOg('2');
    expect(await screen.findByText(text.valueRange)).toBeInTheDocument();
  });
});
