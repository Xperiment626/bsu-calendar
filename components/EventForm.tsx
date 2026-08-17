"use client";

/**
 * The create and edit form. One component, two modes.
 *
 * Rules worth knowing before changing anything here:
 *   - The type toggle is disabled in edit mode. Changing an item's template
 *     after creation is not something this app does.
 *   - Validation errors render inline, next to the field. Never an alert().
 *   - The path preview updates live from area, department and start date.
 *   - Hero image is a text path. There is no media picker inside the iframe.
 *   - Full description is a plain textarea serialised to paragraph HTML.
 *   - There is no delete button, and there must never be one.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import NextLink from "next/link";
import {
  Alert,
  AlertDescription,
  AlertIcon,
  AlertTitle,
  Box,
  Button,
  ButtonGroup,
  Checkbox,
  Divider,
  FormControl,
  FormErrorMessage,
  FormHelperText,
  FormLabel,
  HStack,
  Heading,
  Input,
  Select,
  Skeleton,
  Stack,
  Text,
  Textarea,
  VStack,
  useToast,
} from "@chakra-ui/react";

import { EventDetail, EventInput, EventStatus, EventType } from "@/lib/sitecore/types";
import { useDataSource } from "@/lib/marketplace/DataSourceProvider";
import {
  fromDateTimeLocalValue,
  toDateInputValue,
  toDateTimeLocalValue,
} from "@/lib/sitecore/mappers";
import { CalendarMultiSelect } from "./CalendarMultiSelect";
import { PathPreview } from "./PathPreview";

// ---------------------------------------------------------------------------
// Form state
// ---------------------------------------------------------------------------

/**
 * Dates are held as the raw input strings rather than Dates so that a
 * half-typed "2026-09-1" does not become an Invalid Date mid-keystroke and
 * blank the path preview.
 */
interface FormState {
  type: EventType;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  shortDescription: string;
  calendarIds: string[];
  categoryIds: string[];
  location: string;
  area: string;
  department: string;
  internalDepartment: string;
  contactEmail: string;
  heroImage: string;
  fullDescription: string;
  venueId: string;
  seriesId: string;
  ticketsOnSaleDate: string;
  ticketUrl: string;
  ticketPricing: string;
  seatingTypeId: string;
}

const EMPTY_FORM: FormState = {
  type: "internal",
  title: "",
  start: "",
  end: "",
  allDay: false,
  shortDescription: "",
  calendarIds: [],
  categoryIds: [],
  location: "",
  area: "",
  department: "",
  internalDepartment: "",
  contactEmail: "",
  heroImage: "",
  fullDescription: "",
  venueId: "",
  seriesId: "",
  ticketsOnSaleDate: "",
  ticketUrl: "",
  ticketPricing: "",
  seatingTypeId: "",
};

const detailToForm = (detail: EventDetail): FormState => ({
  type: detail.type,
  title: detail.title,
  start: detail.allDay
    ? toDateInputValue(detail.startDate)
    : toDateTimeLocalValue(detail.startDate),
  end: detail.allDay
    ? toDateInputValue(detail.endDate)
    : toDateTimeLocalValue(detail.endDate),
  allDay: detail.allDay,
  shortDescription: detail.shortDescription,
  calendarIds: [...detail.calendarIds],
  categoryIds: [...detail.categoryIds],
  location: detail.location,
  area: detail.area,
  department: detail.department,
  internalDepartment: detail.internal.department,
  contactEmail: detail.internal.contactEmail,
  heroImage: detail.external.heroImage,
  fullDescription: detail.external.fullDescription,
  venueId: detail.external.venueId,
  seriesId: detail.external.seriesId,
  ticketsOnSaleDate: toDateInputValue(detail.external.ticketsOnSaleDate),
  ticketUrl: detail.external.ticketUrl,
  ticketPricing: detail.external.ticketPricing,
  seatingTypeId: detail.external.seatingTypeId,
});

