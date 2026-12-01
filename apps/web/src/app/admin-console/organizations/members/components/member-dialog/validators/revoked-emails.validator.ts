import { OrganizationUserStatusType } from "@bitwarden/common/admin-console/enums";
import {
  ValidationErrors,
  ValidatorControl,
  ValidatorFn,
} from "@bitwarden/react-components/form-field/validators";

import { OrganizationUserView } from "../../../../core/views/organization-user.view";

import { parseCommaSeparatedEmails } from "./parse-comma-separated-emails";

/**
 * Checks if any of the entered emails belong to members in a revoked status
 * @param allOrganizationUsers An array of existing organization users
 * @param errorMessage A localized string to display if validation fails
 * @returns A function that validates a control and returns `ValidationErrors` or `null`
 */
export function revokedEmailsValidator(
  allOrganizationUsers: OrganizationUserView[],
  errorMessage: string,
): ValidatorFn {
  return (control: ValidatorControl<any>): ValidationErrors | null => {
    if (!control.value?.trim()) {
      return null;
    }

    const inputEmails = parseCommaSeparatedEmails(control.value);

    const revokedEmails = allOrganizationUsers
      .filter((u) => u.status === OrganizationUserStatusType.Revoked)
      .map((u) => u.email.toLowerCase());

    const hasRevoked = inputEmails.some((email) => revokedEmails.includes(email.toLowerCase()));

    return hasRevoked ? { revokedEmails: { message: errorMessage } } : null;
  };
}
