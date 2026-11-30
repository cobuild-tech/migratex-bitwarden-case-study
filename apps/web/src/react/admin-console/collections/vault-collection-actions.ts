import { useEffect, useMemo } from "react";
import { firstValueFrom, Observable, Subject } from "rxjs";
import { filter } from "rxjs/operators";

import { CollectionService } from "@bitwarden/admin-console/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { CollectionAdminView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CollectionId, UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { MessageListener } from "@bitwarden/messaging";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { useService } from "@bitwarden/react-core";

import { CollectionPermission } from "../../../app/admin-console/organizations/shared/components/access-selector/access-selector.models";
import { useVfo1Enabled } from "../access-selector/access-selector";

import {
  CollectionDialogAction,
  CollectionDialogResult,
  CollectionDialogTabType,
} from "./collection-dialog";
import { CollectionDialogOpener, useVaultCollectionDialogs } from "./use-vault-collection-dialogs";
import { collectionQueryParams } from "./vault-header-data";

/** `router.navigate([], { queryParams, queryParamsHandling: "merge", replaceUrl: true })`. */
export type VaultQueryNavigate = (
  queryParams: Record<string, string | null>,
  options?: { replaceUrl?: boolean },
) => void;

export type VaultCollectionActionsDeps = {
  api: Pick<ApiService, "deleteCollection">;
  collectionService: Pick<CollectionService, "delete">;
  cipherService: Pick<CipherService, "clear">;
  dialogs: Pick<DialogService, "openSimpleDialog">;
  toast: Pick<ToastService, "showToast">;
  log: Pick<LogService, "error">;
  i18n: Pick<I18nService, "t">;
  userId$: Observable<UserId>;
  organization$: Observable<Organization>;
  selectedCollection$: Observable<TreeNode<CollectionAdminView> | undefined>;
  /** `Vfo1TerminologyService.enabled()`. */
  vfo1: () => boolean;
  /** `MessageListener.allMessages$`. */
  messages$: Observable<{ command: string; successfully?: unknown }>;
  openCollectionDialog: CollectionDialogOpener;
  navigate: VaultQueryNavigate;
};

const changed = (result: CollectionDialogResult | undefined) =>
  result?.action === CollectionDialogAction.Saved ||
  result?.action === CollectionDialogAction.Deleted;

/**
 * Framework-free port of `VaultCollectionActionsService`: same dialog params, permission checks,
 * requests, toasts, refresh and navigate-away rules. The dialog opener and navigation are injected
 * so the React page opens the React collection dialog.
 *
 * Call `dispose()` to stop the sync listener (Angular's `takeUntilDestroyed`).
 */
