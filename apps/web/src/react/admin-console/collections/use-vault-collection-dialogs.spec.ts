import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService } from "@bitwarden/react-components";
import { BulkEditCollectionAccessResult } from "@bitwarden/vault";

import { BulkCollectionsDialog, BulkCollectionsDialogResult } from "./bulk-collections-dialog";
import { CollectionDialog } from "./collection-dialog";
import {
  createBulkEditCollectionAccessAdapter,
  openBulkCollectionsDialog,
  openCollectionDialog,
} from "./use-vault-collection-dialogs";

const ORG_ID = "org-1" as OrganizationId;

describe("vault collection dialog openers", () => {
  it("opens the React collection dialog with the Angular params as data", () => {
    const dialogs = mock<DialogService>();
    const params = { organizationId: ORG_ID, isAdminConsoleActive: true };

    openCollectionDialog(dialogs, params);

    expect(dialogs.open).toHaveBeenCalledWith(CollectionDialog, { data: params });
  });

  it("opens the React bulk collections dialog with the Angular params as data", () => {
    const dialogs = mock<DialogService>();
    const params: Parameters<typeof openBulkCollectionsDialog>[1] = {
      organizationId: ORG_ID,
      collections: [],
    };

    openBulkCollectionsDialog(dialogs, params);

    expect(dialogs.open).toHaveBeenCalledWith(BulkCollectionsDialog, { data: params });
  });

  it.each([
    [BulkCollectionsDialogResult.Saved, BulkEditCollectionAccessResult.Saved],
    [BulkCollectionsDialogResult.Canceled, BulkEditCollectionAccessResult.Canceled],
    [undefined, BulkEditCollectionAccessResult.Canceled],
  ])("bulk edit access adapter maps %s to %s", async (closed, expected) => {
    const dialogs = mock<DialogService>();
    dialogs.open.mockReturnValue({ closed: of(closed) } as never);
    const adapter = createBulkEditCollectionAccessAdapter(dialogs);

    await expect(adapter.open({ organizationId: ORG_ID, collections: [] })).resolves.toBe(expected);
  });
});
