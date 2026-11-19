import { DeviceManagementComponent } from "@bitwarden/angular/auth/device-management/device-management.component";

import { AngularComponentHost } from "../angular-component-host";

/**
 * The personal device-management tab. It has no React port yet (u16 left it in Angular), so under
 * React Router it is an island inside the React security shell, the way the Angular router
 * rendered it as the shell's child route. Remove when the port lands (u32).
 */
export function DeviceManagementIslandPage() {
  return <AngularComponentHost component={DeviceManagementComponent} />;
}
