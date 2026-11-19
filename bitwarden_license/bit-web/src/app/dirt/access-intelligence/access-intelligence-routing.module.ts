import { NgModule, inject } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";
import { map } from "rxjs";

import { reactRoute } from "@bitwarden/angular/react-bridge";
import { canAccessAccessIntelligence } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { organizationPermissionsGuard } from "@bitwarden/web-vault/app/admin-console/organizations/guards/org-permissions.guard";

import {
  accessIntelligenceV1Providers as v1Providers,
  accessIntelligenceV2Providers as v2Providers,
} from "./access-intelligence-providers";
import { RiskInsightsComponent } from "./risk-insights.component";
import { RiskInsightsPage } from "./risk-insights.react";
import { AccessIntelligencePageComponent } from "./v2/access-intelligence-page/access-intelligence-page.component";
import { AccessIntelligencePage } from "./v2/access-intelligence-page/access-intelligence-page.react";

const sharedRouteOptions = {
  path: "",
  canActivate: [organizationPermissionsGuard(canAccessAccessIntelligence)],
  data: {
    titleId: "accessIntelligence",
  },
};

const canMatch$ = () =>
  inject(ConfigService)
    .getFeatureFlag$(FeatureFlag.AccessIntelligenceNewArchitecture)
    .pipe(map((flagValue) => flagValue === true));

/** Rollback ids in the `reactRoutes` dev flag, one per architecture. */
export const ACCESS_INTELLIGENCE_V1_REACT_ID = "access-intelligence-v1";
export const ACCESS_INTELLIGENCE_V2_REACT_ID = "access-intelligence-v2";

// Same shape as `componentRouteSwap`: the v2 route comes first and matches only while the flag
// is on; each branch independently serves its React port or the Angular component.
export const routes: Routes = [
  ...reactRoute({
    ...sharedRouteOptions,
    providers: v2Providers,
    canMatch: [canMatch$],
    reactId: ACCESS_INTELLIGENCE_V2_REACT_ID,
    react: AccessIntelligencePage,
    angular: AccessIntelligencePageComponent,
  }),
  ...reactRoute({
    ...sharedRouteOptions,
    providers: v1Providers,
    reactId: ACCESS_INTELLIGENCE_V1_REACT_ID,
    react: RiskInsightsPage,
    angular: RiskInsightsComponent,
  }),
  {
    path: "risk-insights",
    redirectTo: "",
    pathMatch: "full",
    // Backwards compatibility: redirect old "risk-insights" route to new base route
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class AccessIntelligenceRoutingModule {}
