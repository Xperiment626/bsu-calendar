"use client";

/**
 * Searchable multiselect for the Calendars field.
 *
 * The Calendars multilist is the heart of the model - an event can be
 * cross-posted to nine calendars - so this has to stay usable at that size.
 * Selected calendars render as removable chips above the search box, grouped
 * options below it.
 *
 * Note there is no parent-child relationship between calendars and events.
 * This picks items to reference, nothing more.
 */

import { useMemo, useState } from "react";
import {
  Box,
  Button,
  Checkbox,
  HStack,
  Input,
  InputGroup,
  InputLeftElement,
  Tag,
  TagCloseButton,
  TagLabel,
  Text,
  VStack,
  Wrap,
  WrapItem,
} from "@chakra-ui/react";

import { CalendarItem } from "@/lib/sitecore/types";

export const CalendarMultiSelect = ({
  calendars,
  selectedIds,
  onChange,
  hasError = false,
  isDisabled = false,
}: {
  calendars: CalendarItem[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  /** The FormControl above renders the message; this just tints the border. */
  hasError?: boolean;
  isDisabled?: boolean;
}): React.JSX.Element => {
  const [search, setSearch] = useState("");

  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);

  const byId = useMemo(
    () => new Map(calendars.map((c) => [c.itemId, c])),
    [calendars],
  );

  /** Options grouped by area, filtered by the search box. */
  const grouped = useMemo(() => {
    const needle = search.trim().toLowerCase();

    const matching = calendars.filter((calendar) => {
      if (needle === "") return true;
      return (
        calendar.title.toLowerCase().includes(needle) ||
        calendar.area.toLowerCase().includes(needle) ||
        calendar.department.toLowerCase().includes(needle)
      );
    });

    const groups = new Map<string, CalendarItem[]>();
    for (const calendar of matching) {
      const existing = groups.get(calendar.area);
      if (existing === undefined) {
        groups.set(calendar.area, [calendar]);
      } else {
        existing.push(calendar);
      }
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [calendars, search]);

  const toggle = (itemId: string): void => {
    if (isDisabled) return;
    onChange(
      selected.has(itemId)
        ? selectedIds.filter((id) => id !== itemId)
        : [...selectedIds, itemId],
    );
  };

  return (
    <VStack align="stretch" spacing="3">
      {selectedIds.length > 0 && (
        <Wrap spacing="2" data-testid="selected-calendars">
          {selectedIds.map((id) => {
            const calendar = byId.get(id);
            return (
              <WrapItem key={id}>
                <Tag size="md" colorScheme="purple" borderRadius="full">
                  <TagLabel>{calendar?.title ?? "Unknown calendar"}</TagLabel>
                  {!isDisabled && (
                    <TagCloseButton
                      aria-label={`Remove ${calendar?.title ?? "calendar"}`}
                      onClick={() => toggle(id)}
                    />
                  )}
                </Tag>
              </WrapItem>
            );
          })}
        </Wrap>
      )}

      <InputGroup size="sm">
        <InputLeftElement pointerEvents="none">
          <Box as="span" aria-hidden opacity={0.6}>
            &#8981;
          </Box>
        </InputLeftElement>
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search calendars by name, area or department"
          isDisabled={isDisabled}
          aria-label="Search calendars"
          borderRadius="md"
        />
      </InputGroup>

      <Box
        borderWidth="1px"
        borderColor={hasError ? "red.400" : "chakra-border-color"}
        borderRadius="md"
        maxH="260px"
        overflowY="auto"
        px="3"
        py="2"
      >
        {grouped.length === 0 ? (
          <Text fontSize="sm" color="chakra-subtle-text" py="2">
            No calendars match &ldquo;{search}&rdquo;.
          </Text>
        ) : (
          <VStack align="stretch" spacing="3">
            {grouped.map(([area, items]) => (
              <Box key={area}>
                <Text
                  fontSize="xs"
                  fontWeight="bold"
                  textTransform="uppercase"
                  letterSpacing="wide"
                  color="chakra-subtle-text"
                  mb="1"
                >
                  {area}
                </Text>
                <VStack align="stretch" spacing="1">
                  {items.map((calendar) => (
                    <Checkbox
                      key={calendar.itemId}
                      isChecked={selected.has(calendar.itemId)}
                      onChange={() => toggle(calendar.itemId)}
                      isDisabled={isDisabled}
                      size="sm"
                    >
                      <HStack spacing="2" align="baseline">
                        <Text fontSize="sm">{calendar.title}</Text>
                        <Text fontSize="xs" color="chakra-subtle-text">
                          {calendar.area}/{calendar.department}
                        </Text>
                      </HStack>
                    </Checkbox>
                  ))}
                </VStack>
              </Box>
            ))}
          </VStack>
        )}
      </Box>

      <HStack justify="space-between">
        <Text fontSize="xs" color="chakra-subtle-text">
          {selectedIds.length} selected · at least one required
        </Text>
        {selectedIds.length > 0 && !isDisabled && (
          <Button size="xs" variant="link" onClick={() => onChange([])}>
            Clear selection
          </Button>
        )}
      </HStack>
    </VStack>
  );
};
