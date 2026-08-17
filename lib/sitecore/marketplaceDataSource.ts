/**
 * The real CalendarDataSource, talking to XM Cloud through the Marketplace SDK.
 *
 * ---------------------------------------------------------------------------
 * STATUS: WRITTEN IN FULL, NOT YET VERIFIED AGAINST A LIVE INSTANCE
 * ---------------------------------------------------------------------------
 * This was built without access to an XM Cloud environment. The transport is
 * grounded - the SDK's own type definitions and Sitecore's published API
 * examples were read rather than guessed - but the parts that depend on this
 * university's specific templates (template GUIDs, the multilist wire format,
 * Status droplink ids) are placeholders. Every one is listed in
 * OPEN_QUESTIONS.md.
 *
 * Expect the first run against a real instance to need adjustment. The
 * failure modes are deliberately loud: unverified constants are checked
 * up-front so you get a clear message instead of a GraphQL error about a
 * malformed GUID.
 *
 * Two channels, both via client.mutate:
 *   reads   xmc.preview.graphql    Edge Preview, queries master, sees drafts
 *   writes  xmc.authoring.graphql  Authoring API
 *
 * Note the call shape. `body` nests INSIDE `params`:
 *
 *     client.mutate("xmc.authoring.graphql", {
 *       params: { query: { sitecoreContextId }, body: { query, variables } },
 *     })
 *
 * ClientSDK.mutate destructures only { onSuccess, onError, params, timeoutMs }
 * from its options, so a top-level `body` is silently dropped and the request
 * goes out with no query at all. Sitecore's own documentation shows the
 * nested form.
 */

import type { ClientSDK } from "@sitecore-marketplace-sdk/client";

import {
  CalendarDataSource,
  CalendarItem,
  DataSourceError,
  EventDetail,
  EventFilter,
  EventInput,
  EventPage,
  EventSummary,
  EventType,
  Taxonomy,
  TaxonomyOption,
} from "./types";
import {
  CALENDARS_ROOT,
  DATABASE,
  EVENTS_ROOT,
  FIELD,
  LANGUAGE,
  PUBLISH_TARGET,
  TAXONOMY_BUCKETS,
  TEMPLATE_EXTERNAL_EVENT,
  TEMPLATE_FOLDER,
  TEMPLATE_INTERNAL_EVENT,
  isUnverified,
  isWritablePath,
  normaliseGuid,
  templateIdToEventType,
  unverifiedConstants,
} from "./constants";
import {
  fromParagraphHtml,
  fromSitecoreCheckbox,
  fromSitecoreDate,
  parseMultilist,
  parseStatus,
  serializeDroplink,
  serializeMultilist,
  statusToItemId,
  toItemName,
  toParagraphHtml,
  toSitecoreCheckbox,
  toSitecoreDate,
} from "./mappers";
import {
  GET_EVENT,
  GET_ITEM_ID_BY_PATH,
  LIST_CALENDARS,
  LIST_TAXONOMY_BUCKET,
  SEARCH_EVENTS,
  SearchClause,
  buildEventSearchWhere,
} from "./queries";
import {
  CREATE_FOLDER,
  CREATE_ITEM,
  CreateItemVariables,
  FieldValueInput,
  PUBLISH_ITEM,
  PublishItemVariables,
  UPDATE_ITEM,
  UpdateFieldValueInput,
  UpdateItemVariables,
} from "./mutations";
import {
  FolderCache,
  buildPathParts,
  ensureFolderPath as resolveFolderPath,
} from "./pathResolver";
import { assertValidInput } from "./mockDataSource";

// ---------------------------------------------------------------------------
// GraphQL plumbing
// ---------------------------------------------------------------------------

interface GraphQLEnvelope {
  data?: Record<string, unknown> | null;
  errors?: Array<{ message?: string; path?: string[] }>;
}

/** A raw { name, value } field pair as it comes back from either endpoint. */
interface RawField {
  name?: string;
  value?: string;
}

interface RawItem {
  id?: string;
  itemId?: string;
  name?: string;
  path?: string;
  hasChildren?: boolean;
  template?: { id?: string; templateId?: string; name?: string };
  fields?: RawField[] | { nodes?: RawField[] };
  children?: { results?: RawItem[] };
}

