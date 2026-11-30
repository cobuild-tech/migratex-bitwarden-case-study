import {
  OrganizationUserStatusType,
  ProviderUserStatusType,
} from "@bitwarden/common/admin-console/enums";

export interface BulkUserDetails {
  id: string;
  /**
   * The user's account id. Used (along with `avatarColor`) to keep the avatar color consistent
   * with the one shown on the members list, which is keyed off of the account id rather than the
   * org/provider user id.
   */
  userId?: string;
  name: string | undefined;
  email: string;
  status: OrganizationUserStatusType | ProviderUserStatusType;
  hasMasterPassword?: boolean;
  claimedByOrganization?: boolean;
  avatarColor?: string;
}
