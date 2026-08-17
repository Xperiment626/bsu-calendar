/**
 * In-memory CalendarDataSource. This is what the UI is developed and tested
 * against, and every screen must be fully usable through it.
 *
 * It is not a stub: it enforces the same rules the real one has to (folder
 * resolution top-down, slug collision handling, at-least-one-calendar, the
 * write-path guard) so that a bug in the UI surfaces here rather than on
 * first contact with a real instance.
 *
 * State lives in module scope, so edits survive client-side navigation
 * between /events and /events/[id] but are lost on a full page reload. That
 * is intentional - the brief rules out localStorage and sessionStorage.
 */

import {
  CalendarDataSource,
  CalendarItem,
  DataSourceError,
  EventDetail,
  EventFilter,
  EventInput,
  EventPage,
  EventSummary,
  Taxonomy,
} from "./types";
import {
  MOCK_CALENDARS,
  MOCK_EVENTS,
  MOCK_FOLDER_PATHS,
  MOCK_NOW,
  MOCK_TAXONOMY,
} from "./fixtures";
import { EVENTS_ROOT, isWritablePath } from "./constants";
import { toItemName, toPathSegment } from "./mappers";
import {
  FolderCache,
  buildPathParts,
  ensureFolderPath as resolveFolderPath,
} from "./pathResolver";

/**
 * Simulated round-trip latency, so loading states are actually visible.
 *
 * Charged ONCE per public operation, never per internal step. An earlier
 * version also delayed each level of the folder walk, which meant a single
 * create chained nine sequential timers. Browsers clamp timers to ~1/second
 * in a hidden tab, so an author who switched tabs mid-save waited ~9 seconds
 * with nothing but a spinner - indistinguishable from a hang.
 */
const LATENCY_MS = 120;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Deep-ish clone so callers cannot mutate the store by holding a reference. */
const cloneEvent = (event: EventDetail): EventDetail => ({
  ...event,
  startDate: new Date(event.startDate),
  endDate: new Date(event.endDate),
  calendarIds: [...event.calendarIds],
  categoryIds: [...event.categoryIds],
  internal: { ...event.internal },
  external: {
    ...event.external,
    ticketsOnSaleDate:
      event.external.ticketsOnSaleDate === null
        ? null
        : new Date(event.external.ticketsOnSaleDate),
  },
});

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

interface MockStore {
  events: EventDetail[];
  /** Lower-cased path -> folder item id. */
  folders: Map<string, string>;
  publishCount: number;
  createdCount: number;
}

let store: MockStore | null = null;
let folderCache = new FolderCache();

const getStore = (): MockStore => {
  if (store === null) {
    const folders = new Map<string, string>();
    for (const [index, path] of MOCK_FOLDER_PATHS.entries()) {
      folders.set(
        path.toLowerCase(),
        `{fldr0000-0000-4000-8000-${String(index).padStart(12, "0")}}`,
      );
    }
    store = {
      events: MOCK_EVENTS.map(cloneEvent),
      folders,
      publishCount: 0,
      createdCount: 0,
    };
  }
  return store;
};

/**
 * Test hook - resets the store to its seeded state.
 *
 * The folder cache is replaced rather than cleared: it holds ids from the
 * previous store, and a stale cache hit would hand back an id that no longer
 * exists in the new one.
 */
export const __resetMockStore = (): void => {
  store = null;
  folderCache = new FolderCache();
};

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------

/**
 * "Now" for the mock is the fixture anchor, not the wall clock, so the
 * upcoming/past split stays stable and reviewable.
 */
export const mockNow = (): Date => new Date(MOCK_NOW);

