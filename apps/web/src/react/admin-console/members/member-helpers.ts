import { AbstractControl, ValidatorFn as AngularValidatorFn } from "@angular/forms";

import { OrganizationUserStatusType } from "@bitwarden/common/admin-console/enums";
import { ValidatorFn } from "@bitwarden/react-components";

import { OrganizationUserView } from "../../../app/admin-console/organizations/core/views/organization-user.view";
import { commaSeparatedEmails } from "../../../app/admin-console/organizations/members/components/member-dialog/validators/comma-separated-emails.validator";
import {
  getEmailBatchLimit,
  inputEmailLimitValidator,
  isDynamicSeatPlan,
  isSeatConstrainedEmailBatch,
} from "../../../app/admin-console/organizations/members/components/member-dialog/validators/input-email-limit.validator";
import { revokedEmailsValidator } from "../../../app/admin-console/organizations/members/components/member-dialog/validators/revoked-emails.validator";
import { resolveAvatarId } from "../../../app/admin-console/organizations/members/utils/resolve-avatar-id";

export { resolveAvatarId };
export type { AvatarIdentifiable } from "../../../app/admin-console/organizations/members/utils/resolve-avatar-id";
export { parseCommaSeparatedEmails } from "../../../app/admin-console/organizations/members/components/member-dialog/validators/parse-comma-separated-emails";
export { getEmailBatchLimit, isDynamicSeatPlan, isSeatConstrainedEmailBatch };

type Translate = (key: string, ...args: unknown[]) => string;

/**
 * Adapts an Angular validator to a React CL validator. The member validators only read
 * `control.value`, so the shared rules (also used by billing-constraint.service) run unchanged.
 */
function fromAngular(validator: AngularValidatorFn): ValidatorFn {
  return (control) => validator(control as unknown as AbstractControl);
}

/** `commaSeparatedEmails`: error `multipleEmails` with message key `multipleInputEmails`. */
export const commaSeparatedEmailsValidator: ValidatorFn = fromAngular(commaSeparatedEmails);

/** `inputEmailLimitValidator`: error `tooManyEmails`. */
export function emailLimitValidator(
  maxEmailsCount: number,
  getErrorMessage: (maxEmailsCount: number) => string,
  existingEmails: string[] = [],
): ValidatorFn {
  return fromAngular(inputEmailLimitValidator(maxEmailsCount, getErrorMessage, existingEmails));
}

/** `revokedEmailsValidator`: error `revokedEmails`. */
export function revokedEmailsRule(
  allOrganizationUsers: OrganizationUserView[],
  errorMessage: string,
): ValidatorFn {
  return fromAngular(revokedEmailsValidator(allOrganizationUsers, errorMessage));
}

/** `UserStatusPipe.transform`. */
export function userStatusLabel(t: Translate, value?: OrganizationUserStatusType | null): string {
  switch (value) {
    case OrganizationUserStatusType.Invited:
      return t("invited");
    case OrganizationUserStatusType.Accepted:
      return t("accepted");
    case OrganizationUserStatusType.Confirmed:
      return t("confirmed");
    case OrganizationUserStatusType.Staged:
      return t("staged");
    case OrganizationUserStatusType.Revoked:
      return t("revoked");
    default:
      return t("unknown");
  }
}

/** `UserNamePipe.transform`. */
export function memberName(user?: { name?: string; email?: string } | null): string | null {
  if (user == null) {
    return null;
  }
  if (user.name == null && user.email == null) {
    return null;
  }
  return user.name == null || user.name.trim() === "" ? (user.email ?? null) : user.name;
}
