export interface Tag {
  name: string;
  value: string;
}

export interface Attachment {
  filename: string;
  /** Base64-encoded file content. */
  content: string;
  /** Detected from the filename if omitted. */
  contentType?: string;
  /** For inline images: reference it in your HTML as `cid:<contentId>`. */
  contentId?: string;
}

/**
 * Open and click tracking for one email. Each field overrides the sending domain's default
 * (both off unless changed); a field left out uses the domain's setting. Only HTML parts are
 * tracked, and only http/https links are rewritten.
 */
export interface TrackingSettings {
  /** Add an open-tracking pixel. */
  opens?: boolean;
  /** Rewrite links to count clicks. */
  clicks?: boolean;
}

export interface SendEmailOptions {
  from: string;
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  /**
   * A React Email element, such as `<WelcomeEmail name="Priya" />`. The SDK renders it to `html`
   * (and `text`, unless you pass one) before sending. Needs `@react-email/render` installed.
   */
  react?: unknown;
  cc?: string | string[];
  bcc?: string | string[];
  replyTo?: string | string[];
  headers?: Record<string, string>;
  tags?: Tag[];
  attachments?: Attachment[];
  /** ISO 8601 date-time to send later, e.g. `2026-11-01T09:00:00+05:30`. */
  scheduledAt?: string;
  /** Open and click tracking for this email, overriding the domain's defaults. */
  tracking?: TrackingSettings;
}

export interface SendEmailResponse {
  id: string;
}

export type EmailStatus =
  | 'queued'
  | 'scheduled'
  | 'sending'
  | 'sent'
  | 'delivered'
  | 'delivery_delayed'
  | 'bounced'
  | 'complained'
  | 'suppressed'
  | 'failed'
  | 'canceled';

export interface EmailEvent {
  type: string;
  recipient: string | null;
  data: Record<string, unknown>;
  occurredAt: string;
}

export interface EmailSummary {
  id: string;
  from: string;
  to: string[];
  cc: string[];
  bcc: string[];
  replyTo: string[];
  subject: string;
  status: EmailStatus;
  tags: Tag[];
  attachments: { filename: string; contentType: string; size: number }[];
  scheduledAt: string | null;
  sentAt: string | null;
  lastEventAt: string | null;
  error: string | null;
  createdAt: string;
}

export interface Email extends EmailSummary {
  html: string | null;
  text: string | null;
  headers: Record<string, string>;
  /** The email's own tracking setting, or null when it uses the domain's defaults. */
  tracking: TrackingSettings | null;
  events: EmailEvent[];
}

/** A sending domain. Only the tracking fields are typed so far. */
export interface Domain {
  id: string;
  /** Open tracking for this domain's emails unless an email overrides it. */
  openTracking: boolean;
  /** Click tracking for this domain's emails unless an email overrides it. */
  clickTracking: boolean;
  [field: string]: unknown;
}

/** Fields left out keep their current value. */
export interface UpdateDomainOptions {
  openTracking?: boolean;
  clickTracking?: boolean;
}

/** How an email was sent: as marketing or as transactional mail. */
export type EmailTraffic = 'marketing' | 'transactional';

/**
 * A point in time for `since` and `until`: a `Date`, a date such as `'2026-12-01'` (midnight UTC),
 * or an ISO 8601 time with `Z` or an offset, such as `'2026-12-01T09:30:00+05:30'`. A time with
 * no zone is refused by the API.
 */
export type DateFilter = Date | string;

/** Filters combine with each other. When paging, pass the same filters with `before`. */
export interface ListEmailsOptions {
  /** 1 to 100, default 20. */
  limit?: number;
  /** Return emails older than this email ID (for paging). */
  before?: string;
  /** Only emails with this status. */
  status?: EmailStatus;
  /** Matches recipient, sender or subject text (up to 200 characters). */
  search?: string;
  /** Only emails from the last 1 to 365 days. */
  days?: number;
  /** Only emails sent with this API key ID. */
  apiKeyId?: string;
  /**
   * Only emails with this tag: `'name'` matches any value, `'name:value'` an exact value. Only
   * the first colon separates the name from the value.
   */
  tag?: string;
  /** Only emails sent from this domain ID. Another team's ID returns an empty list. */
  domainId?: string;
  /** Only emails created at or after this time (inclusive). */
  since?: DateFilter;
  /** Only emails created before this time (exclusive). */
  until?: DateFilter;
  /** Only marketing or only transactional emails. */
  traffic?: EmailTraffic;
}

