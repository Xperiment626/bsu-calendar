/**
 * Resolves the tree path an event will be created at, and the folder chain
 * that has to exist first.
 *
 *   /sitecore/content/<Site>/Data/Calendar/Events/{area}/{department}/{yyyy}/{MM}/{dd}/{slug}
 *
 * The preview half of this is pure and synchronous so the form can render it
 * on every keystroke. The resolution half is async and cached, because
 * walking the tree on every save is the slow part.
 */

import { EVENTS_ROOT, TEMPLATE_FOLDER, isWritablePath } from "./constants";
import { toDateSegments, toPathSegment } from "./mappers";

export interface PathParts {
  area: string;
  department: string;
  year: string;
  month: string;
  day: string;
}

/**
 * The folder segments below Events, in order.
 *
 * Area and department come from explicit form fields - deliberately NOT
 * derived from the selected calendars, which an event may have nine of.
 */
export const buildPathParts = (
  area: string,
  department: string,
  startDate: Date | null,
): PathParts => {
  const [year, month, day] =
    startDate !== null && !Number.isNaN(startDate.getTime())
      ? toDateSegments(startDate)
      : ["yyyy", "MM", "dd"];

  return {
    area: toPathSegment(area),
    department: toPathSegment(department),
    year,
    month,
    day,
  };
};

export const pathPartsToSegments = (parts: PathParts): string[] => [
  parts.area,
  parts.department,
  parts.year,
  parts.month,
  parts.day,
];

/** The parent folder an event with these parts will be created under. */
export const buildParentPath = (parts: PathParts): string =>
  `${EVENTS_ROOT}/${pathPartsToSegments(parts).join("/")}`;

/** The full path including the item name. */
export const buildFullPath = (parts: PathParts, itemName: string): string =>
  `${buildParentPath(parts)}/${itemName}`;

/**
 * What the path preview renders before the author has saved.
 *
 * The item name is not known yet - it carries a Date.now() suffix generated
 * at save time - so the preview shows the slug with a `-<timestamp>` marker
 * rather than pretending to know the final name.
 */
export const buildPreviewPath = (
  area: string,
  department: string,
  startDate: Date | null,
  title: string,
): { path: string; parts: PathParts; missing: string[] } => {
  const parts = buildPathParts(area, department, startDate);

  const missing: string[] = [];
  if (parts.area === "") missing.push("area");
  if (parts.department === "") missing.push("department");
  if (parts.year === "yyyy") missing.push("start date");

  const slug = toPathSegment(title);
  const namePreview = slug === "" ? "<title>-<timestamp>" : `${slug}-<timestamp>`;

  const displayParts: PathParts = {
    ...parts,
    area: parts.area === "" ? "<area>" : parts.area,
    department: parts.department === "" ? "<department>" : parts.department,
  };

  return {
    path: buildFullPath(displayParts, namePreview),
    parts,
    missing,
  };
};

// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------

/** What the resolver needs from a data source to walk and build the tree. */
export interface FolderTreeAccess {
  /** Returns the item id at `path`, or null when it does not exist. */
  getItemIdByPath(path: string): Promise<string | null>;
  /**
   * Creates a Sitecore Folder named `name` under `parentId`. Returns its id.
   *
   * `path` is the full path of the folder being created. Sitecore itself only
   * needs the parent id, but the resolver already knows the path and passing
   * it saves implementations from reconstructing it.
   */
  createFolder(
    parentId: string,
    name: string,
    templateId: string,
    path: string,
  ): Promise<string>;
}

/**
 * Session-scoped cache of resolved folder ids, keyed by full path.
 *
 * Held in module state rather than storage - the brief rules out
 * localStorage/sessionStorage, and a page reload re-resolving is fine.
 */
export class FolderCache {
  private readonly ids = new Map<string, string>();

  get(path: string): string | undefined {
    return this.ids.get(path.toLowerCase());
  }

  set(path: string, itemId: string): void {
    this.ids.set(path.toLowerCase(), itemId);
  }

  clear(): void {
    this.ids.clear();
  }

  get size(): number {
    return this.ids.size;
  }
}

/** A legal folder segment: lower-case letters, digits and inner dashes. */
const VALID_SEGMENT = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Walks Events -> area -> department -> yyyy -> MM -> dd top-down, creating
 * only the levels that are missing, and returns the id of the deepest folder.
 *
 * Every level is cached, so the second save into the same day folder is a
 * single cache hit rather than six round trips.
 */
export const ensureFolderPath = async (
  access: FolderTreeAccess,
  cache: FolderCache,
  segments: string[],
): Promise<string> => {
  const clean = segments.map((s) => s.trim()).filter((s) => s !== "");
  if (clean.length !== segments.length) {
    throw new Error(
      `Refusing to resolve a path with empty segments: [${segments.join(", ")}]`,
    );
  }

  // Each segment must be a plain slug. A prefix check on the assembled path
  // is not enough on its own: "<root>/../.." still starts with "<root>", so
  // traversal would slip through and could create folders outside Events.
  // This is the check that actually holds the boundary.
  for (const segment of clean) {
    if (!VALID_SEGMENT.test(segment)) {
      throw new Error(
        `Refusing to create outside the Events branch: "${segment}" is not a ` +
          `valid folder segment (expected lower-case letters, digits and dashes).`,
      );
    }
  }

  let currentPath = EVENTS_ROOT;
  let currentId: string;

  const cachedRoot = cache.get(currentPath);
  if (cachedRoot !== undefined) {
    currentId = cachedRoot;
  } else {
    const rootId = await access.getItemIdByPath(currentPath);
    if (rootId === null) {
      // The Events root is created by a human, not by this app.
      throw new Error(
        `The Events root does not exist at ${currentPath}. This app does not create it.`,
      );
    }
    currentId = rootId;
    cache.set(currentPath, currentId);
  }

  for (const segment of clean) {
    const nextPath = `${currentPath}/${segment}`;

    // Belt and braces alongside the segment allowlist above.
    if (!isWritablePath(nextPath)) {
      throw new Error(
        `Refusing to create outside the Events branch: ${nextPath}`,
      );
    }

    const cached = cache.get(nextPath);
    if (cached !== undefined) {
      currentId = cached;
      currentPath = nextPath;
      continue;
    }

    const existing = await access.getItemIdByPath(nextPath);
    const id =
      existing ??
      (await access.createFolder(currentId, segment, TEMPLATE_FOLDER, nextPath));

    cache.set(nextPath, id);
    currentId = id;
    currentPath = nextPath;
  }

  return currentId;
};
