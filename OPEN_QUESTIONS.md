# Open questions

Things this app needs from a real XM Cloud instance and could not determine
without one. **Nothing here was guessed.** Every unknown is the literal string
`TODO_UNVERIFIED` in `lib/sitecore/constants.ts`, so a misconfigured
deployment fails loudly instead of writing to the wrong place.

The app refuses to write while any of these are unresolved
(`MarketplaceDataSource.assertConfigured`), and the UI shows a banner listing
which ones are outstanding. Everything works against the mock regardless.

---

## 1. Template GUIDs

**Needed:** item ids of `InternalEvent`, `ExternalEvent`, `CalendarItem`.

**Why:** `createItem` requires a `templateId`. It is also how the read path
tells an internal event from an external one.

**Where:** `TEMPLATE_*` in `constants.ts`; used by `createEvent`,
`templateClause` (the `_templates` search facet) and `templateIdToEventType`.

**Supply via:** `NEXT_PUBLIC_TEMPLATE_INTERNAL_EVENT`,
`NEXT_PUBLIC_TEMPLATE_EXTERNAL_EVENT`, `NEXT_PUBLIC_TEMPLATE_CALENDAR_ITEM`.

**Interim:** reads fall back to matching the template *name*
(`resolveType` looks for "internal"/"external"), so listing and editing work
before the GUIDs are known. Writing is blocked.

---

## 2. The `<Site>` path segment

**Needed:** the site name in `/sitecore/content/<Site>/Data/Calendar/Events`.

**Why:** every read and write path is built from it. Wrong value means every
query returns nothing and every write targets a non-existent branch.

**Where:** `SITE_NAME` in `constants.ts`, which derives `EVENTS_ROOT`,
`CALENDARS_ROOT` and `TAXONOMY_ROOT`.

**Supply via:** `NEXT_PUBLIC_SITE_NAME`.

**Note:** in mock mode only, falls back to `BallState` so the path preview is
demonstrable. That is a placeholder chosen to look plausible for Ball State
University, **not** a confirmed site name — it has never been checked against
the instance.

---

## 3. Which taxonomy bucket backs `SeatingType`

**Needed:** confirmation that seating options live at
`Data/Calendar/Taxonomy/SeatingType`.

**Why:** the brief lists `SeatingType` as a Droplink on `ExternalEvent`, but
lists the taxonomy buckets as `{Areas, Categories, Venues, Series, Status}` —
which does not include seating. Assumed to be a sibling.

**Where:** `TAXONOMY_BUCKETS.seatingTypes`.

**Interim:** a missing bucket is not an error. The seating dropdown renders
empty and the rest of the form works.

---

## 4. Field names vs field ids in Authoring

**Needed:** confirmation that `fields: [{ name, value }]` accepts the field's
**display name** (`StartDate`, `ShortDescription`, …) rather than its item id.

**Why:** the names in `FIELD` are taken verbatim from the brief's data model
table. Sitecore's documented examples use names, so this is likely right, but
unverified for these specific templates.

**Where:** the `FIELD` map, consumed by `MarketplaceDataSource.toFields`.

**Also unconfirmed:** field-name casing on read. Preview and Authoring are not
assumed to agree, so `fieldMap` lower-cases every key and `readField` looks up
case-insensitively.

---

## 5. Status droplink option ids

**Needed:** item ids of the `Draft`, `Active` and `Cancelled` options under
`Data/Calendar/Taxonomy/Status`.

**Why:** `Status` is a Droplink, so its stored value is the option's item id —
not the string `"Draft"`. Both save buttons write this field.

**Where:** `STATUS_ITEM_ID`, via `statusToItemId`.

**Supply via:** `NEXT_PUBLIC_STATUS_DRAFT_ID`, `NEXT_PUBLIC_STATUS_ACTIVE_ID`,
`NEXT_PUBLIC_STATUS_CANCELLED_ID`.

