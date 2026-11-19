import { Outlet } from "react-router";

import { layoutPageId, RoutePageModule } from "@bitwarden/react-core";

import { ProvidersLayout } from "../admin-console/providers/providers-layout.react";
import { SmLayout } from "../secrets-manager/layout/sm-layout.react";

/**
 * Commercial layout route elements. `NavigationComponent` (the `sidebar` outlet) is not listed:
 * `SmLayout` renders `SmNavigation` itself.
 */
export const BIT_LAYOUT_LOADERS: Readonly<Record<string, () => Promise<RoutePageModule>>> = {
  [layoutPageId("ProvidersLayoutComponent")]: async () => ({
    Component: () => (
      <ProvidersLayout>
        <Outlet />
      </ProvidersLayout>
    ),
  }),
  [layoutPageId("LayoutComponent")]: async () => ({
    Component: () => (
      <SmLayout>
        <Outlet />
      </SmLayout>
    ),
  }),
};
