import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";

import { reactRoute } from "@bitwarden/angular/react-bridge";

import { SecretsComponent } from "./secrets.component";
import { SecretsPage } from "./secrets.react";

const routes: Routes = [
  ...reactRoute({
    path: "",
    reactId: "sm-secrets",
    react: SecretsPage,
    angular: SecretsComponent,
  }),
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SecretsRoutingModule {}
