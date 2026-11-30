import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainers } from './api';

type CreateContainersBody = Parameters<typeof createContainers>[1];

const workspaceId = '0192f1c0-7a3b-7000-8000-00000000000a';
const idempotencyKey = '0192f1c0-7a3b-7000-8000-0000000000ff';
const origin = 'http://localhost';

const createBody = {
  package_type_id: '0192f1c0-7a3b-7000-8000-00000000000b',
  count: 3,
  note: 'QA-07',
} as unknown as CreateContainersBody;

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function toRequest(input: RequestInfo | URL, init?: RequestInit): Request {
  if (input instanceof Request) return input;
  return new Request(new URL(String(input), origin), init);
}

function stubFetch() {
  const requests: Request[] = [];
  const mock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(toRequest(input, init));
    return Promise.resolve(jsonResponse({ items: [] }));
  });
  return { mock, requests };
}

function onlyRequest(requests: Request[]): Request {
  const request = requests[0];
  if (request === undefined) throw new Error('expected one fetch call');
  return request;
}

describe('createContainers', () => {
  let fetchStub: ReturnType<typeof stubFetch>;

  beforeEach(() => {
    fetchStub = stubFetch();
    vi.stubGlobal('fetch', fetchStub.mock);
    vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue(idempotencyKey);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends one POST request to the workspace containers path', async () => {
    await createContainers(workspaceId, createBody);

    expect(fetchStub.mock).toHaveBeenCalledTimes(1);
    const request = onlyRequest(fetchStub.requests);
    expect(request.method).toBe('POST');
    expect(new URL(request.url).pathname).toBe(
      `/v1/workspaces/${encodeURIComponent(workspaceId)}/containers`,
    );
  });

  it('sends the given containers in the JSON body', async () => {
    await createContainers(workspaceId, createBody);

    const request = onlyRequest(fetchStub.requests);
    expect(JSON.parse(await request.text())).toEqual(createBody);
  });

  it('sends the generated key in the Idempotency-Key header', async () => {
    await createContainers(workspaceId, createBody);

    const request = onlyRequest(fetchStub.requests);
    expect(request.headers.get('idempotency-key')).toBe(idempotencyKey);
  });
});
