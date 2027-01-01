import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { resolveLocale } from '../../i18n/catalog';

const api = vi.hoisted(() => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn(), newUuid: vi.fn() }));
vi.mock('../../api/client', () => api);

import { LabelSheetRoute, MAX_LABELS } from './LabelSheetRoute';
import { labelSheetText } from './labelSheetText';

const text = labelSheetText(resolveLocale());
const vessels = [
  { id: 'v1', code: 'FV-1', name: 'Fermenter 1' },
  { id: 'v2', code: 'FV-2', name: 'Fermenter 2' },
];
const lot = { id: 'l1', lot_code: 'LOT-7', ingredient_name: 'Citra' };

function show(props: { canPrint?: boolean; canReadLots?: boolean } = {}) {
  const onDownload = vi.fn();
  render(
    <LabelSheetRoute
      workspaceId="w"
      canPrint
      canReadLots
      paper="a4"
      onDownload={onDownload}
      {...props}
    />,
  );
  return onDownload;
}

// The name of the row header follows the label of the checkbox.
const row = (code: string) =>
  screen.findByRole('checkbox', {
    name: new RegExp(`^${text.selectRow.replace('{code}', code)}`),
  });
const printButton = () => screen.getByRole('button', { name: text.print });

beforeEach(() => {
  api.apiFetch.mockImplementation((path: string) =>
    Promise.resolve({ items: path.includes('/stock/lots') ? [lot] : vessels, next_cursor: null }),
  );
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('LabelSheetRoute', () => {
  it('prints the selected tanks, and only on press', async () => {
    const pdf = new Blob(['%PDF']);
    api.apiFetchBlob.mockResolvedValue(pdf);
    const onDownload = show();
    const checkbox = await row('FV-2');
    expect(printButton()).toBeDisabled();
    fireEvent.click(checkbox);
    expect(api.apiFetchBlob).not.toHaveBeenCalled();
    fireEvent.click(printButton());
    expect(await screen.findByText(text.printDone)).toBeInTheDocument();
    expect(api.apiFetchBlob).toHaveBeenCalledWith('/v1/workspaces/w/labels?paper=a4', {
      method: 'POST',
      body: { targets: [{ kind: 'vessel', id: 'v2' }] },
    });
    expect(onDownload).toHaveBeenCalledWith(pdf, 'labels-tanks.pdf');
  });

  it('prints stock lots and searches them on the server', async () => {
    api.apiFetchBlob.mockResolvedValue(new Blob());
    show();
    await row('FV-1');
    fireEvent.click(screen.getByRole('radio', { name: text.lots }));
    await row('LOT-7');
    const search = screen.getByRole('searchbox', { name: text.lotSearch });
    fireEvent.change(search, { target: { value: 'LOT' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    fireEvent.keyUp(search, { key: 'Enter' });
    await waitFor(() =>
      expect(api.apiFetch).toHaveBeenLastCalledWith('/v1/workspaces/w/stock/lots?q=LOT', {
        signal: expect.any(AbortSignal),
      }),
    );
    fireEvent.click(await row('LOT-7'));
    fireEvent.click(printButton());
    await screen.findByText(text.printDone);
    expect(api.apiFetchBlob.mock.calls[0]?.[1]).toMatchObject({
      body: { targets: [{ kind: 'lot', id: 'l1' }] },
    });
  });

  it('does not print more labels than one request allows', async () => {
    api.apiFetch.mockResolvedValue({
      items: Array.from({ length: MAX_LABELS + 1 }, (_, i) => ({ id: `v${i}`, code: `T${i}` })),
    });
    show();
    fireEvent.click(await screen.findByRole('checkbox', { name: text.selectAll }));
    expect(
      await screen.findByText(
        text.selected
          .replace('{count}', String(MAX_LABELS + 1))
          .replace('{max}', String(MAX_LABELS)),
      ),
    ).toBeInTheDocument();
    expect(printButton()).toBeDisabled();
  });

  it('hides the lots without the Stock module and the print action without the permission', async () => {
    show({ canPrint: false, canReadLots: false });
    await row('FV-1');
    expect(screen.queryByRole('radio', { name: text.lots })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.print })).not.toBeInTheDocument();
    expect(screen.getByText(text.noPermission)).toBeInTheDocument();
  });

  it('shows a print failure and a list failure', async () => {
    api.apiFetchBlob.mockRejectedValue(new ApiError(403, null));
    show({ canReadLots: false });
    fireEvent.click(await row('FV-1'));
    fireEvent.click(printButton());
    expect(await screen.findByText(text.noPermission)).toBeInTheDocument();
    cleanup();
    api.apiFetch.mockRejectedValueOnce(new Error('offline'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: text.retry }));
    expect(await row('FV-1')).toBeInTheDocument();
  });
});
