/**
 * Every GUID, field name and environment-derived value, in one file.
 *
 * ---------------------------------------------------------------------------
 * READ THIS BEFORE CHANGING ANYTHING HERE
 * ---------------------------------------------------------------------------
 * Values marked TODO_UNVERIFIED have NOT been checked against a real XM Cloud
 * instance. Nothing was invented: where the value was unknown it was left as
 * the literal string "TODO_UNVERIFIED" so that a bad call fails loudly and
 * obviously rather than silently writing to the wrong template.
 *
 * Every one of them has a matching entry in OPEN_QUESTIONS.md at the repo
 * root explaining what is needed and why. Fill them in via environment
 * variables - you should not need to edit this file to go live.
 *
 * `isUnverified()` below lets the UI warn the author instead of failing at
 * save time with an opaque GraphQL error.
 */

export const UNVERIFIED = "TODO_UNVERIFIED";

/** True when a constant is still a placeholder. */
export const isUnverified = (value: string): boolean =>
  value === UNVERIFIED || value.startsWith("TODO_");

// ---------------------------------------------------------------------------
// Data source selection
// ---------------------------------------------------------------------------

/** "mock" (default) or "marketplace". */
export const DATA_SOURCE_MODE =
  process.env.NEXT_PUBLIC_DATA_SOURCE === "marketplace" ? "marketplace" : "mock";

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

/**
 * The stock Sitecore Folder template. This one IS verified - it is a
 * well-known platform GUID and was supplied in the project brief. Used for
 * every intermediate {area}/{department}/{yyyy}/{MM}/{dd} folder.
 */
export const TEMPLATE_FOLDER = "{A87A00B1-E6DB-45AB-8B54-636FEC3B5523}";

/** InternalEvent : EventBase. See OPEN_QUESTIONS.md #1. */
export const TEMPLATE_INTERNAL_EVENT =
  process.env.NEXT_PUBLIC_TEMPLATE_INTERNAL_EVENT ?? UNVERIFIED;

/** ExternalEvent : EventBase. See OPEN_QUESTIONS.md #1. */
export const TEMPLATE_EXTERNAL_EVENT =
  process.env.NEXT_PUBLIC_TEMPLATE_EXTERNAL_EVENT ?? UNVERIFIED;

/** CalendarItem. Read-only, used to filter the Calendars branch query. */
export const TEMPLATE_CALENDAR_ITEM =
  process.env.NEXT_PUBLIC_TEMPLATE_CALENDAR_ITEM ?? UNVERIFIED;

/** Lower-case, brace- and dash-free, for comparing ids from mixed sources. */
export const normaliseGuid = (guid: string): string =>
  guid.replace(/[{}\-\s]/g, "").toLowerCase();

/** Wraps a bare GUID in braces. Idempotent. */
export const withBraces = (guid: string): string => {
  const trimmed = guid.trim();
  if (trimmed === "") return trimmed;
  return trimmed.startsWith("{") ? trimmed : `{${trimmed}}`;
};

/** Template id -> our EventType discriminator, for reading items back. */
export const templateIdToEventType = (
  templateId: string,
): "internal" | "external" | null => {
  const id = normaliseGuid(templateId);
  if (id === "") return null;
  if (id === normaliseGuid(TEMPLATE_INTERNAL_EVENT)) return "internal";
  if (id === normaliseGuid(TEMPLATE_EXTERNAL_EVENT)) return "external";
  return null;
};

// ---------------------------------------------------------------------------
// Tree layout
// ---------------------------------------------------------------------------

/**
 * The <Site> segment of /sitecore/content/<Site>/Data/Calendar/...
 * See OPEN_QUESTIONS.md #2.
 *
 * In mock mode this falls back to a stand-in so the path preview is
 * demonstrable - the mock's calendars and GUIDs are fictional too, and
 * nothing there is ever sent to Sitecore. In marketplace mode there is no
 * fallback: an unset site name stays TODO_UNVERIFIED, which blocks writes
 * rather than guessing at a real content path.
 *
 * "BallState" is a plausible-looking placeholder, NOT a confirmed value. The
 * real site name is still unknown - see OPEN_QUESTIONS.md #2 - and setting
 * NEXT_PUBLIC_SITE_NAME overrides this everywhere.
 */
export const MOCK_SITE_NAME = "BallState";

export const SITE_NAME =
  process.env.NEXT_PUBLIC_SITE_NAME ??
  (DATA_SOURCE_MODE === "mock" ? MOCK_SITE_NAME : UNVERIFIED);

export const CONTENT_ROOT = "/sitecore/content";

/** Writable. Everything this app creates lives under here and nowhere else. */
export const EVENTS_ROOT = `${CONTENT_ROOT}/${SITE_NAME}/Data/Calendar/Events`;

/** Read-only. */
export const CALENDARS_ROOT = `${CONTENT_ROOT}/${SITE_NAME}/Data/Calendar/Calendars`;

/** Read-only. */
export const TAXONOMY_ROOT = `${CONTENT_ROOT}/${SITE_NAME}/Data/Calendar/Taxonomy`;

