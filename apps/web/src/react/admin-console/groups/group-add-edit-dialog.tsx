import { useEffect, useMemo, useRef, useState } from "react";

import {
  CollectionAdminService,
  OrganizationUserApiService,
} from "@bitwarden/admin-console/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import {
  BitForm,
  Button,
  CopyClick,
  Dialog,
  DialogService,
  FormField,
  Icon,
  IconButton,
  Input,
  Tab,
  TabGroup,
  ToastService,
  useAutofocus,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { InternalGroupApiService } from "../../../app/admin-console/organizations/core/services/group/group-api.service";
import {
  GroupAddEditDialogResultType,
  GroupAddEditTabType,
} from "../../../app/admin-console/organizations/manage/group-add-edit/group-add-edit.types";
import { AccessSelector, PermissionMode, useVfo1Enabled } from "../access-selector/access-selector";

import {
  emptyGroupForm,
  GroupAddEditState,
  groupAddEditState$,
  GroupFormValues,
  groupFormValues,
  saveGroup,
} from "./group-add-edit-data";

export { GroupAddEditDialogResultType, GroupAddEditTabType };

export type GroupAddEditDialogData = {
  /** ID of the organization the group belongs (or will belong) to. */
  organizationId: string;
  /** ID of the group being edited; omitted to add a group. */
  groupId?: string;
  /** Tab to open first. Defaults to Group Info. */
  initialTab?: GroupAddEditTabType;
  /**
   * The opener's group API service. `InternalGroupApiService` is scoped to
   * `CoreOrganizationModule`, and React dialogs resolve services from the root injector, so the
   * page passes the instance it resolved (Angular's dialog inherits the lazy module's injector).
   */
  groupService: InternalGroupApiService;
};

/** `<input bitInput appAutofocus formControlName="name">`, focused when the tab renders. */
function NameInput(props: Parameters<typeof Input>[0]) {
  const ref = useRef<HTMLInputElement>(null);
  useAutofocus(ref);
  return <Input {...props} ref={ref} {...{ appautofocus: "" }} />;
}

/**
 * React port of `GroupAddDialogComponent` and `GroupEditDialogComponent`; `groupId` selects edit
 * mode (title with the group name, external ID field, delete button).
 */
