import { Injectable } from "@angular/core";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";

import {
  isAccessRemoval,
  showAccessRemovalWarning,
  showSecretAccessRemovalWarning,
} from "./access-policy-selector-logic";
import { ApItemValueType } from "./models/ap-item-value.type";
import { ApItemViewType } from "./models/ap-item-view.type";

@Injectable({
  providedIn: "root",
})
export class AccessPolicySelectorService {
  constructor(
    private organizationService: OrganizationService,
    private accountService: AccountService,
  ) {}

  async showAccessRemovalWarning(
    organizationId: string,
    selectedPoliciesValues: ApItemValueType[],
  ): Promise<boolean> {
    return showAccessRemovalWarning(
      { organizations: this.organizationService, accounts: this.accountService },
      organizationId,
      selectedPoliciesValues,
    );
  }

  async showSecretAccessRemovalWarning(
    organizationId: string,
    current: ApItemViewType[],
    selectedPoliciesValues: ApItemValueType[],
  ): Promise<boolean> {
    return showSecretAccessRemovalWarning(
      { organizations: this.organizationService, accounts: this.accountService },
      organizationId,
      current,
      selectedPoliciesValues,
    );
  }

  isAccessRemoval(current: ApItemViewType[], selected: ApItemValueType[]): boolean {
    return isAccessRemoval(current, selected);
  }
}
