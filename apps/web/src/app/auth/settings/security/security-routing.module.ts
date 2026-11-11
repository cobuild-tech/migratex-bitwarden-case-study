import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";

import { DeviceManagementComponent } from "@bitwarden/angular/auth/device-management/device-management.component";
import { reactRoute } from "@bitwarden/angular/react-bridge";

import { SecurityKeysPage } from "../../../../react/key-management/security-keys";
import { SessionTimeoutPage } from "../../../../react/key-management/session-timeout";
import { PasswordSettingsPage } from "../../../../react/settings/password-settings";
import { SecurityPage } from "../../../../react/settings/security";
import { TwoFactorSetupPage } from "../../../../react/settings/two-factor";
import { SessionTimeoutComponent } from "../../../key-management/session-timeout/session-timeout.component";
import { TwoFactorSetupComponent } from "../two-factor/two-factor-setup.component";

import { PasswordSettingsComponent } from "./password-settings/password-settings.component";
import { SecurityKeysComponent } from "./security-keys.component";
import { SecurityComponent } from "./security.component";

const routes: Routes = [
  ...reactRoute({
    path: "",
    reactId: "security",
    react: SecurityPage,
    angular: SecurityComponent,
    data: { titleId: "security" },
    children: [
      { path: "", pathMatch: "full", redirectTo: "session-timeout" },
      ...reactRoute({
        path: "session-timeout",
        reactId: "session-timeout",
        react: SessionTimeoutPage,
        angular: SessionTimeoutComponent,
        data: { titleId: "sessionTimeoutHeader" },
      }),
      ...reactRoute({
        path: "password",
        reactId: "password",
        react: PasswordSettingsPage,
        angular: PasswordSettingsComponent,
        data: { titleId: "masterPassword" },
      }),
      ...reactRoute({
        path: "two-factor",
        reactId: "two-factor",
        react: TwoFactorSetupPage,
        angular: TwoFactorSetupComponent,
        data: { titleId: "twoStepLogin" },
      }),
      ...reactRoute({
        path: "security-keys",
        reactId: "security-keys",
        react: SecurityKeysPage,
        angular: SecurityKeysComponent,
        data: { titleId: "keys" },
      }),
      {
        path: "device-management",
        component: DeviceManagementComponent,
        data: { titleId: "devices" },
      },
    ],
  }),
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SecurityRoutingModule {}
