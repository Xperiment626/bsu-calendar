"use client";

/**
 * One row in the event list.
 *
 * Shows title, when, location, calendar chips, a type badge and a status
 * badge, and an edit affordance.
 *
 * There is deliberately no delete control here, and there must never be one.
 */

import NextLink from "next/link";
import { Badge, Box, HStack, Text, VStack } from "@chakra-ui/react";

import { CalendarItem, EventSummary } from "@/lib/sitecore/types";
import {
  EVENT_TYPE_LABEL,
  STATUS_LABEL,
  formatEventWhen,
} from "@/lib/sitecore/mappers";
import { CalendarChips } from "./CalendarChips";

const STATUS_COLOR = {
  draft: "gray",
  active: "green",
  cancelled: "red",
} as const;

const TYPE_COLOR = {
  internal: "blue",
  external: "teal",
} as const;

export const EventRow = ({
  event,
  lookup,
}: {
  event: EventSummary;
  lookup: Map<string, CalendarItem>;
}): React.JSX.Element => (
  <Box
    as={NextLink}
    href={`/events/${encodeURIComponent(event.itemId)}`}
    display="block"
    borderWidth="1px"
    borderRadius="md"
    px="4"
    py="3"
    bg="chakra-body-bg"
    transition="background 0.12s, border-color 0.12s"
    _hover={{ bg: "chakra-subtle-bg", borderColor: "purple.300" }}
    _focusVisible={{ outline: "2px solid", outlineColor: "purple.500" }}
    aria-label={`Edit ${event.title}`}
  >
    <HStack align="flex-start" spacing="4" justify="space-between">
      <VStack align="stretch" spacing="1.5" flex="1" minW={0}>
        <HStack spacing="2" align="center" minW={0}>
          <Text fontWeight="semibold" noOfLines={1} title={event.title}>
            {event.title}
          </Text>
          <Badge colorScheme={TYPE_COLOR[event.type]} flexShrink={0}>
            {EVENT_TYPE_LABEL[event.type]}
          </Badge>
          <Badge
            colorScheme={STATUS_COLOR[event.status]}
            variant="subtle"
            flexShrink={0}
          >
            {STATUS_LABEL[event.status]}
          </Badge>
        </HStack>

        <HStack
          spacing="2"
          fontSize="sm"
          color="chakra-subtle-text"
          flexWrap="wrap"
        >
          <Text>
            {formatEventWhen(event.startDate, event.endDate, event.allDay)}
          </Text>
          {event.location.trim() !== "" && (
            <>
              <Text aria-hidden>·</Text>
              <Text noOfLines={1}>{event.location}</Text>
            </>
          )}
        </HStack>

        <CalendarChips calendarIds={event.calendarIds} lookup={lookup} />
      </VStack>

      {/* Edit affordance. The whole row is the link; this is the visual cue. */}
      <Text
        fontSize="sm"
        color="purple.600"
        fontWeight="medium"
        flexShrink={0}
        whiteSpace="nowrap"
      >
        Edit &rarr;
      </Text>
    </HStack>
  </Box>
);