const formToInput = (form: FormState, status: EventStatus): EventInput => {
  const start = fromDateTimeLocalValue(form.start) ?? new Date();
  const end = fromDateTimeLocalValue(form.end) ?? start;

  return {
    type: form.type,
    title: form.title.trim(),
    startDate: start,
    endDate: end,
    allDay: form.allDay,
    shortDescription: form.shortDescription,
    calendarIds: form.calendarIds,
    categoryIds: form.categoryIds,
    location: form.location,
    status,
    area: form.area,
    department: form.department,
    internal: {
      department: form.internalDepartment,
      contactEmail: form.contactEmail,
    },
    external: {
      heroImage: form.heroImage,
      fullDescription: form.fullDescription,
      venueId: form.venueId,
      seriesId: form.seriesId,
      ticketsOnSaleDate: fromDateTimeLocalValue(form.ticketsOnSaleDate),
      ticketUrl: form.ticketUrl,
      ticketPricing: form.ticketPricing,
      seatingTypeId: form.seatingTypeId,
    },
  };
};

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

type FieldErrors = Partial<Record<keyof FormState, string>>;

const validate = (form: FormState): FieldErrors => {
  const errors: FieldErrors = {};

  if (form.title.trim() === "") errors.title = "A title is required.";

  const start = fromDateTimeLocalValue(form.start);
  const end = fromDateTimeLocalValue(form.end);

  if (start === null) errors.start = "A start date is required.";
  if (end !== null && start !== null && end < start) {
    errors.end = "The end must be at or after the start.";
  }

  if (form.calendarIds.length === 0) {
    errors.calendarIds = "Choose at least one calendar.";
  }

  if (form.area.trim() === "") {
    errors.area = "An area is required — it forms part of the item path.";
  }
  if (form.department.trim() === "") {
    errors.department =
      "A department is required — it forms part of the item path.";
  }

  if (form.type === "external" && form.ticketUrl.trim() !== "") {
    try {
      new URL(form.ticketUrl.trim());
    } catch {
      errors.ticketUrl = "Enter a full URL, including https://.";
    }
  }

  return errors;
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const EventForm = ({
  itemId,
}: {
  /** Present in edit mode, absent when creating. */
  itemId?: string;
}): React.JSX.Element => {
  const router = useRouter();
  const toast = useToast();
  const { source, calendars, taxonomy, isLoading: isLoadingRefData } =
    useDataSource();

  const isEditMode = itemId !== undefined;

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [existing, setExisting] = useState<EventDetail | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isLoading, setIsLoading] = useState(isEditMode);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [saveError, setSaveError] = useState<Error | null>(null);
  const [savingAs, setSavingAs] = useState<null | "draft" | "publish">(null);
  const [hasSubmitted, setHasSubmitted] = useState(false);

  /**
   * Re-entrancy guard for save.
   *
   * `savingAs` disables the buttons, but only after React re-renders. A fast
   * double-click lands both handlers before that, and in create mode that
   * would produce two items - each with its own timestamp slug, so nothing
   * would even collide to reveal the mistake. A ref blocks the second call
   * synchronously.
   */
  const saveInFlight = useRef(false);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]): void => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  // Load the existing item in edit mode.
  useEffect(() => {
    if (!isEditMode || source === null) return;

    let cancelled = false;

    const load = async (): Promise<void> => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const detail = await source.getEvent(itemId);
        if (cancelled) return;
        setExisting(detail);
        setForm(detailToForm(detail));
      } catch (cause) {
        if (cancelled) return;
        setLoadError(
          cause instanceof Error ? cause : new Error("Could not load the event."),
        );
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [isEditMode, itemId, source]);

  // Re-validate live once the author has tried to save, so fixing a field
  // clears its error immediately rather than on the next submit.
  useEffect(() => {
    if (hasSubmitted) setErrors(validate(form));
  }, [form, hasSubmitted]);

  const startDate = useMemo(
    () => fromDateTimeLocalValue(form.start),
    [form.start],
  );

  const save = async (mode: "draft" | "publish"): Promise<void> => {
    if (saveInFlight.current) return;

    setHasSubmitted(true);
    setSaveError(null);

    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      // Errors are rendered inline; this just brings the first one into view.
      const [firstField] = Object.keys(found);
      if (firstField !== undefined) {
        document
          .querySelector<HTMLElement>(`[data-field="${firstField}"]`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }

    if (source === null) {
      setSaveError(
        new Error("No data source is available. Try reloading the page."),
      );
      return;
    }

    saveInFlight.current = true;
    setSavingAs(mode);

    try {
      const input = formToInput(form, mode === "publish" ? "active" : "draft");

      let savedId: string;
      let savedPath: string;

      if (isEditMode && itemId !== undefined) {
        await source.updateEvent(itemId, input);
        savedId = itemId;
        savedPath = existing?.path ?? "";
      } else {
        const created = await source.createEvent(input);
        savedId = created.itemId;
        savedPath = created.path;
      }

      if (mode === "publish") {
        // Fire and forget. The operation is never polled - see the brief.
        const { operationId } = await source.publishEvent(savedId);
        toast({
          title: "Publish requested",
          description: `Operation ${operationId}. Refresh in a moment to see the published state.`,
          status: "info",
          duration: 8000,
          isClosable: true,
        });
      }

      toast({
        title: isEditMode ? "Event updated" : "Event created",
        description: savedPath,
        status: "success",
        duration: 6000,
        isClosable: true,
      });

      router.push("/events");
    } catch (cause) {
      setSaveError(
        cause instanceof Error ? cause : new Error("Could not save the event."),
      );
    } finally {
      saveInFlight.current = false;
      setSavingAs(null);
    }
  };

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  if (isLoading || (isLoadingRefData && calendars.length === 0)) {
    return (
      <VStack align="stretch" spacing="4" data-testid="form-skeleton">
        <Skeleton height="40px" width="280px" />
        <Skeleton height="120px" />
        <Skeleton height="240px" />
        <Skeleton height="180px" />
      </VStack>
    );
  }

  if (loadError !== null) {
    return (
      <VStack align="stretch" spacing="4">
        <Alert status="error" borderRadius="md">
          <AlertIcon />
          <Box flex="1">
            <AlertTitle fontSize="sm">Could not load this event</AlertTitle>
            <AlertDescription fontSize="sm">{loadError.message}</AlertDescription>
          </Box>
        </Alert>
        <Button
          as={NextLink}
          href="/events"
          variant="outline"
          alignSelf="flex-start"
        >
          Back to events
        </Button>
      </VStack>
    );
  }

  const isSaving = savingAs !== null;
  const isExternal = form.type === "external";

  return (
    <VStack align="stretch" spacing="6" pb="10">
      <Box>
        <Button
          as={NextLink}
          href="/events"
          variant="link"
          size="sm"
          mb="2"
          colorScheme="purple"
        >
          &larr; Back to events
        </Button>
        <Heading size="lg">{isEditMode ? "Edit event" : "New event"}</Heading>
        {isEditMode && existing !== null && (
          <Text fontSize="sm" color="chakra-subtle-text" mt="1">
            {existing.title}
          </Text>
        )}
      </Box>

      {saveError !== null && (
        <Alert status="error" borderRadius="md">
          <AlertIcon />
          <Box flex="1">
            <AlertTitle fontSize="sm">Could not save</AlertTitle>
            <AlertDescription fontSize="sm">{saveError.message}</AlertDescription>
          </Box>
        </Alert>
      )}

      {/* --------------------------------------------------------------- */}
      {/* 1. Event type                                                    */}
      {/* --------------------------------------------------------------- */}
      <FormControl>
        <FormLabel fontSize="sm">Event type</FormLabel>
        <ButtonGroup isAttached variant="outline" size="sm">
          {(["internal", "external"] as const).map((type) => (
            <Button
              key={type}
              onClick={() => set("type", type)}
              isDisabled={isEditMode || isSaving}
              colorScheme={form.type === type ? "purple" : "gray"}
              variant={form.type === type ? "solid" : "outline"}
              aria-pressed={form.type === type}
              data-testid={`type-${type}`}
              textTransform="capitalize"
            >
              {type}
            </Button>
          ))}
        </ButtonGroup>
        <FormHelperText fontSize="xs">
          {isEditMode
            ? "An event's template cannot be changed after it is created."
            : "External events add ticketing, venue and hero image fields."}
        </FormHelperText>
      </FormControl>

      <Divider />

      {/* --------------------------------------------------------------- */}
      {/* 2. Base fields                                                   */}
      {/* --------------------------------------------------------------- */}
      <VStack align="stretch" spacing="4">
        <Heading size="sm">Event details</Heading>

        <FormControl isInvalid={errors.title !== undefined} data-field="title">
          <FormLabel fontSize="sm">Title</FormLabel>
          <Input
            value={form.title}
            onChange={(event) => set("title", event.target.value)}
            placeholder="Fall Convocation and All-Campus Welcome"
            isDisabled={isSaving}
          />
          <FormErrorMessage>{errors.title}</FormErrorMessage>
        </FormControl>

        <FormControl>
          <Checkbox
            isChecked={form.allDay}
            onChange={(event) => {
              const allDay = event.target.checked;
              // Switching to all-day drops the time component from both
              // inputs so the stored value really is midnight.
              setForm((previous) => ({
                ...previous,
                allDay,
                start: allDay
                  ? previous.start.slice(0, 10)
                  : previous.start.length === 10
                    ? `${previous.start}T09:00`
                    : previous.start,
                end: allDay
                  ? previous.end.slice(0, 10)
                  : previous.end.length === 10
                    ? `${previous.end}T17:00`
                    : previous.end,
              }));
            }}
            isDisabled={isSaving}
          >
            <Text fontSize="sm">All day</Text>
          </Checkbox>
        </FormControl>

        <Stack direction={{ base: "column", md: "row" }} spacing="4">
          <FormControl isInvalid={errors.start !== undefined} data-field="start">
            <FormLabel fontSize="sm">Starts</FormLabel>
            <Input
              type={form.allDay ? "date" : "datetime-local"}
              value={form.start}
              onChange={(event) => set("start", event.target.value)}
              isDisabled={isSaving}
            />
            {errors.start === undefined ? (
              <FormHelperText fontSize="xs">
                Stored and shown in UTC.
              </FormHelperText>
            ) : (
              <FormErrorMessage>{errors.start}</FormErrorMessage>
            )}
          </FormControl>

          <FormControl isInvalid={errors.end !== undefined} data-field="end">
            <FormLabel fontSize="sm">Ends</FormLabel>
            <Input
              type={form.allDay ? "date" : "datetime-local"}
              value={form.end}
              onChange={(event) => set("end", event.target.value)}
              isDisabled={isSaving}
            />
            <FormErrorMessage>{errors.end}</FormErrorMessage>
          </FormControl>
        </Stack>

        <FormControl>
          <FormLabel fontSize="sm">Short description</FormLabel>
          <Textarea
            value={form.shortDescription}
            onChange={(event) => set("shortDescription", event.target.value)}
            placeholder="The teaser shown in listings."
            rows={3}
            isDisabled={isSaving}
          />
        </FormControl>

        <FormControl
          isInvalid={errors.calendarIds !== undefined}
          data-field="calendarIds"
        >
          <FormLabel fontSize="sm">Calendars</FormLabel>
          <CalendarMultiSelect
            calendars={calendars}
            selectedIds={form.calendarIds}
            onChange={(ids) => set("calendarIds", ids)}
            hasError={errors.calendarIds !== undefined}
            isDisabled={isSaving}
          />
          <FormErrorMessage>{errors.calendarIds}</FormErrorMessage>
        </FormControl>

        <FormControl>
          <FormLabel fontSize="sm">Location</FormLabel>
          <Input
            value={form.location}
            onChange={(event) => set("location", event.target.value)}
            placeholder="Emens Auditorium"
            isDisabled={isSaving}
          />
        </FormControl>

        <FormControl>
          <FormLabel fontSize="sm">Categories</FormLabel>
          <Box
            borderWidth="1px"
            borderRadius="md"
            px="3"
            py="2"
            maxH="160px"
            overflowY="auto"
          >
            <VStack align="stretch" spacing="1">
              {taxonomy.categories.length === 0 ? (
                <Text fontSize="sm" color="chakra-subtle-text">
                  No categories available.
                </Text>
              ) : (
                taxonomy.categories.map((category) => (
                  <Checkbox
                    key={category.itemId}
                    size="sm"
                    isChecked={form.categoryIds.includes(category.itemId)}
                    isDisabled={isSaving}
                    onChange={() =>
                      set(
                        "categoryIds",
                        form.categoryIds.includes(category.itemId)
                          ? form.categoryIds.filter(
                              (id) => id !== category.itemId,
                            )
                          : [...form.categoryIds, category.itemId],
                      )
                    }
                  >
                    <Text fontSize="sm">{category.title}</Text>
                  </Checkbox>
                ))
              )}
            </VStack>
          </Box>
          <FormHelperText fontSize="xs">Optional.</FormHelperText>
        </FormControl>
      </VStack>

      <Divider />

      {/* --------------------------------------------------------------- */}
      {/* Path fields. Separated because they decide where the item lands. */}
      {/* --------------------------------------------------------------- */}
      <VStack align="stretch" spacing="4">
        <Box>
          <Heading size="sm">Location in the content tree</Heading>
          <Text fontSize="xs" color="chakra-subtle-text" mt="1">
            Area and department decide the folder. They are set here
            explicitly, not taken from the calendars above — an event can
            belong to nine calendars but lives in exactly one folder.
          </Text>
        </Box>

        <Stack direction={{ base: "column", md: "row" }} spacing="4">
          <FormControl isInvalid={errors.area !== undefined} data-field="area">
            <FormLabel fontSize="sm">Area</FormLabel>
            <Input
              value={form.area}
              onChange={(event) => set("area", event.target.value)}
              placeholder="academics"
              list="area-suggestions"
              isDisabled={isSaving}
            />
            <datalist id="area-suggestions">
              {[...new Set(calendars.map((c) => c.area))].map((area) => (
                <option key={area} value={area} />
              ))}
            </datalist>
            <FormErrorMessage>{errors.area}</FormErrorMessage>
          </FormControl>

          <FormControl
            isInvalid={errors.department !== undefined}
            data-field="department"
          >
            <FormLabel fontSize="sm">Department</FormLabel>
            <Input
              value={form.department}
              onChange={(event) => set("department", event.target.value)}
              placeholder="physics-astronomy"
              list="department-suggestions"
              isDisabled={isSaving}
            />
            <datalist id="department-suggestions">
              {[...new Set(calendars.map((c) => c.department))].map((dept) => (
                <option key={dept} value={dept} />
              ))}
            </datalist>
            <FormErrorMessage>{errors.department}</FormErrorMessage>
          </FormControl>
        </Stack>

        {/* 4. Path preview */}
        <PathPreview
          area={form.area}
          department={form.department}
          startDate={startDate}
          title={form.title}
          isEditMode={isEditMode}
          existingPath={existing?.path}
        />
      </VStack>

      {/* --------------------------------------------------------------- */}
      {/* 3. External-only block                                           */}
      {/* --------------------------------------------------------------- */}
      {isExternal && (
        <Box
          borderWidth="1px"
          borderColor="teal.200"
          bg="teal.50"
          _dark={{ bg: "whiteAlpha.50", borderColor: "teal.700" }}
          borderRadius="md"
          p="5"
          data-testid="external-block"
        >
          <VStack align="stretch" spacing="4">
            <Box>
              <Heading size="sm">External event details</Heading>
              <Text fontSize="xs" color="chakra-subtle-text" mt="1">
                Public-facing ticketing and presentation fields. Only stored on
                the ExternalEvent template.
              </Text>
            </Box>

            <FormControl>
              <FormLabel fontSize="sm">Full description</FormLabel>
              <Textarea
                value={form.fullDescription}
                onChange={(event) => set("fullDescription", event.target.value)}
                placeholder={
                  "Blank lines start a new paragraph.\n\nSingle newlines become line breaks."
                }
                rows={6}
                isDisabled={isSaving}
              />
              <FormHelperText fontSize="xs">
                Plain text. Saved as simple paragraph HTML — there is no rich
                text editor in this app.
              </FormHelperText>
            </FormControl>

            <Stack direction={{ base: "column", md: "row" }} spacing="4">
              <FormControl>
                <FormLabel fontSize="sm">Venue</FormLabel>
                <Select
                  value={form.venueId}
                  onChange={(event) => set("venueId", event.target.value)}
                  isDisabled={isSaving}
                  placeholder="Not set"
                >
                  {taxonomy.venues.map((venue) => (
                    <option key={venue.itemId} value={venue.itemId}>
                      {venue.title}
                    </option>
                  ))}
                </Select>
              </FormControl>

              <FormControl>
                <FormLabel fontSize="sm">Series</FormLabel>
                <Select
                  value={form.seriesId}
                  onChange={(event) => set("seriesId", event.target.value)}
                  isDisabled={isSaving}
                  placeholder="Not set"
                >
                  {taxonomy.series.map((series) => (
                    <option key={series.itemId} value={series.itemId}>
                      {series.title}
                    </option>
                  ))}
                </Select>
              </FormControl>

              <FormControl>
                <FormLabel fontSize="sm">Seating</FormLabel>
                <Select
                  value={form.seatingTypeId}
                  onChange={(event) => set("seatingTypeId", event.target.value)}
                  isDisabled={isSaving}
                  placeholder="Not set"
                >
                  {taxonomy.seatingTypes.map((seating) => (
                    <option key={seating.itemId} value={seating.itemId}>
                      {seating.title}
                    </option>
                  ))}
                </Select>
              </FormControl>
            </Stack>

            <Stack direction={{ base: "column", md: "row" }} spacing="4">
              <FormControl>
                <FormLabel fontSize="sm">Tickets on sale</FormLabel>
                <Input
                  type="date"
                  value={form.ticketsOnSaleDate}
                  onChange={(event) =>
                    set("ticketsOnSaleDate", event.target.value)
                  }
                  isDisabled={isSaving}
                />
              </FormControl>

              <FormControl
                isInvalid={errors.ticketUrl !== undefined}
                data-field="ticketUrl"
              >
                <FormLabel fontSize="sm">Ticket URL</FormLabel>
                <Input
                  value={form.ticketUrl}
                  onChange={(event) => set("ticketUrl", event.target.value)}
                  placeholder="https://www.bsu.edu/emens/tickets/"
                  isDisabled={isSaving}
                />
                <FormErrorMessage>{errors.ticketUrl}</FormErrorMessage>
              </FormControl>
            </Stack>

            <FormControl>
              <FormLabel fontSize="sm">Ticket pricing</FormLabel>
              <Textarea
                value={form.ticketPricing}
                onChange={(event) => set("ticketPricing", event.target.value)}
                placeholder={"Orchestra: $65\nBalcony: $32\nStudents: $10"}
                rows={4}
                isDisabled={isSaving}
              />
              <FormHelperText fontSize="xs">One tier per line.</FormHelperText>
            </FormControl>

            <FormControl>
              <FormLabel fontSize="sm">Hero image path</FormLabel>
              <Input
                value={form.heroImage}
                onChange={(event) => set("heroImage", event.target.value)}
                placeholder="/sitecore/media library/Events/2026/my-event-hero"
                fontFamily="mono"
                fontSize="sm"
                isDisabled={isSaving}
              />
              <FormHelperText fontSize="xs">
                A text path. There is no media picker available inside the
                iframe, so nothing is uploaded here.
              </FormHelperText>
            </FormControl>
          </VStack>
        </Box>
      )}

      {/* --------------------------------------------------------------- */}
      {/* Internal-only fields                                             */}
      {/* --------------------------------------------------------------- */}
      {!isExternal && (
        <VStack align="stretch" spacing="4" data-testid="internal-block">
          <Heading size="sm">Internal event details</Heading>
          <Stack direction={{ base: "column", md: "row" }} spacing="4">
            <FormControl>
              <FormLabel fontSize="sm">Owning department</FormLabel>
              <Input
                value={form.internalDepartment}
                onChange={(event) =>
                  set("internalDepartment", event.target.value)
                }
                placeholder="Office of the Registrar"
                isDisabled={isSaving}
              />
            </FormControl>

            <FormControl>
              <FormLabel fontSize="sm">Contact email</FormLabel>
              <Input
                type="email"
                value={form.contactEmail}
                onChange={(event) => set("contactEmail", event.target.value)}
                placeholder="registrar@bsu.edu"
                isDisabled={isSaving}
              />
            </FormControl>
          </Stack>
        </VStack>
      )}

      <Divider />

      {/* --------------------------------------------------------------- */}
      {/* 5. Actions. No delete control - by design.                       */}
      {/* --------------------------------------------------------------- */}
      <HStack spacing="3" flexWrap="wrap">
        <Button
          onClick={() => void save("draft")}
          isLoading={savingAs === "draft"}
          loadingText="Saving"
          isDisabled={isSaving}
          variant="outline"
        >
          Save draft
        </Button>
        <Button
          onClick={() => void save("publish")}
          isLoading={savingAs === "publish"}
          loadingText="Saving"
          isDisabled={isSaving}
          colorScheme="purple"
        >
          Save and publish
        </Button>
        <Button as={NextLink} href="/events" variant="ghost" isDisabled={isSaving}>
          Cancel
        </Button>
      </HStack>

      <Text fontSize="xs" color="chakra-subtle-text">
        “Save draft” sets Status to Draft. “Save and publish” sets Status to
        Active and requests a publish to Experience Edge — the request is not
        polled, so refresh in a moment to see the result.
      </Text>
    </VStack>
  );
};
