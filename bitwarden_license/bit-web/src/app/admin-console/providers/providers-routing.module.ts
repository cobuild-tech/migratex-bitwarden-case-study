import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";

import { authGuard } from "@bitwarden/angular/auth/guards";
import { reactRoute } from "@bitwarden/angular/react-bridge";
import { Provider } from "@bitwarden/common/admin-console/models/domain/provider";
import { AnonLayoutWrapperComponent } from "@bitwarden/components";
import { FrontendLayoutComponent } from "@bitwarden/web-vault/app/layouts/frontend-layout.component";
import { UserLayoutComponent } from "@bitwarden/web-vault/app/layouts/user-layout.component";

import { ProviderBillingHistoryComponent } from "../../billing/providers/billing-history/provider-billing-history.component";
import { ProviderBillingHistoryPage } from "../../billing/providers/billing-history/provider-billing-history.react";
import { ProviderPaymentDetailsComponent } from "../../billing/providers/payment-details/provider-payment-details.component";
import { ProviderPaymentDetailsPage } from "../../billing/providers/payment-details/provider-payment-details.react";
import { SetupBusinessUnitComponent } from "../../billing/providers/setup/setup-business-unit.component";
import { SetupBusinessUnitPage } from "../../billing/providers/setup/setup-business-unit.react";
import { ProviderSubscriptionComponent } from "../../billing/providers/subscription/provider-subscription.component";
import { ProviderSubscriptionPage } from "../../billing/providers/subscription/provider-subscription.react";
import { EventsComponent } from "../../dirt/provider-events/events.component";
import { ProviderEventsPage } from "../../dirt/provider-events/events.react";

import { ManageClientsComponent } from "./clients/manage-clients.component";
import { ManageClientsPage } from "./clients/manage-clients.react";
import { providerPermissionsGuard } from "./guards/provider-permissions.guard";
import { AcceptProviderComponent } from "./manage/accept-provider.component";
import { AcceptProviderPage } from "./manage/accept-provider.react";
import { MembersComponent } from "./manage/members.component";
import { ProviderMembersPage } from "./manage/members.react";
import { ProvidersLayoutComponent } from "./providers-layout.component";
import { ProvidersComponent } from "./providers.component";
import { ProvidersPage } from "./providers.react";
import { AccountComponent } from "./settings/account.component";
import { ProviderAccountPage } from "./settings/account.react";
import { SetupProviderComponent } from "./setup/setup-provider.component";
import { SetupProviderPage } from "./setup/setup-provider.react";
import { SetupComponent } from "./setup/setup.component";
import { ProviderSetupPage } from "./setup/setup.react";

const routes: Routes = [
  {
    path: "",
    canActivate: [authGuard],
    component: UserLayoutComponent,
    children: [
      ...reactRoute({
        path: "",
        canActivate: [authGuard],
        reactId: "providers",
        react: ProvidersPage,
        angular: ProvidersComponent,
        data: { titleId: "providers" },
      }),
    ],
  },
  {
    path: "",
    component: FrontendLayoutComponent,
    children: [
      ...reactRoute({
        path: "setup-provider",
        reactId: "provider-setup-provider",
        react: SetupProviderPage,
        angular: SetupProviderComponent,
        data: { titleId: "setupProvider" },
      }),
      ...reactRoute({
        path: "setup-business-unit",
        reactId: "provider-setup-business-unit",
        react: SetupBusinessUnitPage,
        angular: SetupBusinessUnitComponent,
        data: { titleId: "setupProvider" },
      }),
    ],
  },
  {
    path: "",
    component: AnonLayoutWrapperComponent,
    children: [
      ...reactRoute({
        path: "accept-provider",
        reactId: "provider-accept",
        react: AcceptProviderPage,
        angular: AcceptProviderComponent,
        data: {
          pageTitle: {
            key: "joinProvider",
          },
          titleId: "acceptProvider",
        },
      }),
    ],
  },
  {
    path: "",
    canActivate: [authGuard],
    children: [
      ...reactRoute({
        path: "setup",
        reactId: "provider-setup",
        react: ProviderSetupPage,
        angular: SetupComponent,
      }),
      {
        path: ":providerId",
        component: ProvidersLayoutComponent,
        canActivate: [providerPermissionsGuard()],
        children: [
          { path: "", pathMatch: "full", redirectTo: "clients" },
          ...reactRoute({
            path: "clients",
            reactId: "provider-clients",
            react: ManageClientsPage,
            angular: ManageClientsComponent,
            data: { titleId: "clients" },
          }),
          {
            path: "manage",
            children: [
              {
                path: "",
                pathMatch: "full",
                redirectTo: "members",
              },
              ...reactRoute({
                path: "members",
                reactId: "provider-members",
                react: ProviderMembersPage,
                angular: MembersComponent,
                canActivate: [
                  providerPermissionsGuard((provider: Provider) => provider.canManageUsers),
                ],
                data: {
                  titleId: "members",
                },
              }),
              ...reactRoute({
                path: "events",
                reactId: "provider-events",
                react: ProviderEventsPage,
                angular: EventsComponent,
                canActivate: [
                  providerPermissionsGuard((provider: Provider) => provider.canAccessEventLogs),
                ],
                data: {
                  titleId: "eventLogs",
                },
              }),
            ],
          },
          {
            path: "billing",
            canActivate: [
              providerPermissionsGuard((provider: Provider) => provider.isProviderAdmin),
            ],
            children: [
              {
                path: "",
                pathMatch: "full",
                redirectTo: "subscription",
              },
              ...reactRoute({
                path: "subscription",
                reactId: "provider-subscription",
                react: ProviderSubscriptionPage,
                angular: ProviderSubscriptionComponent,
                data: {
                  titleId: "subscription",
                },
              }),
              ...reactRoute({
                path: "payment-details",
                reactId: "provider-payment-details",
                react: ProviderPaymentDetailsPage,
                angular: ProviderPaymentDetailsComponent,
                data: {
                  titleId: "paymentDetails",
                },
              }),
              ...reactRoute({
                path: "history",
                reactId: "provider-billing-history",
                react: ProviderBillingHistoryPage,
                angular: ProviderBillingHistoryComponent,
                data: {
                  titleId: "billingHistory",
                },
              }),
            ],
          },
          {
            path: "settings",
            children: [
              {
                path: "",
                pathMatch: "full",
                redirectTo: "account",
              },
              ...reactRoute({
                path: "account",
                reactId: "provider-account",
                react: ProviderAccountPage,
                angular: AccountComponent,
                canActivate: [
                  providerPermissionsGuard((provider: Provider) => provider.isProviderAdmin),
                ],
                data: {
                  titleId: "myProvider",
                },
              }),
            ],
          },
        ],
      },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ProvidersRoutingModule {}
