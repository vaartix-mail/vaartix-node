import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Vaartix } from './client.js';

function setup(respond: () => Response = () => new Response('{}', { status: 200 })) {
  const fetch = vi.fn(async () => respond());
  return { fetch, vaartix: new Vaartix('vx_test', { fetch, baseUrl: 'https://api.test' }) };
}

type Fetch = ReturnType<typeof setup>['fetch'];
const call = (fetch: Fetch, n = 0) => {
  const [url, init] = fetch.mock.calls[n] as unknown as [string, RequestInit];
  return {
    url: url.replace('https://api.test', ''),
    method: init.method,
    body: init.body === undefined ? undefined : JSON.parse(init.body as string),
  };
};

function Newsletter({ month }: { month: string }) {
  return createElement(
    'div',
    null,
    createElement('h1', null, `News for ${month}`),
    createElement('p', null, 'Hi {{{contact.first_name|there}}}'),
  );
}

describe('contacts', () => {
  it('creates a contact with the consent confirmation', async () => {
    const { fetch, vaartix } = setup();
    await vaartix.contacts.create({
      email: 'priya@example.com',
      firstName: 'Priya',
      segmentIds: ['seg_1'],
      topics: [{ id: 'top_1', subscription: 'opt_in' }],
      consent: true,
    });
    expect(call(fetch)).toEqual({
      url: '/contacts',
      method: 'POST',
      body: {
        email: 'priya@example.com',
        firstName: 'Priya',
        segmentIds: ['seg_1'],
        topics: [{ id: 'top_1', subscription: 'opt_in' }],
        consent: true,
      },
    });
  });

  it('lists, gets, updates and removes, encoding ids', async () => {
    const { fetch, vaartix } = setup();
    await vaartix.contacts.list({ limit: 50, before: 'con_9', segmentId: 'seg_1', search: 'a b' });
    await vaartix.contacts.get('con/1');
    await vaartix.contacts.update('con_1', { firstName: 'Ravi', unsubscribed: true });
    await vaartix.contacts.remove('con_1');
    expect(call(fetch, 0)).toMatchObject({
      url: '/contacts?limit=50&before=con_9&segmentId=seg_1&search=a+b',
      method: 'GET',
    });
    expect(call(fetch, 1)).toMatchObject({ url: '/contacts/con%2F1', method: 'GET' });
    expect(call(fetch, 2)).toEqual({
      url: '/contacts/con_1',
      method: 'PATCH',
      body: { firstName: 'Ravi', unsubscribed: true },
    });
    expect(call(fetch, 3)).toMatchObject({ url: '/contacts/con_1', method: 'DELETE' });
  });

  it("manages a contact's segments and topics", async () => {
    const { fetch, vaartix } = setup();
    await vaartix.contacts.segments.list('con_1');
    await vaartix.contacts.segments.add('con_1', 'seg_1');
    await vaartix.contacts.segments.remove('con_1', 'seg_1');
    await vaartix.contacts.topics.list('con_1');
    await vaartix.contacts.topics.update('con_1', [{ id: 'top_1', subscription: 'opt_out' }]);
    expect(
      fetch.mock.calls.map((_, i) => `${call(fetch, i).method} ${call(fetch, i).url}`),
    ).toEqual([
      'GET /contacts/con_1/segments',
      'PUT /contacts/con_1/segments/seg_1',
      'DELETE /contacts/con_1/segments/seg_1',
      'GET /contacts/con_1/topics',
      'PATCH /contacts/con_1/topics',
    ]);
    expect(call(fetch, 4).body).toEqual({ topics: [{ id: 'top_1', subscription: 'opt_out' }] });
  });

  it('imports a CSV with the consent confirmation', async () => {
    const { fetch, vaartix } = setup();
    await vaartix.contacts.imports.create({
      csv: 'email\npriya@example.com\n',
      segmentId: 'seg_1',
      consent: { confirmed: true },
    });
    await vaartix.contacts.imports.list();
    await vaartix.contacts.imports.get('imp_1');
    expect(call(fetch, 0)).toEqual({
      url: '/contacts/imports',
      method: 'POST',
      body: { csv: 'email\npriya@example.com\n', segmentId: 'seg_1', consent: { confirmed: true } },
    });
    expect(call(fetch, 1).url).toBe('/contacts/imports');
    expect(call(fetch, 2).url).toBe('/contacts/imports/imp_1');
  });

  it('exports contacts as CSV text', async () => {
    const csv = 'email,first_name\r\npriya@example.com,Priya\r\n';
    const { fetch, vaartix } = setup(
      () => new Response(csv, { status: 200, headers: { 'Content-Type': 'text/csv' } }),
    );
    const result = await vaartix.contacts.export({ segmentId: 'seg_1' });
    expect(result).toEqual({ data: csv, error: null });
    expect(call(fetch)).toMatchObject({ url: '/contacts/export?segmentId=seg_1', method: 'GET' });
  });

  it('returns an export error instead of the error body as CSV', async () => {
    const { vaartix } = setup(
      () =>
        new Response(
          JSON.stringify({ error: { type: 'rate_limit_exceeded', message: 'Slow down' } }),
          { status: 429 },
        ),
    );
    expect(await vaartix.contacts.export()).toEqual({
      data: null,
      error: { type: 'rate_limit_exceeded', message: 'Slow down', statusCode: 429 },
    });
  });
});

