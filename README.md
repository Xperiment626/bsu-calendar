# Calendar & Events — Sitecore XM Cloud Marketplace app

A Full screen Marketplace app that replaces hand-building calendar event items
in the Sitecore content tree with a form. Authors create and update events;
the app derives the tree path, creates intermediate folders on demand, and
shows a live preview of exactly where the item will land before it is saved.

**Status: POC. The UI works against mock data. The real Sitecore integration
is written in full but has never run against a live instance.** See
[OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) for the values a human must confirm.

---

## Quick start

```bash
npm install
```

```bash
npm run dev
```

Open <http://localhost:3000/events>. It runs against in-memory fixtures out of
the box — no credentials, no Sitecore connection, no configuration.

A blue **"Mock data"** banner appears on every screen whenever the app is not
talking to a real instance. That banner is the fastest way to tell what you
are looking at.

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on :3000 |
| `npm run build` | Production build |
| `npm run typecheck` | `tsc --noEmit`, strict |

---

## Flipping the data source

Everything Sitecore-shaped sits behind one interface,
`CalendarDataSource` in `lib/sitecore/types.ts`, with two implementations.
The choice is made in `lib/sitecore/dataSource.ts` from one variable:

```bash
NEXT_PUBLIC_DATA_SOURCE=mock          # default — in-memory fixtures
NEXT_PUBLIC_DATA_SOURCE=marketplace   # real Sitecore, via the Marketplace SDK
```

Anything other than `marketplace` is treated as `mock`. That default is
deliberate: a missing or mistyped variable gives you a working app with
fixtures rather than a broken app pointed at real content.

Nothing in `app/` or `components/` imports a concrete implementation. If you
want to, add to the interface instead.

### Mock mode (the normal case)

No setup. The app works fully in a plain browser tab — the SDK handshake is
skipped entirely, because in mock mode there is nothing to shake hands with.

State lives in module scope, so it survives client-side navigation between the
list and the form but resets on a full page reload. That is intentional: the
brief rules out `localStorage` and `sessionStorage`.

### Marketplace mode

1. Copy `.env.example` to `.env.local` and fill in every value.
2. Set `NEXT_PUBLIC_DATA_SOURCE=marketplace`.
3. Deploy, and register the deployed URL as a Full screen extension point
   pointing at `/events`.

**It will not work in a plain browser tab.** The SDK initialises by shaking
hands with the XM Cloud host over `postMessage`; with no host, the handshake
times out. The app detects `window.self === window.top` and says so rather
than hanging.

While any required value is still a placeholder, an amber banner lists which
ones, and writes are refused up-front with a readable message instead of an
opaque GraphQL error at save time.

---

## How it talks to Sitecore

No Auth0. No server-side API routes. No `client_credentials` exchange. The XM
Cloud host holds the access token and proxies every request; the app never
sees a bearer token.

Both channels go through `client.mutate` — there is no separate query method
for Authoring:

| Purpose | SDK key | Why |
| --- | --- | --- |
| Reads | `xmc.preview.graphql` | Edge Preview queries `master`, so unpublished drafts are visible, and it is far quicker than Authoring for lists |
| Writes | `xmc.authoring.graphql` | Authoring API — `createItem`, `updateItem`, `publishItem` |

### One thing to know about the call shape

`body` nests **inside** `params`:

```ts
await client.mutate("xmc.authoring.graphql", {
  params: {
    query: { sitecoreContextId },
    body: { query: MUTATION, variables },   // <- inside params
  },
});
```

`ClientSDK.mutate` destructures only `{ onSuccess, onError, params, timeoutMs }`.
A top-level `body` is **silently dropped** and the request goes out with no
query at all — no error, just an empty response. This matches Sitecore's own
documented example.

`sitecoreContextId` comes from `appContext.resourceAccess[0].context.preview`.

### Publishing is fire and forget

`publishItem` returns an `operationId` which the app surfaces and then
ignores. Polling `publishingStatus` needs a server-side token exchange, which
is out of scope. The UI says "Publish requested" and invites a refresh.

---

## Where things are

