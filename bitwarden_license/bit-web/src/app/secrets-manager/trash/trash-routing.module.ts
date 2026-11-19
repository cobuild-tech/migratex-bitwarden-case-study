import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";

import { reactRoute } from "@bitwarden/angular/react-bridge";

import { TrashComponent } from "./trash.component";
import { TrashPage } from "./trash.react";

const routes: Routes = [
  ...reactRoute({
    path: "",
    reactId: "sm-trash",
    react: TrashPage,
    angular: TrashComponent,
  }),
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class TrashRoutingModule {}
