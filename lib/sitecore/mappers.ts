/**
 * Conversions between our domain types and Sitecore's wire formats.
 *
 * Everything that knows about Sitecore's on-the-wire quirks lives here, so
 * that when a format turns out to be wrong there is exactly one place to fix.
 * See mappers.test.ts for the cases these are required to survive.
 */

import { EventStatus, EventType } from "./types";
import { STATUS_ITEM_ID, normaliseGuid, withBraces } from "./constants";

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

/**
 * Sitecore's Datetime wire format is ISO 8601 with the separators stripped:
 *
 *   2026-09-18T19:30:00.000Z  ->  20260918T193000Z
 *
 * Not ISO 8601, despite looking like it. Always UTC.
 */
export const toSitecoreDate = (d: Date): string => {
  if (Number.isNaN(d.getTime())) {
    throw new RangeError("toSitecoreDate received an invalid Date");
  }
  const iso = d.toISOString().replace(/[-:]/g, "");
  const withoutMillis = iso.split(".")[0] ?? iso;
  return `${withoutMillis}Z`;
};

/**
 * Inverse of toSitecoreDate.
 *
 * Tolerates the three shapes we have actually seen come back from Sitecore:
 *   20260918T193000Z      the documented compact form
 *   20260918T193000       the same without the trailing Z (assumed UTC)
 *   2026-09-18T19:30:00Z  real ISO, in case a field was written by another tool
 *
 * Returns null rather than an Invalid Date for empty or unparseable input,
 * because an unset Datetime field comes back as "" and that is not an error.
 */
export const fromSitecoreDate = (s: string): Date | null => {
  const value = s.trim();
  if (value === "") return null;

  // Already ISO-ish (contains a dash or a colon): let Date handle it.
  if (value.includes("-") || value.includes(":")) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/.exec(value);
  if (!match) return null;

  const [, year, month, day, hour, minute, second] = match;
  const parsed = new Date(
    Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
    ),
  );
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/** Zero-padded two-digit path segment. Never a month name, never unpadded. */
export const pad2 = (n: number): string => String(n).padStart(2, "0");

/**
 * The {yyyy}/{MM}/{dd} segments of the tree path, in UTC.
 *
 * UTC deliberately: StartDate is stored UTC, so deriving the folder from
 * local time would file an 8pm event on the wrong day for authors west of
 * Greenwich.
 */
export const toDateSegments = (d: Date): [string, string, string] => [
  String(d.getUTCFullYear()),
  pad2(d.getUTCMonth() + 1),
  pad2(d.getUTCDate()),
];

// ---------------------------------------------------------------------------
// Item names
// ---------------------------------------------------------------------------

/**
 * Nonspacing combining marks, stripped after an NFD normalise.
 *
 * `\p{Mn}` rather than a hardcoded U+0300–U+036F range: it covers marks
 * outside Latin too, so a title in a script we did not anticipate degrades
 * to something sensible instead of keeping stray combining characters.
 */
const COMBINING_MARKS = /\p{Mn}/gu;

/**
 * Turns a display title into a legal, collision-safe Sitecore item name.
 *
 * Strips accents (NFD then drop combining marks), drops anything that is not
 * alphanumeric or a space, collapses whitespace to dashes, lower-cases, and
 * truncates to 60 characters.
 *
 * The Date.now() base-36 suffix is deliberate and required: two events titled
 * "Midterm exam" in the same day folder must both save. Do not remove it in
 * the name of prettier URLs.
 */
export const toItemName = (title: string): string => {
  const slug = title
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 60);

  const suffix = Date.now().toString(36);

  // A title of "" or "!!!" slugs to nothing, which is not a legal item name.
  // Fall back to a stable prefix so the suffix still disambiguates.
  return slug === "" ? `event-${suffix}` : `${slug}-${suffix}`;
};

/**
 * Slug for a path segment (area, department). No timestamp - these are
 * folders, and a folder that changed name on every save would be useless.
 *
 * Guarantees output that pathResolver's segment allowlist accepts: leading
 * and trailing dashes are stripped, so an author typing "-physics" gets
 * "physics" rather than a save-time "refusing to create" error against a
 * path preview that looked fine. A value that slugs to nothing returns "",
 * which the form reports as a missing required field.
 */
export const toPathSegment = (value: string): string =>
  value
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .replace(/[^a-zA-Z0-9 -]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 60)
    // The slice can re-expose a trailing dash on a 61-character input.
    .replace(/-+$/g, "");

// ---------------------------------------------------------------------------
// Multilist
// ---------------------------------------------------------------------------

/**
 * Serialises a set of item ids for a Multilist field (Calendars, Categories).
 *
 * UNVERIFIED. Sitecore stores multilists as a pipe-delimited list of GUIDs,
 * but whether the Authoring API wants them braced, bare, upper or lower case
 * has not been confirmed against a real instance. See OPEN_QUESTIONS.md #6.
 *
 * This is the single place to fix when the real format is known - both data
 * sources and every field mapping route through it.
 */
export const serializeMultilist = (guids: string[]): string =>
  guids
    .map((g) => g.trim())
    .filter((g) => g !== "")
    .map(withBraces)
    .join("|");

