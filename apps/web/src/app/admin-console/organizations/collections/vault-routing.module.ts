import { NgModule } from "@angular/core";
import { RouterModule } from "@angular/router";

import { organizationVaultRoutes } from "./organization-vault.routes";

@NgModule({
  imports: [RouterModule.forChild(organizationVaultRoutes)],
  exports: [RouterModule],
})
export class VaultRoutingModule {}