export function createVaultCollectionActions(deps: VaultCollectionActionsDeps) {
  const refreshSubject = new Subject<void>();
  const refresh = () => refreshSubject.next();

  const syncSubscription = deps.messages$
    .pipe(filter((msg) => msg.command === "syncCompleted" && !!msg.successfully))
    .subscribe(() => refresh());

  const navigateToParent = (selected: TreeNode<CollectionAdminView>) =>
    deps.navigate(collectionQueryParams(selected.parent?.node.id, deps.vfo1()), {
      replaceUrl: true,
    });

  const showMissingPermissionsError = () =>
    deps.toast.showToast({ variant: "error", message: deps.i18n.t("missingPermissions") });

  const addCollection = async (): Promise<void> => {
    const organization = await firstValueFrom(deps.organization$);
    const selectedCollection = await firstValueFrom(deps.selectedCollection$);
    const result = await deps.openCollectionDialog({
      organizationId: organization.id,
      parentCollectionId: selectedCollection?.node.id,
      limitNestedCollections: !organization.canEditAnyCollection,
      isAdminConsoleActive: true,
    });
    if (changed(result)) {
      refresh();
    }
  };

  const editCollection = async (
    c: CollectionAdminView,
    tab: CollectionDialogTabType,
    readonly: boolean,
    initialPermission?: CollectionPermission,
  ): Promise<void> => {
    const organization = await firstValueFrom(deps.organization$);
    const result = await deps.openCollectionDialog({
      collectionId: c.id,
      organizationId: organization.id,
      initialTab: tab,
      readonly,
      isAddAccessCollection: c.unmanaged,
      limitNestedCollections: !organization.canEditAnyCollection,
      isAdminConsoleActive: true,
      initialPermission,
    });
    if (!changed(result)) {
      return;
    }
    refresh();
    const selectedCollection = await firstValueFrom(deps.selectedCollection$);
    // If we deleted the selected collection, navigate up/away
    if (result?.action === CollectionDialogAction.Deleted && selectedCollection?.node.id === c.id) {
      navigateToParent(selectedCollection);
    }
  };

  const deleteCollection = async (collection: CollectionAdminView): Promise<void> => {
    const organization = await firstValueFrom(deps.organization$);
    const userId = await firstValueFrom(deps.userId$);
    if (!collection.canDelete(organization)) {
      showMissingPermissionsError();
      return;
    }
    const vfo1 = deps.vfo1();
    const confirmed = await deps.dialogs.openSimpleDialog({
      title: collection.name,
      content: {
        key: vfo1 ? "deleteSharedFolderConfirmation" : "deleteCollectionConfirmation",
      },
      type: "warning",
    });
    if (!confirmed) {
      return;
    }
    try {
      await deps.api.deleteCollection(organization.id, collection.id);
      await deps.collectionService.delete([collection.id] as CollectionId[], userId);
      deps.toast.showToast({
        variant: "success",
        message: deps.i18n.t(
          vfo1 ? "deletedSharedFolderId" : "deletedCollectionId",
          collection.name,
        ),
      });
      // Clear the cipher cache to clear the deleted collection from the cipher state
      await deps.cipherService.clear();
      // Navigate away if we deleted the collection we were viewing
      const selectedCollection = await firstValueFrom(deps.selectedCollection$);
      if (selectedCollection?.node.id === collection.id) {
        navigateToParent(selectedCollection);
      }
      refresh();
    } catch (e) {
      deps.log.error(e);
    }
  };

  return {
    refresh$: refreshSubject.asObservable(),
    addCollection,
    editCollection,
    deleteCollection,
    dispose: () => syncSubscription.unsubscribe(),
  };
}

export type VaultCollectionActions = ReturnType<typeof createVaultCollectionActions>;

export type UseVaultCollectionActionsOptions = {
  organization$: Observable<Organization>;
  selectedCollection$: Observable<TreeNode<CollectionAdminView> | undefined>;
  navigate: VaultQueryNavigate;
};

/**
 * React counterpart of the page-scoped `VaultCollectionActionsService`, opening the React
 * collection dialog. Pass stable observables and `navigate` (memoized by the page).
 */
export function useVaultCollectionActions(
  options: UseVaultCollectionActionsOptions,
): VaultCollectionActions {
  const { organization$, selectedCollection$, navigate } = options;
  const api = useService(ApiService);
  const collectionService = useService(CollectionService);
  const cipherService = useService(CipherService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const log = useService(LogService);
  const i18n = useService(I18nService);
  const accountService = useService(AccountService);
  const messageListener = useService(MessageListener);
  const collectionDialogs = useVaultCollectionDialogs();
  const vfo1 = useVfo1Enabled();

  const actions = useMemo(
    () =>
      createVaultCollectionActions({
        api,
        collectionService,
        cipherService,
        dialogs,
        toast,
        log,
        i18n,
        userId$: accountService.activeAccount$.pipe(getUserId),
        organization$,
        selectedCollection$,
        vfo1: () => vfo1,
        messages$: messageListener.allMessages$,
        openCollectionDialog: collectionDialogs.collection,
        navigate,
      }),
    [
      api,
      collectionService,
      cipherService,
      dialogs,
      toast,
      log,
      i18n,
      accountService,
      organization$,
      selectedCollection$,
      vfo1,
      messageListener,
      collectionDialogs,
      navigate,
    ],
  );
  useEffect(() => () => actions.dispose(), [actions]);
  return actions;
}
