import type {
  Broadcast,
  BroadcastStats,
  ClientOptions,
  Contact,
  ContactImport,
  ContactProperty,
  ContactTopic,
  CreateBroadcastOptions,
  CreateContactImportOptions,
  CreateContactOptions,
  CreateContactPropertyOptions,
  CreateTemplateOptions,
  CreateTopicOptions,
  CreateWebhookOptions,
  Domain,
  Email,
  EmailSummary,
  ListContactsOptions,
  ListEmailsOptions,
  ListEmailsResponse,
  Page,
  PageOptions,
  RequestOptions,
  Result,
  Segment,
  SegmentRef,
  SendEmailOptions,
  SendEmailResponse,
  Suppression,
  SuppressionStatus,
  Template,
  TemplateVersion,
  TemplateVersionSummary,
  Topic,
  TopicChoice,
  UpdateBroadcastOptions,
  UpdateContactOptions,
  UpdateDomainOptions,
  UpdateTemplateOptions,
  UpdateTopicOptions,
  UpdateWebhookOptions,
  VaartixError,
  Webhook,
  WebhookDelivery,
  WebhookWithSecret,
} from './types.js';
import { type VerifyWebhookOptions, verifyWebhook } from './verify.js';

export const VERSION = '0.4.1';
const DEFAULT_BASE_URL = 'https://api.vaartix.com';

/** Drop trailing slashes. A loop, not a regex, so a very long input can't slow it down. */
function trimTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export class Vaartix {
  readonly emails: Emails;
  readonly batch: Batch;
  readonly webhooks: Webhooks;
  readonly domains: Domains;
  /** Marketing contacts, with their segments, topics, imports and CSV export. */
  readonly contacts: Contacts;
  readonly segments: Segments;
  readonly topics: Topics;
  readonly contactProperties: ContactProperties;
  /** Your team's suppression list: addresses Vaartix never sends to. */
  readonly suppressions: Suppressions;
  readonly templates: Templates;
  readonly broadcasts: Broadcasts;
  readonly #key: string;
  readonly #baseUrl: string;
  readonly #fetch: typeof fetch;

  constructor(apiKey?: string, options: ClientOptions = {}) {
    const key = apiKey ?? process.env.VAARTIX_API_KEY;
    if (!key) {
      throw new Error(
        'Missing API key. Pass it to new Vaartix("vx_...") or set the VAARTIX_API_KEY environment variable.',
      );
    }
    this.#key = key;
    this.#baseUrl = trimTrailingSlashes(options.baseUrl ?? DEFAULT_BASE_URL);
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.emails = new Emails(this);
    this.batch = new Batch(this);
    this.webhooks = new Webhooks(this);
    this.domains = new Domains(this);
    this.contacts = new Contacts(this);
    this.segments = new Segments(this);
    this.topics = new Topics(this);
    this.contactProperties = new ContactProperties(this);
    this.suppressions = new Suppressions(this);
    this.templates = new Templates(this);
    this.broadcasts = new Broadcasts(this);
  }

  /** @internal */
  async request<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    options: RequestOptions & { as?: 'json' | 'text' } = {},
  ): Promise<Result<T>> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.#key}`,
      'User-Agent': `vaartix-node/${VERSION}`,
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

    let response: Response;
    try {
      response = await this.#fetch(`${this.#baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      return { data: null, error: { type: 'network_error', message, statusCode: null } };
    }

    if (response.ok && options.as === 'text') {
      try {
        return { data: (await response.text()) as T, error: null };
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        return { data: null, error: { type: 'network_error', message, statusCode: null } };
      }
    }
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const err = (payload as { error?: { type?: string; message?: string } } | null)?.error;
      return {
        data: null,
        error: {
          type: err?.type ?? 'api_error',
          message: err?.message ?? `Request failed with status ${response.status}`,
          statusCode: response.status,
        },
      };
    }
    return { data: payload as T, error: null };
  }
}

/** Turn a `react` element into `html` and `text` with @react-email/render, loaded only when used. */
async function renderReact<
  T extends { react?: unknown; html?: string | null; text?: string | null },
