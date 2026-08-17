"use client";

/**
 * Live preview of where the item will be created.
 *
 * This is a core feature, not decoration: it is the thing that stops items
 * landing in the wrong folder. It updates on every keystroke in area,
 * department and start date, and it always shows the real zero-padded numeric
 * date segments rather than a formatted date.
 *
 * The segments that are still missing are called out explicitly, because a
 * path containing "<area>" is easy to skim past.
 */

import { Alert, AlertIcon, Box, Code, Text, VStack } from "@chakra-ui/react";

import { buildPreviewPath } from "@/lib/sitecore/pathResolver";

export const PathPreview = ({
  area,
  department,
  startDate,
  title,
  isEditMode,
  existingPath,
}: {
  area: string;
  department: string;
  startDate: Date | null;
  title: string;
  isEditMode: boolean;
  existingPath?: string;
}): React.JSX.Element => {
  const { path, missing } = buildPreviewPath(area, department, startDate, title);

  // In edit mode the item already exists and is not moved by a save, so
  // showing a *computed* path would be a lie. Show where it actually lives.
  if (isEditMode) {
    return (
      <VStack align="stretch" spacing="2">
        <Text fontSize="sm" fontWeight="semibold">
          Item path
        </Text>
        <Box
          bg="chakra-subtle-bg"
          borderWidth="1px"
          borderRadius="md"
          px="3"
          py="2"
          overflowX="auto"
        >
          <Code
            fontSize="xs"
            bg="transparent"
            px="0"
            whiteSpace="pre"
            data-testid="path-preview"
          >
            {existingPath ?? "unknown"}
          </Code>
        </Box>
        <Text fontSize="xs" color="chakra-subtle-text">
          Saving updates this item in place. Changing the start date does not
          move it to a different date folder.
        </Text>
      </VStack>
    );
  }

  return (
    <VStack align="stretch" spacing="2">
      <Text fontSize="sm" fontWeight="semibold">
        Will be created at
      </Text>

      <Box
        bg="chakra-subtle-bg"
        borderWidth="1px"
        borderColor={missing.length > 0 ? "orange.300" : "chakra-border-color"}
        borderRadius="md"
        px="3"
        py="2"
        overflowX="auto"
      >
        <Code
          fontSize="xs"
          bg="transparent"
          px="0"
          whiteSpace="pre"
          data-testid="path-preview"
        >
          {path}
        </Code>
      </Box>

      {missing.length > 0 ? (
        <Alert status="warning" borderRadius="md" py="2">
          <AlertIcon boxSize="4" />
          <Text fontSize="xs">
            Set {missing.join(", ")} to complete the path.
          </Text>
        </Alert>
      ) : (
        <Text fontSize="xs" color="chakra-subtle-text">
          The final segment gets a timestamp suffix when you save, so two
          events with the same title on the same day both save cleanly.
        </Text>
      )}
    </VStack>
  );
};
