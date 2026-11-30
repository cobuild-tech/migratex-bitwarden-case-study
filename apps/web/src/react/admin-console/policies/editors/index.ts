import { PolicyType } from "@bitwarden/common/admin-console/enums";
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
export const ossReactPolicyEditors: ReactPolicyEditors = new Map<PolicyType, AnyReactPolicyEditor>([
  [PolicyType.TwoFactorAuthentication, simpleTogglePolicyEditor],
  [PolicyType.RemoveUnlockWithPin, simpleTogglePolicyEditor],
  [PolicyType.SingleOrg, simpleTogglePolicyEditor],
  [PolicyType.RequireSso, simpleTogglePolicyEditor],
  [PolicyType.RestrictedItemTypes, simpleTogglePolicyEditor],
  [PolicyType.AutotypeDefaultSetting, simpleTogglePolicyEditor],
  [PolicyType.DisableSend, disableSendPolicyEditor],
  [PolicyType.SendOptions, sendOptionsPolicyEditor],
  [PolicyType.SendControls, sendControlsPolicyEditor],
  [PolicyType.UriMatchDefaults, uriMatchDefaultPolicyEditor],
  [PolicyType.MasterPassword, masterPasswordPolicyEditor],
  [PolicyType.PasswordGenerator, passwordGeneratorPolicyEditor],
  [PolicyType.FillAssist, fillAssistPolicyEditor],
  [PolicyType.OrganizationUserNotification, organizationUserNotificationPolicyEditor],
  [PolicyType.ResetPassword, resetPasswordPolicyEditor],
  [PolicyType.OrganizationDataOwnership, organizationDataOwnershipPolicyEditor],
  [PolicyType.AutomaticUserConfirmation, autoConfirmPolicyEditor],
]);