describe('segments, topics and contact properties', () => {
  it('calls the right endpoints', async () => {
    const { fetch, vaartix } = setup();
    await vaartix.segments.create({ name: 'Customers' });
    await vaartix.segments.list();
    await vaartix.segments.get('seg_1');
    await vaartix.segments.update('seg_1', { name: 'Buyers' });
    await vaartix.segments.remove('seg_1');
    await vaartix.topics.create({
      name: 'Product news',
      defaultSubscription: 'opt_in',
      visibility: 'public',
    });
    await vaartix.topics.list();
    await vaartix.topics.get('top_1');
    await vaartix.topics.update('top_1', { description: 'Monthly' });
    await vaartix.topics.remove('top_1');
    await vaartix.contactProperties.create({ key: 'city', type: 'string', fallbackValue: 'there' });
    await vaartix.contactProperties.list();
    await vaartix.contactProperties.get('cpr_1');
    await vaartix.contactProperties.update('cpr_1', { fallbackValue: null });
    await vaartix.contactProperties.remove('cpr_1');
    expect(
      fetch.mock.calls.map((_, i) => `${call(fetch, i).method} ${call(fetch, i).url}`),
    ).toEqual([
      'POST /segments',
      'GET /segments',
      'GET /segments/seg_1',
      'PATCH /segments/seg_1',
      'DELETE /segments/seg_1',
      'POST /topics',
      'GET /topics',
      'GET /topics/top_1',
      'PATCH /topics/top_1',
      'DELETE /topics/top_1',
      'POST /contact-properties',
      'GET /contact-properties',
      'GET /contact-properties/cpr_1',
      'PATCH /contact-properties/cpr_1',
      'DELETE /contact-properties/cpr_1',
    ]);
    expect(call(fetch, 13).body).toEqual({ fallbackValue: null });
  });
});

describe('suppressions', () => {
  it('adds, checks, lists and removes addresses', async () => {
    const { fetch, vaartix } = setup();
    await vaartix.suppressions.add(['a@example.com', 'b@example.com']);
    await vaartix.suppressions.add('c@example.com');
    await vaartix.suppressions.get('a+news@example.com');
    await vaartix.suppressions.list({ limit: 10, search: 'example' });
    await vaartix.suppressions.remove('a+news@example.com');
    await vaartix.suppressions.remove(['a@example.com', 'b@example.com']);
    expect(call(fetch, 0)).toEqual({
      url: '/suppressions',
      method: 'POST',
      body: { emails: ['a@example.com', 'b@example.com'] },
    });
    expect(call(fetch, 1).body).toEqual({ emails: ['c@example.com'] });
    expect(call(fetch, 2).url).toBe('/suppressions/a%2Bnews%40example.com');
    expect(call(fetch, 3).url).toBe('/suppressions?limit=10&search=example');
    expect(call(fetch, 4)).toEqual({
      url: '/suppressions/remove',
      method: 'POST',
      body: { emails: ['a+news@example.com'] },
    });
    expect(call(fetch, 5).body).toEqual({ emails: ['a@example.com', 'b@example.com'] });
  });
});

