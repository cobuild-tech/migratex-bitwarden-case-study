import { Observable, of } from "rxjs";

import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PolicyStatusResponse } from "@bitwarden/common/admin-console/models/response/policy-status.response";
import { PolicyResponse } from "@bitwarden/common/admin-console/models/response/policy.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";

import { PolicyCategory } from "../../../app/admin-console/organizations/policies/pipes/policy-category";

/** Framework-neutral policy-list metadata consumed by the React web vault. */
export type WebPolicyDefinition = {
  name: string;
  nameVfo1?: string;
  drawerNameVfo1?: string;
  description: string;
  descriptionVfo1?: string;
  drawerDescriptionVfo1?: string;
  type: PolicyType;
  category: PolicyCategory;
  priority: number;
  showDescription?: boolean;
  warningKey?: string;
  warningKeyVfo1?: string;
  hideWarningVfo1?: boolean;
  prerequisiteKey?: string;
  prerequisiteKeyVfo1?: string;
  prerequisiteLinkHref?: string;
  prerequisiteLinkTextKey?: string;
  display$: (organization: Organization, configService: ConfigService) => Observable<boolean>;
  enabled: (policy: PolicyResponse | PolicyStatusResponse) => boolean;
};

export type WebPolicyDefinitionInput = Omit<WebPolicyDefinition, "display$" | "enabled"> &
  Partial<Pick<WebPolicyDefinition, "display$" | "enabled">>;

export function definePolicy(input: WebPolicyDefinitionInput): WebPolicyDefinition {
  return {
    showDescription: true,
    display$: () => of(true),
    enabled: (policy) => policy.enabled,
    ...input,
  };
}

export type PolicyEditDialogResult = "saved";

export function policyTitleKeys(policy: WebPolicyDefinition): [string, string] {
  return [policy.name, policy.nameVfo1 ?? policy.name];
}

export function policyDrawerTitleKeys(policy: WebPolicyDefinition): [string, string] {
  return [policy.name, policy.drawerNameVfo1 ?? policy.nameVfo1 ?? policy.name];
}

export function policyDrawerDescriptionKeys(policy: WebPolicyDefinition): [string, string] {
  return [
    policy.description,
    policy.drawerDescriptionVfo1 ?? policy.descriptionVfo1 ?? policy.description,
  ];
}
