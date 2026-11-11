import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";

import { featureFlaggedRoute } from "@bitwarden/angular/platform/utils/feature-flagged-route";
import { isReactRouteEnabled, reactRoute } from "@bitwarden/angular/react-bridge";
import { canAccessBillingTab } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { OrganizationPaymentDetailsComponent } from "@bitwarden/web-vault/app/billing/organizations/payment-details/organization-payment-details.component";

import { OrganizationBillingHistoryPage } from "../../../react/billing/billing-history";
import { OrganizationCloudSubscriptionPage } from "../../../react/billing/organization-cloud-subscription";
import { OrganizationPaymentDetailsPage } from "../../../react/billing/payment-details";
import { SelfHostedOrganizationSubscriptionPage } from "../../../react/billing/self-hosted-subscription";
import { organizationPermissionsGuard } from "../../admin-console/organizations/guards/org-permissions.guard";
import { organizationIsUnmanaged } from "../../billing/guards/organization-is-unmanaged.guard";
import { WebPlatformUtilsService } from "../../core/web-platform-utils.service";

import { OrgBillingHistoryViewComponent } from "./organization-billing-history-view.component";
import { OrganizationSubscriptionCloudVNextComponent } from "./organization-subscription-cloud-vnext.component";
import { OrganizationSubscriptionCloudComponent } from "./organization-subscription-cloud.component";
import { OrganizationSubscriptionSelfhostComponent } from "./organization-subscription-selfhost.component";

const routes: Routes = [
  {
    path: "",
    canActivate: [organizationPermissionsGuard(canAccessBillingTab)],
    children: [
      { path: "", pathMatch: "full", redirectTo: "subscription" },
      ...(WebPlatformUtilsService.isSelfHost()
        ? reactRoute({
            path: "subscription",
            reactId: "organization-self-hosted-subscription",
            react: SelfHostedOrganizationSubscriptionPage,
            angular: OrganizationSubscriptionSelfhostComponent,
            data: { titleId: "subscription" },
          })
        : isReactRouteEnabled("organization-cloud-subscription")
          ? reactRoute({
              path: "subscription",
              reactId: "organization-cloud-subscription",
              react: OrganizationCloudSubscriptionPage,
              data: { titleId: "subscription" },
            })
          : featureFlaggedRoute({
              defaultComponent: OrganizationSubscriptionCloudComponent,
              flaggedComponent: OrganizationSubscriptionCloudVNextComponent,
              featureFlag: FeatureFlag.PM36631_PreviewDrivenCart,
              routeOptions: {
                path: "subscription",
                data: { titleId: "subscription" },
              },
            })),
      ...reactRoute({
        path: "payment-details",
        reactId: "organization-payment-details",
        react: OrganizationPaymentDetailsPage,
        angular: OrganizationPaymentDetailsComponent,
        canActivate: [
          organizationPermissionsGuard((org) => org.canEditPaymentMethods),
          organizationIsUnmanaged,
        ],
        data: {
          titleId: "paymentDetails",
        },
      }),
      ...reactRoute({
        path: "history",
        reactId: "organization-billing-history",
        react: OrganizationBillingHistoryPage,
        angular: OrgBillingHistoryViewComponent,
        canActivate: [
          organizationPermissionsGuard((org) => org.canViewBillingHistory),
          organizationIsUnmanaged,
        ],
        data: {
          titleId: "billingHistory",
        },
      }),
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class OrganizationBillingRoutingModule {}
