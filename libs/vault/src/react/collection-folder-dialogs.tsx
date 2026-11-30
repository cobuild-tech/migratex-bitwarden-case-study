import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { firstValueFrom, lastValueFrom, map, of, switchMap } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { OrganizationUserStatusType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CipherId, CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { FolderApiServiceAbstraction } from "@bitwarden/common/vault/abstractions/folder/folder-api.service.abstraction";
import { FolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { KeyService } from "@bitwarden/key-management";
import {
  Hint,
  Button,
  Dialog,
  DialogConfig,
  DialogService,
  FormField,
  IconButton,
  IconTileOptions,
  Input,
  MultiSelect,
  Select,
  SimpleDialog,
  SubmitForm,
  ToastService,
  useControlState,
  useDialogData,
  useDialogRef,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { orgIconTile } from "../models/vault-icon-tile";
import { BulkDeleteService } from "../services/bulk-delete.service";

import { useVfo1Enabled } from "./cipher-view-sections";
import {
  AddEditFolderDialogResult,
  assignableCollections,
  assignmentCounts,
  AssignmentCounts,
  assignOrgIcon,
  assignSubmitButtonKey,
  BulkDeleteDialogParams,
  BulkDeleteDialogResult,
  BulkMoveDialogParams,
  BulkMoveDialogResult,
  canDeleteCollections,
  CollectionAssignmentParams,
  CollectionAssignmentResult,
  collectionAssignmentToastKey,
  collectionDeleteDialogCopy,
  CollectionSelectItem,
  collectionSelectItem,
  collectionsDeletedToastKey,
  deletedItemsToastKey,
  deleteFolderCopy,
  DeleteFolderDialogParams,
  DeleteSharedFolderDialogParams,
  FOLDER_NAME_MARKER,
  folderNameErrors,
  folderSavedMessageKey,
  initialAssignSelection,
  itemDeleteContent,
  itemDeleteTitle,
  movedItemsToastKey,
  MY_VAULT_ID,
  orgCollectionsForTransfer,
  readOnlyCollectionNames,
  splitAroundMarker,
  transferWarningSegments,
  transferWarningText,
  vfo1Key,
} from "./collection-folder-dialogs-data";

// ---------------------------------------------------------------------------------------------
// Assign collections
// ---------------------------------------------------------------------------------------------

/** Same contract as the libs `AssignCollectionsDialogRef` token. */
export interface AssignCollectionsDialogOpener {
  open(params: CollectionAssignmentParams): Promise<CollectionAssignmentResult>;
}

type AssignState = {
  counts: AssignmentCounts;
  orgName?: string;
  available: CollectionSelectItem[];
  readOnlyNames: string[];
};

/**
 * React port of `AssignCollectionsComponent` hosted in the web wrapper
 * (`AssignCollectionsWebComponent`): title with the editable item count, the form, and a
 * submit button whose label follows the VFO1 / personal-items rule. Closes with
 * `CollectionAssignmentResult`.
 */
export function AssignCollectionsDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<CollectionAssignmentResult>();
  const params = useDialogData<CollectionAssignmentParams>();
  const vfo1 = useVfo1Enabled();
  const i18n = useService(I18nService);
  const cipherService = useService(CipherService);
  const organizationService = useService(OrganizationService);
  const collectionService = useService(CollectionService);
  const accounts = useService(AccountService);
  const toast = useService(ToastService);
  const log = useService(LogService);

  const onlyPersonalItems = params.ciphers.every((c) => c.organizationId == null);
  const showOrgSelector = params.organizationId === MY_VAULT_ID || onlyPersonalItems;

  const organizations$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        switchMap((account) =>
          account?.id ? organizationService.organizations$(account.id) : of([] as Organization[]),
        ),
        map((orgs) =>
          orgs
            .filter((o) => o.enabled && o.status === OrganizationUserStatusType.Confirmed)
            .sort((a, b) => a.name.localeCompare(b.name)),
        ),
      ),
    [accounts, organizationService],
  );
  const organizations = useObservable(organizations$, [] as Organization[]);

  const [state, setState] = useState<AssignState | null>(null);
  const [chosenOrg, setChosenOrg] = useState<OrganizationId | null>(null);
  // The org selector defaults to the first org (Angular patches it once the list emits).
  const selectedOrg: OrganizationId | null =
    chosenOrg ?? (showOrgSelector ? ((organizations[0]?.id as OrganizationId) ?? null) : null);
  // Changing the org clears the selection, so the selection is keyed by the org it belongs to.
  const [selection, setSelection] = useState<{
    org: OrganizationId | null;
    items: CollectionSelectItem[];
  }>({ org: null, items: [] });
  const collections = selection.org === selectedOrg ? selection.items : [];
  const setCollections = (items: CollectionSelectItem[]) =>
    setSelection({ org: selectedOrg, items });
  const [touchAll, setTouchAll] = useState(0);
  const collectionsControl = useControlState({
    value: collections,
    validators: [Validators.required],
    touchAllVersion: touchAll,
  });

  const selectedOrgId = (selectedOrg ?? params.organizationId) as OrganizationId;
  const compare = (a: string, b: string) => i18n.collator?.compare(a, b) ?? a.localeCompare(b);

  // `ngOnInit`: counts, then (org context) collections + preselection.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const orgId = params.organizationId;
      if (!orgId || orgId === (MY_VAULT_ID as string)) {
        // Every cipher is a personal item; collections come from the org selector.
        setState({
          counts: assignmentCounts(params.ciphers, undefined),
          available: [],
          readOnlyNames: [],
        });
        return;
      }
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const org = (await firstValueFrom(organizationService.organizations$(userId))).find(
        (o) => o.id === orgId,
      );
      if (cancelled) {
        return;
      }
      if (!org) {
        log.error(`Organization ${orgId} was not found while assigning collections.`);
        void ref.close(CollectionAssignmentResult.Canceled);
        return;
      }
      const counts = assignmentCounts(params.ciphers, org);
      if (counts.editableItemCount === 0) {
        toast.showToast({
          variant: "error",
          title: t("errorOccurred"),
          message: t("nothingSelected"),
        });
        void ref.close(CollectionAssignmentResult.Canceled);
        return;
      }
      const available = assignableCollections(params, org).map((c) =>
        collectionSelectItem(c, vfo1),
      );
      setState({
        counts,
        orgName: org.name,
        available,
        readOnlyNames: readOnlyCollectionNames(params, org),
      });
      setCollections(initialAssignSelection(params, available, vfo1, compare));
    })();
    return () => {
      cancelled = true;
    };
    // Init runs once, like `ngOnInit`; vfo1 only re-maps icons below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // `getCollectionsForOrganization` for the org picked in the selector.
  const transferCollections$ = useMemo(
    () =>
      showOrgSelector && selectedOrg != null
        ? accounts.activeAccount$.pipe(
            getUserId,
            switchMap((userId) => collectionService.decryptedCollections$(userId)),
            map((all) => orgCollectionsForTransfer(all, selectedOrg, params.ciphers)),
          )
        : of(null),
    [showOrgSelector, selectedOrg, accounts, collectionService, params],
  );
  const transferCollections = useObservable(transferCollections$, null);
  const available: CollectionSelectItem[] = showOrgSelector
    ? (transferCollections ?? []).map((c) => collectionSelectItem(c, vfo1))
    : (state?.available ?? []);
  const orgName = showOrgSelector
    ? organizations.find((o) => o.id === selectedOrg)?.name
    : state?.orgName;

  const counts = state?.counts;
  const personalItemsCount = counts?.personalItemsCount ?? 0;
  const orgInvalid = showOrgSelector && selectedOrg == null;
  const invalid = collections.length === 0 || orgInvalid;

  const notify = (ciphersCount: number, collectionsCount: number) =>
    toast.showToast({
      variant: "success",
      title: null as unknown as string,
      message: t(collectionAssignmentToastKey(ciphersCount, collectionsCount, vfo1)),
    });

  const submit = async () => {
    setTouchAll((v) => v + 1);
    if (invalid || !counts) {
      return;
    }
    const collectionIds = collections.map((c) => c.id as CollectionId);
    const cipherIds = counts.editableItems
      .filter((c) => c.organizationId)
      .map((c) => c.id as CipherId);
    const userId = await firstValueFrom(getUserId(accounts.activeAccount$));

    if (personalItemsCount > 0) {
      const personal = params.ciphers.filter((c) => c.organizationId == null);
      await cipherService.shareManyWithServer(personal, selectedOrgId, collectionIds, userId);
      notify(personal.length, collectionIds.length);
    }

    if (cipherIds.length > 0) {
      const single = cipherIds.length === 1 && personalItemsCount === 0;
      await (single
        ? updateAssignedCollections(counts.editableItems[0], collectionIds, userId)
        : bulkUpdateCollections(cipherIds, collectionIds, userId));
      notify(params.ciphers.length, collectionIds.length);
    }

    await ref.close(CollectionAssignmentResult.Saved);
  };

  const updateAssignedCollections = async (
    cipherView: CipherView,
    collectionIds: CollectionId[],
    userId: UserId,
  ) => {
    // Same in-place write as Angular before `encrypt`.
    cipherView.collectionIds = collectionIds;
    const { cipher } = await cipherService.encrypt(cipherView, userId);
    if (params.isSingleCipherAdmin) {
      await cipherService.saveCollectionsWithServerAdmin(cipher);
    } else {
      await cipherService.saveCollectionsWithServer(cipher, userId);
    }
  };

  const bulkUpdateCollections = async (
    cipherIds: CipherId[],
    collectionIds: CollectionId[],
    userId: UserId,
  ) => {
    if (collectionIds.length > 0) {
      await cipherService.bulkUpdateCollectionsWithServer(
        selectedOrgId,
        userId,
        cipherIds,
        collectionIds,
        false,
      );
    }
    const active = params.activeCollection;
    if (active != null && !collectionIds.includes(active.id as CollectionId)) {
      await cipherService.bulkUpdateCollectionsWithServer(
        selectedOrgId,
        userId,
        cipherIds,
        [active.id as CollectionId],
        true,
      );
    }
  };

  const editableCount = counts?.editableItemCount;
  const warning =
    personalItemsCount > 0 ? transferWarningSegments(t, vfo1, orgName, personalItemsCount) : null;
  const totalItemCount = counts?.totalItemCount ?? params.ciphers.length;
  const readonlyItemCount = counts?.readonlyItemCount ?? 0;
  const orgItems = organizations.map((org) => ({
    value: org.id as OrganizationId,
    label: org.name,
    icon: vfo1 ? assignOrgIcon(org.productTierType) : "bwi-business",
    iconTile: vfo1 ? (orgIconTile(org.productTierType) as unknown as IconTileOptions) : undefined,
  }));

  return (
    <SubmitForm noValidate onSubmit={submit} id="assign_collections_form">
      <Dialog
        size="large"
        titleContent={
          <>
            {t(vfo1Key(vfo1, "assignToCollections", "addToSharedFolder"))}{" "}
            <span className="tw-text-sm tw-normal-case tw-text-muted">
              {`${editableCount} ${t(editableCount === 1 ? "itemLower" : "itemsLower")}`}
            </span>
          </>
        }
        footer={
          <>
            <Button buttonType="primary" type="submit" formButton disabled={invalid}>
              {t(assignSubmitButtonKey(vfo1, personalItemsCount))}
            </Button>
            <Button
              buttonType="secondary"
              type="button"
              onClick={() => {
                void ref.close();
              }}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        {!vfo1 ? (
          <>
            <p>
              {t(
                personalItemsCount === 1
                  ? "bulkCollectionAssignmentDialogDescriptionSingular"
                  : "bulkCollectionAssignmentDialogDescriptionPlural",
              )}
            </p>
            <ul className="tw-list-disc tw-pl-5 tw-space-y-2 tw-break-words">
              {readonlyItemCount > 0 && (
                <li>
                  <p>{t("bulkCollectionAssignmentWarning", totalItemCount, readonlyItemCount)}</p>
                </li>
              )}
              {personalItemsCount > 0 && (
                <li>
                  <p>{transferWarningText(t, vfo1, orgName, personalItemsCount)}</p>
                </li>
              )}
            </ul>
          </>
        ) : (
          <p className="tw-text-muted">
            {warning &&
              ("text" in warning ? (
                warning.text
              ) : (
                <>
                  {warning.before}
                  <span className="tw-italic">{warning.orgName}</span>
                  {warning.after}
                </>
              ))}{" "}
            {t(
              totalItemCount === 1
                ? "bulkVaultSharedFolderAssignmentDialogDescriptionSingular"
                : "bulkVaultSharedFolderAssignmentDialogDescriptionPlural",
            )}
            {readonlyItemCount > 0 &&
              ` ${t("bulkCollectionAssignmentWarning", totalItemCount, readonlyItemCount)}`}
          </p>
        )}

        {showOrgSelector && (
          <div className="tw-flex">
            <FormField
              className="tw-grow tw-max-w-full"
              label={t(vfo1Key(vfo1, "moveToOrganization", "vault"))}
            >
              <Select<OrganizationId>
                items={orgItems}
                value={selectedOrg}
                disabled={organizations.length === 1}
                onChange={(id) => setChosenOrg(id ?? null)}
              />
            </FormField>
          </div>
        )}

        <div className="tw-flex">
          <FormField
            className="tw-grow tw-max-w-full"
            disableMargin
            label={t(vfo1Key(vfo1, "selectCollectionsToAssign", "sharedFolder"))}
            control={collectionsControl.state}
            hint={
              state && state.readOnlyNames.length > 0 ? (
                <Hint data-testid="view-only-hint">
                  {t(
                    vfo1Key(
                      vfo1,
                      "cannotRemoveViewOnlyCollections",
                      "cannotRemoveViewOnlySharedFolders",
                    ),
                    state.readOnlyNames.join(", "),
                  )}
                </Hint>
              ) : undefined
            }
          >
            <MultiSelect
              className="tw-w-full"
              baseItems={available}
              value={collections}
              onBlur={collectionsControl.markAsTouched}
              onChange={(items) =>
                setCollections(
                  [...(items as CollectionSelectItem[])].sort((a, b) =>
                    compare(a.labelName, b.labelName),
                  ),
                )
              }
            />
          </FormField>
        </div>
      </Dialog>
    </SubmitForm>
  );
}

