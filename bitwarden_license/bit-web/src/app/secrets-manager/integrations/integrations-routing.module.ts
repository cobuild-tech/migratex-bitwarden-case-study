import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";

import { reactRoute } from "@bitwarden/angular/react-bridge";
import { IntegrationType } from "@bitwarden/common/enums";

import { IntegrationsComponent } from "./integrations.component";
import { SecretsManagerIntegrationsPage } from "./integrations.react";
import {
  SmIntegrationsTabComponent,
  SmIntegrationsTabData,
} from "./sm-integrations-tab/sm-integrations-tab.component";
import { SmIntegrationsPage, SmSdksPage } from "./sm-integrations-tab/sm-integrations-tab.react";

const integrationsTabData: SmIntegrationsTabData = {
  integrationType: IntegrationType.Integration,
  descriptionKey: "integrationsDesc",
  tooltipKey: "smIntegrationTooltip",
  ariaKey: "smIntegrationCardAriaLabel",
};

const sdksTabData: SmIntegrationsTabData = {
  integrationType: IntegrationType.SDK,
  descriptionKey: "sdksDesc",
  tooltipKey: "smSdkTooltip",
  ariaKey: "smSdkAriaLabel",
};

export const routes: Routes = [
  ...reactRoute({
    path: "",
    reactId: "sm-integrations",
    react: SecretsManagerIntegrationsPage,
    angular: IntegrationsComponent,
    children: [
      { path: "", pathMatch: "full", redirectTo: "integrations" },
      ...reactRoute({
        path: "integrations",
        reactId: "sm-integrations",
        react: SmIntegrationsPage,
        angular: SmIntegrationsTabComponent,
        data: integrationsTabData,
      }),
      ...reactRoute({
        path: "sdks",
        reactId: "sm-integrations",
        react: SmSdksPage,
        angular: SmIntegrationsTabComponent,
        data: sdksTabData,
      }),
    ],
  }),
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class IntegrationsRoutingModule {}
