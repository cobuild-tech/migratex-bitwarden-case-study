import { of } from "rxjs";

import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { PolicyCategory } from "@bitwarden/web-vault/app/admin-console/organizations/policies/pipes/policy-category";
import { definePolicy } from "@bitwarden/web-vault/react/admin-console/policies/policy-definition";
import { ossPolicyEditRegister } from "@bitwarden/web-vault/react/admin-console/policies/policy-register";

const licensedPolicyEditRegister = [
  definePolicy({
    name: "sessionTimeoutPolicyTitle",
    description: "sessionTimeoutPolicyDescription",
    descriptionVfo1: "sessionTimeoutPolicyDescriptionListVfo1",
    type: PolicyType.MaximumVaultTimeout,
    category: PolicyCategory.Authentication,
    priority: 70,
    showDescription: false,
    prerequisiteKey: "requireSsoPolicyReqV2",
    prerequisiteKeyVfo1: "requireSsoPolicyReqV2Vfo1",
  }),
  definePolicy({
    name: "disableExport",
    description: "disablePersonalVaultExportDescriptionV2",
    descriptionVfo1: "disablePersonalVaultExportDescriptionListVfo1",
    drawerDescriptionVfo1: "disablePersonalVaultExportDescriptionVfo1",
    type: PolicyType.DisablePersonalVaultExport,
    category: PolicyCategory.DataControl,
    priority: 50,
  }),
  definePolicy({
    name: "freeFamiliesSponsorshipPolicyTitleV2",
    nameVfo1: "freeFamiliesSponsorshipPolicyTitleV2Vfo1",
    drawerNameVfo1: "freeFamiliesSponsorshipPolicyTitleV2Vfo1",
    description: "freeFamiliesSponsorshipPolicyDescV2",
    descriptionVfo1: "freeFamiliesSponsorshipDescV2Vfo1",
    type: PolicyType.FreeFamiliesSponsorship,
    category: PolicyCategory.VaultManagement,
    priority: 60,
  }),
  definePolicy({
    name: "enableAutofillOnPageLoad",
    description: "activateAutofillPolicyDescription",
    descriptionVfo1: "activateAutofillPolicyDescriptionListVfo1",
    type: PolicyType.ActivateAutofill,
    category: PolicyCategory.VaultManagement,
    priority: 40,
    showDescription: false,
    display$: (organization) => of(organization.useActivateAutofillPolicy),
  }),
  definePolicy({
    name: "automaticAppLoginWithSSO",
    description: "automaticAppLoginWithSSODescV2",
    descriptionVfo1: "automaticAppLoginWithSSODescListVfo1",
    drawerDescriptionVfo1: "automaticAppLoginWithSSODescV2",
    type: PolicyType.AutomaticAppLogIn,
    category: PolicyCategory.VaultManagement,
    priority: 30,
  }),
  definePolicy({
    name: "blockClaimedDomainAccountCreation",
    description: "blockClaimedDomainAccountCreationDescV2",
    descriptionVfo1: "blockClaimedDomainAccountCreationDescVfo1",
    drawerDescriptionVfo1: "blockClaimedDomainAccountCreationDescV2Vfo1",
    type: PolicyType.BlockClaimedDomainAccountCreation,
    category: PolicyCategory.Authentication,
    priority: 60,
    prerequisiteKey: "blockClaimedDomainAccountCreationPrerequisiteV2",
    prerequisiteLinkHref: "https://bitwarden.com/help/claimed-domains/",
    prerequisiteLinkTextKey: "blockClaimedDomainAccountCreationLearnMoreV2",
  }),
];

export const bitPolicyEditRegister = ossPolicyEditRegister.concat(licensedPolicyEditRegister);
