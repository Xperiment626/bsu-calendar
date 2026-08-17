"use client";

/**
 * Tells the author, unmissably, which data source they are looking at.
 *
 * Without this it is far too easy to demo the mock and believe you are
 * looking at real content - or worse, to be pointed at real content and think
 * you are safely in the mock.
 *
 * In marketplace mode it also lists any constants that are still
 * placeholders, so the gap is visible before someone hits Save rather than
 * after.
 */

import {
  Alert,
  AlertDescription,
  AlertIcon,
  AlertTitle,
  Box,
  Code,
  Wrap,
  WrapItem,
} from "@chakra-ui/react";

import { useDataSource } from "@/lib/marketplace/DataSourceProvider";
import { unverifiedConstants } from "@/lib/sitecore/constants";

export const EnvironmentBanner = (): React.JSX.Element | null => {
  const { mode } = useDataSource();

  if (mode === "mock") {
    return (
      <Alert status="info" borderRadius="md" mb="5" variant="left-accent">
        <AlertIcon />
        <Box flex="1">
          <AlertTitle fontSize="sm">Mock data</AlertTitle>
          <AlertDescription fontSize="sm">
            Everything here is in-memory fixture data. Nothing is written to
            Sitecore, and changes are lost on reload. Set{" "}
            <Code fontSize="xs">NEXT_PUBLIC_DATA_SOURCE=marketplace</Code> to
            talk to a real instance.
          </AlertDescription>
        </Box>
      </Alert>
    );
  }

  const missing = unverifiedConstants();
  if (missing.length === 0) return null;

  return (
    <Alert status="warning" borderRadius="md" mb="5" variant="left-accent">
      <AlertIcon />
      <Box flex="1">
        <AlertTitle fontSize="sm">Not fully configured</AlertTitle>
        <AlertDescription fontSize="sm">
          <Box mb="2">
            These values are still placeholders, so saving to Sitecore will be
            refused. See OPEN_QUESTIONS.md.
          </Box>
          <Wrap spacing="1">
            {missing.map((name) => (
              <WrapItem key={name}>
                <Code fontSize="xs">{name}</Code>
              </WrapItem>
            ))}
          </Wrap>
        </AlertDescription>
      </Box>
    </Alert>
  );
};
