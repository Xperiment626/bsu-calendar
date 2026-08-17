/**
 * Seed data for the mock data source.
 *
 * Deliberately shaped around the cases that break naive implementations:
 *   - a nine-calendar cross-post (row layout, multiselect chips)
 *   - two identical titles in the same day folder (slug collisions)
 *   - an all-day event (no time anywhere in the UI)
 *   - a fully-populated external event (the whole ticketing block)
 *   - draft / active / cancelled, past and future, across four areas
 *
 * The GUIDs here are locally generated and mean nothing to Sitecore. They
 * exist only so the mock behaves like a store with stable identity.
 */

import {
  CalendarItem,
  EventDetail,
  EventInput,
  EventStatus,
  EventType,
  ExternalEventFields,
  InternalEventFields,
  Taxonomy,
  TaxonomyOption,
} from "./types";
import { EVENTS_ROOT } from "./constants";
import { toDateSegments, toPathSegment } from "./mappers";

/** Deterministic, readable mock id. Not a real Sitecore GUID. */
const mockId = (prefix: string, n: number): string =>
  `{${prefix.padEnd(8, "0").slice(0, 8)}-0000-4000-8000-${String(n).padStart(12, "0")}}`;

// ---------------------------------------------------------------------------
// Taxonomy
// ---------------------------------------------------------------------------

const option = (prefix: string, n: number, title: string): TaxonomyOption => ({
  itemId: mockId(prefix, n),
  name: toPathSegment(title),
  title,
});

export const MOCK_TAXONOMY: Taxonomy = {
  areas: [
    option("area", 1, "Academics"),
    option("area", 2, "Administrative"),
    option("area", 3, "Admissions"),
    option("area", 4, "Emens"),
  ],
  categories: [
    option("categ", 1, "Lecture"),
    option("categ", 2, "Performance"),
    option("categ", 3, "Exhibition"),
    option("categ", 4, "Deadline"),
    option("categ", 5, "Workshop"),
    option("categ", 6, "Athletics"),
    option("categ", 7, "Community"),
    option("categ", 8, "Ceremony"),
  ],
  venues: [
    option("venue", 1, "Emens Auditorium"),
    option("venue", 2, "Charles W. Brown Planetarium"),
    option("venue", 3, "Brown Family Amphitheater"),
    option("venue", 4, "Bracken Library"),
    option("venue", 5, "Pruis Hall"),
  ],
  series: [
    option("serie", 1, "Distinguished Lecture Series"),
    option("serie", 2, "Family Weekend"),
    option("serie", 3, "Summer Nights"),
    option("serie", 4, "Sky Tonight"),
  ],
  statuses: [
    option("statu", 1, "Draft"),
    option("statu", 2, "Active"),
    option("statu", 3, "Cancelled"),
  ],
  seatingTypes: [
    option("seatt", 1, "Reserved"),
    option("seatt", 2, "General Admission"),
    option("seatt", 3, "Standing Room"),
  ],
};

const areaId = (name: string): string =>
  MOCK_TAXONOMY.areas.find((a) => a.name === name)?.itemId ?? "";

const venueId = (title: string): string =>
  MOCK_TAXONOMY.venues.find((v) => v.title === title)?.itemId ?? "";

const seriesId = (title: string): string =>
  MOCK_TAXONOMY.series.find((s) => s.title === title)?.itemId ?? "";

const seatingId = (title: string): string =>
  MOCK_TAXONOMY.seatingTypes.find((s) => s.title === title)?.itemId ?? "";

const categoryId = (title: string): string =>
  MOCK_TAXONOMY.categories.find((c) => c.title === title)?.itemId ?? "";

// ---------------------------------------------------------------------------
// Calendars - 11 across four areas
// ---------------------------------------------------------------------------

interface CalendarSeed {
  area: string;
  department: string;
  title: string;
  description: string;
  showOnCalendarsPage: boolean;
}

