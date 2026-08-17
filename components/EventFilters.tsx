"use client";

/**
 * Search box, filter chips and the calendar dropdown.
 *
 * The chips are three independent groups that combine: a date window (single
 * choice, Upcoming by default), type (Internal / External, toggle off to
 * clear) and status (Draft). Clicking an active toggle chip clears it, which
 * is why type and status are `undefined` rather than a default value.
 */

import type { Dispatch, SetStateAction } from "react";
import {
  Box,
  Button,
  HStack,
  Input,
  InputGroup,
  InputLeftElement,
  InputRightElement,
  Select,
  Tag,
  TagLabel,
  Text,
  Wrap,
  WrapItem,
} from "@chakra-ui/react";

import {
  CalendarItem,
  DateWindow,
  EventStatus,
  EventType,
} from "@/lib/sitecore/types";

export interface FilterState {
  dateWindow: DateWindow;
  type?: EventType;
  status?: EventStatus;
  calendarId?: string;
  search: string;
}

export const DEFAULT_FILTERS: FilterState = {
  dateWindow: "upcoming",
  search: "",
};

const DATE_CHIPS: Array<{ value: DateWindow; label: string }> = [
  { value: "upcoming", label: "Upcoming" },
  { value: "next30", label: "Next 30 days" },
  { value: "past", label: "Past" },
  { value: "all", label: "All dates" },
];

const FilterChip = ({
  label,
  isActive,
  onClick,
}: {
  label: string;
  isActive: boolean;
  onClick: () => void;
}): React.JSX.Element => (
  <Tag
    as="button"
    type="button"
    size="md"
    borderRadius="full"
    cursor="pointer"
    variant={isActive ? "solid" : "outline"}
    colorScheme={isActive ? "purple" : "gray"}
    onClick={onClick}
    aria-pressed={isActive}
    _focusVisible={{ outline: "2px solid", outlineColor: "purple.500" }}
  >
    <TagLabel>{label}</TagLabel>
  </Tag>
);

export const EventFilters = ({
  filters,
  calendars,
  onChange,
  isDisabled = false,
}: {
  filters: FilterState;
  calendars: CalendarItem[];
  /**
   * Takes a state updater, not a value. Two chip clicks landing in the same
   * React batch would otherwise both spread the same stale `filters` and the
   * first change would be silently lost.
   */
  onChange: Dispatch<SetStateAction<FilterState>>;
  isDisabled?: boolean;
}): React.JSX.Element => {
  const set = (patch: Partial<FilterState>): void =>
    onChange((previous) => ({ ...previous, ...patch }));

  /** Toggle chips clear themselves when they are already active. */
  const toggleType = (type: EventType): void =>
    onChange((previous) => ({
      ...previous,
      type: previous.type === type ? undefined : type,
    }));

  const toggleStatus = (status: EventStatus): void =>
    onChange((previous) => ({
      ...previous,
      status: previous.status === status ? undefined : status,
    }));

  const isFiltered =
    filters.dateWindow !== DEFAULT_FILTERS.dateWindow ||
    filters.type !== undefined ||
    filters.status !== undefined ||
    filters.calendarId !== undefined ||
    filters.search !== "";

  return (
    <Box>
      <HStack spacing="3" align="center" mb="3" flexWrap="wrap">
        <InputGroup size="md" maxW="360px" flex="1" minW="240px">
          <InputLeftElement pointerEvents="none">
            <Box as="span" aria-hidden opacity={0.6}>
              &#8981;
            </Box>
          </InputLeftElement>
          <Input
            value={filters.search}
            onChange={(event) => set({ search: event.target.value })}
            placeholder="Search loaded events by title"
            aria-label="Search events by title"
            isDisabled={isDisabled}
          />
          {filters.search !== "" && (
            <InputRightElement>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => set({ search: "" })}
                aria-label="Clear search"
              >
                &#10005;
              </Button>
            </InputRightElement>
          )}
        </InputGroup>

        <Select
          size="md"
          maxW="280px"
          value={filters.calendarId ?? ""}
          onChange={(event) =>
            set({
              calendarId:
                event.target.value === "" ? undefined : event.target.value,
            })
          }
          aria-label="Filter by calendar"
          isDisabled={isDisabled}
        >
          <option value="">All calendars</option>
          {calendars.map((calendar) => (
            <option key={calendar.itemId} value={calendar.itemId}>
              {calendar.area}/{calendar.department} — {calendar.title}
            </option>
          ))}
        </Select>

        {isFiltered && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onChange(() => DEFAULT_FILTERS)}
            isDisabled={isDisabled}
          >
            Reset filters
          </Button>
        )}
      </HStack>

      <Wrap spacing="2" align="center">
        {DATE_CHIPS.map((chip) => (
          <WrapItem key={chip.value}>
            <FilterChip
              label={chip.label}
              isActive={filters.dateWindow === chip.value}
              onClick={() => set({ dateWindow: chip.value })}
            />
          </WrapItem>
        ))}

        <WrapItem>
          <Text aria-hidden color="chakra-border-color" px="1" userSelect="none">
            |
          </Text>
        </WrapItem>

        <WrapItem>
          <FilterChip
            label="External"
            isActive={filters.type === "external"}
            onClick={() => toggleType("external")}
          />
        </WrapItem>
        <WrapItem>
          <FilterChip
            label="Internal"
            isActive={filters.type === "internal"}
            onClick={() => toggleType("internal")}
          />
        </WrapItem>
        <WrapItem>
          <FilterChip
            label="Draft"
            isActive={filters.status === "draft"}
            onClick={() => toggleStatus("draft")}
          />
        </WrapItem>
      </Wrap>
    </Box>
  );
};