>(email: T): Promise<{ email: Omit<T, 'react'> } | { error: VaartixError }> {
  const { react, ...rest } = email;
  if (react === undefined) return { email: rest };
  const fail = (message: string) => ({
    error: { type: 'validation_error', message, statusCode: null },
  });
  if (rest.html !== undefined && rest.html !== null) {
    return fail('Pass either `react` or `html`, not both.');
  }

  let render: (node: unknown, options?: { plainText?: boolean }) => Promise<string>;
  try {
    ({ render } = (await import('@react-email/render')) as unknown as { render: typeof render });
  } catch {
    return fail(
      'Sending a `react` email needs @react-email/render. Install it with: npm install @react-email/render',
    );
  }
  try {
    const [html, text] = await Promise.all([
      render(react),
      rest.text ?? render(react, { plainText: true }),
    ]);
    return { email: { ...rest, html, text } };
  } catch (cause) {
    return fail(
      `Could not render the React email: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
  }
}

class Emails {
  readonly #client: Vaartix;

  constructor(client: Vaartix) {
    this.#client = client;
  }

  /** Send an email. Resolves to `{ data: { id }, error: null }` once it is queued. */
  async send(
    email: SendEmailOptions,
    options?: RequestOptions,
  ): Promise<Result<SendEmailResponse>> {
    const rendered = await renderReact(email);
    if ('error' in rendered) return { data: null, error: rendered.error };
    return this.#client.request<SendEmailResponse>('POST', '/emails', rendered.email, options);
  }

  /** Look up an email, its status and its event timeline. Needs a full-access key. */
  get(id: string) {
    return this.#client.request<Email>('GET', `/emails/${encodeURIComponent(id)}`);
  }

  /** Recent emails, newest first. Needs a full-access key. */
  list(options: ListEmailsOptions = {}) {
    return this.#client.request<ListEmailsResponse>(
      'GET',
      `/emails${query({
        limit: options.limit,
        before: options.before,
        status: options.status,
        search: options.search,
        days: options.days,
        apiKeyId: options.apiKeyId,
        tag: options.tag,
        domainId: options.domainId,
        since: isoTime(options.since),
        until: isoTime(options.until),
        traffic: options.traffic,
      })}`,
    );
  }

  /** Cancel a scheduled email before it is sent. Needs a full-access key. */
  cancel(id: string) {
    return this.#client.request<EmailSummary>('POST', `/emails/${encodeURIComponent(id)}/cancel`);
  }
}

class Batch {
  readonly #client: Vaartix;

  constructor(client: Vaartix) {
    this.#client = client;
  }

  /** Send up to 100 emails in one request (no attachments or scheduling). All or nothing. */
  async send(
    emails: Omit<SendEmailOptions, 'attachments' | 'scheduledAt'>[],
  ): Promise<Result<{ data: SendEmailResponse[] }>> {
    const rendered = [];
    for (const email of emails) {
      const result = await renderReact(email);
      if ('error' in result) return { data: null, error: result.error };
      rendered.push(result.email);
    }
    return this.#client.request<{ data: SendEmailResponse[] }>('POST', '/emails/batch', rendered);
  }
}

/** Sending domains. Changing them needs a full-access key from an owner or admin. */
class Domains {
  readonly #client: Vaartix;

  constructor(client: Vaartix) {
    this.#client = client;
  }

  /** Change a domain's default open and click tracking. Fields left out keep their value. */
  update(id: string, options: UpdateDomainOptions) {
    return this.#client.request<Domain>('PATCH', `/domains/${encodeURIComponent(id)}`, options);
  }
}

/** Webhook endpoints. Managing them needs a full-access key. */
class Webhooks {
  readonly #client: Vaartix;

  constructor(client: Vaartix) {
    this.#client = client;
  }

  /** Create an endpoint. The response includes the signing secret, shown only this once. */
  create(options: CreateWebhookOptions) {
    return this.#client.request<WebhookWithSecret>('POST', '/webhooks', options);
  }

  list() {
    return this.#client.request<{ data: Webhook[] }>('GET', '/webhooks');
  }

  get(id: string) {
    return this.#client.request<Webhook>('GET', `/webhooks/${encodeURIComponent(id)}`);
  }

  /** Change the URL or events, or turn the endpoint off (`status: 'disabled'`) and on. */
  update(id: string, options: UpdateWebhookOptions) {
    return this.#client.request<Webhook>('PATCH', `/webhooks/${encodeURIComponent(id)}`, options);
  }

  remove(id: string) {
    return this.#client.request<null>('DELETE', `/webhooks/${encodeURIComponent(id)}`);
  }

  /** Replace the signing secret. The old one stops working immediately. */
  rotateSecret(id: string) {
    return this.#client.request<WebhookWithSecret>(
      'POST',
      `/webhooks/${encodeURIComponent(id)}/rotate-secret`,
    );
  }

  /** Recent deliveries to an endpoint, newest first, with your server's responses. */
  deliveries(id: string, options: { limit?: number } = {}) {
    const qs = options.limit ? `?limit=${options.limit}` : '';
    return this.#client.request<{ data: WebhookDelivery[] }>(
      'GET',
      `/webhooks/${encodeURIComponent(id)}/deliveries${qs}`,
    );
  }

  /** Send a delivery again, with the same `webhook-id`. */
  retryDelivery(id: string, deliveryId: string) {
    return this.#client.request<WebhookDelivery>(
      'POST',
      `/webhooks/${encodeURIComponent(id)}/deliveries/${encodeURIComponent(deliveryId)}/retry`,
    );
  }

  /** Check a request's signature and return its body. Same as the standalone `verifyWebhook`. */
  verify(options: VerifyWebhookOptions) {
    return verifyWebhook(options);
  }
}

const seg = encodeURIComponent;

/** A `Date` as an ISO 8601 UTC time (`...Z`); strings are sent as given. */
function isoTime(value: Date | string | undefined): string | undefined {
  return value instanceof Date ? value.toISOString() : value;
}

/** A query string from the options that are set, e.g. `?limit=50&search=a+b`. */
function query(options: Record<string, string | number | undefined | null>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/*
 * Marketing. These need marketing turned on for your team, and a full-access key. Every
 * marketing email carries an unsubscribe link and header, and Vaartix skips suppressed and
 * unsubscribed addresses.
 */

class Contacts {
  readonly #client: Vaartix;
  readonly segments: ContactSegments;
  readonly topics: ContactTopics;
  readonly imports: ContactImports;

  constructor(client: Vaartix) {
    this.#client = client;
    this.segments = new ContactSegments(client);
    this.topics = new ContactTopics(client);
    this.imports = new ContactImports(client);
  }

  /** Add a contact. `consent: true` is your confirmation that they agreed to hear from you. */
  create(options: CreateContactOptions) {
    return this.#client.request<Contact>('POST', '/contacts', options);
  }

  /** Contacts, newest first. Pass `before` (the last id you got) for the next page. */
  list(options: ListContactsOptions = {}) {
    return this.#client.request<Page<Contact>>(
      'GET',
      `/contacts${query({ limit: options.limit, before: options.before, segmentId: options.segmentId, search: options.search })}`,
    );
  }

  get(id: string) {
    return this.#client.request<Contact>('GET', `/contacts/${seg(id)}`);
  }

  update(id: string, options: UpdateContactOptions) {
    return this.#client.request<Contact>('PATCH', `/contacts/${seg(id)}`, options);
  }

  remove(id: string) {
    return this.#client.request<null>('DELETE', `/contacts/${seg(id)}`);
  }

  /** Every contact, or one segment's, as CSV text. */
  export(options: { segmentId?: string } = {}) {
    return this.#client.request<string>(
      'GET',
      `/contacts/export${query({ segmentId: options.segmentId })}`,
      undefined,
      { as: 'text' },
    );
  }
}

class ContactSegments {
  readonly #client: Vaartix;

  constructor(client: Vaartix) {
    this.#client = client;
  }

  /** The segments a contact is in. */
  list(contactId: string) {
    return this.#client.request<{ data: SegmentRef[] }>(
      'GET',
      `/contacts/${seg(contactId)}/segments`,
    );
  }

  add(contactId: string, segmentId: string) {
    return this.#client.request<{ data: SegmentRef[] }>(
      'PUT',
      `/contacts/${seg(contactId)}/segments/${seg(segmentId)}`,
    );
  }

  remove(contactId: string, segmentId: string) {
    return this.#client.request<null>(
      'DELETE',
      `/contacts/${seg(contactId)}/segments/${seg(segmentId)}`,
    );
  }
}

class ContactTopics {
  readonly #client: Vaartix;

  constructor(client: Vaartix) {
    this.#client = client;
  }

  /** Every topic with the contact's choice, or the topic's default if they made none. */
  list(contactId: string) {
    return this.#client.request<{ data: ContactTopic[] }>(
      'GET',
      `/contacts/${seg(contactId)}/topics`,
    );
  }

  update(contactId: string, topics: TopicChoice[]) {
    return this.#client.request<{ data: ContactTopic[] }>(
      'PATCH',
      `/contacts/${seg(contactId)}/topics`,
      { topics },
    );
  }
}

class ContactImports {
  readonly #client: Vaartix;

  constructor(client: Vaartix) {
    this.#client = client;
  }

  /** Import a CSV. `consent.confirmed: true` confirms everyone in it agreed to hear from you. */
  create(options: CreateContactImportOptions) {
    return this.#client.request<ContactImport>('POST', '/contacts/imports', options);
  }

  list() {
    return this.#client.request<{ data: ContactImport[] }>('GET', '/contacts/imports');
  }

  get(id: string) {
    return this.#client.request<ContactImport>('GET', `/contacts/imports/${seg(id)}`);
  }
}

class Segments {
  readonly #client: Vaartix;

  constructor(client: Vaartix) {
    this.#client = client;
  }

  create(options: { name: string }) {
    return this.#client.request<Segment>('POST', '/segments', options);
  }

  list() {
    return this.#client.request<{ data: Segment[] }>('GET', '/segments');
  }

  get(id: string) {
    return this.#client.request<Segment>('GET', `/segments/${seg(id)}`);
  }

  update(id: string, options: { name: string }) {
    return this.#client.request<Segment>('PATCH', `/segments/${seg(id)}`, options);
  }

  /** Delete a segment. Its contacts stay. */
  remove(id: string) {
    return this.#client.request<null>('DELETE', `/segments/${seg(id)}`);
  }
}

class Topics {
  readonly #client: Vaartix;

  constructor(client: Vaartix) {
    this.#client = client;
  }

  create(options: CreateTopicOptions) {
    return this.#client.request<Topic>('POST', '/topics', options);
  }

  list() {
    return this.#client.request<{ data: Topic[] }>('GET', '/topics');
  }

  get(id: string) {
    return this.#client.request<Topic>('GET', `/topics/${seg(id)}`);
  }

  update(id: string, options: UpdateTopicOptions) {
    return this.#client.request<Topic>('PATCH', `/topics/${seg(id)}`, options);
  }

  remove(id: string) {
    return this.#client.request<null>('DELETE', `/topics/${seg(id)}`);
  }
}

class ContactProperties {
  readonly #client: Vaartix;

  constructor(client: Vaartix) {
    this.#client = client;
  }

  create(options: CreateContactPropertyOptions) {
    return this.#client.request<ContactProperty>('POST', '/contact-properties', options);
  }

  list() {
    return this.#client.request<{ data: ContactProperty[] }>('GET', '/contact-properties');
  }

  get(id: string) {
    return this.#client.request<ContactProperty>('GET', `/contact-properties/${seg(id)}`);
  }

  update(id: string, options: { fallbackValue: string | number | null }) {
    return this.#client.request<ContactProperty>(
      'PATCH',
      `/contact-properties/${seg(id)}`,
      options,
    );
  }

  remove(id: string) {
    return this.#client.request<null>('DELETE', `/contact-properties/${seg(id)}`);
  }
}

const list = (emails: string | string[]) => (Array.isArray(emails) ? emails : [emails]);

class Suppressions {
  readonly #client: Vaartix;

  constructor(client: Vaartix) {
    this.#client = client;
  }

  /** Add up to 1,000 addresses. Adding one that's already there is harmless. */
  add(emails: string | string[]) {
    return this.#client.request<{ data: Suppression[]; added: number }>('POST', '/suppressions', {
      emails: list(emails),
    });
  }

  /** Your list, newest first. */
  list(options: PageOptions & { search?: string } = {}) {
    return this.#client.request<Page<Suppression>>(
      'GET',
      `/suppressions${query({ limit: options.limit, before: options.before, search: options.search })}`,
    );
  }

  /** Whether Vaartix would skip this address: on your list, or on Vaartix's global one. */
  get(email: string) {
    return this.#client.request<SuppressionStatus>('GET', `/suppressions/${seg(email)}`);
  }

  /** Remove up to 1,000 addresses from your list. */
  remove(emails: string | string[]) {
    return this.#client.request<{ removed: string[]; notFound: string[] }>(
      'POST',
      '/suppressions/remove',
      { emails: list(emails) },
    );
  }
}

class Templates {
  readonly #client: Vaartix;
  readonly versions: TemplateVersions;

  constructor(client: Vaartix) {
    this.#client = client;
    this.versions = new TemplateVersions(client);
  }

  /** Create a draft template. Pass `react` to render a React Email element into it. */
  async create(options: CreateTemplateOptions): Promise<Result<Template>> {
    const rendered = await renderReact(options);
    if ('error' in rendered) return { data: null, error: rendered.error };
    return this.#client.request<Template>('POST', '/templates', rendered.email);
  }

  list() {
    return this.#client.request<{ data: Template[] }>('GET', '/templates');
  }

  get(id: string) {
    return this.#client.request<Template>('GET', `/templates/${seg(id)}`);
  }

  /** Change the draft. Sends keep using the published version until you publish. */
  async update(id: string, options: UpdateTemplateOptions): Promise<Result<Template>> {
    const rendered = await renderReact(options);
    if ('error' in rendered) return { data: null, error: rendered.error };
    return this.#client.request<Template>('PATCH', `/templates/${seg(id)}`, rendered.email);
  }

  remove(id: string) {
    return this.#client.request<null>('DELETE', `/templates/${seg(id)}`);
  }

  /** Publish the draft as a new version. Sends use it from now on. */
  publish(id: string) {
    return this.#client.request<Template>('POST', `/templates/${seg(id)}/publish`);
  }

  duplicate(id: string) {
    return this.#client.request<Template>('POST', `/templates/${seg(id)}/duplicate`);
  }
}

class TemplateVersions {
  readonly #client: Vaartix;

  constructor(client: Vaartix) {
    this.#client = client;
  }

  /** Published versions, newest first. The 50 latest are kept. */
  list(templateId: string) {
    return this.#client.request<{ data: TemplateVersionSummary[] }>(
      'GET',
      `/templates/${seg(templateId)}/versions`,
    );
  }

  get(templateId: string, version: number) {
    return this.#client.request<TemplateVersion>(
      'GET',
      `/templates/${seg(templateId)}/versions/${seg(String(version))}`,
    );
  }

  /** Publish an earlier version again, as a new version. The draft stays as it is. */
  restore(templateId: string, version: number) {
    return this.#client.request<Template>(
      'POST',
      `/templates/${seg(templateId)}/versions/${seg(String(version))}/restore`,
    );
  }
}

class Broadcasts {
  readonly #client: Vaartix;

  constructor(client: Vaartix) {
    this.#client = client;
  }

  /** Create a draft broadcast. Pass `react` to render a React Email element into it. */
  async create(options: CreateBroadcastOptions): Promise<Result<Broadcast>> {
    const rendered = await renderReact(options);
    if ('error' in rendered) return { data: null, error: rendered.error };
    return this.#client.request<Broadcast>('POST', '/broadcasts', rendered.email);
  }

  list() {
    return this.#client.request<{ data: Broadcast[] }>('GET', '/broadcasts');
  }

  get(id: string) {
    return this.#client.request<Broadcast>('GET', `/broadcasts/${seg(id)}`);
  }

  /** Change a draft. */
  async update(id: string, options: UpdateBroadcastOptions): Promise<Result<Broadcast>> {
    const rendered = await renderReact(options);
    if ('error' in rendered) return { data: null, error: rendered.error };
    return this.#client.request<Broadcast>('PATCH', `/broadcasts/${seg(id)}`, rendered.email);
  }

  remove(id: string) {
    return this.#client.request<null>('DELETE', `/broadcasts/${seg(id)}`);
  }

  duplicate(id: string) {
    return this.#client.request<Broadcast>('POST', `/broadcasts/${seg(id)}/duplicate`);
  }

  /** Send now, or at `scheduledAt` (up to 30 days ahead). */
  send(id: string, options: { scheduledAt?: string } = {}) {
    return this.#client.request<Broadcast>('POST', `/broadcasts/${seg(id)}/send`, options);
  }

  /** Send a test copy to up to 5 of your team's members. Its subject starts with [Test]. */
  test(id: string, options: { to: string | string[] }) {
    return this.#client.request<{ data: { id: string; to: string }[] }>(
      'POST',
      `/broadcasts/${seg(id)}/test`,
      options,
    );
  }

  /** Cancel a scheduled broadcast, or stop one that is sending. */
  cancel(id: string) {
    return this.#client.request<Broadcast>('POST', `/broadcasts/${seg(id)}/cancel`);
  }

  stats(id: string) {
    return this.#client.request<BroadcastStats>('GET', `/broadcasts/${seg(id)}/stats`);
  }
}