const CALENDAR_SEEDS: CalendarSeed[] = [
  {
    area: "academics",
    department: "planetarium",
    title: "Charles W. Brown Planetarium",
    description: "Public shows, star parties and observatory sessions.",
    showOnCalendarsPage: true,
  },
  {
    area: "academics",
    department: "physics-astronomy",
    title: "Physics & Astronomy",
    description: "Departmental colloquia, defenses and seminars.",
    showOnCalendarsPage: true,
  },
  {
    area: "academics",
    department: "csh",
    title: "College of Sciences & Humanities",
    description: "College-wide announcements and ceremonies.",
    showOnCalendarsPage: true,
  },
  {
    area: "academics",
    department: "honors-college",
    title: "Honors College",
    description: "Thesis deadlines, colloquia and honors advising.",
    showOnCalendarsPage: false,
  },
  {
    area: "administrative",
    department: "registrar",
    title: "Office of the Registrar",
    description: "Registration windows, drop/add and grade deadlines.",
    showOnCalendarsPage: true,
  },
  {
    area: "administrative",
    department: "university-libraries",
    title: "University Libraries",
    description: "Workshops, exhibits and extended hours.",
    showOnCalendarsPage: true,
  },
  {
    area: "administrative",
    department: "human-resources",
    title: "Human Resources",
    description: "Benefits sessions, open enrollment and training.",
    showOnCalendarsPage: false,
  },
  {
    area: "admissions",
    department: "graduate",
    title: "Graduate Admissions",
    description: "Information sessions and application deadlines.",
    showOnCalendarsPage: true,
  },
  {
    area: "admissions",
    department: "undergraduate",
    title: "Undergraduate Admissions",
    description: "Campus visits, open houses and orientation.",
    showOnCalendarsPage: true,
  },
  {
    area: "emens",
    department: "brown-family-amphitheater",
    title: "Brown Family Amphitheater",
    description: "Outdoor concerts and summer programming.",
    showOnCalendarsPage: true,
  },
  {
    area: "emens",
    department: "emens-auditorium",
    title: "Emens Auditorium",
    description: "Touring productions, concerts and speakers.",
    showOnCalendarsPage: true,
  },
];

export const MOCK_CALENDARS: CalendarItem[] = CALENDAR_SEEDS.map(
  (seed, index) => ({
    itemId: mockId("cal", index + 1),
    name: seed.department,
    title: seed.title,
    description: seed.description,
    areaId: areaId(seed.area),
    area: seed.area,
    department: seed.department,
    rssTitle: `${seed.title} — Ball State University`,
    showOnCalendarsPage: seed.showOnCalendarsPage,
  }),
);

const calId = (area: string, department: string): string => {
  const found = MOCK_CALENDARS.find(
    (c) => c.area === area && c.department === department,
  );
  if (found === undefined) {
    throw new Error(`Fixture error: no calendar ${area}/${department}`);
  }
  return found.itemId;
};

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

/**
 * Fixture dates are anchored to a fixed instant rather than "now", so that
 * the past/upcoming split is stable and the tests that depend on it do not
 * rot. `offsetDays` is relative to this anchor.
 */
export const MOCK_NOW = new Date("2026-08-11T12:00:00Z");

const at = (offsetDays: number, hour: number, minute = 0): Date => {
  const d = new Date(MOCK_NOW);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  d.setUTCHours(hour, minute, 0, 0);
  return d;
};

const emptyInternal: InternalEventFields = { department: "", contactEmail: "" };

const emptyExternal: ExternalEventFields = {
  heroImage: "",
  fullDescription: "",
  venueId: "",
  seriesId: "",
  ticketsOnSaleDate: null,
  ticketUrl: "",
  ticketPricing: "",
  seatingTypeId: "",
};

interface EventSeed {
  type: EventType;
  title: string;
  offsetDays: number;
  hour: number;
  durationHours: number;
  allDay?: boolean;
  shortDescription: string;
  location: string;
  status: EventStatus;
  area: string;
  department: string;
  calendars: Array<[string, string]>;
  categories?: string[];
  internal?: Partial<InternalEventFields>;
  external?: Partial<ExternalEventFields>;
  /** Forces a specific item name, for the duplicate-title pair. */
  nameSuffix?: string;
}

