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
} from "@bitwarden/react-core";
import ossTree from "@bitwarden/web-vault/app/web-route-tree.oss.json";
import { App } from "@bitwarden/web-vault/react/shell-flip/app-shell/app";
import {
  createWebRouteRuntime,
  webRouteDeactivators,
} from "@bitwarden/web-vault/react/shell-flip/route-security";
import { WebRouterRef } from "@bitwarden/web-vault/react/shell-flip/router-seams/web-router-ref";
import { WEB_ROUTE_SCOPES } from "@bitwarden/web-vault/react/shell-flip/route-scopes";
import { startWebServices } from "@bitwarden/web-vault/react/shell-flip/start-web-services";

import { WEB_LAYOUT_LOADERS } from "./router/web-layouts";
import { WEB_PAGE_LOADERS } from "./router/web-page-registry";
import { createWebRouteSources, PageLoaders, PageScopes } from "./router/web-route-sources";

import "./styles.css";

/** What the commercial build adds on top of the OSS app (see bitwarden_license/bit-web). */
export interface BitReactShell {
  /** `web-route-tree.bit.json`: the OSS tree plus the licensed modules, in `AppModule` order. */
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
 * the navigation started from. Anything else is a real failure.
 */
function ShellError(): ReactElement | null {
  const error = useRouteError();
  const navigate = useNavigate();
  const rejected = error instanceof GuardRejectedError;
  useEffect(() => {
    if (rejected) {
      void navigate(-1);
    }
  }, [navigate, rejected]);
  if (rejected) {
    return null;
  }
  throw error;
}

function Root() {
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
    bit?.tree ?? (ossTree as RouteTreeNode[]),
    { ...WEB_PAGE_LOADERS, ...WEB_LAYOUT_LOADERS, ...bit?.loaders },
    { ...WEB_ROUTE_SCOPES, ...bit?.scopes },
  );
  const runtime = bit == null ? createWebRouteRuntime(services) : bit.createRuntime(services);
  const withDeactivators: WebRouteRuntime = {
    ...runtime,
    deactivators: bit?.deactivators ?? webRouteDeactivators,
  };
  const router = createHashRouter([
    {
      id: "root",
      element: <Root />,
      errorElement: <ShellError />,
      children: createWebRouteTable(sources, withDeactivators),
    },
  ]);
  services.get(WebRouterRef).bind(router);

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ServicesProvider locator={services}>
        <RouterProvider router={router} />
      </ServicesProvider>
    </StrictMode>,
  );
}
