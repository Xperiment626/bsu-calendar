/**
 * Read-path GraphQL documents. Edge Preview, via `xmc.preview.graphql`.
 *
 * Preview rather than Delivery because it queries `master`, so unpublished
 * drafts are visible - an events tool that could not see drafts would be
 * useless - and because it is far quicker than Authoring for list queries.
 *
 * Every document lives in this file. When the schema surprises someone in
 * six months, this is the one file to open.
 *
 * ---------------------------------------------------------------------------
 * CONFIDENCE
 * ---------------------------------------------------------------------------
 * The shapes below follow the documented Experience Edge schema: `search`
 * takes `where`/`first`/`after` and returns `{ total, pageInfo { endCursor
 * hasNext }, results }`; `item` takes `path` (which accepts an id) and
 * `language`. What is NOT verified is how this university's templates
 * surface their fields - specifically whether `_templates` is the right
 * facet to filter events by, and whether the generic `fields { name value }`
 * projection is available on the Preview endpoint for these templates.
 * See OPEN_QUESTIONS.md #7.
 */

/**
 * One page of events, filtered by template and ordered by start date.
 *
 * Deliberately projects the generic `fields { name value }` bag rather than
 * a typed fragment per template: the templates are authored by the client,
 * so we cannot rely on generated GraphQL types existing for them. The
 * mapping back to EventSummary happens in marketplaceDataSource.
 */
export const SEARCH_EVENTS = /* GraphQL */ `
  query SearchEvents(
    $where: ItemSearchPredicateInput!
    $first: Int!
    $after: String
  ) {
    search(
      where: $where
      first: $first
      after: $after
      orderBy: { name: "startdate", direction: ASC }
    ) {
      total
      pageInfo {
        endCursor
        hasNext
      }
      results {
        id
        name
        path
        language {
          name
        }
        template {
          id
          name
        }
        fields {
          name
          value
        }
      }
    }
  }
`;

/**
 * A single event with every field, for the edit form.
 *
 * `path` accepts either a tree path or an item id, so this one document
 * serves both lookups.
 */
export const GET_EVENT = /* GraphQL */ `
  query GetEvent($path: String!, $language: String!) {
    item(path: $path, language: $language) {
      id
      name
      path
      template {
        id
        name
      }
      fields {
        name
        value
      }
    }
  }
`;

/**
 * The Calendars branch. Calendars are read-only to this app, loaded once per
 * session and cached in React state.
 *
 * Children are walked two levels deep - Calendars/{area}/{department} - and
 * the leaf items are the CalendarItem records.
 */
export const LIST_CALENDARS = /* GraphQL */ `
  query ListCalendars($path: String!, $language: String!) {
    item(path: $path, language: $language) {
      id
      children {
        results {
          id
          name
          path
          hasChildren
          children {
            results {
              id
              name
              path
              template {
                id
                name
              }
              fields {
                name
                value
              }
            }
          }
        }
      }
    }
  }
`;

/**
 * One taxonomy bucket (Areas, Categories, Venues, Series, Status,
 * SeatingType). Called once per bucket - six small queries in parallel beat
 * one deep nested document that has to be reshaped afterwards.
 */
export const LIST_TAXONOMY_BUCKET = /* GraphQL */ `
  query ListTaxonomyBucket($path: String!, $language: String!) {
    item(path: $path, language: $language) {
      id
      name
      children {
        results {
          id
          name
          path
          fields {
            name
            value
          }
        }
      }
    }
  }
`;

/**
 * Resolves a tree path to an item id, or null when the item does not exist.
 *
 * Used by the folder resolver on the way down. Kept as small as possible:
 * this runs up to six times per save on a cold cache.
 */
export const GET_ITEM_ID_BY_PATH = /* GraphQL */ `
  query GetItemIdByPath($path: String!, $language: String!) {
    item(path: $path, language: $language) {
      id
      path
    }
  }
`;

// ---------------------------------------------------------------------------
// Search predicates
// ---------------------------------------------------------------------------

/** Operators supported by the Edge search predicate. */
export type ComparisonOperator =
  | "EQ"
  | "NEQ"
  | "CONTAINS"
  | "NCONTAINS"
  | "GT"
  | "GTE"
  | "LT"
  | "LTE";

export interface SearchClause {
  name: string;
  value: string;
  operator: ComparisonOperator;
}

/**
 * Builds the `where` argument for SEARCH_EVENTS.
 *
 * Date comparisons use the compact Sitecore datetime string. That is
 * lexicographically ordered for a fixed-width UTC format - "20260918T..."
 * sorts after "20260817T..." - so GTE/LTE on the raw string gives correct
 * chronological filtering without a date type in the predicate.
 */
export const buildEventSearchWhere = (
  clauses: SearchClause[],
): { AND: SearchClause[] } => ({ AND: clauses });