/** `AssignCollectionsWebComponent.open(dialogService, config)`. */
export function openAssignCollectionsDialog(
  dialogService: Pick<DialogService, "open">,
  config: DialogConfig<CollectionAssignmentParams>,
) {
  return dialogService.open<CollectionAssignmentResult, CollectionAssignmentParams>(
    AssignCollectionsDialog,
    config,
  );
}

/** `AssignCollectionsWebDialogAdapter`: any non-Saved close maps to Canceled. */
export function createAssignCollectionsDialogAdapter(
  dialogService: Pick<DialogService, "open">,
): AssignCollectionsDialogOpener {
  return {
    async open(params) {
      const ref = openAssignCollectionsDialog(dialogService, { data: params });
      const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
      return result === CollectionAssignmentResult.Saved
        ? CollectionAssignmentResult.Saved
        : CollectionAssignmentResult.Canceled;
    },
  };
}

export function useAssignCollectionsDialog(): AssignCollectionsDialogOpener {
  const dialogs = useService(DialogService);
  return useMemo(() => createAssignCollectionsDialogAdapter(dialogs), [dialogs]);
}

// ---------------------------------------------------------------------------------------------
// Bulk delete
// ---------------------------------------------------------------------------------------------

/** React port of the web `BulkDeleteDialogComponent` (`bit-simple-dialog`). */
export function BulkDeleteDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<BulkDeleteDialogResult>();
  const params = useDialogData<BulkDeleteDialogParams>();
  const vfo1 = useVfo1Enabled();
  const bulkDelete = useService(BulkDeleteService);
  const toast = useService(ToastService);

  const cipherIds = params.cipherIds ?? [];
  const unassigned = params.unassignedCiphers ?? [];
  const collections = params.collections ?? [];
  const permanent = !!params.permanent;
  const cipherCount = cipherIds.length + unassigned.length;

  const deleteCollections = async () => {
    const allowed = canDeleteCollections(collections, params.organization, params.organizations);
    if (allowed === undefined) {
      return;
    }
    if (!allowed) {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("missingPermissions"),
      });
      return;
    }
    await bulkDelete.deleteCollections(collections);
  };

  const submit = async () => {
    const work: Promise<void>[] = [];
    if (cipherCount) {
      work.push(
        bulkDelete.deleteCiphers({
          cipherIds,
          unassignedCiphers: unassigned,
          permanent,
          organization: params.organization,
        }),
      );
    }
    if (collections.length) {
      work.push(deleteCollections());
    }
    await Promise.all(work);
    if (cipherCount) {
      toast.showToast({
        variant: "success",
        title: null as unknown as string,
        message: t(deletedItemsToastKey(permanent, cipherCount)),
      });
    }
    if (collections.length) {
      toast.showToast({
        variant: "success",
        title: null as unknown as string,
        message: t(vfo1 ? "deletedSharedFolders" : "deletedCollections"),
      });
    }
    await ref.close(BulkDeleteDialogResult.Deleted);
  };

  return (
    <SimpleDialog
      title={t(permanent ? "permanentlyDeleteSelected" : "deleteSelected")}
      content={
        permanent ? (
          t("permanentlyDeleteSelectedItemsDesc", cipherCount)
        ) : (
          <>
            {cipherCount > 0 && <span>{t("deleteSelectedItemsDesc", cipherCount)}</span>}
            {collections.length > 0 && (
              <span>
                {t(
                  vfo1Key(vfo1, "deleteSelectedCollectionsDesc", "deleteSelectedSharedFoldersDesc"),
                  collections.length,
                )}
              </span>
            )}{" "}
            {t("deleteSelectedConfirmation")}
          </>
        )
      }
      footer={
        <>
          <Button type="submit" buttonType="danger" action={submit}>
            {t(permanent ? "permanentlyDelete" : "delete")}
          </Button>
          <Button
            type="button"
            onClick={() => {
              void ref.close(BulkDeleteDialogResult.Canceled);
            }}
          >
            {t("cancel")}
          </Button>
        </>
      }
    />
  );
}

