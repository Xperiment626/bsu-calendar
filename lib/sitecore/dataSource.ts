/**
 * Chooses the data source. This is the only place that knows both exist.
 *
 * NEXT_PUBLIC_DATA_SOURCE=mock (default) | marketplace
 *
 * Defaulting to mock is deliberate: a missing or mistyped env var gives you a
 * working app with fixtures, not a broken app pointed at a real content tree.
 */

import { CalendarDataSource } from "./types";
import { DATA_SOURCE_MODE } from "./constants";
import { MockDataSource } from "./mockDataSource";
import { MarketplaceDataSource } from "./marketplaceDataSource";
import type { ClientSDK } from "@sitecore-marketplace-sdk/client";

export type DataSourceMode = "mock" | "marketplace";

export const dataSourceMode: DataSourceMode = DATA_SOURCE_MODE;

/** True when the app needs a live SDK handshake before it can do anything. */
export const requiresMarketplaceClient = dataSourceMode === "marketplace";

/**
 * One instance, so the in-memory store survives client-side navigation
 * between the list and the form.
 */
const mockSingleton = new MockDataSource();

/**
 * Builds the configured data source.
 *
 * In mock mode the client and context id are ignored, so the UI can render
 * without an iframe host. In marketplace mode both are required.
 */
export const createDataSource = (
  client: ClientSDK | null,
  sitecoreContextId: string | null,
): CalendarDataSource => {
  if (dataSourceMode === "mock") return mockSingleton;

  if (client === null || sitecoreContextId === null) {
    throw new Error(
      "NEXT_PUBLIC_DATA_SOURCE=marketplace requires an initialised SDK client " +
        "and a Sitecore context id.",
    );
  }

  return new MarketplaceDataSource(client, sitecoreContextId);
};