const EVENT_SEEDS: EventSeed[] = [
  // -------------------------------------------------------------------------
  // The nine-calendar cross-post. This is the row that breaks naive layout.
  // -------------------------------------------------------------------------
  {
    type: "internal",
    title: "Fall Convocation and All-Campus Welcome",
    offsetDays: 9,
    hour: 10,
    durationHours: 2,
    shortDescription:
      "The university-wide welcome for the new academic year, cross-posted to every major calendar.",
    location: "Emens Auditorium",
    status: "active",
    area: "administrative",
    department: "university-communications",
    calendars: [
      ["academics", "planetarium"],
      ["academics", "physics-astronomy"],
      ["academics", "csh"],
      ["academics", "honors-college"],
      ["administrative", "registrar"],
      ["administrative", "university-libraries"],
      ["administrative", "human-resources"],
      ["admissions", "graduate"],
      ["admissions", "undergraduate"],
    ],
    categories: ["Ceremony", "Community"],
    internal: {
      department: "University Communications",
      contactEmail: "communications@bsu.edu",
    },
  },

  // -------------------------------------------------------------------------
  // The fully-populated external event: ticketing, venue, series, tiers.
  // -------------------------------------------------------------------------
  {
    type: "external",
    title: "An Evening with the Indianapolis Symphony Orchestra",
    offsetDays: 38,
    hour: 19,
    durationHours: 3,
    shortDescription:
      "The ISO returns to Emens for a program of Copland, Still and Dvořák.",
    location: "Emens Auditorium, 1800 W Riverside Ave, Muncie",
    status: "active",
    area: "emens",
    department: "emens-auditorium",
    calendars: [
      ["emens", "emens-auditorium"],
      ["academics", "csh"],
    ],
    categories: ["Performance"],
    external: {
      heroImage: "/sitecore/media library/Events/2026/iso-emens-hero",
      fullDescription:
        "<p>The Indianapolis Symphony Orchestra returns to Emens Auditorium for one night only.</p><p>The program opens with Copland&#39;s Appalachian Spring, followed by William Grant Still&#39;s Afro-American Symphony, and closes with Dvorak&#39;s Symphony No. 9.</p><p>Doors open at 6:15 PM. Late seating is at the discretion of house management.</p>",
      venueId: venueId("Emens Auditorium"),
      seriesId: seriesId("Distinguished Lecture Series"),
      ticketsOnSaleDate: at(10, 9),
      ticketUrl: "https://www.bsu.edu/emens/tickets/iso-2026",
      ticketPricing:
        "Orchestra: $65\nMezzanine: $48\nBalcony: $32\nBSU students with ID: $10\nGroups of 10+: 15% off",
      seatingTypeId: seatingId("Reserved"),
    },
  },

  // -------------------------------------------------------------------------
  // The all-day event. No time may appear anywhere for this row.
  // -------------------------------------------------------------------------
  {
    type: "internal",
    title: "Last day to drop a full-semester course",
    offsetDays: 25,
    hour: 0,
    durationHours: 0,
    allDay: true,
    shortDescription:
      "Final deadline to drop a full-semester course without a grade of W.",
    location: "",
    status: "active",
    area: "administrative",
    department: "registrar",
    calendars: [
      ["administrative", "registrar"],
      ["academics", "honors-college"],
    ],
    categories: ["Deadline"],
    internal: {
      department: "Office of the Registrar",
      contactEmail: "registrar@bsu.edu",
    },
  },

  // -------------------------------------------------------------------------
  // The duplicate-title pair: same title, same day, same folder.
  // -------------------------------------------------------------------------
  {
    type: "internal",
    title: "Midterm exam",
    offsetDays: 30,
    hour: 9,
    durationHours: 2,
    shortDescription: "PHYC 110 midterm examination, section 001.",
    location: "CP 101",
    status: "active",
    area: "academics",
    department: "physics-astronomy",
    calendars: [["academics", "physics-astronomy"]],
    categories: ["Deadline"],
    internal: { department: "Physics & Astronomy", contactEmail: "physics@bsu.edu" },
    nameSuffix: "aaa1",
  },
  {
    type: "internal",
    title: "Midterm exam",
    offsetDays: 30,
    hour: 14,
    durationHours: 2,
    shortDescription: "PHYC 120 midterm examination, section 002.",
    location: "CP 104",
    status: "active",
    area: "academics",
    department: "physics-astronomy",
    calendars: [["academics", "physics-astronomy"]],
    categories: ["Deadline"],
    internal: { department: "Physics & Astronomy", contactEmail: "physics@bsu.edu" },
    nameSuffix: "aaa2",
  },

  // -------------------------------------------------------------------------
  // An accented title, to prove slugging in the list and the path preview.
  // -------------------------------------------------------------------------
  {
    type: "external",
    title: "Café Scientifique: Ríos, Estrellas y Café",
    offsetDays: 47,
    hour: 18,
    durationHours: 2,
    shortDescription:
      "An informal bilingual science evening at the planetarium lobby.",
    location: "Planetarium Lobby",
    status: "draft",
    area: "academics",
    department: "planetarium",
    calendars: [
      ["academics", "planetarium"],
      ["academics", "physics-astronomy"],
    ],
    categories: ["Lecture", "Community"],
    external: {
      heroImage: "/sitecore/media library/Events/2026/cafe-scientifique",
      fullDescription:
        "<p>Join us for an evening of informal conversation about rivers, stars and coffee.</p><p>Presented in Spanish and English.</p>",
      venueId: venueId("Charles W. Brown Planetarium"),
      seriesId: seriesId("Sky Tonight"),
      ticketsOnSaleDate: null,
      ticketUrl: "",
      ticketPricing: "Free, no ticket required",
      seatingTypeId: seatingId("General Admission"),
    },
  },

  // A cancelled event, so the status badge has all three states in view.
  {
    type: "external",
    title: "Summer Nights: The Wailers",
    offsetDays: -12,
    hour: 20,
    durationHours: 3,
    shortDescription:
      "Cancelled due to severe weather. Refunds issued at point of purchase.",
    location: "Brown Family Amphitheater",
    status: "cancelled",
    area: "emens",
    department: "brown-family-amphitheater",
    calendars: [["emens", "brown-family-amphitheater"]],
    categories: ["Performance"],
    external: {
      heroImage: "/sitecore/media library/Events/2026/summer-nights",
      fullDescription: "<p>This performance has been cancelled.</p>",
      venueId: venueId("Brown Family Amphitheater"),
      seriesId: seriesId("Summer Nights"),
      ticketsOnSaleDate: at(-60, 10),
      ticketUrl: "https://www.bsu.edu/emens/tickets/summer-nights-wailers",
      ticketPricing: "General admission: $35\nLawn: $20",
      seatingTypeId: seatingId("General Admission"),
    },
  },
];

