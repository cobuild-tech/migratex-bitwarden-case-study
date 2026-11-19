import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";

import { reactRoute } from "@bitwarden/angular/react-bridge";
import { organizationPermissionsGuard } from "@bitwarden/web-vault/app/admin-console/organizations/guards/org-permissions.guard";

import { DeviceManagementComponent } from "./device-management/device-management.component";
import { EventManagementComponent } from "./event-management/event-management.component";
import { AdminConsoleIntegrationsComponent } from "./integrations.component";
import {
  AdminConsoleIntegrationsPage,
  DeviceManagementPage,
  EventManagementPage,
  SingleSignOnPage,
  UserProvisioningPage,
} from "./integrations.react";
import { OrganizationIntegrationsResolver } from "./organization-integrations.resolver";
import { SingleSignOnComponent } from "./single-sign-on/single-sign-on.component";
import { UserProvisioningComponent } from "./user-provisioning/user-provisioning.component";

const routes: Routes = [
  ...reactRoute({
    path: "",
    reactId: "organization-integrations",
    react: AdminConsoleIntegrationsPage,
    angular: AdminConsoleIntegrationsComponent,
    canActivate: [organizationPermissionsGuard((org) => org.canAccessIntegrations)],
    data: {
      titleId: "integrations",
    },
    providers: [OrganizationIntegrationsResolver],
    resolve: { integrations: OrganizationIntegrationsResolver },
    children: [
      { path: "", redirectTo: "single-sign-on", pathMatch: "full" },
      ...reactRoute({
        path: "single-sign-on",
        reactId: "organization-integrations",
        react: SingleSignOnPage,
        angular: SingleSignOnComponent,
      }),
      ...reactRoute({
        path: "user-provisioning",
        reactId: "organization-integrations",
        react: UserProvisioningPage,
        angular: UserProvisioningComponent,
      }),
      ...reactRoute({
        path: "event-management",
        reactId: "organization-integrations",
        react: EventManagementPage,
        angular: EventManagementComponent,
      }),
      ...reactRoute({
        path: "device-management",
        reactId: "organization-integrations",
        react: DeviceManagementPage,
        angular: DeviceManagementComponent,
      }),
    ],
  }),
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class OrganizationIntegrationsRoutingModule {}