**Interim:** `parseStatus` falls back to matching the option *name*, so status
badges render correctly before the ids are known. Writing is blocked.

---

## 6. Multilist and Droplink wire formats — the highest-risk unknown

**Needed:** how Authoring expects multi-value and single-value link fields to
be serialised.

**Why:** `Calendars` is the heart of the model — one event can be cross-posted
to nine calendars. If this is wrong, events save with **no calendars** and the
failure may not be obvious.

Unconfirmed: the separator (pipe is the Sitecore convention, but comma?),
braces vs bare, case, and whether empty should be `""` or an omitted field.

**Where:** deliberately behind **one function each**, so there is exactly one
place to fix:

- `serializeMultilist(guids): string` — `Calendars`, `Categories`
- `serializeDroplink(guid): string` — `Status`, `Venue`, `Series`,
  `SeatingType`, `Area`

**Current:** pipe-separated, braced — `{A}|{B}|{C}`. Reading is deliberately
more tolerant than writing: `parseMultilist` splits on pipes, commas *and*
whitespace.

---

## 7. The Edge Preview schema for these templates

**Needed:** confirmation the read queries match the real Preview schema.

Two specifics:

1. **`_templates` as the type facet.** If it is named differently the type
   filter silently returns everything — the app compensates by also filtering
   client-side, so this degrades rather than breaks.
2. **The generic `fields { name value }` projection.** Preview may require a
   typed fragment per template instead. If so, `SEARCH_EVENTS` and `GET_EVENT`
   need per-template fragments.

**Where:** `lib/sitecore/queries.ts`.

**Grounded, not guessed:** the `search(where, first, after)` /
`{ total, pageInfo { endCursor hasNext }, results }` shape and the comparison
operators come from Sitecore's published Experience Edge docs, as does the
`item(path, language)` form where `path` also accepts an item id.

**Also check:** `orderBy: { name: "startdate", direction: ASC }` assumes the
sort field is addressed by lower-case name.

---

## 8. Multi-environment installations

**Needed:** a decision on what to do when `appContext.resourceAccess` has more
than one entry.

**Why:** `readSitecoreContextId` takes `resourceAccess[0].context.preview`,
correct for a single-environment install. Installed across several
environments, the app would silently target whichever is first.

**Where:** `lib/marketplace/useClient.ts`.

**Suggested:** if multi-environment is in scope, add an environment picker. If
not, this is fine as is — but it should be a decision, not an accident.

---

## 9. Publishing target name

**Needed:** confirmation the target is literally `"experienceedge"`.

**Why:** `publishItem` takes `targetDatabases`. The brief specifies it and
Sitecore's documented example uses exactly that string, so confidence is high
— but a project with a renamed target would fail.

**Where:** `PUBLISH_TARGET`.

**Related:** the publish result is deliberately **not polled**. Reading
`publishingStatus` needs a server-side token exchange, which is out of scope.

---

## 10. Version handling on update

**Needed:** confirmation that updating version `1` is correct.

**Why:** `UpdateItemInput` takes a `version`. This app hardcodes `1`, which is
right for items that have never been versioned but wrong for an item with
multiple versions — it would edit the first rather than the latest.

**Where:** `MarketplaceDataSource.updateEvent`.

**Suggested:** read the item's latest version in `getEvent` and carry it
through, or confirm that omitting `version` targets the latest.

---

## 11. Behaviour when a start date moves to a different day

**Needed:** a product decision, not a technical fact.

**Why:** events are filed under `{yyyy}/{MM}/{dd}` derived from `StartDate`.
Edit the start date and the item now sits in a folder that no longer matches
its own date.

**Current:** the item is updated **in place** and never moved. The edit form's
path preview says so explicitly rather than showing a recomputed path.

Chosen because moving items is destructive-adjacent, the brief does not ask
for it, and a move would break any URL or reference pointing at the old path.
But the tree can drift from the data — worth confirming this is wanted.
