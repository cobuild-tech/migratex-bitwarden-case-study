import { ReactNode } from "react";

import { AngularRouterOutlet } from "../angular-router-outlet";

/**
 * React port of `ReportsLayoutComponent`: a bare `<router-outlet>`. It exists so the reports
 * routes keep their own layout node in the route table.
 */
export function ReportsLayout({ children = <AngularRouterOutlet /> }: { children?: ReactNode }) {
  return <>{children}</>;
}