export const TAXONOMY_BUCKETS = {
  areas: `${TAXONOMY_ROOT}/Areas`,
  categories: `${TAXONOMY_ROOT}/Categories`,
  venues: `${TAXONOMY_ROOT}/Venues`,
  series: `${TAXONOMY_ROOT}/Series`,
  statuses: `${TAXONOMY_ROOT}/Status`,
  /** See OPEN_QUESTIONS.md #3 - the brief lists a SeatingType droplink but
   *  does not say which taxonomy bucket backs it. Assumed sibling. */
  seatingTypes: `${TAXONOMY_ROOT}/SeatingType`,
} as const;

/**
 * Guard used by the write path. The brief is explicit that Calendars and
 * Taxonomy are read-only, so every create asserts its target first.
 *
 * This is a necessary check but not a sufficient one on its own: a prefix
 * test alone would accept "<root>/../..". The per-segment allowlist in
 * pathResolver.ensureFolderPath is what actually holds the boundary.
 */
export const isWritablePath = (path: string): boolean =>
  path.toLowerCase().startsWith(EVENTS_ROOT.toLowerCase());

// ---------------------------------------------------------------------------
// Field names
// ---------------------------------------------------------------------------

/**
 * Taken verbatim from the data model table in the project brief. These are
 * the field names sent in Authoring `fields: [{ name, value }]` pairs.
 *
 * Not marked TODO because the brief states them, but note they are display
 * names - if the Authoring API turns out to want the field's item id instead,
 * this is the one place to change. See OPEN_QUESTIONS.md #4.
 */
export const FIELD = {
  title: "Title",
  startDate: "StartDate",
  endDate: "EndDate",
  allDay: "AllDay",
  shortDescription: "ShortDescription",
  calendars: "Calendars",
  categories: "Categories",
  location: "Location",
  status: "Status",
  // InternalEvent
  department: "Department",
  contactEmail: "ContactEmail",
  // ExternalEvent
  heroImage: "HeroImage",
  fullDescription: "FullDescription",
  venue: "Venue",
  series: "Series",
  ticketsOnSaleDate: "TicketsOnSaleDate",
  ticketUrl: "TicketUrl",
  ticketPricing: "TicketPricing",
  seatingType: "SeatingType",
  // CalendarItem
  description: "Description",
  area: "Area",
  rssTitle: "RssTitle",
  showOnCalendarsPage: "ShowOnCalendarsPage",
} as const;

// ---------------------------------------------------------------------------
// Status droplink
// ---------------------------------------------------------------------------

/**
 * Status is a Droplink, so its stored value is the item id of the chosen
 * option - not the string "Draft". We do not know those three ids.
 * See OPEN_QUESTIONS.md #5.
 *
 * Reading is resilient: we match the *name* of the resolved taxonomy item
 * (see mappers.parseStatus) so lists render correctly even while these are
 * placeholders. Only writing is blocked.
 */
export const STATUS_ITEM_ID = {
  draft: process.env.NEXT_PUBLIC_STATUS_DRAFT_ID ?? UNVERIFIED,
  active: process.env.NEXT_PUBLIC_STATUS_ACTIVE_ID ?? UNVERIFIED,
  cancelled: process.env.NEXT_PUBLIC_STATUS_CANCELLED_ID ?? UNVERIFIED,
} as const;

// ---------------------------------------------------------------------------
// Language / database / publishing
// ---------------------------------------------------------------------------

export const LANGUAGE = process.env.NEXT_PUBLIC_LANGUAGE ?? "en";

/** Authoring writes and Edge Preview reads both target master. */
export const DATABASE = "master";

/** Publishing target, per the brief. */
export const PUBLISH_TARGET = "experienceedge";

// ---------------------------------------------------------------------------
// Configuration health
// ---------------------------------------------------------------------------

/**
 * Every placeholder that must be filled before the marketplace data source
 * can write. Surfaced in the UI as a banner rather than discovered at save.
 */
export const unverifiedConstants = (): string[] => {
  const checks: Array<[string, string]> = [
    // Checked against the raw env var, not SITE_NAME: the mock fallback must
    // not make an unconfigured marketplace deployment look configured.
    ["NEXT_PUBLIC_SITE_NAME", process.env.NEXT_PUBLIC_SITE_NAME ?? UNVERIFIED],
    ["NEXT_PUBLIC_TEMPLATE_INTERNAL_EVENT", TEMPLATE_INTERNAL_EVENT],
    ["NEXT_PUBLIC_TEMPLATE_EXTERNAL_EVENT", TEMPLATE_EXTERNAL_EVENT],
    ["NEXT_PUBLIC_TEMPLATE_CALENDAR_ITEM", TEMPLATE_CALENDAR_ITEM],
    ["NEXT_PUBLIC_STATUS_DRAFT_ID", STATUS_ITEM_ID.draft],
    ["NEXT_PUBLIC_STATUS_ACTIVE_ID", STATUS_ITEM_ID.active],
    ["NEXT_PUBLIC_STATUS_CANCELLED_ID", STATUS_ITEM_ID.cancelled],
  ];
  return checks.filter(([, value]) => isUnverified(value)).map(([name]) => name);
};
