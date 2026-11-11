import { Constructor } from "type-fest";

import {
  AutoConfirmPolicyEditComponent,
  BasePolicyEditComponent,
  DisableSendPolicyComponent,
  FillAssistPolicyComponent,
  MasterPasswordPolicyComponent,
  OrganizationDataOwnershipPolicyComponent,
  OrganizationUserNotificationPolicyComponent,
  PasswordGeneratorPolicyComponent,
  ResetPasswordPolicyComponent,
  SendControlsPolicyComponent,
  SendOptionsPolicyComponent,
  SimpleTogglePolicyComponent,
  UriMatchDefaultPolicyComponent,
} from "../../../../app/admin-console/organizations/policies";
import { AnyReactPolicyEditor, ReactPolicyEditors } from "../policy-editor";

import { autoConfirmPolicyEditor } from "./auto-confirm";
import { fillAssistPolicyEditor } from "./fill-assist";
import { masterPasswordPolicyEditor } from "./master-password";
import { organizationDataOwnershipPolicyEditor } from "./organization-data-ownership";
import { organizationUserNotificationPolicyEditor } from "./organization-user-notification";
import { passwordGeneratorPolicyEditor } from "./password-generator";
import { resetPasswordPolicyEditor } from "./reset-password";
import { sendControlsPolicyEditor } from "./send-controls";
import { disableSendPolicyEditor, sendOptionsPolicyEditor } from "./send-policies";
import { simpleTogglePolicyEditor } from "./simple-toggle";
import { uriMatchDefaultPolicyEditor } from "./uri-match-default";

export { EnabledCheckbox, EnabledSwitch, enabledOnlyValues } from "./simple-toggle";
export { autoConfirmPolicyEditor } from "./auto-confirm";

/**
 * React editors for every OSS policy component (u22 packages b and c). `SimpleTogglePolicyComponent` also
 * covers the bit-web policies that use it (personal vault export, free families sponsorship,
 * block claimed domain account creation).
 */
export const ossReactPolicyEditors: ReactPolicyEditors = new Map<
  Constructor<BasePolicyEditComponent>,
  AnyReactPolicyEditor
>([
  [SimpleTogglePolicyComponent, simpleTogglePolicyEditor],
  [DisableSendPolicyComponent, disableSendPolicyEditor],
  [SendOptionsPolicyComponent, sendOptionsPolicyEditor],
  [SendControlsPolicyComponent, sendControlsPolicyEditor],
  [UriMatchDefaultPolicyComponent, uriMatchDefaultPolicyEditor],
  [MasterPasswordPolicyComponent, masterPasswordPolicyEditor],
  [PasswordGeneratorPolicyComponent, passwordGeneratorPolicyEditor],
  [FillAssistPolicyComponent, fillAssistPolicyEditor],
  [OrganizationUserNotificationPolicyComponent, organizationUserNotificationPolicyEditor],
  [ResetPasswordPolicyComponent, resetPasswordPolicyEditor],
  [OrganizationDataOwnershipPolicyComponent, organizationDataOwnershipPolicyEditor],
  [AutoConfirmPolicyEditComponent, autoConfirmPolicyEditor],
]);