/** `openBulkDeleteDialog(dialogService, config)` (web). */
export function openBulkDeleteDialog(
  dialogService: Pick<DialogService, "open">,
  config: DialogConfig<BulkDeleteDialogParams>,
) {
  return dialogService.open<BulkDeleteDialogResult, BulkDeleteDialogParams>(BulkDeleteDialog, {
    ...config,
    centerPosition: true,
  });
}

export interface BulkDeleteDialogOpener {
  open(params: BulkDeleteDialogParams): Promise<BulkDeleteDialogResult>;
}

type BulkDeleteAdapterDeps = {
  dialogService: Pick<DialogService, "open" | "openSimpleDialog">;
  toast: Pick<ToastService, "showToast">;
  t: (key: string, ...args: Array<string | number | undefined>) => string;
  bulkDelete: Pick<BulkDeleteService, "deleteCiphers" | "deleteCollections">;
  /** The VFO1 flag, or a getter read on each open (for adapters built outside React). */
  vfo1: boolean | (() => boolean);
};

/**
 * `BulkDeleteDialogWebAdapter`: confirms with the standard danger dialog (or the shared-folder
 * dialog for a single VFO1 shared folder), deletes, and toasts. Permission checks are upstream.
 */
export function createBulkDeleteDialogAdapter(deps: BulkDeleteAdapterDeps): BulkDeleteDialogOpener {
  const { dialogService, toast, t, bulkDelete } = deps;
  const vfo1Now = () => (typeof deps.vfo1 === "function" ? deps.vfo1() : deps.vfo1);
  const success = (message: string) => toast.showToast({ variant: "success", message });

  const items = async (params: BulkDeleteDialogParams) => {
    const cipherIds = params.cipherIds ?? [];
    const unassignedCiphers = params.unassignedCiphers ?? [];
    const count = cipherIds.length + unassignedCiphers.length;
    const permanent = params.permanent ?? false;
    const confirmed = await dialogService.openSimpleDialog({
      type: "danger",
      title: itemDeleteTitle(permanent, count),
      content: itemDeleteContent(permanent, count),
      acceptButtonText: { key: "delete" },
      cancelButtonText: { key: "cancel" },
    });
    if (!confirmed) {
      return BulkDeleteDialogResult.Canceled;
    }
    await bulkDelete.deleteCiphers({
      cipherIds,
      unassignedCiphers,
      permanent,
      organization: params.organization,
    });
    success(t(deletedItemsToastKey(permanent, count)));
    return BulkDeleteDialogResult.Deleted;
  };

  const collections = async (params: BulkDeleteDialogParams) => {
    const list = params.collections ?? [];
    const count = list.length;
    let confirmed: boolean;
    if (vfo1Now() && count === 1) {
      const ref = openDeleteSharedFolderDialog(dialogService, list[0].name);
      confirmed = (await lastValueFrom(ref.closed, { defaultValue: undefined })) ?? false;
    } else {
      confirmed = await dialogService.openSimpleDialog({
        type: "danger",
        ...collectionDeleteDialogCopy(count, vfo1Now()),
        acceptButtonText: { key: "delete" },
        cancelButtonText: { key: "cancel" },
      });
    }
    if (!confirmed) {
      return BulkDeleteDialogResult.Canceled;
    }
    await bulkDelete.deleteCollections(list);
    success(t(collectionsDeletedToastKey(count, vfo1Now())));
    return BulkDeleteDialogResult.Deleted;
  };

  const mixed = async (params: BulkDeleteDialogParams) => {
    const cipherIds = params.cipherIds ?? [];
    const unassignedCiphers = params.unassignedCiphers ?? [];
    const list = params.collections ?? [];
    const confirmed = await dialogService.openSimpleDialog({
      type: "danger",
      title: { key: "deleteSelection" },
      content: {
        key: vfo1Now() ? "deleteItemsAndSharedFoldersDesc" : "deleteItemsAndCollectionsDesc",
      },
      acceptButtonText: { key: "delete" },
      cancelButtonText: { key: "cancel" },
    });
    if (!confirmed) {
      return BulkDeleteDialogResult.Canceled;
    }
    await Promise.all([
      bulkDelete.deleteCiphers({
        cipherIds,
        unassignedCiphers,
        permanent: false,
        organization: params.organization,
      }),
      bulkDelete.deleteCollections(list),
    ]);
    success(t(deletedItemsToastKey(false, cipherIds.length + unassignedCiphers.length)));
    success(t(collectionsDeletedToastKey(list.length, vfo1Now())));
    return BulkDeleteDialogResult.Deleted;
  };

  return {
    async open(params) {
      const hasItems =
        (params.cipherIds?.length ?? 0) + (params.unassignedCiphers?.length ?? 0) > 0;
      const hasCollections = (params.collections?.length ?? 0) > 0;
      if (hasItems && hasCollections) {
        return mixed(params);
      }
      if (hasCollections) {
        return collections(params);
      }
      if (hasItems) {
        return items(params);
      }
      return BulkDeleteDialogResult.Canceled;
    },
  };
}

