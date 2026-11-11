import {
  ossReactPolicyEditors,
  ReactPolicyEditors,
} from "@bitwarden/web-vault/react/admin-console/policies";

import { SessionTimeoutPolicyComponent } from "../../key-management/policies/session-timeout.component";
import { sessionTimeoutPolicyEditor } from "../../key-management/policies/session-timeout.react";

import { ActivateAutofillPolicyComponent } from "./policy-edit-definitions/activate-autofill.component";
import { activateAutofillPolicyEditor } from "./policy-edit-definitions/activate-autofill.react";
import { AutomaticAppLoginPolicyComponent } from "./policy-edit-definitions/automatic-app-login.component";
import { automaticAppLoginPolicyEditor } from "./policy-edit-definitions/automatic-app-login.react";

/**
 * The React policy editors for the licensed build: the OSS editors plus bit-web's own. The
 * simple-toggle bit-web policies are covered by the OSS `SimpleTogglePolicyComponent` editor.
 */
export const bitReactPolicyEditors: ReactPolicyEditors = new Map([
  ...ossReactPolicyEditors,
  [ActivateAutofillPolicyComponent, activateAutofillPolicyEditor],
  [SessionTimeoutPolicyComponent, sessionTimeoutPolicyEditor],
  [AutomaticAppLoginPolicyComponent, automaticAppLoginPolicyEditor],
]);
