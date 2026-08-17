/**
 * Write-path GraphQL documents. Authoring API, via `xmc.authoring.graphql`.
 *
 * There is no separate query method for the Authoring API - `client.mutate`
 * carries both reads and writes. The only reads here are the fallbacks used
 * when the Edge Preview read path is unavailable.
 *
 * ---------------------------------------------------------------------------
 * NO DELETE
 * ---------------------------------------------------------------------------
 * There is deliberately no deleteItem document in this file and there must
 * never be one. The client requirement is explicit: this app does not delete
 * anything, ever. If you are here to add one, go and re-read the brief.
 *
 * ---------------------------------------------------------------------------
 * CONFIDENCE
 * ---------------------------------------------------------------------------
 * These shapes come from Sitecore's published Authoring/Management API
 * examples: createItem takes { name, templateId, parent, language, fields },
 * updateItem takes { itemId, database, language, version, fields }, and
 * publishItem takes { rootItemPath, languages, targetDatabases,
 * publishItemMode, publishRelatedItems, publishSubItems } returning
 * operationId.
 *
 * What is unverified is the *field values* they carry - the multilist and
 * droplink wire formats. See OPEN_QUESTIONS.md #6.
 */

/**
 * Creates an event item under an already-resolved parent folder.
 *
 * `fields` is a list of { name, value } pairs. The values are produced by
 * mappers.ts so that every Sitecore-specific format lives in one place.
 */
export const CREATE_ITEM = /* GraphQL */ `
  mutation CreateItem($input: CreateItemInput!) {
    createItem(input: $input) {
      item {
        itemId
        name
        path
      }
    }
  }
`;

/**
 * Creates one intermediate folder. Separate from CREATE_ITEM only for
 * clarity at the call site - the mutation is identical, but folder creation
 * is a different kind of act from creating an author's event, and the
 * distinction is worth keeping visible in the network log.
 */
export const CREATE_FOLDER = /* GraphQL */ `
  mutation CreateFolder($input: CreateItemInput!) {
    createItem(input: $input) {
      item {
        itemId
        name
        path
      }
    }
  }
`;

/**
 * Updates an existing event.
 *
 * Carries only the fields the form owns. `reset: false` on each field means
 * an omitted field keeps its current value rather than being blanked, which
 * matters because these templates have fields this app does not surface.
 */
export const UPDATE_ITEM = /* GraphQL */ `
  mutation UpdateItem($input: UpdateItemInput!) {
    updateItem(input: $input) {
      item {
        itemId
        name
        path
      }
    }
  }
`;

/**
 * Requests a publish to Experience Edge.
 *
 * Fire and forget. The returned operationId is surfaced to the author but
 * never polled: polling publishingStatus needs a server-side token exchange,
 * which the brief puts out of scope. The UI says "Publish requested" and
 * invites a refresh.
 *
 * publishSubItems is false - an event is a leaf, and publishing its subtree
 * would be a surprising side effect. publishRelatedItems is false for the
 * same reason: an event references up to nine calendars, and this app has no
 * business republishing them.
 */
export const PUBLISH_ITEM = /* GraphQL */ `
  mutation PublishItem($input: PublishItemInput!) {
    publishItem(input: $input) {
      operationId
    }
  }
`;

/**
 * Authoring-side path lookup.
 *
 * The folder resolver prefers the Edge Preview equivalent, but a freshly
 * created folder may not be visible there immediately. This is the
 * read-after-write fallback.
 */
export const GET_ITEM_BY_PATH = /* GraphQL */ `
  query GetItemByPath($path: String!, $language: String!) {
    item(where: { database: "master", path: $path, language: $language }) {
      itemId
      name
      path
      template {
        templateId
        name
      }
    }
  }
`;

/** Authoring-side single item read, used as a fallback by getEvent. */
export const GET_ITEM_BY_ID = /* GraphQL */ `
  query GetItemById($itemId: String!, $language: String!) {
    item(where: { database: "master", itemId: $itemId, language: $language }) {
      itemId
      name
      path
      template {
        templateId
        name
      }
      fields(ownFields: false, excludeStandardFields: true) {
        nodes {
          name
          value
        }
      }
    }
  }
`;

// ---------------------------------------------------------------------------
// Variable shapes
// ---------------------------------------------------------------------------

export interface FieldValueInput {
  name: string;
  value: string;
}

export interface UpdateFieldValueInput extends FieldValueInput {
  /** false keeps fields this app does not surface. */
  reset: boolean;
}

export interface CreateItemVariables {
  input: {
    name: string;
    templateId: string;
    parent: string;
    language: string;
    fields: FieldValueInput[];
  };
}

export interface UpdateItemVariables {
  input: {
    itemId: string;
    database: string;
    language: string;
    version: number;
    fields: UpdateFieldValueInput[];
  };
}

export interface PublishItemVariables {
  input: {
    rootItemPath: string;
    languages: string;
    targetDatabases: string;
    publishItemMode: "SMART" | "FULL";
    publishRelatedItems: boolean;
    publishSubItems: boolean;
  };
}