export function useBulkDeleteDialog(): BulkDeleteDialogOpener {
  const { t } = useI18n();
  const dialogService = useService(DialogService);
  const toast = useService(ToastService);
  const bulkDelete = useService(BulkDeleteService);
  const vfo1 = useVfo1Enabled();
  return useMemo(
    () => createBulkDeleteDialogAdapter({ dialogService, toast, t, bulkDelete, vfo1 }),
    [dialogService, toast, t, bulkDelete, vfo1],
  );
}

// ---------------------------------------------------------------------------------------------
// Bulk move
// ---------------------------------------------------------------------------------------------

/** React port of `BulkMoveDialogComponent`. */
export function BulkMoveDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<BulkMoveDialogResult>();
  const params = useDialogData<BulkMoveDialogParams>();
  const cipherIds = params?.cipherIds ?? [];
  const accounts = useService(AccountService);
  const folderService = useService(FolderService);
  const cipherService = useService(CipherService);
  const toast = useService(ToastService);

  const folders$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => folderService.folderViews$(userId)),
      ),
    [accounts, folderService],
  );
  const folders = useObservable(folders$, [] as FolderView[]);
  const [chosenFolder, setFolderId] = useState<string | null | undefined>(undefined);
  // `ngOnInit` patches the first folder (the "No folder" entry, id null).
  const folderId = chosenFolder === undefined ? (folders[0]?.id ?? null) : chosenFolder;

  const submit = async () => {
    const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
    await cipherService.moveManyWithServer(cipherIds, folderId ?? null, userId);
    toast.showToast({
      variant: "success",
      title: null as unknown as string,
      message: t(movedItemsToastKey(cipherIds.length)),
    });
    void ref.close(BulkMoveDialogResult.Moved);
  };

  return (
    <SubmitForm noValidate onSubmit={submit}>
      <Dialog
        size="small"
        title={t("addToFolder")}
        footer={
          <>
            <Button buttonType="primary" type="submit" formButton>
              {t("save")}
            </Button>
            <Button
              buttonType="secondary"
              type="button"
              formButton
              onClick={() => {
                void ref.close(BulkMoveDialogResult.Canceled);
              }}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        <p>{t("moveSelectedItemsDesc", cipherIds.length)}</p>
        <FormField label={t("selectFolder")}>
          <Select<string>
            items={folders.map((f) => ({ value: f.id ?? null, label: f.name }))}
            value={folderId ?? null}
            onChange={(id) => setFolderId(id ?? null)}
          />
        </FormField>
      </Dialog>
    </SubmitForm>
  );
}

