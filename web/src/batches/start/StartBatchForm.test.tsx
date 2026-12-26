import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiErrorFromResponse } from '../../api/errors';
import StartBatchForm, { type StartBatchLabels } from './StartBatchForm';

const api = vi.hoisted(() => ({
  listVersions: vi.fn(),
  createBatch: vi.fn(),
  shoppingFromRecipe: vi.fn(),
}));
vi.mock('./api', () => api);
const modules = vi.hoisted(() => ({ useModuleAccess: vi.fn() }));
vi.mock('../../modules/ModulesProvider', () => modules);

const labels: StartBatchLabels = {
  title: 'Start batch',
  version: 'Version',
  versionNumber: (number) => `Version ${number}`,
  name: 'Name',
  plannedDate: 'Date',
  targetVolume: 'Volume',
  invalidVolume: 'Invalid volume',
  create: 'Create',
  retry: 'Retry',
  loading: 'Loading',
  empty: 'No approved versions',
  loadError: 'Load failed',
  denied: 'Denied',
  readOnly: 'Read only',
  conflict: 'Conflict',
  workCommitted: 'Find the created batch before you retry.',
  error: 'Error',
  submitting: 'Submitting',
  created: 'Created',
};

const turkishLabels: StartBatchLabels = {
  title: 'Parti başlat',
  version: 'Tarif sürümü',
  versionNumber: (number) => `Sürüm ${number}`,
  name: 'Parti adı',
  plannedDate: 'Planlanan tarih',
  targetVolume: 'Hedef hacim',
  invalidVolume: 'Hacim sıfırdan büyük olmalı.',
  create: 'Parti oluştur',
  retry: 'Tekrar dene',
  loading: 'Sürümler yükleniyor',
  empty: 'Onaylanmış sürüm yok',
  loadError: 'Sürümler yüklenemedi',
  denied: 'Erişim yok',
  readOnly: 'Salt okunur',
  conflict: 'Çakışma',
  workCommitted: 'Oluşturulan partiyi bulun. Yeniden denemeyin.',
  error: 'Hata',
  submitting: 'Gönderiliyor',
  created: 'Oluşturuldu',
};

const approved = { id: 'approved', number: 2, status: 'approved' };
const draft = { id: 'draft', number: 3, status: 'draft' };
const onCreated = vi.fn();
const initialInnerWidth = window.innerWidth;

function show(canWrite = true, text = labels) {
  return render(
    <StartBatchForm
      workspaceId="workspace"
      recipeId="recipe"
      canWrite={canWrite}
      labels={text}
      onCreated={onCreated}
    />,
  );
}

beforeEach(() => {
  api.listVersions.mockReset().mockResolvedValue([draft, approved]);
  api.createBatch.mockReset();
  api.shoppingFromRecipe.mockReset();
  modules.useModuleAccess.mockReset().mockReturnValue('on');
  localStorage.setItem('demleme.locale', 'en');
  onCreated.mockReset();
});
afterEach(() => {
  cleanup();
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: initialInnerWidth,
  });
});

