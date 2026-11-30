import { ReactNode } from "react";
import { Outlet } from "react-router";

/**
 * React port of `ReportsLayoutComponent`: a bare `<router-outlet>`. It exists so the reports
 * routes keep their own layout node in the route table.
 */
export function ReportsLayout({ children = <Outlet /> }: { children?: ReactNode }) {
  return <>{children}</>;
}
