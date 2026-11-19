import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";

import { reactRoute } from "@bitwarden/angular/react-bridge";

import { OverviewComponent } from "./overview.component";
import { OverviewPage } from "./overview.react";

const routes: Routes = [
  ...reactRoute({
    path: "",
    reactId: "sm-overview",
    react: OverviewPage,
    angular: OverviewComponent,
  }),
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class OverviewRoutingModule {}
