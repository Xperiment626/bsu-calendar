"use client";

/**
 * Client-side providers.
 *
 * Chakra v2 is pinned because @sitecore/blok-theme is a Chakra v2 theme
 * object - Chakra v3 removed that theme API entirely. Blok exports the theme
 * as its default export, plus matching toast options.
 */

import { ReactNode } from "react";
import { CacheProvider } from "@chakra-ui/next-js";
import { ChakraProvider } from "@chakra-ui/react";
import blokTheme, { toastOptions } from "@sitecore/blok-theme";

import { DataSourceProvider } from "@/lib/marketplace/DataSourceProvider";

export const Providers = ({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element => (
  <CacheProvider>
    <ChakraProvider theme={blokTheme} toastOptions={toastOptions}>
      <DataSourceProvider>{children}</DataSourceProvider>
    </ChakraProvider>
  </CacheProvider>
);