describe('templates', () => {
  it('creates a template from a React element, rendered on your side', async () => {
    const { fetch, vaartix } = setup();
    const result = await vaartix.templates.create({
      name: 'Monthly news',
      subject: 'News',
      react: createElement(Newsletter, { month: 'May' }),
      variables: [{ key: 'month', type: 'string', fallbackValue: 'this month' }],
    });
    expect(result.error).toBeNull();
    const { url, method, body } = call(fetch);
    expect([method, url]).toEqual(['POST', '/templates']);
    expect(body.react).toBeUndefined();
    expect(body.html).toContain('<h1>News for May</h1>');
    expect(body.html).toContain('{{{contact.first_name|there}}}');
    expect(body.text).toMatch(/NEWS FOR MAY/i);
    expect(body.variables).toEqual([{ key: 'month', type: 'string', fallbackValue: 'this month' }]);
  });

  it('renders react on update too, keeping your own text', async () => {
    const { fetch, vaartix } = setup();
    await vaartix.templates.update('tpl_1', {
      text: 'Plain',
      react: createElement(Newsletter, { month: 'June' }),
    });
    const { url, method, body } = call(fetch);
    expect([method, url]).toEqual(['PATCH', '/templates/tpl_1']);
    expect(body.html).toContain('News for June');
    expect(body.text).toBe('Plain');
  });

  it('refuses react and html together without calling the API', async () => {
    const { fetch, vaartix } = setup();
    const result = await vaartix.templates.create({
      name: 'x',
      html: '<p>x</p>',
      react: createElement(Newsletter, { month: 'x' }),
    });
    expect(result.error?.type).toBe('validation_error');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('publishes, duplicates and manages versions', async () => {
    const { fetch, vaartix } = setup();
    await vaartix.templates.list();
    await vaartix.templates.get('tpl_1');
    await vaartix.templates.publish('tpl_1');
    await vaartix.templates.duplicate('tpl_1');
    await vaartix.templates.versions.list('tpl_1');
    await vaartix.templates.versions.get('tpl_1', 2);
    await vaartix.templates.versions.restore('tpl_1', 1);
    await vaartix.templates.remove('tpl_1');
    expect(
      fetch.mock.calls.map((_, i) => `${call(fetch, i).method} ${call(fetch, i).url}`),
    ).toEqual([
      'GET /templates',
      'GET /templates/tpl_1',
      'POST /templates/tpl_1/publish',
      'POST /templates/tpl_1/duplicate',
      'GET /templates/tpl_1/versions',
      'GET /templates/tpl_1/versions/2',
      'POST /templates/tpl_1/versions/1/restore',
      'DELETE /templates/tpl_1',
    ]);
  });
});

describe('broadcasts', () => {
  it('creates a broadcast from a React element', async () => {
    const { fetch, vaartix } = setup();
    await vaartix.broadcasts.create({
      name: 'May news',
      segmentId: 'seg_1',
      topicId: 'top_1',
      from: 'Acme <news@acme.in>',
      subject: 'May news',
      previewText: 'What we shipped',
      react: createElement(Newsletter, { month: 'May' }),
    });
    const { url, method, body } = call(fetch);
    expect([method, url]).toEqual(['POST', '/broadcasts']);
    expect(body).toMatchObject({
      name: 'May news',
      segmentId: 'seg_1',
      topicId: 'top_1',
      previewText: 'What we shipped',
    });
    expect(body.react).toBeUndefined();
    expect(body.html).toContain('News for May');
    expect(body.text).toMatch(/NEWS FOR MAY/i);
  });

  it('starts a broadcast from a template', async () => {
    const { fetch, vaartix } = setup();
    await vaartix.broadcasts.create({ name: 'June', templateId: 'tpl_1', segmentId: 'seg_1' });
    expect(call(fetch).body).toEqual({ name: 'June', templateId: 'tpl_1', segmentId: 'seg_1' });
  });

  it('renders react on update and refuses react with html', async () => {
    const { fetch, vaartix } = setup();
    await vaartix.broadcasts.update('brd_1', {
      react: createElement(Newsletter, { month: 'July' }),
    });
    expect(call(fetch)).toMatchObject({ url: '/broadcasts/brd_1', method: 'PATCH' });
    expect(call(fetch).body.html).toContain('News for July');
    const result = await vaartix.broadcasts.update('brd_1', {
      html: '<p>x</p>',
      react: createElement(Newsletter, { month: 'x' }),
    });
    expect(result.error?.type).toBe('validation_error');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('sends, schedules, tests, cancels and reads stats', async () => {
    const { fetch, vaartix } = setup();
    await vaartix.broadcasts.list();
    await vaartix.broadcasts.get('brd_1');
    await vaartix.broadcasts.send('brd_1');
    await vaartix.broadcasts.send('brd_1', { scheduledAt: '2026-12-20T09:00:00+05:30' });
    await vaartix.broadcasts.test('brd_1', { to: ['me@acme.in'] });
    await vaartix.broadcasts.cancel('brd_1');
    await vaartix.broadcasts.duplicate('brd_1');
    await vaartix.broadcasts.stats('brd_1');
    await vaartix.broadcasts.remove('brd_1');
    expect(
      fetch.mock.calls.map((_, i) => `${call(fetch, i).method} ${call(fetch, i).url}`),
    ).toEqual([
      'GET /broadcasts',
      'GET /broadcasts/brd_1',
      'POST /broadcasts/brd_1/send',
      'POST /broadcasts/brd_1/send',
      'POST /broadcasts/brd_1/test',
      'POST /broadcasts/brd_1/cancel',
      'POST /broadcasts/brd_1/duplicate',
      'GET /broadcasts/brd_1/stats',
      'DELETE /broadcasts/brd_1',
    ]);
    expect(call(fetch, 2).body).toEqual({});
    expect(call(fetch, 3).body).toEqual({ scheduledAt: '2026-12-20T09:00:00+05:30' });
    expect(call(fetch, 4).body).toEqual({ to: ['me@acme.in'] });
  });
});