/**
 * The bulk of the fixtures. Generated rather than hand-written so that
 * pagination and the date filters have enough volume to do real work, while
 * the hand-written seeds above carry the interesting edge cases.
 */
const BULK_TEMPLATES: Array<{
  type: EventType;
  title: string;
  area: string;
  department: string;
  location: string;
  categories: string[];
  hour: number;
  durationHours: number;
}> = [
  {
    type: "internal",
    title: "Astronomy Colloquium",
    area: "academics",
    department: "physics-astronomy",
    location: "CP 101",
    categories: ["Lecture"],
    hour: 16,
    durationHours: 1,
  },
  {
    type: "external",
    title: "Sky Tonight Public Show",
    area: "academics",
    department: "planetarium",
    location: "Charles W. Brown Planetarium",
    categories: ["Exhibition"],
    hour: 19,
    durationHours: 1,
  },
  {
    type: "internal",
    title: "Graduate Information Session",
    area: "admissions",
    department: "graduate",
    location: "Teachers College 100",
    categories: ["Community"],
    hour: 17,
    durationHours: 2,
  },
  {
    type: "internal",
    title: "Citation Management Workshop",
    area: "administrative",
    department: "university-libraries",
    location: "Bracken Library 104",
    categories: ["Workshop"],
    hour: 13,
    durationHours: 2,
  },
  {
    type: "internal",
    title: "Open Enrollment Benefits Session",
    area: "administrative",
    department: "human-resources",
    location: "Administration Building 350",
    categories: ["Workshop"],
    hour: 11,
    durationHours: 1,
  },
  {
    type: "external",
    title: "Amphitheater Concert Series",
    area: "emens",
    department: "brown-family-amphitheater",
    location: "Brown Family Amphitheater",
    categories: ["Performance"],
    hour: 20,
    durationHours: 3,
  },
  {
    type: "internal",
    title: "Honors Thesis Advising Drop-in",
    area: "academics",
    department: "honors-college",
    location: "Honors House",
    categories: ["Community"],
    hour: 14,
    durationHours: 3,
  },
  {
    type: "internal",
    title: "Campus Visit Day",
    area: "admissions",
    department: "undergraduate",
    location: "Welcome Center",
    categories: ["Community"],
    hour: 9,
    durationHours: 4,
  },
];

const BULK_STATUSES: EventStatus[] = [
  "active",
  "active",
  "active",
  "draft",
  "active",
  "cancelled",
  "active",
  "draft",
];

