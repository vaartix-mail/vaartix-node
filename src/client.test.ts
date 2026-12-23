import { describe, expect, it, vi } from 'vitest';
import { Vaartix } from './client.js';

function mockFetch(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

describe('Vaartix SDK', () => {
  it('sends an email with auth, JSON and idempotency headers', async () => {
    const fetch = mockFetch(200, { id: 'em_123' });
    const vaartix = new Vaartix('vx_test', { fetch, baseUrl: 'https://api.example.test/' });

    const result = await vaartix.emails.send(
      { from: 'a@acme.in', to: 'b@example.com', subject: 'Hi', html: '<p>Hi</p>' },
      { idempotencyKey: 'order-42' },
    );

    expect(result).toEqual({ data: { id: 'em_123' }, error: null });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.test/emails');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer vx_test');
    expect(headers['Idempotency-Key']).toBe('order-42');
    expect(JSON.parse(init.body as string)).toMatchObject({ subject: 'Hi' });
  });

  it('ignores any number of trailing slashes in baseUrl', async () => {
    const fetch = mockFetch(200, { id: 'em_1' });
    const vaartix = new Vaartix('vx_test', {
      fetch,
      baseUrl: `https://api.example.test${'/'.repeat(50_000)}`,
    });
    await vaartix.emails.get('em_1');
    const [url] = fetch.mock.calls[0] as unknown as [string];
    expect(url).toBe('https://api.example.test/emails/em_1');
  });

  it('returns API errors instead of throwing', async () => {
    const fetch = mockFetch(422, {
      error: { type: 'validation_error', message: 'from is required' },
    });
    const vaartix = new Vaartix('vx_test', { fetch });
    const result = await vaartix.emails.send({ from: '', to: 'b@example.com', subject: 'Hi' });
    expect(result).toEqual({
      data: null,
      error: { type: 'validation_error', message: 'from is required', statusCode: 422 },
    });
  });

  it('returns network failures as errors', async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const vaartix = new Vaartix('vx_test', { fetch });
    const result = await vaartix.emails.get('em_1');
    expect(result.error).toEqual({
      type: 'network_error',
      message: 'fetch failed',
      statusCode: null,
    });
  });

  it('sends a batch and builds list queries', async () => {
    const fetch = mockFetch(200, { data: [{ id: 'em_1' }, { id: 'em_2' }] });
    const vaartix = new Vaartix('vx_test', { fetch, baseUrl: 'https://api.example.test' });
    const batch = await vaartix.batch.send([
      { from: 'a@acme.in', to: 'b@example.com', subject: '1', text: '1' },
      { from: 'a@acme.in', to: 'c@example.com', subject: '2', text: '2' },
    ]);
    expect(batch.data?.data).toHaveLength(2);
    await vaartix.emails.list({ limit: 5, before: 'em_9' });
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0]?.[0]).toBe('https://api.example.test/emails/batch');
    expect(calls[1]?.[0]).toBe('https://api.example.test/emails?limit=5&before=em_9');
  });

  it('filters the email list by tag, domain, date range, traffic and more', async () => {
    const fetch = mockFetch(200, { data: [], hasMore: false });
    const vaartix = new Vaartix('vx_test', { fetch, baseUrl: 'https://api.example.test' });
    await vaartix.emails.list({
      limit: 50,
      before: 'em_9',
      status: 'bounced',
      search: 'order 42',
      days: 7,
      apiKeyId: 'key_1',
      tag: 'plan:pro tier',
      domainId: 'dom_1',
      since: '2026-12-01',
      until: '2026-12-08T00:00:00+05:30',
      traffic: 'marketing',
    });
    await vaartix.emails.list({
      since: new Date(Date.UTC(2026, 11, 1, 9, 30)),
      until: new Date(Date.UTC(2026, 11, 2)),
      traffic: 'transactional',
    });
    await vaartix.emails.list({ tag: 'welcome' });
    const urls = (fetch.mock.calls as unknown as [string][]).map(([url]) => new URL(url));
    expect(urls[0]?.pathname).toBe('/emails');
    expect(Object.fromEntries(urls[0]?.searchParams ?? [])).toEqual({
      limit: '50',
      before: 'em_9',
      status: 'bounced',
      search: 'order 42',
      days: '7',
      apiKeyId: 'key_1',
      tag: 'plan:pro tier',
      domainId: 'dom_1',
      since: '2026-12-01',
      until: '2026-12-08T00:00:00+05:30',
      traffic: 'marketing',
    });
    expect(urls[0]?.search).toContain('tag=plan%3Apro+tier');
    expect(urls[0]?.search).toContain('until=2026-12-08T00%3A00%3A00%2B05%3A30');
    expect(urls[1]?.search).toBe(
      '?since=2026-12-01T09%3A30%3A00.000Z&until=2026-12-02T00%3A00%3A00.000Z&traffic=transactional',
    );
    expect(urls[2]?.search).toBe('?tag=welcome');
  });

  it('sends tracking settings and leaves them out when not given', async () => {
    const fetch = mockFetch(200, { id: 'em_1' });
    const vaartix = new Vaartix('vx_test', { fetch });
    await vaartix.emails.send({
      from: 'a@acme.in',
      to: 'b@example.com',
      subject: 'Hi',
      html: '<p>Hi</p>',
      tracking: { opens: true, clicks: false },
    });
    await vaartix.emails.send({ from: 'a@acme.in', to: 'b@example.com', subject: 'Hi', html: 'x' });
    await vaartix.batch.send([
      {
        from: 'a@acme.in',
        to: 'b@example.com',
        subject: 'A',
        html: 'a',
        tracking: { clicks: true },
      },
    ]);
    const bodies = (fetch.mock.calls as unknown as [string, RequestInit][]).map(([, init]) =>
      JSON.parse(init.body as string),
    );
    expect(bodies[0].tracking).toEqual({ opens: true, clicks: false });
    expect('tracking' in bodies[1]).toBe(false);
    expect(bodies[2][0].tracking).toEqual({ clicks: true });
  });

  it("updates a domain's tracking defaults", async () => {
    const fetch = mockFetch(200, { id: 'dom_1', openTracking: true, clickTracking: false });
    const vaartix = new Vaartix('vx_test', { fetch });
    const result = await vaartix.domains.update('dom_1', { openTracking: true });
    expect(result.data?.openTracking).toBe(true);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.vaartix.com/domains/dom_1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({ openTracking: true });
  });

  it('requires an API key', () => {
    const saved = process.env.VAARTIX_API_KEY;
    delete process.env.VAARTIX_API_KEY;
    expect(() => new Vaartix()).toThrow(/Missing API key/);
    if (saved) process.env.VAARTIX_API_KEY = saved;
  });
});
