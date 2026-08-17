"use client";

/**
 * Puts the configured data source, plus the calendars and taxonomy that every
 * screen needs, into React context.
 *
 * Calendars and taxonomy are loaded once here rather than per-screen: the
 * list needs calendars to render chips, the form needs them for the
 * multiselect, and both need taxonomy. Loading them twice would be visible.
 *
 * All state is React state. No localStorage, no sessionStorage - a reload
 * re-fetches, which is fine.
 */

import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { CalendarDataSource, CalendarItem, Taxonomy } from "@/lib/sitecore/types";
import {
  createDataSource,
  dataSourceMode,
  requiresMarketplaceClient,
} from "@/lib/sitecore/dataSource";
import { useMarketplaceClient } from "./useClient";

const EMPTY_TAXONOMY: Taxonomy = {
  areas: [],
  categories: [],
  venues: [],
  series: [],
  statuses: [],
  seatingTypes: [],
};

interface DataSourceContextValue {
  source: CalendarDataSource | null;
  calendars: CalendarItem[];
  taxonomy: Taxonomy;
  /** Calendars and taxonomy are still loading. */
  isLoading: boolean;
  error: Error | null;
  /** Retries the reference-data load after a failure. */
  reload: () => void;
  mode: typeof dataSourceMode;
}

const DataSourceContext = createContext<DataSourceContextValue | null>(null);

export const DataSourceProvider = ({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element => {
  const {
    client,
    sitecoreContextId,
    isInitialising,
    error: sdkError,
  } = useMarketplaceClient();

  const [calendars, setCalendars] = useState<CalendarItem[]>([]);
  const [taxonomy, setTaxonomy] = useState<Taxonomy>(EMPTY_TAXONOMY);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => {
    setReloadToken((n) => n + 1);
  }, []);

  // In mock mode the SDK is irrelevant - do not block the UI on a handshake
  // that will never complete outside the iframe.
  const sdkReady = requiresMarketplaceClient
    ? !isInitialising && client !== null && sitecoreContextId !== null
    : true;

  const source = useMemo(() => {
    if (!sdkReady) return null;
    try {
      return createDataSource(client, sitecoreContextId);
    } catch {
      return null;
    }
  }, [client, sitecoreContextId, sdkReady]);

  // Guards against a slow first request overwriting a newer one.
  const requestId = useRef(0);

  useEffect(() => {
    if (source === null) return;

    const current = ++requestId.current;
    let cancelled = false;

    const load = async (): Promise<void> => {
      setIsLoading(true);
      setError(null);

      try {
        const [loadedCalendars, loadedTaxonomy] = await Promise.all([
          source.listCalendars(),
          source.listTaxonomy(),
        ]);

        if (cancelled || current !== requestId.current) return;

        setCalendars(loadedCalendars);
        setTaxonomy(loadedTaxonomy);
      } catch (cause) {
        if (cancelled || current !== requestId.current) return;
        setError(
          cause instanceof Error
            ? cause
            : new Error("Could not load calendars and taxonomy."),
        );
      } finally {
        if (!cancelled && current === requestId.current) setIsLoading(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [source, reloadToken]);

  const value = useMemo<DataSourceContextValue>(
    () => ({
      source,
      calendars,
      taxonomy,
      isLoading: isLoading || (requiresMarketplaceClient && isInitialising),
      error: error ?? (requiresMarketplaceClient ? sdkError : null),
      reload,
      mode: dataSourceMode,
    }),
    [
      source,
      calendars,
      taxonomy,
      isLoading,
      isInitialising,
      error,
      sdkError,
      reload,
    ],
  );

  return (
    <DataSourceContext.Provider value={value}>
      {children}
    </DataSourceContext.Provider>
  );
};

export const useDataSource = (): DataSourceContextValue => {
  const context = useContext(DataSourceContext);
  if (context === null) {
    throw new Error("useDataSource must be used inside a DataSourceProvider.");
  }
  return context;
};

/** Looks a calendar up by id. Returns undefined for an id we did not load. */
export const useCalendarLookup = (): Map<string, CalendarItem> => {
  const { calendars } = useDataSource();
  return useMemo(
    () => new Map(calendars.map((calendar) => [calendar.itemId, calendar])),
    [calendars],
  );
};