/** Normalises the two field projections (bare array vs `nodes`) into a Map. */
const fieldMap = (item: RawItem | null | undefined): Map<string, string> => {
  const raw = item?.fields;
  const list = Array.isArray(raw) ? raw : (raw?.nodes ?? []);
  const map = new Map<string, string>();
  for (const field of list) {
    if (typeof field?.name === "string") {
      // Field names are matched case-insensitively: the Preview and Authoring
      // endpoints do not agree on casing for the same field.
      map.set(field.name.toLowerCase(), field.value ?? "");
    }
  }
  return map;
};

const readField = (fields: Map<string, string>, name: string): string =>
  fields.get(name.toLowerCase()) ?? "";

const itemId = (item: RawItem | null | undefined): string =>
  item?.itemId ?? item?.id ?? "";

const templateId = (item: RawItem | null | undefined): string =>
  item?.template?.templateId ?? item?.template?.id ?? "";

export class MarketplaceDataSource implements CalendarDataSource {
  private readonly folderCache = new FolderCache();

  /** Calendars and taxonomy are immutable to this app - fetch once per session. */
  private calendarsPromise: Promise<CalendarItem[]> | null = null;
  private taxonomyPromise: Promise<Taxonomy> | null = null;

  constructor(
    private readonly client: ClientSDK,
    private readonly sitecoreContextId: string,
  ) {
    if (sitecoreContextId === "") {
      throw new DataSourceError(
        "No Sitecore context id. The app cannot talk to XM Cloud without one.",
      );
    }
  }

  // -------------------------------------------------------------------------
  // Transport
  // -------------------------------------------------------------------------

  private async execute(
    key: "xmc.authoring.graphql" | "xmc.preview.graphql",
    query: string,
    variables: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    let response: unknown;

    try {
      response = await this.client.mutate(key, {
        params: {
          query: { sitecoreContextId: this.sitecoreContextId },
          // Nested inside params, not a sibling of it. See the file header.
          body: { query, variables },
        },
      });
    } catch (cause) {
      throw new DataSourceError(
        `Sitecore request failed (${key}). ${
          cause instanceof Error ? cause.message : "Unknown transport error."
        }`,
        cause,
      );
    }

    // The SDK hands back the fetch-layer result; the GraphQL envelope may be
    // at the top level or under `data` depending on the transport.
    const outer = response as GraphQLEnvelope | undefined;
    const envelope = (
      response !== null && typeof response === "object" && "data" in response
        ? (response as { data?: unknown }).data
        : response
    ) as GraphQLEnvelope | undefined;

    const errors = envelope?.errors ?? outer?.errors;
    if (errors !== undefined && errors.length > 0) {
      const message = errors
        .map((e) => e.message ?? "Unknown GraphQL error")
        .join("; ");
      throw new DataSourceError(`Sitecore rejected the request: ${message}`);
    }

    const payload = envelope?.data ?? outer?.data;
    if (payload === null || payload === undefined) {
      throw new DataSourceError(
        `Sitecore returned no data for ${key}. The query may not match the schema.`,
      );
    }
    return payload as Record<string, unknown>;
  }

  private read(
    query: string,
    variables: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return this.execute("xmc.preview.graphql", query, variables);
  }

  private write(
    query: string,
    variables: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return this.execute("xmc.authoring.graphql", query, variables);
  }

  /**
   * Refuses to attempt a write while template ids are still placeholders.
   *
   * Without this the first save produces an opaque GraphQL error about an
   * invalid GUID, which tells the author nothing.
   */
  private assertConfigured(): void {
    const missing = unverifiedConstants();
    if (missing.length > 0) {
      throw new DataSourceError(
        `This app is not fully configured yet. Set ${missing.join(", ")} ` +
          `before saving to Sitecore. See OPEN_QUESTIONS.md.`,
      );
    }
  }

  // -------------------------------------------------------------------------
  // Calendars and taxonomy
  // -------------------------------------------------------------------------

  async listCalendars(): Promise<CalendarItem[]> {
    this.calendarsPromise ??= this.fetchCalendars().catch((error: unknown) => {
      // Do not cache a failure - a transient error should be retryable.
      this.calendarsPromise = null;
      throw error;
    });
    return this.calendarsPromise;
  }

