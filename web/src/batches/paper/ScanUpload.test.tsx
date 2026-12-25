import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { ScanUpload, type ScanCallbacks } from './ScanUpload';

function callbacks(): ScanCallbacks {
  return {
    create: vi.fn().mockResolvedValue({
      document: { id: 'doc-1' },
      upload: {
        method: 'PUT',
        url: 'https://files.example.com/o',
        headers: {},
        expires_at: '2999-01-01T00:00:00Z',
      },
    }),
    put: vi.fn().mockResolvedValue(undefined),
    complete: vi.fn().mockResolvedValue({ id: 'doc-1' }),
  };
}

function forbidden(): ApiError {
  return new ApiError(403, {
    type: '/errors/forbidden',
    title: 'Forbidden',
    status: 403,
    code: 'forbidden',
    request_id: 'r',
  });
}

function choose(file: File) {
  fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [file] } });
}

const picture = () => new File(['abc'], 'sheet.jpg', { type: 'image/jpeg' });

describe('ScanUpload', () => {
  it('creates, uploads and completes the document of the batch', async () => {
    const calls = callbacks();
    render(<ScanUpload workspaceId="w" batchId="b" callbacks={calls} />);

    choose(picture());

    expect(await screen.findByText(/The scan is added to the batch/)).toBeInTheDocument();
    expect(calls.create).toHaveBeenCalledWith(
      'w',
      {
        batch_id: 'b',
        content_type: 'image/jpeg',
        form_type: 'brew_log',
        sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
        size_bytes: 3,
      },
      expect.any(String),
    );
    expect(calls.complete).toHaveBeenCalledWith('w', 'doc-1');
  });

  it('shows the progress of the upload', async () => {
    const calls = callbacks();
    let report: (percent: number) => void = () => undefined;
    let finish: () => void = () => undefined;
    calls.put = vi.fn((_upload, _file, onProgress) => {
      report = onProgress;
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    });
    render(<ScanUpload workspaceId="w" batchId="b" callbacks={calls} />);

    choose(picture());
    await vi.waitFor(() => expect(calls.put).toHaveBeenCalled());
    act(() => report(40));

    expect(screen.getByText('Uploading: 40%')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '40');
    await act(async () => finish());
  });

  it('sends nothing for a type that the server refuses', () => {
    const calls = callbacks();
    render(<ScanUpload workspaceId="w" batchId="b" callbacks={calls} />);

    choose(new File(['a'], 'a.txt', { type: 'text/plain' }));

    expect(screen.getByText(/This file type is not accepted/)).toBeInTheDocument();
    expect(calls.create).not.toHaveBeenCalled();
  });

  it('keeps the idempotency key on the second try', async () => {
    const calls = callbacks();
    calls.put = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValue(undefined);
    render(<ScanUpload workspaceId="w" batchId="b" callbacks={calls} />);

    choose(picture());
    fireEvent.click(await screen.findByRole('button', { name: 'Try the upload again' }));

    expect(await screen.findByText(/The scan is added to the batch/)).toBeInTheDocument();
    const keys = vi.mocked(calls.create).mock.calls.map((call) => call[2]);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('uses a new idempotency key when the presigned URL is expired', async () => {
    const calls = callbacks();
    const created = (expiresAt: string) => ({
      document: { id: 'doc-1' },
      upload: {
        method: 'PUT',
        url: 'https://files.example.com/o',
        headers: {},
        expires_at: expiresAt,
      },
    });
    calls.create = vi
      .fn()
      .mockResolvedValueOnce(created('2000-01-01T00:00:00Z'))
      .mockResolvedValue(created('2999-01-01T00:00:00Z'));
    calls.put = vi.fn().mockRejectedValueOnce(new Error('expired')).mockResolvedValue(undefined);
    render(<ScanUpload workspaceId="w" batchId="b" callbacks={calls} />);

    choose(picture());
    fireEvent.click(await screen.findByRole('button', { name: 'Try the upload again' }));

    expect(await screen.findByText(/The scan is added to the batch/)).toBeInTheDocument();
    const keys = vi.mocked(calls.create).mock.calls.map((call) => call[2]);
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('says that the permission is missing', async () => {
    const calls = callbacks();
    calls.create = vi.fn().mockRejectedValue(forbidden());
    render(<ScanUpload workspaceId="w" batchId="b" callbacks={calls} />);

    choose(picture());

    expect(await screen.findByText('You cannot upload documents')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try the upload again' })).not.toBeInTheDocument();
  });
});
