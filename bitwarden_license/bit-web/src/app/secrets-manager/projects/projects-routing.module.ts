import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";

import { reactRoute } from "@bitwarden/angular/react-bridge";

import { projectAccessGuard } from "../guards/project-access.guard";

import { ProjectPeopleComponent } from "./project/project-people.component";
import { ProjectSecretsComponent } from "./project/project-secrets.component";
import { ProjectServiceAccountsComponent } from "./project/project-service-accounts.component";
import { ProjectComponent } from "./project/project.component";
import {
  ProjectPeoplePage,
  ProjectSecretsPage,
  ProjectServiceAccountsPage,
  ProjectShellPage,
} from "./project/project.react";
import { ProjectsComponent } from "./projects/projects.component";
import { ProjectsPage } from "./projects/projects.react";

const routes: Routes = [
  ...reactRoute({
    path: "",
    reactId: "sm-projects",
    react: ProjectsPage,
    angular: ProjectsComponent,
    pathMatch: "full",
  }),
  ...reactRoute({
    path: ":projectId",
    reactId: "sm-projects",
    react: ProjectShellPage,
    angular: ProjectComponent,
    children: [
      {
        path: "",
        pathMatch: "full",
        redirectTo: "secrets",
      },
      ...reactRoute({
        path: "secrets",
        reactId: "sm-projects",
        react: ProjectSecretsPage,
        angular: ProjectSecretsComponent,
        canActivate: [projectAccessGuard],
      }),
      ...reactRoute({
        path: "people",
        reactId: "sm-projects",
        react: ProjectPeoplePage,
        angular: ProjectPeopleComponent,
      }),
      ...reactRoute({
        path: "machine-accounts",
        reactId: "sm-projects",
        react: ProjectServiceAccountsPage,
        angular: ProjectServiceAccountsComponent,
      }),
    ],
  }),
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ProjectsRoutingModule {}
