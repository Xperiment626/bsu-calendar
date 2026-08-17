"use client";

/**
 * The /events screen.
 *
 * Loading model: the date/type/status/calendar filters are applied by the
 * data source (server-side in the real one), and the search box filters by
 * title over the rows already loaded. That scope is deliberately bounded -
 * this never tries to load every event ever created - so the count line makes
 * the bound visible: "20 of 62 upcoming events".
 *
 * There is no delete control on this screen or anywhere below it.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import NextLink from "next/link";
import {
  Alert,
  AlertDescription,
  AlertIcon,
  AlertTitle,
  Box,
  Button,
  Center,
  HStack,
  Heading,
  Skeleton,
  Text,
  VStack,
} from "@chakra-ui/react";

import { EventSummary } from "@/lib/sitecore/types";
import {
  useCalendarLookup,
  useDataSource,
} from "@/lib/marketplace/DataSourceProvider";
import { DEFAULT_FILTERS, EventFilters, FilterState } from "./EventFilters";
import { EventRow } from "./EventRow";

const PAGE_SIZE = 20;

const describeWindow = (window: FilterState): string => {
  switch (window.dateWindow) {
    case "upcoming":
      return "upcoming";
    case "next30":
      return "in the next 30 days";
    case "past":
      return "past";
    case "all":
      return "total";
  }
};

const LoadingSkeleton = (): React.JSX.Element => (
  <VStack align="stretch" spacing="2" data-testid="list-skeleton">
    {Array.from({ length: 6 }, (_, index) => (
      <Skeleton key={index} height="86px" borderRadius="md" />
    ))}
  </VStack>
);

export const EventList = (): React.JSX.Element => {
  const {
    source,
    calendars,
    isLoading: isLoadingRefData,
    error: refDataError,
    reload,
  } = useDataSource();
  const lookup = useCalendarLookup();

  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  // Discards responses from a filter change the user has already moved past.
  const requestId = useRef(0);

  const fetchPage = useCallback(
    async (after: string | undefined, append: boolean): Promise<void> => {
      if (source === null) return;

      const current = ++requestId.current;
      if (append) setIsLoadingMore(true);
      else setIsLoading(true);
      setError(null);

      try {
        const page = await source.listEvents({
          dateWindow: filters.dateWindow,
          type: filters.type,
          status: filters.status,
          calendarId: filters.calendarId,
          first: PAGE_SIZE,
          after,
        });

        if (current !== requestId.current) return;

        setEvents((previous) =>
          append ? [...previous, ...page.items] : page.items,
        );
        setTotal(page.total);
        setCursor(page.cursor);
        setHasMore(page.hasMore);
      } catch (cause) {
        if (current !== requestId.current) return;
        setError(
          cause instanceof Error ? cause : new Error("Could not load events."),
        );
      } finally {
        if (current === requestId.current) {
          setIsLoading(false);
          setIsLoadingMore(false);
        }
      }
    },
    [source, filters.dateWindow, filters.type, filters.status, filters.calendarId],
  );

  // Refetch whenever a source-side filter changes. The search box is not in
  // this dependency list - it filters the loaded window client-side.
  useEffect(() => {
    void fetchPage(undefined, false);
  }, [fetchPage]);

  /** Client-side title search over the loaded window. */
  const visible = useMemo(() => {
    const needle = filters.search.trim().toLowerCase();
    if (needle === "") return events;
    return events.filter((event) => event.title.toLowerCase().includes(needle));
  }, [events, filters.search]);

  const isSearching = filters.search.trim() !== "";
  const isBusy = isLoading || isLoadingRefData;

  const countLine = isSearching
    ? `${visible.length} of ${events.length} loaded ${describeWindow(filters)} events match “${filters.search.trim()}”`
    : `${events.length} of ${total} ${describeWindow(filters)} event${total === 1 ? "" : "s"}`;

  return (
    <VStack align="stretch" spacing="5">
      <HStack justify="space-between" align="center" flexWrap="wrap" gap="3">
        <Box>
          <Heading size="lg">Calendar &amp; Events</Heading>
          <Text fontSize="sm" color="chakra-subtle-text" mt="1">
            Create and update Ball State University events. Items are written
            to Data/Calendar/Events.
          </Text>
        </Box>
        <Button as={NextLink} href="/events/new" colorScheme="purple">
          New event
        </Button>
      </HStack>

      {refDataError !== null && (
        <Alert status="error" borderRadius="md">
          <AlertIcon />
          <Box flex="1">
            <AlertTitle fontSize="sm">Could not load calendars</AlertTitle>
            <AlertDescription fontSize="sm">
              {refDataError.message}
            </AlertDescription>
          </Box>
          <Button size="sm" onClick={reload}>
            Retry
          </Button>
        </Alert>
      )}

      <EventFilters
        filters={filters}
        calendars={calendars}
        onChange={setFilters}
        isDisabled={isBusy && events.length === 0}
      />

      <HStack justify="space-between" align="baseline" flexWrap="wrap">
        <Text fontSize="sm" color="chakra-subtle-text" data-testid="count-line">
          {isBusy && events.length === 0 ? "Loading…" : countLine}
        </Text>
        {isSearching && (
          <Text fontSize="xs" color="chakra-subtle-text">
            Search covers the {events.length} loaded rows, not the whole tree.
          </Text>
        )}
      </HStack>

      {error !== null ? (
        <Alert status="error" borderRadius="md">
          <AlertIcon />
          <Box flex="1">
            <AlertTitle fontSize="sm">Could not load events</AlertTitle>
            <AlertDescription fontSize="sm">{error.message}</AlertDescription>
          </Box>
          <Button size="sm" onClick={() => void fetchPage(undefined, false)}>
            Retry
          </Button>
        </Alert>
      ) : isBusy && events.length === 0 ? (
        <LoadingSkeleton />
      ) : visible.length === 0 ? (
        <Center
          borderWidth="1px"
          borderStyle="dashed"
          borderRadius="md"
          py="12"
          px="6"
        >
          <VStack spacing="2">
            <Text fontWeight="medium">
              {isSearching
                ? `No loaded event matches “${filters.search.trim()}”`
                : "No events match these filters"}
            </Text>
            <Text fontSize="sm" color="chakra-subtle-text" textAlign="center">
              {isSearching
                ? "Try loading more rows, or clear the search to see the full window."
                : "Adjust the filters above, or create the first one."}
            </Text>
            {!isSearching && (
              <Button
                as={NextLink}
                href="/events/new"
                size="sm"
                colorScheme="purple"
                mt="2"
              >
                New event
              </Button>
            )}
          </VStack>
        </Center>
      ) : (
        <VStack align="stretch" spacing="2" data-testid="event-list">
          {visible.map((event) => (
            <EventRow key={event.itemId} event={event} lookup={lookup} />
          ))}
        </VStack>
      )}

      {hasMore && error === null && (
        <Center>
          <Button
            onClick={() => void fetchPage(cursor, true)}
            isLoading={isLoadingMore}
            loadingText="Loading"
            variant="outline"
            size="sm"
          >
            Load more ({total - events.length} remaining)
          </Button>
        </Center>
      )}
    </VStack>
  );
};
