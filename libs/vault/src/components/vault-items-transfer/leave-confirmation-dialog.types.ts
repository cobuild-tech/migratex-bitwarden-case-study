// Angular-free types split out of `leave-confirmation-dialog.component.ts`
// so services and React code can import them without the Angular component.
import { UnionOfValues } from "@bitwarden/common/vault/types/union-of-values";

export interface LeaveConfirmationDialogParams {
  organizationName: string;
}

export const LeaveConfirmationDialogResult = Object.freeze({
  /**
   * User confirmed they want to leave the organization.
   */
  Confirmed: "confirmed",
  /**
   * User chose to go back instead of leaving the organization.
   */
  Back: "back",
} as const);

export type LeaveConfirmationDialogResultType = UnionOfValues<typeof LeaveConfirmationDialogResult>;
