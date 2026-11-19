import { ComponentType, createElement, lazy, ReactNode, Suspense } from "react";
import { Outlet, useMatches } from "react-router";

import {
  EnvironmentSelectorSlot,
  islandPageId,
  layoutPageId,
  RoutePageModule,
  WebRouteHandle,
} from "@bitwarden/react-core";
import { AnonLayoutWrapper } from "@bitwarden/web-vault/react/layouts/anon-layout-wrapper";
import { FrontendLayout } from "@bitwarden/web-vault/react/layouts/frontend-layout";
import { OrganizationLayout } from "@bitwarden/web-vault/react/layouts/organization-layout";
import { ReportsLayout } from "@bitwarden/web-vault/react/layouts/reports-layout";
import { UserLayout } from "@bitwarden/web-vault/react/layouts/user-layout";
import { DeviceManagementIslandPage } from "@bitwarden/web-vault/react/settings/device-management-island";

const slotComponents = new WeakMap<EnvironmentSelectorSlot, ComponentType>();

function slotComponent(slot: EnvironmentSelectorSlot): ComponentType | undefined {
  if (slot.lazy == null) {
    return undefined;
  }
  let component = slotComponents.get(slot);
  if (component == null) {
    const load = slot.lazy;
    component = lazy(async () => ({ default: (await load()).Component }));
    slotComponents.set(slot, component);
  }
  return component;
}

/** Renders one named-outlet slot (Angular `outlet: "secondary"` and friends). */
function Slot({ slot }: { slot?: EnvironmentSelectorSlot }): ReactNode {
  const component = slot == null ? undefined : slotComponent(slot);
  return component == null
    ? undefined
    : createElement(Suspense, { fallback: null }, createElement(component));
}

/**
 * Angular named outlets belong to the page route that declares them, which is an ancestor of the
 * leaf. The deepest matched handle with outlets supplies them to the anonymous layout.
 */
function useDeepestOutlets(): WebRouteHandle | undefined {
  const matches = useMatches();
  return [...matches]
    .reverse()
    .map((match) => match.handle as WebRouteHandle | undefined)
    .find((handle) => handle?.slots != null || handle?.outlets != null);
}

function AnonLayoutRoute() {
  const handle = useDeepestOutlets();
  const environmentSelector = handle?.slots?.environmentSelector[0];
  const secondary = handle?.outlets?.["secondary"]?.[0];
  const headerActions = handle?.outlets?.["header-actions"]?.[0];
  return (
    <AnonLayoutWrapper
      environmentSelector={
        environmentSelector == null ? undefined : <Slot slot={environmentSelector} />
      }
      secondary={secondary == null ? undefined : <Slot slot={secondary} />}
      headerActions={headerActions == null ? undefined : <Slot slot={headerActions} />}
    >
      <Outlet />
    </AnonLayoutWrapper>
  );
}

const asModule = (Component: ComponentType) => async (): Promise<RoutePageModule> => ({
  Component,
});

/** React layout route elements and Angular islands for the OSS Angular layouts. Each renders the route `Outlet`. */
export const WEB_LAYOUT_LOADERS: Readonly<Record<string, () => Promise<RoutePageModule>>> = {
  [layoutPageId("FrontendLayoutComponent")]: asModule(() => (
    <FrontendLayout>
      <Outlet />
    </FrontendLayout>
  )),
  [layoutPageId("AnonLayoutWrapperComponent")]: asModule(AnonLayoutRoute),
  [layoutPageId("UserLayoutComponent")]: asModule(() => (
    <UserLayout>
      <Outlet />
    </UserLayout>
  )),
  [layoutPageId("OrganizationLayoutComponent")]: asModule(() => (
    <OrganizationLayout>
      <Outlet />
    </OrganizationLayout>
  )),
  [layoutPageId("ReportsLayoutComponent")]: asModule(() => (
    <ReportsLayout>
      <Outlet />
    </ReportsLayout>
  )),
  [islandPageId("DeviceManagementComponent")]: asModule(DeviceManagementIslandPage),
};
