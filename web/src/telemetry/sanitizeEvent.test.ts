import { describe, expect, it } from 'vitest';

import { sanitizeEvent } from './sanitizeEvent';

describe('sanitizeEvent', () => {
  it('removes user data and preserves diagnostics', () => {
    const event = {
      event_id: 'event-fake-1',
      message: 'checkout failed',
      user: {
        id: 'user-fake-1',
        email: 'fake@example.test',
        ip_address: '203.0.113.10',
      },
    };

    const sanitized = sanitizeEvent(event);

    expect(sanitized).not.toHaveProperty('user');
    expect(sanitized.event_id).toBe('event-fake-1');
    expect(sanitized.message).toBe('checkout failed');
    expect(sanitized).not.toBe(event);
  });

  it('removes request cookies, headers, query strings and bodies', () => {
    const event = {
      event_id: 'event-fake-2',
      request: {
        url: 'https://user-fake:pass-fake@example.test/checkout?token=secret-token#frag',
        method: 'POST',
        cookies: { session: 'secret-cookie' },
        headers: { authorization: 'Bearer secret-header' },
        query_string: 'token=secret-query',
        queryString: 'token=secret-query-camel',
        data: { password: 'secret-body-data' },
        body: 'secret-body',
      },
    };

    const sanitized = sanitizeEvent(event);

    expect(sanitized.request).toEqual({
      url: 'https://example.test/checkout',
      method: 'POST',
    });
  });

  it.each([
    [
      'https://user-fake:pass-fake@example.test/path?token=secret#frag',
      'https://example.test/path',
    ],
    ['https://example.test/path?token=secret#frag', 'https://example.test/path'],
    ['https://user-fake@example.test/path', 'https://example.test/path'],
    ['https://example.test?token=secret#frag', 'https://example.test/'],
    ['//user-fake:pass-fake@example.test/private?token=secret#frag', '//example.test/private'],
    ['/account/settings?token=secret#section', '/account/settings'],
    ['account/settings?token=secret', 'account/settings'],
    ['?token=secret', '/'],
    ['#fragment', '/'],
  ])('sanitizes request URL %s', (rawUrl, expectedUrl) => {
    const event = {
      event_id: 'event-fake-url',
      request: {
        url: rawUrl,
        method: 'GET',
      },
    };

    const sanitized = sanitizeEvent(event);

    expect(sanitized.request).toEqual({
      url: expectedUrl,
      method: 'GET',
    });
  });

  it.each([
    'https://user-fake:pass-fake@[invalid?token=secret#frag',
    'ftp://user-fake:pass-fake@example.test/path?token=secret',
  ])('drops unsupported or malformed request URL %s', (rawUrl) => {
    const event = {
      event_id: 'event-fake-bad-url',
      request: {
        url: rawUrl,
        method: 'GET',
      },
    };

    const sanitized = sanitizeEvent(event);

    expect(sanitized.request).toEqual({ method: 'GET' });
  });

  it('does not retain raw URL secrets in the sanitized copy', () => {
    const event = {
      event_id: 'event-fake-secrets',
      request: {
        url: 'https://user-fake:pass-fake@example.test/path?token=secret#frag',
      },
    };

    const serialized = JSON.stringify(sanitizeEvent(event));

    expect(serialized).not.toContain('user-fake');
    expect(serialized).not.toContain('pass-fake');
    expect(serialized).not.toContain('secret');
  });

  it('keeps an event without optional sensitive fields unchanged', () => {
    const event = {
      event_id: 'event-fake-3',
      timestamp: 1_700_000_000,
      level: 'error',
      message: 'boom',
      tags: { route: '/checkout' },
      extra: { order_id: 'order-fake' },
    };

    const sanitized = sanitizeEvent(event);

    expect(sanitized).toEqual(event);
    expect(sanitized).not.toBe(event);
  });

  it('preserves non-sensitive diagnostic metadata', () => {
    const event = {
      event_id: 'event-fake-4',
      timestamp: 1_700_000_001,
      platform: 'javascript',
      level: 'error',
      transaction: '/checkout',
      release: '1.2.3',
      environment: 'test',
      message: 'checkout failed',
      exception: {
        values: [{ type: 'Error', value: 'payment failed' }],
      },
      tags: { route: '/checkout' },
      extra: { order_id: 'order-fake' },
      contexts: { trace: { trace_id: 'trace-fake' } },
      fingerprint: ['checkout'],
      sdk: { name: 'sentry.javascript.test', version: '0.0.0' },
    };

    const sanitized = sanitizeEvent(event);

    expect(sanitized).toEqual(event);
    expect(sanitized).not.toBe(event);
  });

  it('sanitizes HTTP and navigation breadcrumb URL fields', () => {
    const event = {
      event_id: 'event-fake-5',
      breadcrumbs: {
        values: [
          {
            category: 'http',
            level: 'info',
            message: 'GET /checkout',
            data: {
              url: 'https://user-fake:pass-fake@example.test/checkout?token=secret#frag',
              method: 'GET',
              status_code: 500,
              cookies: { session: 'secret-cookie' },
              headers: { authorization: 'Bearer secret-header' },
              query_string: 'token=secret-query',
              body: 'secret-body',
            },
          },
          {
            category: 'navigation',
            message: 'route changed',
            data: {
              from: '/cart?token=secret',
              to: '/checkout?token=secret#frag',
              headers: { authorization: 'Bearer secret-header' },
            },
          },
          {
            category: 'console',
            message: 'console kept',
            data: { logger: 'console' },
          },
        ],
      },
    };

    const sanitized = sanitizeEvent(event);

    expect(sanitized.breadcrumbs).toEqual({
      values: [
        {
          category: 'http',
          level: 'info',
          message: 'GET /checkout',
          data: {
            url: 'https://example.test/checkout',
            method: 'GET',
            status_code: 500,
          },
        },
        {
          category: 'navigation',
          message: 'route changed',
          data: {
            from: '/cart',
            to: '/checkout',
          },
        },
        {
          category: 'console',
          message: 'console kept',
          data: { logger: 'console' },
        },
      ],
    });
  });

  it('removes request-like sensitive fields from the breadcrumb level', () => {
    const event = {
      event_id: 'event-fake-12',
      breadcrumbs: [
        {
          category: 'http',
          message: 'kept message',
          url: 'https://user-fake:pass-fake@example.test/path?token=secret#frag',
          headers: { authorization: 'Bearer secret-header' },
          cookies: { session: 'secret-cookie' },
          query_string: 'token=secret-query',
          body: 'secret-body',
        },
      ],
    };

    const sanitized = sanitizeEvent(event);

    expect(sanitized.breadcrumbs).toEqual([
      {
        category: 'http',
        message: 'kept message',
        url: 'https://example.test/path',
      },
    ]);
  });

  it('sanitizes request-like breadcrumb data and supports breadcrumb arrays', () => {
    const event = {
      event_id: 'event-fake-6',
      breadcrumbs: [
        {
          category: 'http',
          data: {
            request: {
              url: 'https://user-fake:pass-fake@example.test/orders?token=secret#frag',
              method: 'POST',
              headers: { authorization: 'Bearer secret-header' },
              data: { password: 'secret-body' },
            },
          },
        },
      ],
    };

    const sanitized = sanitizeEvent(event);

    expect(sanitized.breadcrumbs).toEqual([
      {
        category: 'http',
        data: {
          request: {
            url: 'https://example.test/orders',
            method: 'POST',
          },
        },
      },
    ]);
  });

  it('drops malformed breadcrumb entries and malformed URL fields', () => {
    const event = {
      event_id: 'event-fake-7',
      breadcrumbs: {
        values: [
          {
            category: 'http',
            data: {
              url: 'https://user-fake:pass-fake@[invalid?token=secret#frag',
            },
          },
          null,
          'not-a-breadcrumb',
          42,
        ],
      },
    };

    const sanitized = sanitizeEvent(event);

    expect(sanitized.breadcrumbs).toEqual({
      values: [{ category: 'http', data: {} }],
    });
  });

  it('removes malformed breadcrumb containers', () => {
    const eventWithoutValues = {
      event_id: 'event-fake-8',
      breadcrumbs: 'not-breadcrumbs',
    };
    const eventWithBadValues = {
      event_id: 'event-fake-9',
      breadcrumbs: { values: 'not-an-array' },
    };

    expect(sanitizeEvent(eventWithoutValues)).not.toHaveProperty('breadcrumbs');
    expect(sanitizeEvent(eventWithBadValues)).not.toHaveProperty('breadcrumbs');
  });

  it('removes malformed request values', () => {
    const event = {
      event_id: 'event-fake-10',
      request: 'not-a-request',
    };

    const sanitized = sanitizeEvent(event);

    expect(sanitized).not.toHaveProperty('request');
  });

  it('does not mutate the input event', () => {
    const event = {
      event_id: 'event-fake-11',
      user: { id: 'user-fake' },
      request: {
        url: 'https://user-fake:pass-fake@example.test/path?token=secret#frag',
        method: 'GET',
        headers: { authorization: 'Bearer secret-header' },
      },
      breadcrumbs: {
        values: [
          {
            data: {
              url: 'https://user-fake:pass-fake@example.test/other?token=secret#frag',
              headers: { authorization: 'Bearer secret-header' },
            },
          },
        ],
      },
    };

    const sanitized = sanitizeEvent(event);

    expect(sanitized).not.toBe(event);
    expect(sanitized.request).not.toBe(event.request);
    expect(sanitized.breadcrumbs).not.toBe(event.breadcrumbs);
    expect(event.user).toEqual({ id: 'user-fake' });
    expect(event.request).toEqual({
      url: 'https://user-fake:pass-fake@example.test/path?token=secret#frag',
      method: 'GET',
      headers: { authorization: 'Bearer secret-header' },
    });
    expect(event.breadcrumbs.values[0]?.data).toEqual({
      url: 'https://user-fake:pass-fake@example.test/other?token=secret#frag',
      headers: { authorization: 'Bearer secret-header' },
    });
  });
});