export interface ListEmailsResponse {
  data: EmailSummary[];
  hasMore: boolean;
}

export interface RequestOptions {
  /** Retrying a request with the same key within 24 hours returns the first result. */
  idempotencyKey?: string;
}

export interface VaartixError {
  type: string;
  message: string;
  statusCode: number | null;
}

/** Every method resolves to `{ data, error }`: exactly one of them is set. */
export type Result<T> = { data: T; error: null } | { data: null; error: VaartixError };

export interface ClientOptions {
  /** Defaults to https://api.vaartix.com */
  baseUrl?: string;
  fetch?: typeof fetch;
}

export type WebhookEventType =
  | 'email.sent'
  | 'email.delivered'
  | 'email.delivery_delayed'
  | 'email.bounced'
  | 'email.complained'
  | 'email.rejected'
  | 'email.rendering_failure'
  | 'email.suppressed'
  | 'email.opened'
  | 'email.clicked';

export interface Webhook {
  id: string;
  url: string;
  events: WebhookEventType[];
  status: 'enabled' | 'disabled';
  createdAt: string;
}

export interface WebhookWithSecret extends Webhook {
  /** The signing secret (`whsec_...`). Only returned when created or rotated. */
  secret: string;
}

export interface CreateWebhookOptions {
  /** A public `https://` URL. */
  url: string;
  events: WebhookEventType[];
}

export interface UpdateWebhookOptions {
  url?: string;
  events?: WebhookEventType[];
  status?: 'enabled' | 'disabled';
}

/** `details` of an `email.opened` event. */
export interface OpenedEventDetails {
  /** True when the open was most likely not a person, such as an image proxy or Apple Mail Privacy Protection. */
  machine: boolean;
  machineReason: 'image_proxy' | 'apple_mpp' | 'too_fast' | null;
  /** For example `Chrome`, `Apple Mail` or `Gmail image proxy`. More values may be added. */
  userAgentFamily: string;
  /** Two-letter country code, when known. */
  country: string | null;
  /** Network (autonomous system) number, when known. */
  asn: number | null;
  [field: string]: unknown;
}

/** `details` of an `email.clicked` event. */
export interface ClickedEventDetails {
  /** True when the click was most likely not a person, such as a link scanner. */
  machine: boolean;
  machineReason: 'scanner' | 'scanner_network' | 'too_fast' | 'burst' | null;
  /** Position of the link in the email's HTML, starting at 0. */
  linkIndex: number;
  /** The original link URL. */
  link: string;
  /** For example `Chrome`, `Outlook` or `scanner`. More values may be added. */
  userAgentFamily: string;
  /** Two-letter country code, when known. */
  country: string | null;
  /** Network (autonomous system) number, when known. */
  asn: number | null;
  [field: string]: unknown;
}

/** `details` of an `email.delivery_delayed` event while the receiving server keeps deferring. */
export interface DelayedEventDetails {
  /** SES's delay category, for example `TransientCommunicationFailure` or `MailboxFull`. */
  delayType?: string;
  /** When Amazon SES stops retrying (ISO 8601). */
  expirationTime?: string;
  /** The receiving server's exact reply, for example Yahoo's `421 4.7.0 [TSS04] …` line. */
  diagnosticCode?: string;
  /** The enhanced status code, for example `4.7.0`. */
  statusCode?: string;
  [field: string]: unknown;
}

/** `details` of an `email.bounced` event, or a soft bounce sent as `email.delivery_delayed`. */
export interface BounceEventDetails {
  bounceType: 'Permanent' | 'Transient' | 'Undetermined';
  bounceSubType?: string;
  /** @deprecated Use `diagnosticCode`. */
  diagnostics: string[];
  /** The receiving server's exact reply. */
  diagnosticCode?: string;
  /** The enhanced status code, for example `5.1.1`. */
  statusCode?: string;
  [field: string]: unknown;
}