export function openBulkMoveDialog(
  dialogService: Pick<DialogService, "open">,
  config: DialogConfig<BulkMoveDialogParams>,
) {
  return dialogService.open<BulkMoveDialogResult, BulkMoveDialogParams>(BulkMoveDialog, config);
}

// ---------------------------------------------------------------------------------------------
// Add / edit folder
// ---------------------------------------------------------------------------------------------

export type AddEditFolderDialogData = {
  /** When provided, the dialog shows the edit variant. */
  editFolderConfig?: { folder: FolderView };
  /** Hides the in-dialog delete affordance for callers that surface deletion themselves. */
  hideDelete?: boolean;
};

/** Angular writes the name onto the (possibly caller-owned) FolderView in place. */
function setFolderName(folder: FolderView, name: string) {
  folder.name = name;
}

/** React port of `AddEditFolderDialogComponent`. */
export function AddEditFolderDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<AddEditFolderDialogResult>();
  const data = useDialogData<AddEditFolderDialogData | undefined>();
  const vfo1 = useVfo1Enabled();
  const accounts = useService(AccountService);
  const keyService = useService(KeyService);
  const folderService = useService(FolderService);
  const folderApi = useService(FolderApiServiceAbstraction);
  const dialogService = useService(DialogService);
  const toast = useService(ToastService);
  const log = useService(LogService);

  const variant: "add" | "edit" = data?.editFolderConfig ? "edit" : "add";
  // Angular edits the passed FolderView in place.
  const [folder] = useState(() => data?.editFolderConfig?.folder ?? new FolderView());
  const [name, setName] = useState(() => data?.editFolderConfig?.folder.name ?? "");
  const [touchAll, setTouchAll] = useState(0);
  const errors = folderNameErrors(name, vfo1, t);
  const control = useControlState({
    value: name,
    validators: [() => errors],
    touchAllVersion: touchAll,
  });
  const showDelete = variant === "edit" && !data?.hideDelete;
  const disableSubmit = !vfo1 && errors != null;

  const activeUserId = () =>
    firstValueFrom(accounts.activeAccount$.pipe(map((a) => a?.id as UserId)));

  const submit = async () => {
    if (errors) {
      setTouchAll((v) => v + 1);
      return;
    }
    setFolderName(folder, vfo1 ? name.trim() : name);
    try {
      const userId = await activeUserId();
      const userKey = (await firstValueFrom(keyService.userKey$(userId)))!;
      const encrypted = await folderService.encrypt(folder, userKey);
      await folderApi.save(encrypted, userId);
      toast.showToast({
        variant: "success",
        title: "",
        message: t(folderSavedMessageKey(vfo1, variant)),
      });
      void ref.close(AddEditFolderDialogResult.Created);
    } catch (e) {
      log.error(e);
    }
  };

  const deleteFolder = async () => {
    const confirmed = await dialogService.openSimpleDialog({
      title: { key: "deleteFolder" },
      content: { key: "deleteFolderPermanently" },
      type: "warning",
    });
    if (!confirmed) {
      return;
    }
    try {
      const userId = await activeUserId();
      await folderApi.delete(folder.id, userId);
      toast.showToast({ variant: "success", title: "", message: t("deletedFolder") });
    } catch (e) {
      log.error(e);
    }
    void ref.close(AddEditFolderDialogResult.Deleted);
  };

  return (
    <SubmitForm noValidate onSubmit={submit} id="add-edit-folder">
      <Dialog
        title={t(variant === "add" ? "addFolder" : "editFolder")}
        footer={
          <>
            <Button buttonType="primary" type="submit" formButton disabled={disableSubmit}>
              {t("save")}
            </Button>
            <Button
              buttonType="secondary"
              type="button"
              onClick={() => {
                void ref.close();
              }}
            >
              {t("cancel")}
            </Button>
            {showDelete && (
              <IconButton
                type="button"
                buttonType="dangerGhost"
                className="tw-ml-auto"
                icon="bwi-trash"
                label={t("deleteFolder")}
                action={deleteFolder}
              />
            )}
          </>
        }
      >
        <FormField
          disableMargin
          label={t("folderName")}
          control={control.state}
          hint={t("folderHintText")}
        >
          <Input
            id="folderName"
            type="text"
            required
            value={name}
            onBlur={control.markAsTouched}
            onChange={(event: ChangeEvent<HTMLInputElement>) => setName(event.currentTarget.value)}
          />
        </FormField>
      </Dialog>
    </SubmitForm>
  );
}

