import { ReactNode } from "react";

import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { Layout, SideNavProvider } from "@bitwarden/react-components";

import { AngularRouterOutlet } from "../angular-router-outlet";

import { useBodyClass, useFeatureFlag } from "./layout-hooks";

/**
 * `<app-layout>`: the side nav provider (VFO1 picks the nav version, as `SideNavService.version`
 * does), the layout grid, and the page outlet. Every layout but the frontend one clears the
 * `layout_frontend` body class.
 *
 * `children` is the page outlet. It defaults to the Angular `<router-outlet>` while the Angular
 * router owns the URL; package g passes React Router's `<Outlet />` instead.
 */
export function LayoutShell({
  sideNav,
  banner,
  children = <AngularRouterOutlet />,
}: {
  sideNav?: ReactNode;
  /** Content between the nav and the page: banners and the tax id warning. */
  banner?: ReactNode;
  children?: ReactNode;
}) {
  const vfo1 = useFeatureFlag(FeatureFlag.VFO1Foundation);
  useBodyClass("layout_frontend", false);
  return (
    <SideNavProvider version={vfo1 ? "vfo1" : "default"}>
      <Layout sideNav={sideNav}>
        {banner}
        {children}
      </Layout>
    </SideNavProvider>
  );
}