/** The `details` object for each event type. */
export type WebhookEventDetails<T extends WebhookEventType = WebhookEventType> =
  T extends 'email.opened'
    ? OpenedEventDetails
    : T extends 'email.clicked'
      ? ClickedEventDetails
      : T extends 'email.bounced'
        ? BounceEventDetails
        : T extends 'email.delivery_delayed'
          ? // A soft bounce also arrives as email.delivery_delayed: check for 'bounceType'.
            DelayedEventDetails | BounceEventDetails
          : Record<string, unknown>;

interface WebhookPayloadOf<T extends WebhookEventType> {
  type: T;
  /** When the event happened. Deliveries can arrive out of order; sort by this. */
  createdAt: string;
  data: {
    emailId: string;
    eventId: string;
    /** `null` when the email had more than one recipient. */
    recipient: string | null;
    from: string;
    to: string[];
    cc: string[];
    bcc: string[];
    subject: string;
    tags: Tag[];
    emailCreatedAt: string;
    details: WebhookEventDetails<T>;
  };
}

/**
 * The JSON body Vaartix posts to your endpoint. Check `type` to narrow it:
 * after `if (payload.type === 'email.clicked')`, `payload.data.details.link` is a string.
 */
export type WebhookPayload<T extends WebhookEventType = WebhookEventType> =
  T extends WebhookEventType ? WebhookPayloadOf<T> : never;

export interface WebhookDelivery {
  /** Also sent as the `webhook-id` header. */
  id: string;
  type: WebhookEventType;
  eventId: string | null;
  status: 'pending' | 'succeeded' | 'failed';
  attempts: number;
  responseStatus: number | null;
  responseBody: string | null;
  nextAttemptAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  payload: WebhookPayload;
}

/* ---------- Marketing: contacts, segments, topics, templates, broadcasts ---------- */

/** Paging for lists that can be long: `before` is the last id of the previous page. */
export interface PageOptions {
  limit?: number;
  before?: string;
}

export interface Page<T> {
  data: T[];
  hasMore: boolean;
}

export type Subscription = 'opt_in' | 'opt_out';

export interface TopicChoice {
  id: string;
  subscription: Subscription;
}

export interface ContactConsent {
  id: string;
  method: 'api' | 'dashboard' | 'csv_import';
  confirmedAt: string;
}