/** `AddEditFolderDialogComponent.open(dialogService, data)`. */
export function openAddEditFolderDialog(
  dialogService: Pick<DialogService, "open">,
  data?: AddEditFolderDialogData,
) {
  return dialogService.open<AddEditFolderDialogResult, AddEditFolderDialogData | undefined>(
    AddEditFolderDialog,
    { data },
  );
}

// ---------------------------------------------------------------------------------------------
// Delete folder / delete shared folder
// ---------------------------------------------------------------------------------------------

/** React port of `DeleteFolderDialogComponent`. Closes `true` on delete, `false` on cancel. */
export function DeleteFolderDialog() {
  const { t } = useI18n();
  const params = useDialogData<DeleteFolderDialogParams>();
  const copy = deleteFolderCopy(params, t);
  return (
    <SimpleDialog
      icon={<i className="bwi bwi-error tw-text-3xl tw-text-danger" aria-hidden="true" />}
      title={copy.title}
      content={
        copy.folderName ? (
          <>
            {copy.before}
            <span className="tw-italic">{copy.folderName}</span>
            {copy.after}
          </>
        ) : (
          copy.before
        )
      }
      footer={<ConfirmDeleteFooter idPrefix="delete-folder-dialog" />}
    />
  );
}

/** React port of `DeleteSharedFolderDialogComponent`. */
export function DeleteSharedFolderDialog() {
  const { t } = useI18n();
  const { folderName } = useDialogData<DeleteSharedFolderDialogParams>();
  const [before, after] = splitAroundMarker(
    t("deleteSharedFolderNameKeepItemsDesc", FOLDER_NAME_MARKER),
    FOLDER_NAME_MARKER,
  );
  return (
    <SimpleDialog
      title={t("deleteSharedFolder")}
      content={
        <>
          {before}
          <span className="tw-italic">{folderName}</span>
          {after}
        </>
      }
      footer={<ConfirmDeleteFooter idPrefix="delete-shared-folder-dialog" />}
    />
  );
}

function ConfirmDeleteFooter({ idPrefix }: { idPrefix: string }) {
  const { t } = useI18n();
  const ref = useDialogRef<boolean>();
  return (
    <>
      <Button
        type="button"
        buttonType="danger"
        id={`${idPrefix}_button_delete`}
        onClick={() => {
          void ref.close(true);
        }}
      >
        {t("delete")}
      </Button>
      <Button
        type="button"
        buttonType="secondary"
        id={`${idPrefix}_button_cancel`}
        onClick={() => {
          void ref.close(false);
        }}
      >
        {t("cancel")}
      </Button>
    </>
  );
}

export function openDeleteFolderDialog(
  dialogService: Pick<DialogService, "open">,
  params: DeleteFolderDialogParams,
) {
  return dialogService.open<boolean, DeleteFolderDialogParams>(DeleteFolderDialog, {
    data: params,
  });
}

export function openDeleteSharedFolderDialog(
  dialogService: Pick<DialogService, "open">,
  folderName: string,
) {
  return dialogService.open<boolean, DeleteSharedFolderDialogParams>(DeleteSharedFolderDialog, {
    data: { folderName },
  });
}