```
app/
  events/
    page.tsx              list
    new/page.tsx          create
    [id]/page.tsx         edit
    layout.tsx            shell + environment banner
  layout.tsx  providers.tsx  page.tsx
components/
  EventList.tsx           list, search, pagination, empty/error/loading states
  EventFilters.tsx        search box, filter chips, calendar dropdown
  EventRow.tsx            one row — no delete control
  EventForm.tsx           create and edit, one component
  CalendarMultiSelect.tsx searchable multiselect, grouped by area
  CalendarChips.tsx       two chips then "+N more"
  PathPreview.tsx         the live path preview
  EnvironmentBanner.tsx   which data source am I looking at
lib/
  marketplace/
    useClient.ts             SDK init, appContext, sitecoreContextId
    DataSourceProvider.tsx   data source + calendars + taxonomy in context
  sitecore/
    types.ts                 the CalendarDataSource contract
    constants.ts             every GUID and env value, in one file
    mappers.ts               Sitecore wire formats
    queries.ts               Edge Preview documents
    mutations.ts             Authoring documents
    pathResolver.ts          path building and cached folder resolution
    mockDataSource.ts        in-memory implementation
    marketplaceDataSource.ts real implementation
    fixtures.ts              seed data
```

Every GraphQL document string lives in `queries.ts` or `mutations.ts`. When
the schema surprises someone later, that is one file to open.

---

## The path resolver

Events always land at:

```
/sitecore/content/<Site>/Data/Calendar/Events/{area}/{department}/{yyyy}/{MM}/{dd}/{slug}
```

- `{area}` and `{department}` come from **explicit form fields**, not from the
  selected calendars. An event can be cross-posted to nine calendars but lives
  in exactly one folder.
- `{MM}` and `{dd}` are always zero-padded and numeric. Never month names.
- Date segments are derived in **UTC**, matching how `StartDate` is stored — so
  an 8pm event does not file under the previous day.
- Intermediate folders are created on demand using the stock Sitecore Folder
  template, resolved top-down, creating only what is missing.
- Resolved folder ids are cached in session state, so a second save into the
  same day folder costs no round trips.

Two guards stop items landing outside the writable branch: a prefix check
against `Data/Calendar/Events`, and a per-segment allowlist (`[a-z0-9-]`).
The second one matters — a prefix check alone would let `..` through, because
`<root>/../..` still starts with `<root>`.

### Item names carry a timestamp suffix

`toItemName` appends `-<base36 timestamp>`. This is deliberate and
load-bearing: two events titled "Midterm exam" in the same day folder must
both save. It also strips accents and punctuation, and falls back to
`event-<timestamp>` for a title that slugs to nothing.

---

## Constraints this app is built around

Client requirements, not implementation details:

- **No delete.** No delete operation, no delete UI, no `deleteItem` mutation.
  The interface has no delete method.
- **No image upload.** No media picker inside the iframe. Hero image is a
  plain text path field.
- **No rich text editor.** Full description is a `<textarea>` serialised to
  simple paragraph HTML, escaped first so a paste from Word cannot inject
  markup.
- **No `localStorage` / `sessionStorage`.** React state only.
- **No calendar grid or month view.** Date inputs and a flat list.
- **Writes only to `Data/Calendar/Events`.** Calendars and Taxonomy are
  read-only.
- **No invented GUIDs or wire formats.** Unknowns are `TODO_UNVERIFIED` and
  listed in OPEN_QUESTIONS.md.

---

## What still needs verifying against a real instance

Read [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) before the first live run. Short
version, worst first:

1. **The multilist wire format** (#6) — highest risk. If `Calendars`
   serialisation is wrong, events save with no calendars and it may not be
   obvious. Isolated in `serializeMultilist`.
2. **Template GUIDs** (#1) and **Status droplink option ids** (#5) — the app
   refuses to write without them.
3. **The Edge Preview schema** (#7).
4. **Field names vs field ids** in Authoring `fields` pairs (#4).
5. **Version handling on update** (#10) — currently hardcoded to version 1.

Two behaviours are decisions rather than unknowns, worth confirming:

- **Editing never moves an item.** Changing a start date updates in place; it
  is not relocated to the new date folder.
- **`resourceAccess[0]`** is assumed to be the target environment. Fine for a
  single-environment install, wrong for multi-environment (#8).

---

## Stack notes

Next.js 15 (App Router) · React 19 · TypeScript strict · Chakra UI **v2** +
`@sitecore/blok-theme` · Marketplace SDK `client` 0.3 / `xmc` 0.4.

**Chakra is pinned to v2.** `@sitecore/blok-theme` is a Chakra v2 theme object,
and Chakra v3 removed that theme API. `@chakra-ui/cli` is also pinned to v2 as
a devDependency, because npm otherwise resolves Blok's `@chakra-ui/cli >=2`
peer to v3, which then demands Chakra v3 and the install fails.

TypeScript runs with `noUncheckedIndexedAccess`, which is why array access is
guarded more than usual.
