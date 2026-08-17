"use client";

/**
 * Marketplace SDK initialisation.
 *
 * The app runs in an iframe inside XM Cloud. The host holds the token - there
 * is no Auth0 flow, no server-side route and no client_credentials exchange
 * anywhere in this app. Every Sitecore call is proxied by the host through
 * the SDK's postMessage channel, which is why `client.mutate` works without
 * us ever seeing a bearer token.
 *
 * The SDK can only initialise inside the iframe. Opened directly in a browser
 * tab the handshake times out, which is expected - see README.
 */

import { useEffect, useRef, useState } from "react";
import {
  ClientSDK,
  type ApplicationContext,
} from "@sitecore-marketplace-sdk/client";
import { XMC } from "@sitecore-marketplace-sdk/xmc";

import { requiresMarketplaceClient } from "@/lib/sitecore/dataSource";

export interface MarketplaceClientState {
  client: ClientSDK | null;
  appContext: ApplicationContext | null;
  /**
   * The context id every GraphQL call needs, read from
   * appContext.resourceAccess[0].context.preview.
   */
  sitecoreContextId: string | null;
  isInitialising: boolean;
  error: Error | null;
}

const HANDSHAKE_TIMEOUT_MS = 10_000;

const IDLE_STATE: MarketplaceClientState = {
  client: null,
  appContext: null,
  sitecoreContextId: null,
  isInitialising: false,
  error: null,
};

/**
 * Pulls the preview context id out of the application context.
 *
 * resourceAccess is an array because an app can be granted access to several
 * XM Cloud environments. This POC uses the first, which is what a
 * single-environment installation gives you. An installation spanning
 * environments would need an environment picker - see OPEN_QUESTIONS.md #8.
 */
export const readSitecoreContextId = (
  appContext: ApplicationContext | null,
): string | null => {
  const preview = appContext?.resourceAccess?.[0]?.context?.preview;
  return typeof preview === "string" && preview !== "" ? preview : null;
};

export const useMarketplaceClient = (): MarketplaceClientState => {
  const [state, setState] = useState<MarketplaceClientState>(() =>
    // In mock mode there is no host to shake hands with, so do not start in a
    // loading state that would never resolve.
    requiresMarketplaceClient ? { ...IDLE_STATE, isInitialising: true } : IDLE_STATE,
  );

  // React StrictMode double-invokes effects in development. The SDK handshake
  // is not idempotent, so guard it rather than shaking hands twice.
  const initialised = useRef(false);

  useEffect(() => {
    // Mock mode never touches the SDK at all.
    if (!requiresMarketplaceClient) return;
    if (initialised.current) return;
    initialised.current = true;

    let cancelled = false;
    let created: ClientSDK | null = null;

    const init = async (): Promise<void> => {
      try {
        if (typeof window === "undefined") return;

        if (window.self === window.top) {
          throw new Error(
            "This app must run inside the XM Cloud iframe. Opened directly, " +
              "the Marketplace SDK has no host to shake hands with. Set " +
              "NEXT_PUBLIC_DATA_SOURCE=mock to work on the UI locally.",
          );
        }

        created = await ClientSDK.init({
          target: window.parent,
          modules: [XMC],
          timeout: HANDSHAKE_TIMEOUT_MS,
        });

        const { data } = await created.query("application.context");
        if (cancelled) return;

        const appContext = (data ?? null) as ApplicationContext | null;
        const sitecoreContextId = readSitecoreContextId(appContext);

        setState({
          client: created,
          appContext,
          sitecoreContextId,
          isInitialising: false,
          error:
            sitecoreContextId === null
              ? new Error(
                  "The host did not supply a preview context id " +
                    "(resourceAccess[0].context.preview). Sitecore calls cannot be made.",
                )
              : null,
        });
      } catch (cause) {
        if (cancelled) return;
        setState({
          ...IDLE_STATE,
          error:
            cause instanceof Error
              ? cause
              : new Error("Failed to initialise the Marketplace SDK."),
        });
      }
    };

    void init();

    return () => {
      cancelled = true;
      created?.destroy();
    };
  }, []);

  return state;
};