  private async fetchCalendars(): Promise<CalendarItem[]> {
    const data = await this.read(LIST_CALENDARS, {
      path: CALENDARS_ROOT,
      language: LANGUAGE,
    });

    const root = data["item"] as RawItem | null;
    if (root === null || root === undefined) {
      throw new DataSourceError(
        `No Calendars branch at ${CALENDARS_ROOT}. Check NEXT_PUBLIC_SITE_NAME.`,
      );
    }

    const calendars: CalendarItem[] = [];

    // Calendars/{area}/{department}
    for (const areaFolder of root.children?.results ?? []) {
      const area = (areaFolder.name ?? "").toLowerCase();

      for (const calendar of areaFolder.children?.results ?? []) {
        const fields = fieldMap(calendar);
        const department = (calendar.name ?? "").toLowerCase();

        calendars.push({
          itemId: itemId(calendar),
          name: calendar.name ?? "",
          title: readField(fields, FIELD.title) || (calendar.name ?? ""),
          description: readField(fields, FIELD.description),
          areaId: readField(fields, FIELD.area),
          area,
          department,
          rssTitle: readField(fields, FIELD.rssTitle),
          showOnCalendarsPage: fromSitecoreCheckbox(
            readField(fields, FIELD.showOnCalendarsPage),
          ),
        });
      }
    }

    calendars.sort(
      (a, b) => a.area.localeCompare(b.area) || a.title.localeCompare(b.title),
    );
    return calendars;
  }

  async listTaxonomy(): Promise<Taxonomy> {
    this.taxonomyPromise ??= this.fetchTaxonomy().catch((error: unknown) => {
      this.taxonomyPromise = null;
      throw error;
    });
    return this.taxonomyPromise;
  }

  private async fetchTaxonomy(): Promise<Taxonomy> {
    // Six small parallel queries beat one deep document that needs reshaping.
    const [areas, categories, venues, series, statuses, seatingTypes] =
      await Promise.all([
        this.fetchTaxonomyBucket(TAXONOMY_BUCKETS.areas),
        this.fetchTaxonomyBucket(TAXONOMY_BUCKETS.categories),
        this.fetchTaxonomyBucket(TAXONOMY_BUCKETS.venues),
        this.fetchTaxonomyBucket(TAXONOMY_BUCKETS.series),
        this.fetchTaxonomyBucket(TAXONOMY_BUCKETS.statuses),
        this.fetchTaxonomyBucket(TAXONOMY_BUCKETS.seatingTypes),
      ]);

    return { areas, categories, venues, series, statuses, seatingTypes };
  }

  private async fetchTaxonomyBucket(path: string): Promise<TaxonomyOption[]> {
    const data = await this.read(LIST_TAXONOMY_BUCKET, {
      path,
      language: LANGUAGE,
    });

    const root = data["item"] as RawItem | null;
    // A missing bucket is not fatal - SeatingType in particular is an assumed
    // location. Return empty and let the form render an empty select.
    if (root === null || root === undefined) return [];

    return (root.children?.results ?? []).map((child) => {
      const fields = fieldMap(child);
      return {
        itemId: itemId(child),
        name: child.name ?? "",
        title: readField(fields, FIELD.title) || (child.name ?? ""),
      };
    });
  }

  // -------------------------------------------------------------------------
  // Reading events
  // -------------------------------------------------------------------------

  async listEvents(filter: EventFilter): Promise<EventPage> {
    const clauses: SearchClause[] = [
      { name: "_path", value: normaliseGuid(EVENTS_ROOT), operator: "EQ" },
      { name: "_language", value: LANGUAGE, operator: "EQ" },
    ];

    // Template facet. Without configured template ids we cannot narrow by
    // type, so the filter is applied client-side further down instead.
    const templateFilter = this.templateClause(filter.type);
    if (templateFilter !== null) clauses.push(templateFilter);

    for (const clause of this.dateClauses(filter)) clauses.push(clause);

    const data = await this.read(SEARCH_EVENTS, {
      where: buildEventSearchWhere(clauses),
      first: filter.first,
      after: filter.after ?? null,
    });

    const search = data["search"] as
      | {
          total?: number;
          pageInfo?: { endCursor?: string; hasNext?: boolean };
          results?: RawItem[];
        }
      | undefined;

    const summaries = (search?.results ?? [])
      .map((item) => this.toSummary(item))
      .filter((item): item is EventSummary => item !== null)
      // Status and calendar are not reliably facetable, so they are applied
      // over the loaded window - the same bounded scope the UI advertises.
      .filter((item) => filter.status === undefined || item.status === filter.status)
      .filter(
        (item) =>
          filter.calendarId === undefined ||
          item.calendarIds.some(
            (id) => normaliseGuid(id) === normaliseGuid(filter.calendarId ?? ""),
          ),
      )
      .filter((item) => filter.type === undefined || item.type === filter.type);

    return {
      items: summaries,
      total: search?.total ?? summaries.length,
      cursor: search?.pageInfo?.endCursor,
      hasMore: search?.pageInfo?.hasNext ?? false,
    };
  }