// Spread across roughly six months back and eight months forward.
const BULK_OFFSETS = [
  -172, -158, -144, -130, -117, -103, -96, -89, -75, -61, -54, -40, -33, -26,
  -19, -5, 3, 6, 13, 17, 20, 27, 34, 41, 55, 62, 76, 83, 97, 104, 118, 132, 146,
  160, 174, 188, 202, 216,
];

for (const [index, offsetDays] of BULK_OFFSETS.entries()) {
  const template = BULK_TEMPLATES[index % BULK_TEMPLATES.length];
  const status = BULK_STATUSES[index % BULK_STATUSES.length];
  if (template === undefined || status === undefined) continue;

  const week = Math.floor(index / BULK_TEMPLATES.length) + 1;

  EVENT_SEEDS.push({
    type: template.type,
    title: `${template.title} — Session ${week}`,
    offsetDays,
    hour: template.hour,
    durationHours: template.durationHours,
    shortDescription: `${template.title}, session ${week}. Open to students, faculty and staff.`,
    location: template.location,
    status,
    area: template.area,
    department: template.department,
    calendars: [[template.area, template.department]],
    categories: template.categories,
    internal:
      template.type === "internal"
        ? {
            department: template.department.replace(/-/g, " "),
            contactEmail: `${template.department}@bsu.edu`,
          }
        : undefined,
    external:
      template.type === "external"
        ? {
            heroImage: `/sitecore/media library/Events/2026/${template.department}-${week}`,
            fullDescription: `<p>${template.title}, session ${week}.</p>`,
            venueId: venueId("Charles W. Brown Planetarium"),
            seriesId: seriesId("Sky Tonight"),
            ticketsOnSaleDate: null,
            ticketUrl: `https://www.bsu.edu/tickets/${template.department}-${week}`,
            ticketPricing: "Adults: $8\nStudents: $5\nUnder 5: Free",
            seatingTypeId: seatingId("General Admission"),
          }
        : undefined,
  });
}

// ---------------------------------------------------------------------------
// Materialisation
// ---------------------------------------------------------------------------

const seedToDetail = (seed: EventSeed, index: number): EventDetail => {
  const startDate =
    seed.allDay === true ? at(seed.offsetDays, 0) : at(seed.offsetDays, seed.hour);

  const endDate = new Date(startDate);
  if (seed.allDay === true) {
    endDate.setUTCHours(0, 0, 0, 0);
  } else {
    endDate.setUTCHours(endDate.getUTCHours() + seed.durationHours);
  }

  const name =
    seed.nameSuffix !== undefined
      ? `${toPathSegment(seed.title)}-${seed.nameSuffix}`
      : `${toPathSegment(seed.title)}-${(index + 1).toString(36).padStart(4, "0")}`;

  const area = toPathSegment(seed.area);
  const department = toPathSegment(seed.department);
  const [year, month, day] = toDateSegments(startDate);
  const path = `${EVENTS_ROOT}/${area}/${department}/${year}/${month}/${day}/${name}`;

  const input: EventInput = {
    type: seed.type,
    title: seed.title,
    startDate,
    endDate,
    allDay: seed.allDay ?? false,
    shortDescription: seed.shortDescription,
    calendarIds: seed.calendars.map(([a, d]) => calId(a, d)),
    categoryIds: (seed.categories ?? []).map(categoryId).filter((id) => id !== ""),
    location: seed.location,
    status: seed.status,
    area,
    department,
    internal: { ...emptyInternal, ...seed.internal },
    external: { ...emptyExternal, ...seed.external },
  };

  return {
    ...input,
    itemId: mockId("evt", index + 1),
    path,
    name,
  };
};

export const MOCK_EVENTS: EventDetail[] = EVENT_SEEDS.map(seedToDetail);

/**
 * The folders the fixture events already live in, so that ensureFolderPath
 * against the mock resolves rather than "creating" a folder that should
 * plainly already be there.
 */
export const MOCK_FOLDER_PATHS: string[] = (() => {
  const paths = new Set<string>([EVENTS_ROOT]);
  for (const event of MOCK_EVENTS) {
    const segments = event.path
      .slice(EVENTS_ROOT.length + 1)
      .split("/")
      .slice(0, -1);
    let current = EVENTS_ROOT;
    for (const segment of segments) {
      current = `${current}/${segment}`;
      paths.add(current);
    }
  }
  return [...paths];
})();
