import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";

import { reactRoute } from "@bitwarden/angular/react-bridge";
import { organizationPermissionsGuard } from "@bitwarden/web-vault/app/admin-console/organizations/guards/org-permissions.guard";

import { SecretsManagerExportComponent } from "./porting/sm-export.component";
import { SecretsManagerExportPage } from "./porting/sm-export.react";
import { SecretsManagerImportComponent } from "./porting/sm-import.component";
import { SecretsManagerImportPage } from "./porting/sm-import.react";

const routes: Routes = [
  ...reactRoute({
    path: "import",
    reactId: "sm-settings",
    react: SecretsManagerImportPage,
    angular: SecretsManagerImportComponent,
    canActivate: [organizationPermissionsGuard((org) => org.isAdmin)],
    data: {
      titleId: "importNoun",
    },
  }),
  ...reactRoute({
    path: "export",
    reactId: "sm-settings",
    react: SecretsManagerExportPage,
    angular: SecretsManagerExportComponent,
    canActivate: [organizationPermissionsGuard((org) => org.isAdmin)],
    data: {
      titleId: "exportNoun",
    },
  }),
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SettingsRoutingModule {}
