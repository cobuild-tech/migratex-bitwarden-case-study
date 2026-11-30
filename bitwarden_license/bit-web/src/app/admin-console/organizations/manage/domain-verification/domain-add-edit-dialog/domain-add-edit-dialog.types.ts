import { OrganizationDomainResponse } from "@bitwarden/common/admin-console/abstractions/organization-domain/responses/organization-domain.response";
import { OrganizationId } from "@bitwarden/common/types/guid";

export interface DomainAddEditDialogData {
  organizationId: OrganizationId;
  orgDomain?: OrganizationDomainResponse;
  existingDomainNames: string[];
}
