"use client";

/**
 * Renders an event's calendars as chips in a list row.
 *
 * An event can be cross-posted to nine calendars. Rendering nine chips would
 * wreck the row, so this shows the first two and collapses the rest into a
 * "+N more" chip that names them on hover. The row height stays fixed no
 * matter how many calendars an event belongs to.
 */

import { HStack, Tag, TagLabel, Tooltip } from "@chakra-ui/react";

import { CalendarItem } from "@/lib/sitecore/types";

const VISIBLE_CHIPS = 2;

export const CalendarChips = ({
  calendarIds,
  lookup,
}: {
  calendarIds: string[];
  lookup: Map<string, CalendarItem>;
}): React.JSX.Element => {
  const titles = calendarIds.map(
    (id) => lookup.get(id)?.title ?? "Unknown calendar",
  );

  if (titles.length === 0) {
    return (
      <Tag size="sm" colorScheme="orange" variant="subtle" flexShrink={0}>
        <TagLabel>No calendar</TagLabel>
      </Tag>
    );
  }

  const visible = titles.slice(0, VISIBLE_CHIPS);
  const hidden = titles.slice(VISIBLE_CHIPS);

  return (
    <HStack spacing="1" flexWrap="nowrap" minW={0}>
      {visible.map((title, index) => (
        <Tag
          // Titles can repeat if two calendars share a name, so index-qualify.
          key={`${title}-${index}`}
          size="sm"
          colorScheme="purple"
          variant="subtle"
          flexShrink={1}
          minW={0}
        >
          <TagLabel noOfLines={1}>{title}</TagLabel>
        </Tag>
      ))}

      {hidden.length > 0 && (
        <Tooltip label={hidden.join(", ")} placement="top" hasArrow>
          <Tag
            size="sm"
            colorScheme="purple"
            variant="outline"
            flexShrink={0}
            cursor="default"
          >
            <TagLabel>+{hidden.length} more</TagLabel>
          </Tag>
        </Tooltip>
      )}
    </HStack>
  );
};
