import { useEffect, useMemo, useRef, useState } from "react";

import {
  CollectionAdminService,
  OrganizationUserApiService,
} from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import {
  BitForm,
  Button,
  Dialog,
  Icon,
  ToastService,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { GroupApiService } from "../../../app/admin-console/organizations/core/services/group/group-api.service";
import {
  BulkCollectionsDialogParams,
  BulkCollectionsDialogResult,
} from "../../../app/admin-console/organizations/collections/bulk-collections-dialog/bulk-collections-dialog.component";
import { AccessItemValue } from "../access-selector";
import { AccessSelector, PermissionMode, useVfo1Enabled } from "../access-selector/access-selector";

import {
  bulkCollectionsDialogState$,
  BulkCollectionsDialogState,
  splitAccess,
} from "./bulk-collections-dialog-data";

export { BulkCollectionsDialogResult, type BulkCollectionsDialogParams };

type BulkCollectionsFormValues = { access: AccessItemValue[] };

/**
 * React port of `BulkCollectionsDialogComponent`: assigns group/member access to several
 * collections at once (`CollectionAdminService.bulkAssignAccess`).
 */
export function BulkCollectionsDialog() {
  const { t } = useI18n();
  const params = useDialogData<BulkCollectionsDialogParams>();
  const ref = useDialogRef<BulkCollectionsDialogResult>();
  const toast = useService(ToastService);
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const collectionAdmin = useService(CollectionAdminService);
  const organizationUserApi = useService(OrganizationUserApiService);
  const groups = useService(GroupApiService);
  const vfo1 = useVfo1Enabled();

  const numCollections = params.collections.length;
  const collectionIds = useMemo(() => params.collections.map((c) => c.id), [params.collections]);

  const state$ = useMemo(
    () =>
      bulkCollectionsDialogState$(
        { accounts, organizations, collectionAdmin, organizationUserApi, groups },
        params.organizationId,
        collectionIds,
      ),
    [
      accounts,
      organizations,
      collectionAdmin,
      organizationUserApi,
      groups,
      params.organizationId,
      collectionIds,
    ],
  );
  const [state, setState] = useState<BulkCollectionsDialogState | null>(null);
  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax -- one owned subscription (as the collection dialog).
    const subscription = state$.subscribe(setState);
    return () => subscription.unsubscribe();
  }, [state$]);

  const form = useBitForm<BulkCollectionsFormValues>({ defaultValues: { access: [] } });
  const access = useBitField({ control: form.control, name: "access" });

  // The constructor's pre-population; Angular re-applies it on every `formData$` emission.
  const { setValue } = form;
  const lastInitial = useRef<AccessItemValue[] | null>(null);
  useEffect(() => {
    if (state == null || state.initialAccess === lastInitial.current) return;
    lastInitial.current = state.initialAccess;
    setValue("access", state.initialAccess);
  }, [state, setValue]);

  const loading = state == null;
  const organization = state?.organization;

  const submit = async () => {
    if (organization == null) return;
    const { users, groups: groupSelections } = splitAccess(form.getValues("access"));
    await collectionAdmin.bulkAssignAccess(organization.id, collectionIds, users, groupSelections);
    const singular = vfo1 ? "sharedFolderEdited" : "collectionEdited";
    const plural = vfo1 ? "sharedFoldersEdited" : "collectionsEdited";
    toast.showToast({
      variant: "success",
      message: t(numCollections === 1 ? singular : plural),
    });
    await ref.close(BulkCollectionsDialogResult.Saved);
  };

  const countLabel = vfo1
    ? numCollections == 1
      ? "sharedFolder"
      : "sharedFolders"
    : numCollections == 1
      ? "collection"
      : "collections";

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        size="large"
        loading={loading}
        title={t(vfo1 ? "assignSharedFolderAccess" : "assignCollectionAccess")}
        titleContent={
          <>
            {" "}
            <span className="tw-text-sm tw-normal-case tw-text-muted">
              {numCollections} {t(countLabel)}
            </span>
          </>
        }
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              {t("save")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              formButton
              onClick={(): void => void ref.close(BulkCollectionsDialogResult.Canceled)}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        {loading ? (
          <Icon name="bwi-spinner" className="bwi-spin tw-text-muted" ariaLabel={t("loading")} />
        ) : organization?.useGroups ? (
          <AccessSelector
            key="groups"
            items={state.accessItems}
            value={access.field.value}
            onChange={access.field.onChange}
            onBlur={access.field.onBlur}
            permissionMode={PermissionMode.Edit}
            columnHeader={t("groupSlashMemberColumnHeader")}
            selectorLabelText={t("selectGroupsAndMembers")}
            selectorHelpText={t("userPermissionOverrideHelperDesc")}
            emptySelectionText={t("noMembersOrGroupsAdded")}
          />
        ) : (
          <AccessSelector
            key="members"
            items={state.accessItems}
            value={access.field.value}
            onChange={access.field.onChange}
            onBlur={access.field.onBlur}
            permissionMode={PermissionMode.Edit}
            columnHeader={t("memberColumnHeader")}
            selectorLabelText={t("selectMembers")}
            emptySelectionText={t("noMembersAdded")}
          />
        )}
      </Dialog>
    </BitForm>
  );
}
