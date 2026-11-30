import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { ossReactPolicyEditors } from "@bitwarden/web-vault/react/admin-console/policies";
import { simpleTogglePolicyEditor } from "@bitwarden/web-vault/react/admin-console/policies/editors/simple-toggle";
import { ReactPolicyEditors } from "@bitwarden/web-vault/react/admin-console/policies/policy-editor";

import { sessionTimeoutPolicyEditor } from "../../key-management/policies/session-timeout.react";

import { activateAutofillPolicyEditor } from "./policy-edit-definitions/activate-autofill.react";
import { automaticAppLoginPolicyEditor } from "./policy-edit-definitions/automatic-app-login.react";

/**
 * The React policy editors for the licensed build: the OSS editors plus bit-web's own. The
 * simple-toggle bit-web policies are covered by the OSS `SimpleTogglePolicyComponent` editor.
 */
export const bitReactPolicyEditors: ReactPolicyEditors = new Map([
  ...ossReactPolicyEditors,
  [PolicyType.ActivateAutofill, activateAutofillPolicyEditor],
  [PolicyType.MaximumVaultTimeout, sessionTimeoutPolicyEditor],
  [PolicyType.AutomaticAppLogIn, automaticAppLoginPolicyEditor],
  [PolicyType.DisablePersonalVaultExport, simpleTogglePolicyEditor],
  [PolicyType.FreeFamiliesSponsorship, simpleTogglePolicyEditor],
  [PolicyType.BlockClaimedDomainAccountCreation, simpleTogglePolicyEditor],
]);
