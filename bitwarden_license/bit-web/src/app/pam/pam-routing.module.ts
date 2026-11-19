import { NgModule, StaticProvider } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";

import { canAccessFeature } from "@bitwarden/angular/platform/guard/feature-flag.guard";
import { reactRoute } from "@bitwarden/angular/react-bridge";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { organizationPermissionsGuard } from "@bitwarden/web-vault/app/admin-console/organizations/guards/org-permissions.guard";

import { AccessRuleEditComponent } from "./access-rules/access-rule-edit/access-rule-edit.component";
import { AccessRuleEditPage } from "./access-rules/access-rule-edit/access-rule-edit.react";
import { AccessRulesComponent } from "./access-rules/access-rules.component";
import { AccessRulesPage } from "./access-rules/access-rules.react";
import { AccessRulesService } from "./services/access-rules.service";
import { unsavedChangesDialogGuard } from "./unsaved-changes.guard";

const accessRulesReactProviders: StaticProvider[] = [
  { provide: AccessRulesService, useClass: AccessRulesService, deps: [] },
];

const routes: Routes = [
  {
    path: "",
    canActivate: [canAccessFeature(FeatureFlag.Pam)],
    children: [
      {
        path: "",
        pathMatch: "full",
        redirectTo: "access-rules",
      },
      {
        path: "access-rules",
        canActivate: [organizationPermissionsGuard((org) => org.canManageAccessRules)],
        children: [
          ...reactRoute({
            path: "",
            reactId: "organization-pam-access-rules",
            react: AccessRulesPage,
            angular: AccessRulesComponent,
            // The Angular component provides its own `AccessRulesService`; keep that scope.
            reactComponentProviders: accessRulesReactProviders,
            data: { titleId: "pamAccessRules" },
          }),
          // List "new" before ":accessRuleId" so the literal path wins.
          ...reactRoute({
            path: "new",
            reactId: "organization-pam-access-rule-edit",
            react: AccessRuleEditPage,
            angular: AccessRuleEditComponent,
            canDeactivate: [unsavedChangesDialogGuard],
            data: { titleId: "pamAccessRuleCreateTitle" },
          }),
          ...reactRoute({
            path: ":accessRuleId",
            reactId: "organization-pam-access-rule-edit",
            react: AccessRuleEditPage,
            angular: AccessRuleEditComponent,
            canDeactivate: [unsavedChangesDialogGuard],
            data: { titleId: "pamAccessRuleEditTitle" },
          }),
        ],
      },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class PamRoutingModule {}
