/**
 * The single contract every Sitecore interaction goes through.
 *
 * Two implementations exist:
 *   - mockDataSource.ts        in-memory, seeded fixtures. What we develop against.
 *   - marketplaceDataSource.ts real Sitecore, via the Marketplace SDK.
 *
 * Selected by NEXT_PUBLIC_DATA_SOURCE (see ./dataSource.ts). Nothing in
 * components/ or app/ may import a concrete implementation directly.
 *
 * Note the deliberate absence of any delete operation. See README §Constraints.
 */

// ---------------------------------------------------------------------------
// Taxonomy and calendars (read-only to this app)
// ---------------------------------------------------------------------------

/** A single option in one of the Data/Calendar/Taxonomy buckets. */
export interface TaxonomyOption {
  itemId: string;
  name: string;
  /** Human-readable label. Falls back to `name` when the item has no Title. */
  title: string;
}

/** The Data/Calendar/Taxonomy branch, loaded once per session. */
export interface Taxonomy {
  areas: TaxonomyOption[];
  categories: TaxonomyOption[];
  venues: TaxonomyOption[];
  series: TaxonomyOption[];
  /** Draft / Active / Cancelled. */
  statuses: TaxonomyOption[];
  seatingTypes: TaxonomyOption[];
}

/**
 * A CalendarItem from Data/Calendar/Calendars/{area}/{department}.
 *
 * Events reference calendars through the Calendars multilist field. Calendars
 * are NOT ancestors of events - do not build anything that assumes they are.
 */
export interface CalendarItem {
  itemId: string;
  name: string;
  title: string;
  description: string;
  /** Taxonomy item id of the owning area (Droplink). */
  areaId: string;
  /** Path segment the calendar lives under, e.g. "academics". */
  area: string;
  /** Path segment the calendar lives under, e.g. "planetarium". */
  department: string;
  rssTitle: string;
  showOnCalendarsPage: boolean;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

/** Which concrete template an event uses. Fixed at creation time. */
export type EventType = "internal" | "external";

/** Values of the Status droplink, normalised to a closed set. */
export type EventStatus = "draft" | "active" | "cancelled";

/** Fields shared by both templates (the EventBase template). */
export interface EventBaseFields {
  title: string;
  /** UTC. When allDay is true the time component is 00:00. */
  startDate: Date;
  /** UTC. Must be at or after startDate. */
  endDate: Date;
  allDay: boolean;
  shortDescription: string;
  /** Calendar item ids. At least one is required. */
  calendarIds: string[];
  /** Taxonomy item ids. Optional. */
  categoryIds: string[];
  location: string;
  status: EventStatus;
}

/** Extra fields on the InternalEvent template. */
export interface InternalEventFields {
  department: string;
  contactEmail: string;
}

/**
 * Extra fields on the ExternalEvent template.
 *
 * heroImage is a plain text path in this POC - there is no media picker
 * available inside the iframe, so nothing here uploads or references a
 * media library item.
 */
export interface ExternalEventFields {
  heroImage: string;
  /** Simple paragraph HTML, serialised from a plain textarea. */
  fullDescription: string;
  venueId: string;
  seriesId: string;
  ticketsOnSaleDate: Date | null;
  ticketUrl: string;
  ticketPricing: string;
  seatingTypeId: string;
}

/**
 * What the form produces and what create/update consume.
 *
 * `area` and `department` are explicit form fields, not derived from the
 * selected calendars - they drive the tree path and nothing else.
 */
export interface EventInput extends EventBaseFields {
  type: EventType;
  /** Path segment, e.g. "academics". Lower-case, slug-safe. */
  area: string;
  /** Path segment, e.g. "planetarium". Lower-case, slug-safe. */
  department: string;
  internal: InternalEventFields;
  external: ExternalEventFields;
}

/** A row in the list screen. Deliberately lighter than EventDetail. */
export interface EventSummary {
  itemId: string;
  path: string;
  name: string;
  type: EventType;
  title: string;
  startDate: Date;
  endDate: Date;
  allDay: boolean;
  location: string;
  status: EventStatus;
  calendarIds: string[];
}

/** Everything the form needs to populate an existing event. */
export interface EventDetail extends EventInput {
  itemId: string;
  path: string;
  name: string;
}

// ---------------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------------

/**
 * The date-window / type / status chips from the list screen.
 *
 * `upcoming` is the default. Every window is evaluated against StartDate.
 */
export type DateWindow = "upcoming" | "next30" | "past" | "all";

export interface EventFilter {
  dateWindow: DateWindow;
  /** Narrow to one template. Undefined means both. */
  type?: EventType;
  /** Narrow to one status. Undefined means all three. */
  status?: EventStatus;
  /** Narrow to events referencing this calendar in their multilist. */
  calendarId?: string;
  /** How many rows to return. The list screen pages by growing this. */
  first: number;
  /** Opaque cursor from a previous page. Undefined starts at the beginning. */
  after?: string;
}

export interface EventPage {
  items: EventSummary[];
  /**
   * Total matching the filter server-side, which may exceed items.length.
   * The list screen shows this next to the loaded count so the bounded
   * search scope stays visible.
   */
  total: number;
  cursor?: string;
  hasMore: boolean;
}

// ---------------------------------------------------------------------------
// The contract
// ---------------------------------------------------------------------------

export interface CalendarDataSource {
  listCalendars(): Promise<CalendarItem[]>;
  listTaxonomy(): Promise<Taxonomy>;
  listEvents(filter: EventFilter): Promise<EventPage>;
  getEvent(itemId: string): Promise<EventDetail>;
  createEvent(input: EventInput): Promise<{ itemId: string; path: string }>;
  updateEvent(itemId: string, input: EventInput): Promise<void>;
  /** Fire and forget - the operationId is returned but never polled. */
  publishEvent(itemId: string): Promise<{ operationId: string }>;
  /** Resolves (creating as needed) the folder chain. Returns the parent itemId. */
  ensureFolderPath(segments: string[]): Promise<string>;
}

/**
 * Raised when a data source cannot complete a call. Carries a message that is
 * safe to render in the UI - the underlying error is kept in `cause`.
 */
export class DataSourceError extends Error {
  constructor(
    message: string,
    override readonly cause?: unknown,
  ) {
    super(message);
    this.name = "DataSourceError";
  }
}
