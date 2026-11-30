import { map, of } from "rxjs";

import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { AutotypeFeatureFlagState } from "@bitwarden/common/desktop-native/enums/autotype-feature-flag-state.enum";
import { autotypeFeatureFlagState$ } from "@bitwarden/common/desktop-native/services/autotype-feature-flags";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { SafeInjectionToken } from "@bitwarden/ui-common/di/safe-injection-token";

import { PolicyCategory } from "../../../app/admin-console/organizations/policies/pipes/policy-category";

import { definePolicy, WebPolicyDefinition } from "./policy-definition";

export const POLICY_EDIT_REGISTER = new SafeInjectionToken<readonly WebPolicyDefinition[]>(
  "POLICY_EDIT_REGISTER",
);

export const autoConfirmPolicyDefinition = definePolicy({
  name: "automaticUserConfirmation",
  description: "autoConfirmDescription",
  descriptionVfo1: "autoConfirmDescriptionVfo1",
  type: PolicyType.AutomaticUserConfirmation,
  category: PolicyCategory.VaultManagement,
  priority: 90,
  showDescription: false,
  display$: (organization) => of(organization.useAutomaticUserConfirmation),
});

export const ossPolicyEditRegister: readonly WebPolicyDefinition[] = [
  definePolicy({
    name: "twoStepLoginPolicyTitle",
    description: "twoStepLoginPolicyDescV2",
    descriptionVfo1: "twoStepLoginPolicyDesc",
    drawerDescriptionVfo1: "twoStepLoginPolicyDescV2",
    type: PolicyType.TwoFactorAuthentication,
    category: PolicyCategory.Authentication,
    priority: 40,
    warningKey: "twoStepLoginPolicyWarningV2",
  }),
  definePolicy({
    name: "masterPassPolicyTitle",
    description: "masterPassPolicyDesc",
    type: PolicyType.MasterPassword,
    category: PolicyCategory.Authentication,
    priority: 10,
    showDescription: false,
  }),
  definePolicy({
    name: "removeUnlockWithPinPolicyTitle",
    nameVfo1: "removeUnlockWithPinPolicyTitleVfo1",
    description: "removeUnlockWithPinPolicyDescV2",
    type: PolicyType.RemoveUnlockWithPin,
    category: PolicyCategory.Authentication,
    priority: 80,
  }),
  definePolicy({
    name: "accountRecoveryPolicy",
    description: "accountRecoveryPolicyDescV2",
    descriptionVfo1: "accountRecoveryPolicyDescListVfo1",
    type: PolicyType.ResetPassword,
    category: PolicyCategory.Authentication,
    priority: 20,
    showDescription: false,
    display$: (organization) => of(organization.useResetPassword),
  }),
  definePolicy({
    name: "passwordGenerator",
    description: "passwordGeneratorPolicyDescV2",
    descriptionVfo1: "passwordGeneratorPolicyDescListVfo1",
    type: PolicyType.PasswordGenerator,
    category: PolicyCategory.VaultManagement,
    priority: 10,
    showDescription: false,
  }),
  definePolicy({
    name: "singleOrg",
    nameVfo1: "singleOrgVfo1",
    description: "singleOrgPolicyDescV2",
    descriptionVfo1: "singleOrgPolicyDescListVfo1",
    drawerDescriptionVfo1: "singleOrgPolicyDescV2Vfo1",
    type: PolicyType.SingleOrg,
    category: PolicyCategory.DataControl,
    priority: 10,
    warningKey: "singleOrgPolicyMemberWarning",
    hideWarningVfo1: true,
  }),
  definePolicy({
    name: "requireSsoPolicyTitle",
    nameVfo1: "requireSsoVfo1",
    description: "requireSsoPolicyDescV2",
    descriptionVfo1: "requireSsoPolicyDescListV2Vfo1",
    drawerDescriptionVfo1: "requireSsoPolicyDescV2",
    type: PolicyType.RequireSso,
    category: PolicyCategory.Authentication,
    priority: 30,
    prerequisiteKey: "requireSsoPolicyReqV2",
    prerequisiteKeyVfo1: "requireSsoPolicyReqV2Vfo1",
    display$: (organization) => of(organization.useSso),
  }),
  definePolicy({
    name: "centralizeDataOwnership",
    nameVfo1: "centralizeDataOwnershipVfo1",
    description: "centralizeDataOwnershipDesc",
    descriptionVfo1: "centralizeDataOwnershipDescListVfo1",
    type: PolicyType.OrganizationDataOwnership,
    category: PolicyCategory.DataControl,
    priority: 20,
    showDescription: false,
  }),
  definePolicy({
    name: "disableSend",
    description: "disableSendPolicyDesc",
    type: PolicyType.DisableSend,
    category: PolicyCategory.DataControl,
    priority: 40,
    display$: (_organization, config) =>
      config.getFeatureFlag$(FeatureFlag.SendControls).pipe(map((enabled) => !enabled)),
  }),
  definePolicy({
    name: "sendOptions",
    description: "sendOptionsPolicyDesc",
    type: PolicyType.SendOptions,
    category: PolicyCategory.DataControl,
    priority: 30,
    display$: (_organization, config) =>
      config.getFeatureFlag$(FeatureFlag.SendControls).pipe(map((enabled) => !enabled)),
  }),
  definePolicy({
    name: "manageSendV2",
    description: "sendControlsPolicyDescV5",
    descriptionVfo1: "sendControlsPolicyDescListVfo1",
    drawerDescriptionVfo1: "sendControlsPolicyDescV5",
    type: PolicyType.SendControls,
    category: PolicyCategory.DataControl,
    priority: 30,
    display$: (_organization, config) => config.getFeatureFlag$(FeatureFlag.SendControls),
    enabled: (policy) => policy?.data == null || !policy.data.disableSend,
  }),
  definePolicy({
    name: "restrictedItemTypePolicy",
    description: "restrictedItemTypePolicyDescV2",
    descriptionVfo1: "restrictedItemTypePolicyDescListVfo1",
    drawerDescriptionVfo1: "restrictedItemTypePolicyDescVfo1",
    type: PolicyType.RestrictedItemTypes,
    category: PolicyCategory.VaultManagement,
    priority: 50,
  }),
  definePolicy({
    name: "desktopAutotypePolicyTitleV2",
    description: "desktopAutotypePolicyDescV2",
    descriptionVfo1: "desktopAutotypePolicyDescVfo1",
    drawerDescriptionVfo1: "desktopAutotypePolicyDescV2",
    type: PolicyType.AutotypeDefaultSetting,
    category: PolicyCategory.VaultManagement,
    priority: 70,
    display$: (_organization, config) =>
      autotypeFeatureFlagState$(config).pipe(
        map((state) => state === AutotypeFeatureFlagState.Mvp),
      ),
  }),
  definePolicy({
    name: "uriMatchDetectionPolicy",
    description: "uriMatchDetectionPolicyDescV2",
    descriptionVfo1: "uriMatchDetectionPolicyDescVfo1",
    drawerDescriptionVfo1: "uriMatchDetectionPolicyDescV2",
    type: PolicyType.UriMatchDefaults,
    category: PolicyCategory.VaultManagement,
    priority: 20,
    prerequisiteKey: "requireSsoPolicyReqV2",
    prerequisiteKeyVfo1: "requireSsoPolicyReqV2Vfo1",
  }),
  definePolicy({
    name: "fillAssistPolicyV2",
    description: "fillAssistPolicyDesc",
    type: PolicyType.FillAssist,
    category: PolicyCategory.VaultManagement,
    priority: 25,
    prerequisiteKey: "requireSingleOrganizationPolicy",
    prerequisiteKeyVfo1: "requireSingleOrganizationPolicyVfo1",
    display$: (_organization, config) =>
      config.getFeatureFlag$(FeatureFlag.FillAssistTargetingRules),
  }),
  autoConfirmPolicyDefinition,
  definePolicy({
    name: "organizationUserNotificationPolicyTitle",
    description: "organizationUserNotificationPolicyDesc",
    type: PolicyType.OrganizationUserNotification,
    category: PolicyCategory.VaultManagement,
    priority: 70,
    prerequisiteKey: "singleOrgPrerequisite",
    prerequisiteKeyVfo1: "singleOrgPrerequisiteVfo1",
  }),
];