  /** Narrows the search to one template, when the ids are configured. */
  private templateClause(type: EventType | undefined): SearchClause | null {
    if (type === "internal" && !isUnverified(TEMPLATE_INTERNAL_EVENT)) {
      return {
        name: "_templates",
        value: normaliseGuid(TEMPLATE_INTERNAL_EVENT),
        operator: "EQ",
      };
    }
    if (type === "external" && !isUnverified(TEMPLATE_EXTERNAL_EVENT)) {
      return {
        name: "_templates",
        value: normaliseGuid(TEMPLATE_EXTERNAL_EVENT),
        operator: "EQ",
      };
    }
    return null;
  }

  /**
   * Date-window clauses.
   *
   * The compact Sitecore datetime is fixed-width UTC, so it sorts
   * lexicographically in chronological order and GTE/LTE on the raw string
   * is a correct date comparison.
   */
  private dateClauses(filter: EventFilter): SearchClause[] {
    const now = new Date();
    const field = FIELD.startDate.toLowerCase();

    switch (filter.dateWindow) {
      case "upcoming":
        return [{ name: field, value: toSitecoreDate(now), operator: "GTE" }];
      case "next30": {
        const horizon = new Date(now);
        horizon.setUTCDate(horizon.getUTCDate() + 30);
        return [
          { name: field, value: toSitecoreDate(now), operator: "GTE" },
          { name: field, value: toSitecoreDate(horizon), operator: "LTE" },
        ];
      }
      case "past":
        return [{ name: field, value: toSitecoreDate(now), operator: "LT" }];
      case "all":
        return [];
    }
  }

  /** Maps a raw search hit to a list row. Returns null for non-event items. */
  private toSummary(item: RawItem): EventSummary | null {
    const type = this.resolveType(item);
    if (type === null) return null;

    const fields = fieldMap(item);
    const startDate = fromSitecoreDate(readField(fields, FIELD.startDate));
    if (startDate === null) return null;

    const endDate =
      fromSitecoreDate(readField(fields, FIELD.endDate)) ?? startDate;

    return {
      itemId: itemId(item),
      path: item.path ?? "",
      name: item.name ?? "",
      type,
      title: readField(fields, FIELD.title) || (item.name ?? "Untitled"),
      startDate,
      endDate,
      allDay: fromSitecoreCheckbox(readField(fields, FIELD.allDay)),
      location: readField(fields, FIELD.location),
      status: parseStatus(readField(fields, FIELD.status)),
      calendarIds: parseMultilist(readField(fields, FIELD.calendars)),
    };
  }

  /**
   * Works out which template an item uses.
   *
   * Prefers the configured template ids; falls back to the template's name so
   * that reading works before the GUIDs in constants.ts are filled in.
   */
  private resolveType(item: RawItem): EventType | null {
    const byId = templateIdToEventType(templateId(item));
    if (byId !== null) return byId;

    const name = (item.template?.name ?? "").toLowerCase();
    if (name.includes("internal")) return "internal";
    if (name.includes("external")) return "external";
    return null;
  }

