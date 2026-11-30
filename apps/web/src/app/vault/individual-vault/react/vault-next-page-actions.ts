import { firstValueFrom, Observable } from "rxjs";

import {
  CollectionData,
  CollectionDetailsResponse,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import {
  AddItemDialogCloseResult,
  AddItemDialogData,
  AddItemDialogResult,
} from "@bitwarden/vault/react/new-item-menu-data";

import {
  CollectionDialogAction,
  type CollectionDialogParams,
  type CollectionDialogResult,
} from "../../../../react/admin-console/collections/collection-dialog";

import { addCollectionOrganizationId, addItemDialogData } from "./vault-next-page-data";

export type VaultNextPageActionsDeps = {
  userId$: Observable<UserId>;
  /** The scope and organizations at call time (the Angular `computed`s). */
  state: () => {
    organizations: Organization[];
    scopedOrganizationId: OrganizationId | undefined;
    scopedCollectionId: CollectionId | undefined;
    canCreateCollections: boolean;
  };
  /** `WebVaultItemActionsService.add` (stays Angular). */
  addCipher: (
    type: CipherType | undefined,
    scope: { organizationId?: OrganizationId; collectionId?: CollectionId },
  ) => Promise<unknown>;
  openAddItemDialog: (data: AddItemDialogData) => Promise<AddItemDialogCloseResult | undefined>;
  openFolderDialog: () => void;
  openCollectionDialog: (
    params: CollectionDialogParams,
  ) => Promise<CollectionDialogResult | undefined>;
  collectionService: { upsert(data: CollectionData, userId: UserId): Promise<unknown> };
  compareOrganizations: (a: Organization, b: Organization) => number;
  importUpgrade: () => Promise<boolean>;
  navigateToImport: () => Promise<unknown>;
  /** `ImportDialogComponent.open(dialogService, orgId, collectionId)` */
  openImportDialog: (organizationId?: string, collectionId?: string) => void;
};

/** The toolbar / empty-state actions of `VaultNextComponent`. Row actions stay in the service. */
export class VaultNextPageActions {
  constructor(private readonly deps: VaultNextPageActionsDeps) {}

  private scope() {
    const s = this.deps.state();
    return { organizationId: s.scopedOrganizationId, collectionId: s.scopedCollectionId };
  }

  /** `addCipher` (`cipherAdded`) */
  async addCipher(type: CipherType): Promise<void> {
    await this.deps.addCipher(type, this.scope());
  }

  /** `openAddItemDialog(eventOrigin)` */
  async openAddItemDialog(origin: "empty" | "toolbar"): Promise<void> {
    const result = await this.deps.openAddItemDialog(
      addItemDialogData(origin, this.deps.state().canCreateCollections),
    );
    if (result == null) {
      return;
    }
    if (result.result === AddItemDialogResult.Cipher) {
      await this.deps.addCipher(result.cipherType, this.scope());
    } else if (result.result === AddItemDialogResult.Folder) {
      this.addFolder();
    } else if (result.result === AddItemDialogResult.Collection) {
      await this.addCollection();
    }
  }

  /** `addFolder` */
  addFolder(): void {
    this.deps.openFolderDialog();
  }

  /** `addCollection`: default org = the scoped one if eligible; a save is upserted locally. */
  async addCollection(): Promise<void> {
    const s = this.deps.state();
    const organizationId = addCollectionOrganizationId(
      s.organizations,
      s.scopedOrganizationId,
      this.deps.compareOrganizations,
    );
    if (organizationId == null) {
      return;
    }
    const result = await this.deps.openCollectionDialog({
      organizationId,
      parentCollectionId: s.scopedCollectionId,
      showOrgSelector: true,
      limitNestedCollections: true,
    });
    if (result?.action !== CollectionDialogAction.Saved) {
      return;
    }
    if (result.collection) {
      const userId = await firstValueFrom(this.deps.userId$);
      await this.deps.collectionService.upsert(
        new CollectionData(result.collection as CollectionDetailsResponse),
        userId,
      );
    }
  }

  /** `openImport`: the new import page behind `ImportUpgrade`, else the dialog with the scope. */
  async openImport(): Promise<void> {
    if (await this.deps.importUpgrade()) {
      await this.deps.navigateToImport();
      return;
    }
    const s = this.scope();
    this.deps.openImportDialog(s.organizationId, s.collectionId);
  }
}
