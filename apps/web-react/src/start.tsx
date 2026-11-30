import { ReactElement, StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter, RouterProvider, useNavigate, useRouteError } from "react-router-dom";

import {
  ContainerProviderInput,
  createWebRouteTable,
  GuardRejectedError,
  ReactRouterNavigationProvider,
  RouteTreeNode,
  ServicesProvider,
  ServiceLocator,
  WebRouteRuntime,
  webRouteDataStrategy,
} from "@bitwarden/react-core";
import { App } from "@bitwarden/web-vault/react/shell-flip/app-shell/app";
import {
  createWebRouteRuntime,
  webRouteDeactivators,
} from "@bitwarden/web-vault/react/shell-flip/route-security";
import { useVaultFilterMemoryRecorder } from "@bitwarden/web-vault/react/shell-flip/route-security/use-vault-filter-memory-recorder";
import { WEB_ROUTES_OSS } from "@bitwarden/web-vault/react/routes/web-routes.oss";
import { WebRouterRef } from "@bitwarden/web-vault/react/shell-flip/router-seams/web-router-ref";
import { WEB_ROUTE_SCOPES } from "@bitwarden/web-vault/react/shell-flip/route-scopes";
import { startWebServices } from "@bitwarden/web-vault/react/shell-flip/start-web-services";

import { WEB_LAYOUT_LOADERS } from "./router/web-layouts";
import { WEB_PAGE_LOADERS } from "./router/web-page-registry";
import { createWebRouteSources, PageLoaders, PageScopes } from "./router/web-route-sources";

import "./styles.css";

/** What the commercial build adds on top of the OSS app (see bitwarden_license/bit-web). */
export interface BitReactShell {
  /** `WEB_ROUTES_BIT`: the OSS tree plus the licensed modules, in `AppModule` order. */
  tree: readonly RouteTreeNode[];
  /** Licensed pages and layouts. */
  loaders: PageLoaders;
  /** Provider layers applied after the OSS list (`bitSafeProviders`). */
  serviceLayers: readonly (readonly ContainerProviderInput[])[];
  createRuntime(locator: ServiceLocator): WebRouteRuntime;
  /** Commercial page scopes (`BIT_ROUTE_SCOPES`); the OSS ones are added by the shell. */
  scopes: PageScopes;
  /** OSS plus commercial `canDeactivate` factories. */
  deactivators: NonNullable<WebRouteRuntime["deactivators"]>;
}

export interface StartWebReactOptions {
  /** `bit` layers the commercial providers and routes on top of the OSS app. */
  flavor: "oss" | "bit";
  /** Required when `flavor` is `bit`. */
  bit?: BitReactShell;
}

/**
 * Angular's silent `false` from a guard keeps the user where they are. A React Router loader has
 * no such outcome, so a rejection arrives here as a `GuardRejectedError`: step back to the page
 * the navigation started from. On the first page load there is no such page (going back would
 * leave the vault), so go to `/` instead, where Angular's `authBlocked` handler sends the user.
 * Anything else is a real failure.
 *
 * This boundary sits below `Root`, so the app shell and its message listeners stay mounted.
 */
export function ShellError(): ReactElement | null {
  const error = useRouteError();
  const navigate = useNavigate();
  const rejected = error instanceof GuardRejectedError;
  useEffect(() => {
    if (!rejected) {
      return;
    }
    const historyIndex = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (historyIndex > 0) {
      void navigate(-1);
    } else {
      void navigate("/", { replace: true });
    }
  }, [navigate, rejected]);
  if (rejected) {
    return null;
  }
  throw error;
}

function Root() {
  useVaultFilterMemoryRecorder();
  return (
    <ReactRouterNavigationProvider>
      <App />
    </ReactRouterNavigationProvider>
  );
}

/**
 * Shared bootstrap for the OSS entry (`apps/web-react/src/main.tsx`) and the commercial entry
 * (`bitwarden_license/bit-web/src/main.tsx`): build the one service graph and run the start-up
 * steps, build the hash router from the route tree, bind it to the services that need the URL,
 * and mount the shell. Nothing renders before start-up finishes, as with Angular's
 * `APP_INITIALIZER` chain.
 */
export async function startWebReact(options: StartWebReactOptions): Promise<void> {
  if (options.flavor === "bit" && options.bit == null) {
    throw new Error("The commercial build must pass its shell (`bit`).");
  }
  const bit = options.flavor === "bit" ? options.bit : undefined;

  const { services } = await startWebServices({ layers: bit?.serviceLayers });

  const sources = createWebRouteSources(
    bit?.tree ?? WEB_ROUTES_OSS,
    { ...WEB_PAGE_LOADERS, ...WEB_LAYOUT_LOADERS, ...bit?.loaders },
    { ...WEB_ROUTE_SCOPES, ...bit?.scopes },
  );
  const runtime = bit == null ? createWebRouteRuntime(services) : bit.createRuntime(services);
  const withDeactivators: WebRouteRuntime = {
    ...runtime,
    deactivators: bit?.deactivators ?? webRouteDeactivators,
  };
  const router = createHashRouter(
    [
      {
        id: "root",
        element: <Root />,
        children: [
          {
            id: "guarded",
            errorElement: <ShellError />,
            children: createWebRouteTable(sources, withDeactivators),
          },
        ],
      },
    ],
    { dataStrategy: webRouteDataStrategy },
  );
  services.get(WebRouterRef).bind(router);

  const root = document.getElementById("root")!;
  // The Angular smoke harness used `<router-outlet>` as its proof that bootstrap completed.
  // Keep an equally explicit, framework-neutral marker on the React mount point so route smoke
  // tests do not mistake the static loading shell in index.html for a booted application.
  root.dataset.appShell = "react";
  createRoot(root).render(
    <StrictMode>
      <ServicesProvider locator={services}>
        <RouterProvider router={router} />
      </ServicesProvider>
    </StrictMode>,
  );
}