  async getEvent(id: string): Promise<EventDetail> {
    // `path` accepts an item id as well as a tree path.
    const data = await this.read(GET_EVENT, { path: id, language: LANGUAGE });

    const item = data["item"] as RawItem | null;
    if (item === null || item === undefined) {
      throw new DataSourceError(`No event found with id ${id}.`);
    }

    const type = this.resolveType(item);
    if (type === null) {
      throw new DataSourceError(
        `Item ${id} is not an event - it uses template "${
          item.template?.name ?? "unknown"
        }".`,
      );
    }

    const fields = fieldMap(item);
    const path = item.path ?? "";
    const startDate =
      fromSitecoreDate(readField(fields, FIELD.startDate)) ?? new Date();
    const endDate = fromSitecoreDate(readField(fields, FIELD.endDate)) ?? startDate;

    // Area and department are read back off the path rather than a field:
    // they are path components, and the path is the source of truth for
    // where the item actually lives.
    const [area, department] = this.pathToAreaDepartment(path);

    return {
      itemId: itemId(item),
      path,
      name: item.name ?? "",
      type,
      title: readField(fields, FIELD.title),
      startDate,
      endDate,
      allDay: fromSitecoreCheckbox(readField(fields, FIELD.allDay)),
      shortDescription: readField(fields, FIELD.shortDescription),
      calendarIds: parseMultilist(readField(fields, FIELD.calendars)),
      categoryIds: parseMultilist(readField(fields, FIELD.categories)),
      location: readField(fields, FIELD.location),
      status: parseStatus(readField(fields, FIELD.status)),
      area,
      department,
      internal: {
        department: readField(fields, FIELD.department),
        contactEmail: readField(fields, FIELD.contactEmail),
      },
      external: {
        heroImage: readField(fields, FIELD.heroImage),
        fullDescription: fromParagraphHtml(
          readField(fields, FIELD.fullDescription),
        ),
        venueId: readField(fields, FIELD.venue),
        seriesId: readField(fields, FIELD.series),
        ticketsOnSaleDate: fromSitecoreDate(
          readField(fields, FIELD.ticketsOnSaleDate),
        ),
        ticketUrl: readField(fields, FIELD.ticketUrl),
        ticketPricing: readField(fields, FIELD.ticketPricing),
        seatingTypeId: readField(fields, FIELD.seatingType),
      },
    };
  }

  /** Events/{area}/{department}/{yyyy}/{MM}/{dd}/{slug} -> [area, department]. */
  private pathToAreaDepartment(path: string): [string, string] {
    if (!path.toLowerCase().startsWith(EVENTS_ROOT.toLowerCase())) {
      return ["", ""];
    }
    const segments = path.slice(EVENTS_ROOT.length + 1).split("/");
    return [segments[0] ?? "", segments[1] ?? ""];
  }

  // -------------------------------------------------------------------------
  // Field mapping for writes
  // -------------------------------------------------------------------------

  /**
   * Turns an EventInput into Authoring field pairs.
   *
   * Only fields this app owns are sent. Fields on the template that the form
   * does not surface are left alone.
   */
  private toFields(input: EventInput): FieldValueInput[] {
    // An all-day event stores midnight, whatever the form's time inputs held.
    const start = new Date(input.startDate);
    const end = new Date(input.endDate);
    if (input.allDay) {
      start.setUTCHours(0, 0, 0, 0);
      end.setUTCHours(0, 0, 0, 0);
    }

    const fields: FieldValueInput[] = [
      { name: FIELD.title, value: input.title.trim() },
      { name: FIELD.startDate, value: toSitecoreDate(start) },
      { name: FIELD.endDate, value: toSitecoreDate(end) },
      { name: FIELD.allDay, value: toSitecoreCheckbox(input.allDay) },
      { name: FIELD.shortDescription, value: input.shortDescription },
      { name: FIELD.calendars, value: serializeMultilist(input.calendarIds) },
      { name: FIELD.categories, value: serializeMultilist(input.categoryIds) },
      { name: FIELD.location, value: input.location },
      {
        name: FIELD.status,
        value: serializeDroplink(statusToItemId(input.status)),
      },
    ];

    if (input.type === "internal") {
      fields.push(
        { name: FIELD.department, value: input.internal.department },
        { name: FIELD.contactEmail, value: input.internal.contactEmail },
      );
    } else {
      const onSale = input.external.ticketsOnSaleDate;
      fields.push(
        { name: FIELD.heroImage, value: input.external.heroImage },
        {
          name: FIELD.fullDescription,
          // The textarea holds plain text; Sitecore stores paragraph HTML.
          value: toParagraphHtml(input.external.fullDescription),
        },
        { name: FIELD.venue, value: serializeDroplink(input.external.venueId) },
        { name: FIELD.series, value: serializeDroplink(input.external.seriesId) },
        {
          name: FIELD.ticketsOnSaleDate,
          value: onSale === null ? "" : toSitecoreDate(onSale),
        },
        { name: FIELD.ticketUrl, value: input.external.ticketUrl.trim() },
        { name: FIELD.ticketPricing, value: input.external.ticketPricing },
        {
          name: FIELD.seatingType,
          value: serializeDroplink(input.external.seatingTypeId),
        },
      );
    }

    return fields;
  }