const matchesFilter = (event: EventSummary, filter: EventFilter): boolean => {
  const now = mockNow();

  switch (filter.dateWindow) {
    case "upcoming":
      if (event.startDate < now) return false;
      break;
    case "next30": {
      const horizon = new Date(now);
      horizon.setUTCDate(horizon.getUTCDate() + 30);
      if (event.startDate < now || event.startDate > horizon) return false;
      break;
    }
    case "past":
      if (event.startDate >= now) return false;
      break;
    case "all":
      break;
  }

  if (filter.type !== undefined && event.type !== filter.type) return false;
  if (filter.status !== undefined && event.status !== filter.status) return false;
  if (
    filter.calendarId !== undefined &&
    !event.calendarIds.includes(filter.calendarId)
  ) {
    return false;
  }

  return true;
};

const toSummary = (event: EventDetail): EventSummary => ({
  itemId: event.itemId,
  path: event.path,
  name: event.name,
  type: event.type,
  title: event.title,
  startDate: new Date(event.startDate),
  endDate: new Date(event.endDate),
  allDay: event.allDay,
  location: event.location,
  status: event.status,
  calendarIds: [...event.calendarIds],
});

// ---------------------------------------------------------------------------
// Validation shared with the real data source
// ---------------------------------------------------------------------------

/**
 * The invariants a data source must refuse to violate, regardless of what
 * the form allowed through. Exported so marketplaceDataSource applies the
 * identical checks.
 */
export const assertValidInput = (input: EventInput): void => {
  if (input.title.trim() === "") {
    throw new DataSourceError("An event needs a title.");
  }
  if (Number.isNaN(input.startDate.getTime())) {
    throw new DataSourceError("An event needs a valid start date.");
  }
  if (input.endDate < input.startDate) {
    throw new DataSourceError("The end date must be at or after the start date.");
  }
  if (input.calendarIds.length === 0) {
    throw new DataSourceError("An event must belong to at least one calendar.");
  }
  if (toPathSegment(input.area) === "") {
    throw new DataSourceError("An area is required - it forms part of the path.");
  }
  if (toPathSegment(input.department) === "") {
    throw new DataSourceError(
      "A department is required - it forms part of the path.",
    );
  }
  if (input.type === "external" && input.external.ticketUrl.trim() !== "") {
    try {
      new URL(input.external.ticketUrl.trim());
    } catch {
      throw new DataSourceError("The ticket URL is not a valid URL.");
    }
  }
};

// ---------------------------------------------------------------------------
// The data source
// ---------------------------------------------------------------------------

export class MockDataSource implements CalendarDataSource {
  async listCalendars(): Promise<CalendarItem[]> {
    await delay(LATENCY_MS);
    return MOCK_CALENDARS.map((c) => ({ ...c }));
  }

  async listTaxonomy(): Promise<Taxonomy> {
    await delay(LATENCY_MS);
    return {
      areas: [...MOCK_TAXONOMY.areas],
      categories: [...MOCK_TAXONOMY.categories],
      venues: [...MOCK_TAXONOMY.venues],
      series: [...MOCK_TAXONOMY.series],
      statuses: [...MOCK_TAXONOMY.statuses],
      seatingTypes: [...MOCK_TAXONOMY.seatingTypes],
    };
  }

  async listEvents(filter: EventFilter): Promise<EventPage> {
    await delay(LATENCY_MS);

    const all = getStore()
      .events.map(toSummary)
      .filter((event) => matchesFilter(event, filter));

    // Past reads newest-first; everything else reads soonest-first.
    all.sort((a, b) =>
      filter.dateWindow === "past"
        ? b.startDate.getTime() - a.startDate.getTime()
        : a.startDate.getTime() - b.startDate.getTime(),
    );

    const parsed =
      filter.after === undefined ? 0 : Number.parseInt(filter.after, 10);
    const start = Number.isNaN(parsed) ? 0 : parsed;
    const items = all.slice(start, start + filter.first);
    const nextOffset = start + items.length;

    return {
      items,
      total: all.length,
      cursor: nextOffset < all.length ? String(nextOffset) : undefined,
      hasMore: nextOffset < all.length,
    };
  }

