// Angular-free types split out of `transfer-items-dialog.component.ts`
// so services and React code can import them without the Angular component.
import { UnionOfValues } from "@bitwarden/common/vault/types/union-of-values";

export interface TransferItemsDialogParams {
  organizationName: string;
}

export const TransferItemsDialogResult = Object.freeze({
  /**
   * User accepted the transfer of items.
   */
  Accepted: "accepted",
  /**
   * User declined the transfer of items.
   */
  Declined: "declined",
} as const);

export type TransferItemsDialogResultType = UnionOfValues<typeof TransferItemsDialogResult>;
