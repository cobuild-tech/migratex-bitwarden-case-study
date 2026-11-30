import {
  OrganizationUserStatusType,
  OrganizationUserType,
} from "@bitwarden/common/admin-console/enums";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";

export class UserTypeFormatter {
  constructor(private readonly i18n: I18nService) {}

  transform(value?: OrganizationUserType): string {
    const key =
      value === OrganizationUserType.Owner
        ? "owner"
        : value === OrganizationUserType.Admin
          ? "admin"
          : value === OrganizationUserType.User
            ? "user"
            : value === OrganizationUserType.Custom
              ? "custom"
              : "unknown";
    return this.i18n.t(key);
  }
}

export class UserStatusFormatter {
  constructor(private readonly i18n: I18nService) {}

  transform(value?: OrganizationUserStatusType): string {
    const key =
      value === OrganizationUserStatusType.Invited
        ? "invited"
        : value === OrganizationUserStatusType.Accepted
          ? "accepted"
          : value === OrganizationUserStatusType.Confirmed
            ? "confirmed"
            : value === OrganizationUserStatusType.Staged
              ? "staged"
              : value === OrganizationUserStatusType.Revoked
                ? "revoked"
                : "unknown";
    return this.i18n.t(key);
  }
}
