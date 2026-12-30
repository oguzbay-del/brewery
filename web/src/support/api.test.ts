import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  getSupportRequest,
  postSupportRequestMessage,
  searchWorkspaces,
  type SupportRequest,
} from './api';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('support api', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('sends the reason query on GET request', async () => {
    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return jsonResponse(200, {
        workspace_id: 'ws',
        id: 'req',
        public_number: 42,
        topic: 'billing',
        kind: 'question',
        title: 'Title',
        status: 'open',
        github_issue_number: 7,
        messages: [],
      } satisfies SupportRequest);
    }) as unknown as typeof fetch;

    const found = await getSupportRequest(42, 'lookup');
    expect(found.public_number).toBe(42);
    expect(calls[0]).toBe('/internal/v1/requests/42?reason=lookup');
  });

  it('posts an internal message with reason and internal flag', async () => {
    let body = '';
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      body = String(init?.body ?? '');
      return jsonResponse(201, { id: 'msg' });
    }) as unknown as typeof fetch;

    const result = await postSupportRequestMessage(5, {
      body: 'hello',
      internal: true,
      reason: 'triage',
    });
    expect(result.id).toBe('msg');
    expect(JSON.parse(body)).toEqual({ body: 'hello', internal: true, reason: 'triage' });
  });

  it('throws ApiError on 403', async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse(403, { code: 'forbidden', title: 'Forbidden' }),
    ) as unknown as typeof fetch;

    await expect(searchWorkspaces('abc')).rejects.toMatchObject({ status: 403 });
  });
});