  async getEvent(itemId: string): Promise<EventDetail> {
    await delay(LATENCY_MS);
    const found = getStore().events.find((e) => e.itemId === itemId);
    if (found === undefined) {
      throw new DataSourceError(`No event found with id ${itemId}.`);
    }
    return cloneEvent(found);
  }

  async createEvent(input: EventInput): Promise<{ itemId: string; path: string }> {
    assertValidInput(input);
    await delay(LATENCY_MS);

    const parts = buildPathParts(input.area, input.department, input.startDate);
    const segments = [
      parts.area,
      parts.department,
      parts.year,
      parts.month,
      parts.day,
    ];

    // Resolve (and create) the folder chain exactly as the real one does.
    await this.ensureFolderPath(segments);

    const name = toItemName(input.title);
    const parentPath = `${EVENTS_ROOT}/${segments.join("/")}`;
    const path = `${parentPath}/${name}`;

    if (!isWritablePath(path)) {
      throw new DataSourceError(
        `Refusing to write outside the Events branch: ${path}`,
      );
    }

    // The timestamp suffix should make this impossible, but if two saves land
    // in the same millisecond we would silently overwrite. Fail loudly instead.
    const current = getStore();
    if (current.events.some((e) => e.path.toLowerCase() === path.toLowerCase())) {
      throw new DataSourceError(
        `An item already exists at ${path}. Try saving again.`,
      );
    }

    current.createdCount += 1;
    const itemId = `{evtnew${current.createdCount
      .toString(16)
      .padStart(2, "0")}-0000-4000-8000-${String(current.events.length + 1).padStart(
      12,
      "0",
    )}}`;

    current.events.push({ ...input, itemId, path, name });

    return { itemId, path };
  }

  async updateEvent(itemId: string, input: EventInput): Promise<void> {
    assertValidInput(input);
    await delay(LATENCY_MS);

    const current = getStore();
    const index = current.events.findIndex((e) => e.itemId === itemId);
    if (index === -1) {
      throw new DataSourceError(`No event found with id ${itemId}.`);
    }

    const existing = current.events[index];
    if (existing === undefined) {
      throw new DataSourceError(`No event found with id ${itemId}.`);
    }

    // The template is fixed at creation. The form disables the toggle in edit
    // mode; this is the backstop for that rule.
    if (existing.type !== input.type) {
      throw new DataSourceError(
        "An event's type cannot be changed after it is created.",
      );
    }

    // Updates change fields in place. They do not move the item, even when
    // the start date moves it out of its {yyyy}/{MM}/{dd} folder - moving is
    // not something this app does.
    current.events[index] = {
      ...input,
      itemId: existing.itemId,
      path: existing.path,
      name: existing.name,
    };
  }

  async publishEvent(itemId: string): Promise<{ operationId: string }> {
    await delay(LATENCY_MS);

    const current = getStore();
    if (!current.events.some((e) => e.itemId === itemId)) {
      throw new DataSourceError(`No event found with id ${itemId}.`);
    }

    current.publishCount += 1;
    // Shaped like a real one: "<guid>;<target>". Fire and forget - never polled.
    return {
      operationId: `mock-operation-${current.publishCount};experienceedge`,
    };
  }

  async ensureFolderPath(segments: string[]): Promise<string> {
    const current = getStore();

    // No per-step delay here. The walk is six levels deep, and charging
    // latency to each one turns a save into a chain of timers - see the note
    // on LATENCY_MS. Callers already pay one delay for the operation.
    return resolveFolderPath(
      {
        getItemIdByPath: async (path) =>
          current.folders.get(path.toLowerCase()) ?? null,
        createFolder: async (_parentId, _name, _templateId, path) => {
          const id = `{fldrnew0-0000-4000-8000-${String(
            current.folders.size + 1,
          ).padStart(12, "0")}}`;
          current.folders.set(path.toLowerCase(), id);
          return id;
        },
      },
      folderCache,
      segments,
    );
  }
}