export interface Contact {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  properties: Record<string, string | number | null>;
  unsubscribed: boolean;
  unsubscribedAt: string | null;
  /** The consent confirmation the contact was added under. */
  consent: ContactConsent | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateContactOptions {
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  properties?: Record<string, string | number | null>;
  unsubscribed?: boolean;
  segmentIds?: string[];
  topics?: TopicChoice[];
  /**
   * Your confirmation that this person gave you permission to email them. Required: Vaartix
   * stores it, with the time, as the record of consent.
   */
  consent: true;
}

export interface UpdateContactOptions {
  firstName?: string | null;
  lastName?: string | null;
  properties?: Record<string, string | number | null>;
  unsubscribed?: boolean;
}

export interface ListContactsOptions extends PageOptions {
  segmentId?: string;
  /** Matches the email address or name. */
  search?: string;
}

export interface SegmentRef {
  id: string;
  name: string;
  createdAt: string;
}

export interface Segment extends SegmentRef {
  contactCount: number;
}

export interface Topic {
  id: string;
  name: string;
  description: string | null;
  defaultSubscription: Subscription;
  visibility: 'public' | 'private';
  createdAt: string;
}

/** A topic with one contact's choice, or the topic's default if they made none. */
export interface ContactTopic {
  id: string;
  name: string;
  description: string | null;
  visibility: 'public' | 'private';
  defaultSubscription: Subscription;
  subscription: Subscription;
}

export interface CreateTopicOptions {
  name: string;
  description?: string | null;
  defaultSubscription?: Subscription;
  visibility?: 'public' | 'private';
}

export interface UpdateTopicOptions {
  name?: string;
  description?: string | null;
  visibility?: 'public' | 'private';
}

export interface ContactProperty {
  id: string;
  key: string;
  type: 'string' | 'number';
  fallbackValue: string | number | null;
  createdAt: string;
}

export interface CreateContactPropertyOptions {
  /** Lowercase letters, digits and underscores, starting with a letter, e.g. `city`. */
  key: string;
  type: 'string' | 'number';
  fallbackValue?: string | number | null;
}

export interface CreateContactImportOptions {
  /** The CSV file's contents, with an `email` column. */
  csv: string;
  segmentId?: string | null;
  /** Your confirmation that everyone in the file gave you permission to email them. */
  consent: { confirmed: true };
}

export interface ContactImport {
  id: string;
  status: 'completed';
  total: number;
  created: number;
  updated: number;
  skipped: number;
  /** The first problem rows, by line number in the file. */
  errors: { line: number; message: string }[];
  segmentId: string | null;
  /** The consent confirmation: who confirmed it, the wording shown and when. */
  consent: {
    method: string;
    statement: string;
    statementVersion: string;
    confirmedAt: string;
  };
  createdAt: string;
}

export interface Suppression {
  id: string;
  email: string;
  reason: string;
  sourceEmailId: string | null;
  createdAt: string;
}

export interface SuppressionStatus {
  email: string;
  suppressed: boolean;
  reason: string | null;
  /** `team` for your own list, `global` for Vaartix's. */
  scope: 'team' | 'global' | null;
  createdAt: string | null;
}

export interface TemplateVariable {
  key: string;
  type?: 'string' | 'number';
  fallbackValue?: string | number | null;
}

export interface TemplateContentOptions {
  from?: string | null;
  replyTo?: string | string[];
  subject?: string | null;
  html?: string | null;
  text?: string | null;
  /**
   * A React Email element. The SDK renders it to `html` (and `text`, unless you pass one) before
   * the request. Needs `@react-email/render` installed. Vaartix never runs your components.
   */
  react?: unknown;
}

export interface CreateTemplateOptions extends TemplateContentOptions {
  name: string;
  variables?: TemplateVariable[] | null;
}

export interface UpdateTemplateOptions extends TemplateContentOptions {
  name?: string;
  variables?: TemplateVariable[] | null;
}

export interface Template {
  id: string;
  name: string;
  status: 'draft' | 'published';
  from: string | null;
  replyTo: string[];
  subject: string | null;
  html: string | null;
  text: string | null;
  variables: Required<TemplateVariable>[];
  publishedAt: string | null;
  /** The version sends use. */
  publishedVersion: number | null;
  hasUnpublishedChanges: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateVersionSummary {
  version: number;
  subject: string | null;
  /** Whether sends use this version now. */
  current: boolean;
  restoredFrom: number | null;
  publishedAt: string;
  /** Who published it in the dashboard; null for an API key. */
  publishedBy: string | null;
}

export interface TemplateVersion extends TemplateVersionSummary {
  from: string | null;
  replyTo: string[];
  html: string | null;
  text: string | null;
  variables: Required<TemplateVariable>[];
}

export interface BroadcastContentOptions extends TemplateContentOptions {
  segmentId?: string | null;
  topicId?: string | null;
  previewText?: string | null;
}

export interface CreateBroadcastOptions extends BroadcastContentOptions {
  name: string;
  /** Start from this template's published version. Fields you pass win. */
  templateId?: string;
}

export interface UpdateBroadcastOptions extends BroadcastContentOptions {
  name?: string;
}

export type BroadcastStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'canceled' | 'failed';

export interface Broadcast {
  id: string;
  name: string;
  segmentId: string | null;
  topicId: string | null;
  from: string | null;
  replyTo: string[];
  subject: string | null;
  previewText: string | null;
  html: string | null;
  text: string | null;
  templateId: string | null;
  templateVersion: number | null;
  status: BroadcastStatus;
  scheduledAt: string | null;
  startedAt: string | null;
  sentAt: string | null;
  recipients: number;
  skipped: number;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BroadcastStats {
  recipients: number;
  skipped: number;
  sent: number;
  delivered: number;
  bounced: number;
  complained: number;
  suppressed: number;
  failed: number;
  opened: number;
  clicked: number;
  unsubscribed: number;
  links: { url: string; clicks: number }[];
}
