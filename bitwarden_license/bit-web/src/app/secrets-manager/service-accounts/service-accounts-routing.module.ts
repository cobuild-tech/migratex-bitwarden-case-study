import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";

import { reactRoute } from "@bitwarden/angular/react-bridge";

import { AccessTokenComponent } from "./access/access-tokens.component";
import { AccessTokensPage } from "./access/access.react";
import { ServiceAccountConfigComponent } from "./config/config.component";
import { ServiceAccountEventsComponent } from "./event-logs/service-accounts-events.component";
import { ServiceAccountEventsPage } from "./event-logs/service-accounts-events.react";
import { serviceAccountAccessGuard } from "./guards/service-account-access.guard";
import { ServiceAccountPeopleComponent } from "./people/service-account-people.component";
import { ServiceAccountProjectsComponent } from "./projects/service-account-projects.component";
import { ServiceAccountComponent } from "./service-account.component";
import {
  ServiceAccountConfigPage,
  ServiceAccountPeoplePage,
  ServiceAccountProjectsPage,
  ServiceAccountShellPage,
} from "./service-account.react";
import { ServiceAccountsComponent } from "./service-accounts.component";
import { ServiceAccountsPage } from "./service-accounts.react";

const routes: Routes = [
  ...reactRoute({
    path: "",
    reactId: "sm-service-accounts",
    react: ServiceAccountsPage,
    angular: ServiceAccountsComponent,
    pathMatch: "full",
  }),
  ...reactRoute({
    path: ":serviceAccountId",
    reactId: "sm-service-accounts",
    react: ServiceAccountShellPage,
    angular: ServiceAccountComponent,
    canActivate: [serviceAccountAccessGuard],
    children: [
      {
        path: "",
        pathMatch: "full",
        redirectTo: "projects",
      },
      ...reactRoute({
        path: "access",
        reactId: "sm-service-accounts",
        react: AccessTokensPage,
        angular: AccessTokenComponent,
      }),
      ...reactRoute({
        path: "people",
        reactId: "sm-service-accounts",
        react: ServiceAccountPeoplePage,
        angular: ServiceAccountPeopleComponent,
      }),
      ...reactRoute({
        path: "projects",
        reactId: "sm-service-accounts",
        react: ServiceAccountProjectsPage,
        angular: ServiceAccountProjectsComponent,
      }),
      ...reactRoute({
        path: "events",
        reactId: "sm-service-accounts",
        react: ServiceAccountEventsPage,
        angular: ServiceAccountEventsComponent,
      }),
      ...reactRoute({
        path: "config",
        reactId: "sm-service-accounts",
        react: ServiceAccountConfigPage,
        angular: ServiceAccountConfigComponent,
      }),
    ],
  }),
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ServiceAccountsRoutingModule {}