export function GroupAddEditDialog() {
  const { t } = useI18n();
  const params = useDialogData<GroupAddEditDialogData>();
  const ref = useDialogRef<GroupAddEditDialogResultType>();
  const toast = useService(ToastService);
  const dialogs = useService(DialogService);
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const collectionAdmin = useService(CollectionAdminService);
  const organizationUserApi = useService(OrganizationUserApiService);
  const api = useService(ApiService);
  const log = useService(LogService);
  const vfo1 = useVfo1Enabled();
  const tv = (legacyKey: string, vfo1Key: string) => t(vfo1 ? vfo1Key : legacyKey);

  const { organizationId, groupId, groupService: groups } = params;
  const editMode = groupId != null;
  const [tabIndex, setTabIndex] = useState<number>(params.initialTab ?? GroupAddEditTabType.Info);

  const form = useBitForm<GroupFormValues>({ mode: "all", defaultValues: emptyGroupForm });
  const name = useBitField({
    control: form.control,
    name: "name",
    validators: [Validators.required, Validators.maxLength(100)],
  });
  const externalIdField = useBitField({ control: form.control, name: "externalId" });
  const members = useBitField({ control: form.control, name: "members" });
  const collections = useBitField({ control: form.control, name: "collections" });

  const state$ = useMemo(
    () =>
      groupAddEditState$(
        {
          accounts,
          organizations,
          collectionAdmin,
          organizationUserApi,
          groups,
          api,
          log,
        },
        organizationId,
        groupId,
      ),
    [
      accounts,
      organizations,
      collectionAdmin,
      organizationUserApi,
      groups,
      api,
      log,
      organizationId,
      groupId,
    ],
  );
  const [state, setState] = useState<GroupAddEditState | null>(null);
  // Subscribed once here: `useObservable`'s extra synchronous read would repeat the requests.
  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax -- one owned subscription; see above.
    const subscription = state$.subscribe(setState);
    return () => subscription.unsubscribe();
  }, [state$]);

  const group = state?.group;
  const collectionItems = state?.collections;
  // The edit dialog's `effect`: `patchValue` whenever the group or its collection items change.
  const { reset } = form;
  useEffect(() => {
    if (group == null || collectionItems == null) return;
    reset(groupFormValues(group, collectionItems));
  }, [group, collectionItems, reset]);

  const externalId = form.watch("externalId") || undefined;

  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger())) {
      if (tabIndex !== GroupAddEditTabType.Info) {
        toast.showToast({
          variant: "error",
          message: t("fieldOnTabRequiresAttention", t("groupInfo")),
        });
      }
      return;
    }
    const values = form.getValues();
    await saveGroup(groups, values, organizationId, groupId);
    toast.showToast({
      variant: "success",
      message: t(editMode ? "editedGroupId" : "createdGroupId", values.name),
    });
    await ref.close(GroupAddEditDialogResultType.Saved);
  };

  const remove = async () => {
    if (group == null || groupId == null) return;
    const confirmed = await dialogs.openSimpleDialog({
      title: group.name,
      content: { key: "deleteGroupConfirmation" },
      type: "warning",
    });
    if (!confirmed) return;
    await groups.delete(organizationId, groupId);
    toast.showToast({ variant: "success", message: t("deletedGroupId", group.name) });
    await ref.close(GroupAddEditDialogResultType.Deleted);
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        size="large"
        title={t(editMode ? "editGroup" : "addGroup")}
        subtitle={editMode && group?.name ? ` ${group.name}` : undefined}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              {t("save")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => void ref.close(GroupAddEditDialogResultType.Canceled)}
            >
              {t("cancel")}
            </Button>
            {editMode && (
              <IconButton
                type="button"
                className="tw-ml-auto"
                icon="bwi-trash"
                buttonType="dangerGhost"
                formButton
                label={t("delete")}
                action={remove}
              />
            )}
          </>
        }
      >
        {state?.loaded ? (
          <TabGroup selectedIndex={tabIndex} onSelectedIndexChange={setTabIndex}>
            <Tab label={t("groupInfo")}>
              <FormField label={t("name")} hint={t("characterMaximum", 100)} control={name.control}>
                <NameInput type="text" {...name.field} value={name.field.value ?? ""} />
              </FormField>
              {externalId && (
                <FormField
                  label={t("externalId")}
                  controlId="edit-group_input_external-id"
                  hint={t("externalIdDesc")}
                  readOnly
                  control={externalIdField.control}
                  suffix={
                    <CopyClick value={externalId} valueLabel={t("externalId")} showToast>
                      <IconButton
                        id="edit-group_button_copy-external-id"
                        type="button"
                        icon="bwi-clone"
                        label={t("copyExternalId")}
                      />
                    </CopyClick>
                  }
                >
                  <Input
                    id="edit-group_input_external-id"
                    type="text"
                    readOnly
                    value={externalId}
                  />
                </FormField>
              )}
            </Tab>

            <Tab label={t("members")}>
              <p>
                {tv("editGroupMembersDesc", "editGroupMembersDescSharedFolders")}
                {state.cannotAddSelfToGroup && (
                  <>
                    {" "}
                    <span>{t("restrictedGroupAccessDesc")}</span>
                  </>
                )}
              </p>
              <AccessSelector
                items={state.members}
                value={members.field.value}
                onChange={members.field.onChange}
                onBlur={members.field.onBlur}
                showMemberRoles
                permissionMode={PermissionMode.Hidden}
                columnHeader={t("member")}
                selectorLabelText={t("selectMembers")}
                emptySelectionText={t("noMembersAdded")}
              />
            </Tab>

            <Tab label={tv("collections", "sharedFolders")}>
              <p>
                {tv("editGroupCollectionsDesc", "editGroupSharedFoldersDesc")}
                {!state.canAssignAccessToAnyCollection && (
                  <>
                    {" "}
                    <span>
                      {tv(
                        "restrictedCollectionAssignmentDesc",
                        "restrictedSharedFolderAssignmentDesc",
                      )}
                    </span>
                  </>
                )}
              </p>
              <AccessSelector
                items={state.collections}
                value={collections.field.value}
                onChange={collections.field.onChange}
                onBlur={collections.field.onBlur}
                permissionMode={PermissionMode.Edit}
                columnHeader={tv("collection", "sharedFolder")}
                selectorLabelText={tv("selectCollections", "selectSharedFolders")}
                emptySelectionText={tv("noCollectionsAdded", "noSharedFoldersAdded")}
              />
            </Tab>
          </TabGroup>
        ) : (
          <Icon name="bwi-spinner" className="bwi-spin tw-text-muted" ariaLabel={t("loading")} />
        )}
      </Dialog>
    </BitForm>
  );
}
