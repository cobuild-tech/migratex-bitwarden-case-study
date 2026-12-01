// Angular-free types split out of `bulk-collections-dialog.component.ts`
// so services and React code can import them without the Angular component.
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";

export interface BulkCollectionsDialogParams {
  organizationId: string;
  collections: CollectionView[];
}

export const BulkCollectionsDialogResult = Object.freeze({
  Saved: "saved",
  Canceled: "canceled",
} as const);
export type BulkCollectionsDialogResult =
  (typeof BulkCollectionsDialogResult)[keyof typeof BulkCollectionsDialogResult];