/** Inverse of serializeMultilist. Tolerates pipes, commas and whitespace. */
export const parseMultilist = (value: string): string[] =>
  value
    .split(/[|,\s]+/)
    .map((g) => g.trim())
    .filter((g) => g !== "");

/**
 * Serialises a single item id for a Droplink field (Status, Venue, Series,
 * Area, SeatingType).
 *
 * Same uncertainty as the multilist - braced or bare is unconfirmed, so both
 * go through here. See OPEN_QUESTIONS.md #6.
 */
export const serializeDroplink = (guid: string): string =>
  guid.trim() === "" ? "" : withBraces(guid.trim());

// ---------------------------------------------------------------------------
// Checkbox
// ---------------------------------------------------------------------------

/** Sitecore checkboxes are "1" for checked and "" (not "0") for unchecked. */
export const toSitecoreCheckbox = (value: boolean): string => (value ? "1" : "");

export const fromSitecoreCheckbox = (value: string): boolean =>
  value.trim() === "1";

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

/**
 * Resolves a Status droplink value to our closed set.
 *
 * Tries the configured item ids first; if those are still placeholders it
 * falls back to matching the resolved option's display name, so that reads
 * work against a real instance before the ids in constants.ts are filled in.
 * Unknown values become "draft" - the safest default, since a draft is not
 * published and not shown as live.
 */
export const parseStatus = (
  rawValue: string,
  resolvedName?: string,
): EventStatus => {
  const id = normaliseGuid(rawValue);
  if (id !== "") {
    if (id === normaliseGuid(STATUS_ITEM_ID.draft)) return "draft";
    if (id === normaliseGuid(STATUS_ITEM_ID.active)) return "active";
    if (id === normaliseGuid(STATUS_ITEM_ID.cancelled)) return "cancelled";
  }

  const byName = (resolvedName ?? rawValue).trim().toLowerCase();
  if (byName === "active") return "active";
  if (byName === "cancelled" || byName === "canceled") return "cancelled";
  return "draft";
};

export const statusToItemId = (status: EventStatus): string =>
  STATUS_ITEM_ID[status];

export const STATUS_LABEL: Record<EventStatus, string> = {
  draft: "Draft",
  active: "Active",
  cancelled: "Cancelled",
};

export const EVENT_TYPE_LABEL: Record<EventType, string> = {
  internal: "Internal",
  external: "External",
};

// ---------------------------------------------------------------------------
// Rich text
// ---------------------------------------------------------------------------

/**
 * Serialises textarea content to simple paragraph HTML.
 *
 * There is no WYSIWYG in this app by design. Blank-line-separated blocks
 * become <p>, single newlines inside a block become <br />, and everything is
 * HTML-escaped first so that a paste from Word cannot inject markup.
 */
export const toParagraphHtml = (text: string): string => {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  return escaped
    .split(/\r?\n\s*\r?\n/)
    .map((block) => block.trim())
    .filter((block) => block !== "")
    .map((block) => `<p>${block.replace(/\r?\n/g, "<br />")}</p>`)
    .join("");
};

/** Inverse of toParagraphHtml, for loading an existing item back into the textarea. */
export const fromParagraphHtml = (html: string): string =>
  html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
    .replace(/<\/?p[^>]*>/gi, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------

/**
 * "Fri, Sep 18, 2026, 7:30 PM" or "Fri, Sep 18, 2026 · All day".
 *
 * en-US and 12-hour deliberately: the authors are US university staff.
 * Formatted in UTC to match how the dates are stored - see toDateSegments.
 */
export const formatEventWhen = (
  start: Date,
  end: Date,
  allDay: boolean,
): string => {
  const date = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "UTC",
  });

  if (allDay) {
    const sameDay = date.format(start) === date.format(end);
    return sameDay
      ? `${date.format(start)} · All day`
      : `${date.format(start)} – ${date.format(end)} · All day`;
  }

  const sameDay = date.format(start) === date.format(end);
  return sameDay
    ? `${date.format(start)}, ${time.format(start)}–${time.format(end)}`
    : `${date.format(start)}, ${time.format(start)} – ${date.format(end)}, ${time.format(end)}`;
};

/**
 * Date and time for <input type="datetime-local"> / <input type="date">,
 * in UTC so what the author types is what gets stored.
 */
export const toDateTimeLocalValue = (d: Date | null): string => {
  if (d === null || Number.isNaN(d.getTime())) return "";
  const [year, month, day] = toDateSegments(d);
  return `${year}-${month}-${day}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
};

export const toDateInputValue = (d: Date | null): string => {
  if (d === null || Number.isNaN(d.getTime())) return "";
  const [year, month, day] = toDateSegments(d);
  return `${year}-${month}-${day}`;
};

/**
 * Parses a datetime-local / date input value as UTC. Returns null when empty.
 *
 * Parsed explicitly rather than handed to `new Date(...)`: a bare
 * "2026-09-18T19:30" is interpreted in the browser's local zone, which would
 * shift every stored time by the author's offset.
 */
export const fromDateTimeLocalValue = (value: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value.trim());
  if (!match) return null;

  const [, year, month, day, hour, minute] = match;
  const parsed = new Date(
    Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour ?? 0),
      Number(minute ?? 0),
      0,
    ),
  );
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};