describe('StartBatchForm', () => {
  it('gives each form control an accessible name', async () => {
    show();
    expect(await screen.findByRole('combobox', { name: 'Version' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeInTheDocument();
    expect(screen.getByLabelText('Date')).toHaveAccessibleName('Date');
    expect(screen.getByRole('spinbutton', { name: 'Volume' })).toBeInTheDocument();
  });

  it.each([
    { locale: 'EN', width: 320, text: labels },
    { locale: 'EN', width: 1280, text: labels },
    { locale: 'TR', width: 320, text: turkishLabels },
    { locale: 'TR', width: 1280, text: turkishLabels },
  ])('keeps accessible keyboard order at $width px in $locale', async ({ width, text }) => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    show(true, text);
    const version = await screen.findByRole('combobox', { name: text.version });
    const name = screen.getByRole('textbox', { name: text.name });
    const date = screen.getByLabelText(text.plannedDate);
    const volume = screen.getByRole('spinbutton', { name: text.targetVolume });
    const submit = screen.getByRole('button', { name: text.create });
    const form = submit.closest('form')!;
    expect(Array.from(form.querySelectorAll('select, input, button[type="submit"]'))).toEqual([
      version,
      name,
      date,
      volume,
      submit,
    ]);
    expect(version).toBeRequired();
    expect(name).not.toBeRequired();
    expect(date).not.toBeRequired();
    expect(volume).not.toBeRequired();
  });

  it('only offers approved versions and submits the real inputs', async () => {
    const batch = { id: 'batch' };
    api.createBatch.mockResolvedValue(batch);
    show();
    expect(await screen.findByRole('option', { name: 'Version 2' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Version 3' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' IPA ' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Volume'), { target: { value: '20' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Create' }).closest('form')!);
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(batch));
    expect(api.createBatch).toHaveBeenCalledWith(
      'workspace',
      {
        recipe_version_id: 'approved',
        name: 'IPA',
        planned_date: '2026-12-01',
        target_volume_l: 20,
      },
      expect.any(String),
    );
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
  });

  it('sends only the fields of the batch create operation and a UUID idempotency key', async () => {
    api.createBatch.mockResolvedValue({ id: 'batch' });
    show();
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'IPA' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Volume'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(api.createBatch).toHaveBeenCalledTimes(1));
    const [, body, key] = api.createBatch.mock.calls[0] ?? [];
    expect(body && Object.keys(body).sort()).toEqual([
      'name',
      'planned_date',
      'recipe_version_id',
      'target_volume_l',
    ]);
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('submits required values and omits empty optional values', async () => {
    api.createBatch.mockResolvedValue({ id: 'batch' });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
    await waitFor(() => expect(api.createBatch).toHaveBeenCalledTimes(1));
    expect(api.createBatch).toHaveBeenCalledWith(
      'workspace',
      { recipe_version_id: 'approved' },
      expect.any(String),
    );
  });

  it('offers a released version', async () => {
    api.listVersions.mockResolvedValue([draft, { id: 'released', number: 3, status: 'released' }]);
    api.createBatch.mockResolvedValue({ id: 'batch' });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
    await waitFor(() =>
      expect(api.createBatch).toHaveBeenCalledWith(
        'workspace',
        { recipe_version_id: 'released' },
        expect.any(String),
      ),
    );
  });

  it('does not allow a draft or an empty approved list to be submitted', async () => {
    api.listVersions.mockResolvedValue([draft]);
    show();
    expect(await screen.findByText('No approved versions')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create' })).not.toBeInTheDocument();
    expect(api.createBatch).not.toHaveBeenCalled();
  });

  it('prevents duplicate submissions and retries the same intent', async () => {
    let reject!: (error: Error) => void;
    api.createBatch.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    api.createBatch.mockResolvedValueOnce({ id: 'batch' });
    show();
    const button = await screen.findByRole('button', { name: 'Create' });
    const form = button.closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(api.createBatch).toHaveBeenCalledTimes(1);
    reject(new Error('network'));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(api.createBatch).toHaveBeenCalledTimes(2));
    expect(api.createBatch.mock.calls[1]).toEqual(api.createBatch.mock.calls[0]);
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
  });

  it('announces submission and disables controls until the request completes', async () => {
    const batch = { id: 'batch' };
    let resolveBatch!: (result: typeof batch) => void;
    api.createBatch.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveBatch = resolve;
      }),
    );
    show();
    const submit = await screen.findByRole('button', { name: 'Create' });
    fireEvent.click(submit);
    expect(await screen.findByRole('status')).toHaveTextContent('Submitting');
    expect(screen.getByRole('combobox', { name: 'Version' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeDisabled();
    expect(screen.getByLabelText('Date')).toBeDisabled();
    expect(screen.getByRole('spinbutton', { name: 'Volume' })).toBeDisabled();
    expect(submit).toBeDisabled();

    await act(async () => resolveBatch(batch));
    expect(screen.getByRole('status')).toHaveTextContent('Created');
  });

  it('retains the intent on an in-progress conflict', async () => {
    api.createBatch.mockRejectedValueOnce(new ApiError(409, null));
    api.createBatch.mockResolvedValueOnce({ id: 'batch' });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
    expect(await screen.findByText('Conflict')).toBeInTheDocument();
    expect(screen.getByLabelText('Version')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(api.createBatch).toHaveBeenCalledTimes(2));
    expect(api.createBatch.mock.calls[1]).toEqual(api.createBatch.mock.calls[0]);
  });

  it('reloads versions after the server rejects an unapproved version', async () => {
    api.createBatch.mockRejectedValueOnce(
      new ApiError(409, {
        code: 'conflict',
        type: '/errors/conflict',
        title: 'Conflict',
        status: 409,
        request_id: 'request',
        errors: [{ field: '/recipe_version_id', code: 'version_not_approved' }],
      }),
    );
    api.listVersions.mockResolvedValueOnce([approved]).mockResolvedValueOnce([draft]);
    show();
    const button = await screen.findByRole('button', { name: 'Create' });
    const form = button.closest('form')!;
    fireEvent.click(button);
    await screen.findByText('Conflict');
    fireEvent.submit(form);
    expect(api.createBatch).toHaveBeenCalledTimes(1);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No approved versions')).toBeInTheDocument();
    expect(api.createBatch).toHaveBeenCalledTimes(1);
  });

  it('does not retry a committed request with a lost response', async () => {
    api.createBatch.mockRejectedValueOnce(
      new ApiError(409, {
        code: 'conflict',
        type: '/errors/conflict',
        title: 'Conflict',
        status: 409,
        errors: [{ field: 'Idempotency-Key', code: 'work_already_committed' }],
      }),
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
    expect(await screen.findByText('Find the created batch before you retry.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
    fireEvent.submit(screen.getByRole('button', { name: 'Create' }).closest('form')!);
    expect(api.createBatch).toHaveBeenCalledTimes(1);
  });

  it('blocks read-only users and displays access errors', async () => {
    const view = show(false);
    expect(await screen.findByText('Read only')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Create' })).toBeDisabled();
    view.unmount();
    api.listVersions.mockRejectedValueOnce(new ApiError(403, null));
    show();
    expect(await screen.findByText('Denied')).toBeInTheDocument();
    expect(api.createBatch).not.toHaveBeenCalled();
  });

  it.each([
    { code: 'forbidden', message: 'Denied' },
    { code: 'entitlement_required', message: 'Read only' },
  ] as const)('maps a submit 403 $code response to $message', async ({ code, message }) => {
    const error = await apiErrorFromResponse(
      Response.json(
        {
          code,
          type: `/errors/${code}`,
          title: message,
          status: 403,
        },
        { status: 403 },
      ),
    );
    api.createBatch.mockRejectedValueOnce(error);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText('Version')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
  });

  it('retries a failed version load', async () => {
    api.listVersions.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce([approved]);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('option', { name: 'Version 2' })).toBeInTheDocument();
  });

  it('rejects zero volume and keeps keyboard focus on the first error', async () => {
    show();
    await screen.findByRole('option', { name: 'Version 2' });
    const volume = screen.getByLabelText('Volume');
    fireEvent.change(volume, { target: { value: '0' } });
    volume.focus();
    fireEvent.submit(screen.getByRole('button', { name: 'Create' }).closest('form')!);
    const volumeError = screen.getByText('Invalid volume');
    expect(volume).toHaveAttribute('aria-invalid', 'true');
    expect(volume).toHaveAttribute('aria-describedby', volumeError.id);
    expect(volumeError.id).toContain('volume-error');
    expect(volume).toHaveFocus();
    expect(api.createBatch).not.toHaveBeenCalled();

    fireEvent.change(volume, { target: { value: '20' } });
    expect(volume).toHaveAttribute('aria-invalid', 'false');
    expect(volume).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByText('Invalid volume')).not.toBeInTheDocument();
  });

  it('ignores a stale version load after the workspace changes', async () => {
    const stale = { id: 'stale', number: 1, status: 'approved' };
    let resolveStale!: (versions: (typeof approved)[]) => void;
    api.listVersions.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStale = resolve;
        }),
    );
    api.listVersions.mockResolvedValueOnce([approved]);
    const view = render(
      <StartBatchForm
        workspaceId="workspace-a"
        recipeId="recipe"
        canWrite
        labels={labels}
        onCreated={onCreated}
      />,
    );
    view.rerender(
      <StartBatchForm
        workspaceId="workspace-b"
        recipeId="recipe"
        canWrite
        labels={labels}
        onCreated={onCreated}
      />,
    );
    expect(await screen.findByRole('option', { name: 'Version 2' })).toBeInTheDocument();

    await act(async () => resolveStale([stale]));
    expect(screen.queryByRole('option', { name: 'Version 1' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Version 2' })).toBeInTheDocument();
  });

  it('maps a 422 validation response to a new intent for correction', async () => {
    api.createBatch.mockRejectedValueOnce(
      new ApiError(422, {
        code: 'validation_failed',
        type: '/errors/validation_failed',
        title: 'Invalid',
        status: 422,
        errors: [{ field: '/name', code: 'required' }],
      }),
    );
    api.createBatch.mockResolvedValueOnce({ id: 'batch' });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
    expect(await screen.findByText('Error')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(api.createBatch).toHaveBeenCalledTimes(2));
    expect(api.createBatch.mock.calls[1]?.[1]).toEqual({
      recipe_version_id: 'approved',
      name: 'New name',
    });
    expect(api.createBatch.mock.calls[1]?.[2]).not.toBe(api.createBatch.mock.calls[0]?.[2]);
  });
});

const addName = 'Add missing items to the shopping list';
const shoppingResult = {
  items: [{ id: 'item-1' }, { id: 'item-2' }],
  covered: [{ ingredient_id: 'hop', ingredient_name: 'Citra' }],
  unlinked: ['Orange peel'],
};

describe('StartBatchForm shopping list action', () => {
  it('sends the selected version and the form volume, then shows the result', async () => {
    api.shoppingFromRecipe.mockResolvedValue(shoppingResult);
    show();
    fireEvent.change(await screen.findByLabelText('Volume'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: addName }));
    expect(await screen.findByText('Items added or updated: 2')).toBeInTheDocument();
    expect(api.shoppingFromRecipe).toHaveBeenCalledWith('workspace', 'approved', 25);
    expect(screen.getByText('Covered by stock: 1')).toBeInTheDocument();
    expect(screen.getByText('Citra')).toBeInTheDocument();
    expect(screen.getByText('Without a library ingredient: 1')).toBeInTheDocument();
    expect(screen.getByText('Orange peel')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the shopping list' })).toHaveAttribute(
      'href',
      '#/',
    );
    expect(api.createBatch).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
    expect(modules.useModuleAccess).toHaveBeenCalledWith('stock');

    fireEvent.change(screen.getByLabelText('Volume'), { target: { value: '30' } });
    expect(screen.queryByText('Items added or updated: 2')).not.toBeInTheDocument();
  });

  it('omits an empty volume and rejects a zero volume', async () => {
    api.shoppingFromRecipe.mockResolvedValue(shoppingResult);
    show();
    const volume = await screen.findByLabelText('Volume');
    fireEvent.change(volume, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: addName }));
    expect(screen.getByText('Invalid volume')).toBeInTheDocument();
    expect(api.shoppingFromRecipe).not.toHaveBeenCalled();

    fireEvent.change(volume, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: addName }));
    await screen.findByText('Items added or updated: 2');
    expect(api.shoppingFromRecipe).toHaveBeenCalledWith('workspace', 'approved', undefined);
  });

  it('sends one request while the first one is open', async () => {
    api.shoppingFromRecipe.mockReturnValue(new Promise(() => undefined));
    show();
    const button = await screen.findByRole('button', { name: addName });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(api.shoppingFromRecipe).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Adding to the shopping list.')).toBeInTheDocument();
  });

  it.each([
    { status: 403, message: 'You do not have permission to change the shopping list.' },
    { status: 422, message: 'The server did not accept the version or the volume.' },
    { status: 500, message: 'The shopping list could not be updated.' },
  ])('maps $status to a short message', async ({ status, message }) => {
    api.shoppingFromRecipe.mockRejectedValueOnce(new ApiError(status, null));
    show();
    fireEvent.click(await screen.findByRole('button', { name: addName }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: addName })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Create' })).toBeEnabled();
  });

  it('uses Turkish texts', async () => {
    localStorage.setItem('demleme.locale', 'tr');
    api.shoppingFromRecipe.mockResolvedValue(shoppingResult);
    show(true, turkishLabels);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Eksikleri alışveriş listesine ekle' }),
    );
    expect(await screen.findByText('Eklenen veya güncellenen kalem: 2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Alışveriş listesini aç' })).toBeInTheDocument();
  });

  it('disables the button without write access', async () => {
    show(false);
    expect(await screen.findByRole('button', { name: addName })).toBeDisabled();
  });

  it.each(['off', 'read_only', 'loading', 'unknown'])(
    'hides the button when the stock module is %s',
    async (access) => {
      modules.useModuleAccess.mockReturnValue(access);
      show();
      await screen.findByRole('option', { name: 'Version 2' });
      expect(screen.queryByRole('button', { name: addName })).not.toBeInTheDocument();
    },
  );
});
