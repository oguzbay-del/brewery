import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { createReportRun, getReportRun, listReportDefinitions } from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

const fetchMock = vi.mocked(apiFetch);

afterEach(() => {
  vi.clearAllMocks();
});

describe('e26 report api', () => {
  it('reads the report definitions with a GET', async () => {
    const controller = new AbortController();
    await listReportDefinitions('ws-1', { signal: controller.signal });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/v1/workspaces/ws-1/report-definitions', {
      signal: controller.signal,
    });
  });

  it('encodes the workspace id in the definition path', async () => {
    await listReportDefinitions('ws 1/2');
    expect(fetchMock).toHaveBeenCalledWith('/v1/workspaces/ws%201%2F2/report-definitions', {
      signal: undefined,
    });
  });

  it('starts a report run with a POST and a JSON body', async () => {
    const controller = new AbortController();
    const body = { definition_id: 'reg-1', parameters: {}, format: 'csv' };
    await createReportRun('ws-1', body, { signal: controller.signal });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/v1/workspaces/ws-1/report-runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  });

  it('reads one report run with a GET', async () => {
    const controller = new AbortController();
    await getReportRun('ws-1', 'run-9', { signal: controller.signal });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/v1/workspaces/ws-1/report-runs/run-9', {
      signal: controller.signal,
    });
  });

  it('encodes the run id in the run path', async () => {
    await getReportRun('ws-1', 'run 9/2');
    expect(fetchMock).toHaveBeenCalledWith('/v1/workspaces/ws-1/report-runs/run%209%2F2', {
      signal: undefined,
    });
  });
});