  // -------------------------------------------------------------------------
  // Writing
  // -------------------------------------------------------------------------

  async createEvent(input: EventInput): Promise<{ itemId: string; path: string }> {
    assertValidInput(input);
    this.assertConfigured();

    const parts = buildPathParts(input.area, input.department, input.startDate);
    const segments = [
      parts.area,
      parts.department,
      parts.year,
      parts.month,
      parts.day,
    ];

    const parentId = await this.ensureFolderPath(segments);

    const name = toItemName(input.title);
    const path = `${EVENTS_ROOT}/${segments.join("/")}/${name}`;

    if (!isWritablePath(path)) {
      throw new DataSourceError(
        `Refusing to write outside the Events branch: ${path}`,
      );
    }

    const variables: CreateItemVariables = {
      input: {
        name,
        templateId:
          input.type === "internal"
            ? TEMPLATE_INTERNAL_EVENT
            : TEMPLATE_EXTERNAL_EVENT,
        parent: parentId,
        language: LANGUAGE,
        fields: this.toFields(input),
      },
    };

    const data = await this.write(
      CREATE_ITEM,
      variables as unknown as Record<string, unknown>,
    );
    const created = (data["createItem"] as { item?: RawItem } | undefined)?.item;

    if (created === undefined || itemId(created) === "") {
      throw new DataSourceError(
        "Sitecore accepted the request but returned no item. The event may not have been created.",
      );
    }

    return { itemId: itemId(created), path: created.path ?? path };
  }

  async updateEvent(id: string, input: EventInput): Promise<void> {
    assertValidInput(input);
    this.assertConfigured();

    const variables: UpdateItemVariables = {
      input: {
        itemId: id,
        database: DATABASE,
        language: LANGUAGE,
        version: 1,
        // reset:false so fields this app does not surface keep their values.
        fields: this.toFields(input).map(
          (field): UpdateFieldValueInput => ({ ...field, reset: false }),
        ),
      },
    };

    // The item is updated in place. It is deliberately NOT moved when the
    // start date changes folder - moving items is not something this app does.
    await this.write(UPDATE_ITEM, variables as unknown as Record<string, unknown>);
  }

  async publishEvent(id: string): Promise<{ operationId: string }> {
    // Publishing takes a path, not an id, so resolve the item first.
    const detail = await this.getEvent(id);

    const variables: PublishItemVariables = {
      input: {
        rootItemPath: detail.path,
        languages: LANGUAGE,
        targetDatabases: PUBLISH_TARGET,
        publishItemMode: "SMART",
        // An event references up to nine calendars; republishing them is not
        // this app's business. It is a leaf, so there is no subtree either.
        publishRelatedItems: false,
        publishSubItems: false,
      },
    };

    const data = await this.write(
      PUBLISH_ITEM,
      variables as unknown as Record<string, unknown>,
    );

    const operationId = (
      data["publishItem"] as { operationId?: string } | undefined
    )?.operationId;

    // Fire and forget: the operationId is returned for the author's reference
    // but never polled. Polling publishingStatus needs a server-side token
    // exchange, which is out of scope.
    return { operationId: operationId ?? "unknown" };
  }

  async ensureFolderPath(segments: string[]): Promise<string> {
    return resolveFolderPath(
      {
        getItemIdByPath: async (path) => {
          const data = await this.read(GET_ITEM_ID_BY_PATH, {
            path,
            language: LANGUAGE,
          });
          const item = data["item"] as RawItem | null;
          const id = itemId(item);
          return id === "" ? null : id;
        },
        createFolder: async (parentId, name) => {
          const variables: CreateItemVariables = {
            input: {
              name,
              templateId: TEMPLATE_FOLDER,
              parent: parentId,
              language: LANGUAGE,
              fields: [],
            },
          };
          const data = await this.write(
            CREATE_FOLDER,
            variables as unknown as Record<string, unknown>,
          );
          const created = (data["createItem"] as { item?: RawItem } | undefined)
            ?.item;
          const id = itemId(created);
          if (id === "") {
            throw new DataSourceError(
              `Sitecore did not return an id for the folder "${name}".`,
            );
          }
          return id;
        },
      },
      this.folderCache,
      segments,
    );
  }
}
