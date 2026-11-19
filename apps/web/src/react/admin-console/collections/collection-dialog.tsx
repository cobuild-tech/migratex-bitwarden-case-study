import { Type } from "@angular/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import {
  CollectionAdminService,
  CollectionService,
  OrganizationUserApiService,
} from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import {
  BitForm,
  Button,
  Callout,
  CopyClick,
  Dialog,
  DialogService,
  FormField,
  Icon,
  IconButton,
  Input,
  Select,
  SelectOption,
  Tab,
  TabGroup,
  ToastService,
  useAutofocus,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
  ValidatorFn,
  Validators,
  forbiddenCharacters,
} from "@bitwarden/react-components";
import {
  ServiceToken,
  useI18n,
  useObservable,
  useOptionalService,
  useService,
} from "@bitwarden/react-core";

import { openChangePlanDialog } from "../../../app/billing/organizations/change-plan-dialog.component";
import { GroupApiService } from "../../../app/admin-console/organizations/core";
import { COLLECTION_ACCESS_RULE_CALLOUT } from "../../../app/admin-console/organizations/shared/components/collection-dialog/collection-access-rule-callout.token";
import {
  CollectionDialogAction,
  CollectionDialogParams,
  CollectionDialogResult,
  CollectionDialogTabType,
} from "../../../app/admin-console/organizations/shared/components/collection-dialog/collection-dialog.models";
import { CollectionPermission } from "../../../app/admin-console/organizations/shared/components/access-selector/access-selector.models";
import { AngularComponentHost } from "../../angular-component-host";
import { AccessSelector, PermissionMode, useVfo1Enabled } from "../access-selector";

import {
  buildCollectionView,
  collectionDialogState$,
  CollectionDialogState,
  CollectionFormValues,
  collectionLimitInputs$,
  creatableOrganizations$,
  hasManagePermission,
  reachedCollectionLimit,
} from "./collection-dialog-data";

export {
  CollectionDialogAction,
  CollectionDialogTabType,
  type CollectionDialogParams,
  type CollectionDialogResult,
};

/** `inject(COLLECTION_ACCESS_RULE_CALLOUT, { optional: true })`; the locator accepts any Angular token. */
const ACCESS_RULE_CALLOUT = COLLECTION_ACCESS_RULE_CALLOUT as unknown as ServiceToken<
  Type<unknown>
>;

/** `<input bitInput appAutofocus formControlName="name">`. */
function NameInput(props: Parameters<typeof Input>[0]) {
  const ref = useRef<HTMLInputElement>(null);
  useAutofocus(ref);
  return <Input {...props} ref={ref} {...{ appautofocus: "" }} />;
}

/**
 * React port of `CollectionDialogComponent`: add/edit/view a collection (info and access tabs),
 * delete it, and the free-org limit "Upgrade" path that opens the Angular change-plan dialog.
 */
export function CollectionDialog() {
  const { t } = useI18n();
  const params = useDialogData<CollectionDialogParams>();
  const ref = useDialogRef<CollectionDialogResult>();
  const toast = useService(ToastService);
  const dialogs = useService(DialogService);
  const angularDialogs = useService(AngularDialogService);
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const collectionAdmin = useService(CollectionAdminService);
  const collections = useService(CollectionService);
  const organizationUserApi = useService(OrganizationUserApiService);
  const groups = useService(GroupApiService);
  const i18n = useService(I18nService);
  const accessRuleCallout = useOptionalService(ACCESS_RULE_CALLOUT);
  const vfo1 = useVfo1Enabled();
  const tv = (legacyKey: string, vfo1Key: string) => t(vfo1 ? vfo1Key : legacyKey);

  const editMode = params.collectionId != undefined;
  const dialogReadonly = params.readonly === true;
  const [tabIndex, setTabIndex] = useState<number>(
    params.initialTab ?? CollectionDialogTabType.Info,
  );

  const deps = useMemo(
    () => ({
      accounts,
      organizations,
      collectionAdmin,
      collections,
      organizationUserApi,
      groups,
      i18n,
    }),
    [accounts, organizations, collectionAdmin, collections, organizationUserApi, groups, i18n],
  );

  const form = useBitForm<CollectionFormValues>({
    mode: "all",
    defaultValues: {
      name: "",
      externalId: "",
      parent: undefined,
      access: [],
      selectedOrg: params.organizationId,
    },
  });
  const selectedOrg = form.watch("selectedOrg");

  // Subscribed once per selected org: `useObservable`'s extra synchronous read would repeat the
  // requests (same as the group dialog).
  const state$ = useMemo(
    () =>
      collectionDialogState$(deps, selectedOrg, {
        collectionId: params.collectionId,
        parentCollectionId: params.parentCollectionId,
        limitNestedCollections: params.limitNestedCollections,
      }),
    [
      deps,
      selectedOrg,
      params.collectionId,
      params.parentCollectionId,
      params.limitNestedCollections,
    ],
  );
  // Tagged with the org it was loaded for, so a previous org's state is never shown or patched
  // after the org select changes (Angular derives everything from `selectedOrgId$` via switchMap).
  const [loaded, setLoaded] = useState<{
    org: string | undefined;
    state: CollectionDialogState;
  } | null>(null);
  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax -- one owned subscription; see above.
    const subscription = state$.subscribe((s) => setLoaded({ org: selectedOrg, state: s }));
    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `state$` already changes with `selectedOrg`.
  }, [state$]);
  const state = loaded != null && loaded.org === selectedOrg ? loaded.state : null;

  const organizationOptions$ = useMemo(() => creatableOrganizations$(deps), [deps]);
  const organizationOptions = useObservable(organizationOptions$, [] as Organization[]);
  const limitInputs$ = useMemo(() => collectionLimitInputs$(deps), [deps]);
  const limitInputs = useObservable(limitInputs$, null);

  const organization = state?.organization;
  const collection = state?.collection;
  const loading = state == null;

  // `ngOnInit`'s patch, once per selected org (the `take(1)` after `selectedOrgId$`).
  const patchedFor = useRef<string | undefined | null>(null);
  const { setValue } = form;
  useEffect(() => {
    const initial = state?.initialValues;
    if (initial == null || patchedFor.current === selectedOrg) return;
    patchedFor.current = selectedOrg;
    if (collection) {
      setValue("name", initial.name);
      setValue("externalId", initial.externalId);
    }
    setValue("parent", initial.parent);
    setValue("access", initial.access);
  }, [state, selectedOrg, collection, setValue]);

  // `handleFormGroupReadonly`
  const canEditName =
    !editMode ||
    (collection != null && organization != null ? collection.canEditName(organization) : true);
  const nameDisabled = dialogReadonly || !canEditName;

  const limitReached =
    limitInputs != null &&
    reachedCollectionLimit(selectedOrg, limitInputs.organizations, limitInputs.collections);
  const orgLimitValidator: ValidatorFn = () =>
    limitReached
      ? {
          cannotCreateCollections: {
            message: t(vfo1 ? "cannotCreateSharedFolder" : "cannotCreateCollection"),
          },
        }
      : null;
  const manageValidator: ValidatorFn = ({ value }) =>
    hasManagePermission(value) ? null : { managePermissionRequired: true };
  const requireManage = organization != null && !organization.allowAdminAccessToAllCollectionItems;

  const name = useBitField({
    control: form.control,
    name: "name",
    validators: nameDisabled ? [] : [Validators.required, forbiddenCharacters(["/"])],
  });
  const externalIdField = useBitField({ control: form.control, name: "externalId" });
  const parent = useBitField({ control: form.control, name: "parent" });
  const access = useBitField({
    control: form.control,
    name: "access",
    validators: requireManage && !dialogReadonly ? [manageValidator] : [],
  });
  const selectedOrgField = useBitField({
    control: form.control,
    name: "selectedOrg",
    validators: [orgLimitValidator],
  });

  // The limit error marks the org select touched (`orgExceedingCollectionLimit$`).
  const markOrgTouched = selectedOrgField.field.onBlur;
  useEffect(() => {
    if (limitReached) markOrgTouched();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the error appears.
  }, [limitReached]);

  const externalId = params.isAdminConsoleActive
    ? form.watch("externalId") || undefined
    : undefined;
  const accessValue = form.watch("access");
  const accessError = requireManage && !dialogReadonly && !hasManagePermission(accessValue);
  const showAddAccessWarning =
    !organization?.allowAdminAccessToAllCollectionItems && !!params.isAddAccessCollection;
  const showDeleteButton =
    !dialogReadonly &&
    collection != null &&
    organization != null &&
    collection.canDelete(organization);

  const close = (
    action: CollectionDialogAction,
    result?: CollectionDialogResult["collection"],
  ): void => void ref.close({ action, collection: result } as CollectionDialogResult);

  const changePlan = (org: Organization) => {
    openChangePlanDialog(angularDialogs, {
      data: {
        organizationId: org.id,
        subscription: undefined,
        productTierType: org.productTierType,
      },
    });
  };

  const submit = async () => {
    if (dialogReadonly) return;
    form.markAllAsTouched();

    if (limitReached) {
      close(CollectionDialogAction.Upgrade);
      const org = limitInputs?.organizations.find((o) => o.id === selectedOrg);
      if (org !== undefined) changePlan(org);
      return;
    }

    if (!(await form.trigger())) {
      if (tabIndex === CollectionDialogTabType.Access && !accessError) {
        toast.showToast({
          variant: "error",
          message: t("fieldOnTabRequiresAttention", t(vfo1 ? "details" : "collectionInfo")),
        });
      } else if (tabIndex === CollectionDialogTabType.Info && accessError) {
        toast.showToast({
          variant: "error",
          message: t("fieldOnTabRequiresAttention", t("access")),
        });
      }
      return;
    }

    if (editMode && organization !== undefined && !canEditName && name.fieldState.isDirty) {
      throw new Error("Cannot change readonly field: Name");
    }

    const view = buildCollectionView(collection, form.getValues(), params.collectionId);
    const userId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
    const response = editMode
      ? await collectionAdmin.update(view, userId)
      : await collectionAdmin.create(view, userId);

    const savedKey = editMode
      ? vfo1
        ? "editedSharedFolderId"
        : "editedCollectionId"
      : vfo1
        ? "createdSharedFolderId"
        : "createdCollectionId";
    toast.showToast({ variant: "success", message: t(savedKey, view.name) });
    close(CollectionDialogAction.Saved, response);
  };

  const remove = async () => {
    if (dialogReadonly) return;
    const confirmed = await dialogs.openSimpleDialog({
      title: collection?.name ?? "",
      content: { key: vfo1 ? "deleteSharedFolderConfirmation" : "deleteCollectionConfirmation" },
      type: "warning",
    });
    if (!confirmed) return;
    if (params.collectionId !== undefined) {
      await collectionAdmin.delete(params.organizationId, params.collectionId);
    }
    toast.showToast({
      variant: "success",
      message: t(vfo1 ? "deletedSharedFolderId" : "deletedCollectionId", collection?.name),
    });
    close(CollectionDialogAction.Deleted, collection);
  };

  const title = editMode
    ? dialogReadonly
      ? tv("viewCollection", "viewSharedFolder")
      : tv("editCollection", "editSharedFolder")
    : tv("addCollection", "addSharedFolder");
  const collectionIcon = vfo1 ? "bwi-shared-folder" : "bwi-collection-shared";

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        size="large"
        title={title}
        subtitle={editMode && !loading && collection?.name ? collection.name : undefined}
        footer={
          <>
            <Button
              type="submit"
              buttonType="primary"
              formButton
              disabled={loading || dialogReadonly}
            >
              {t(limitReached ? "upgrade" : "save")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              formButton
              disabled={loading}
              onClick={(): void => close(CollectionDialogAction.Canceled)}
            >
              {t("cancel")}
            </Button>
            {showDeleteButton && (
              <IconButton
                type="button"
                className="tw-ml-auto"
                icon="bwi-trash"
                buttonType="dangerGhost"
                formButton
                label={t("delete")}
                action={remove}
                disabled={loading}
              />
            )}
          </>
        }
      >
        {editMode && accessRuleCallout && (
          <AngularComponentHost
            component={accessRuleCallout}
            inputs={{ organizationId: selectedOrg, collectionId: params.collectionId }}
          />
        )}
        {loading ? (
          <Icon name="bwi-spinner" className="bwi-lg bwi-spin" ariaLabel={t("loading")} />
        ) : (
          <TabGroup selectedIndex={tabIndex} onSelectedIndexChange={setTabIndex}>
            <Tab label={tv("collectionInfo", "details")}>
              <FormField label={t("name")} control={name.control}>
                <NameInput
                  type="text"
                  {...name.field}
                  value={name.field.value ?? ""}
                  disabled={nameDisabled}
                />
              </FormField>
              {params.showOrgSelector && (
                <FormField label={t("organization")} control={selectedOrgField.control}>
                  <Select<OrganizationId>
                    value={selectedOrgField.field.value}
                    onChange={(v) => selectedOrgField.field.onChange(v ?? ("" as OrganizationId))}
                    onBlur={selectedOrgField.field.onBlur}
                  >
                    {organizationOptions.map((org) => (
                      <SelectOption
                        key={org.id}
                        icon="bwi-business"
                        value={org.id as OrganizationId}
                        label={org.name}
                      />
                    ))}
                  </Select>
                </FormField>
              )}
              <FormField
                label={tv("nestCollectionUnder", "nestSharedFolderUnder")}
                control={parent.control}
              >
                <Select<string | undefined>
                  value={parent.field.value}
                  onChange={(v) => parent.field.onChange(v ?? undefined)}
                  onBlur={parent.field.onBlur}
                  disabled={nameDisabled}
                >
                  <SelectOption value={undefined} label={tv("noCollection", "noSharedFolder")} />
                  {state.deletedParentName && (
                    <SelectOption
                      disabled
                      icon={collectionIcon}
                      value={state.deletedParentName}
                      label={`${state.deletedParentName} (${t("deleted")})`}
                    />
                  )}
                  {state.nestOptions.map((option) => (
                    <SelectOption
                      key={option.id ?? option.name}
                      icon={collectionIcon}
                      value={option.name}
                      label={option.name}
                    />
                  ))}
                </Select>
              </FormField>
              {externalId && (
                <FormField
                  label={t("externalId")}
                  controlId="collection-dialog_input_external-id"
                  hint={t("externalIdDesc")}
                  readOnly
                  control={externalIdField.control}
                  suffix={
                    <CopyClick value={externalId} valueLabel={t("externalId")} showToast>
                      <IconButton
                        id="collection-dialog_button_copy-external-id"
                        type="button"
                        icon="bwi-clone"
                        label={t("copyExternalId")}
                      />
                    </CopyClick>
                  }
                >
                  <Input
                    id="collection-dialog_input_external-id"
                    type="text"
                    readOnly
                    value={externalId}
                  />
                </FormField>
              )}
            </Tab>

            <Tab label={t(dialogReadonly ? "viewAccess" : "editAccess")}>
              <div className="tw-mb-3">
                {dialogReadonly ? (
                  <span>{tv("readOnlyCollectionAccess", "readOnlySharedFolderAccess")}</span>
                ) : (
                  <>
                    {showAddAccessWarning && (
                      <Callout
                        type="warning"
                        title={tv(
                          "grantManageCollectionWarningTitle",
                          "grantManagePermissionsWarningTitle",
                        )}
                      >
                        {tv("grantManageCollectionWarning", "grantManagePermissionsWarning")}
                      </Callout>
                    )}
                    {organization?.useGroups ? (
                      <span>{tv("grantCollectionAccess", "grantSharedFolderAccess")}</span>
                    ) : (
                      <span>
                        {tv(
                          "grantCollectionAccessMembersOnly",
                          "grantSharedFolderAccessMembersOnly",
                        )}
                      </span>
                    )}
                    {organization?.allowAdminAccessToAllCollectionItems && (
                      <span>{" " + tv("adminCollectionAccess", "adminSharedFolderAccess")}</span>
                    )}
                  </>
                )}
              </div>
              {accessError && !showAddAccessWarning && (
                <div className="tw-mb-3 tw-text-danger">
                  <i className="bwi bwi-error"></i> {t("managePermissionRequired")}
                </div>
              )}
              {organization?.useGroups ? (
                <AccessSelector
                  key="groups"
                  items={state.accessItems}
                  value={access.field.value}
                  onChange={access.field.onChange}
                  onBlur={access.field.onBlur}
                  disabled={dialogReadonly}
                  permissionMode={dialogReadonly ? PermissionMode.Readonly : PermissionMode.Edit}
                  columnHeader={t("groupSlashMemberColumnHeader")}
                  selectorLabelText={t("selectGroupsAndMembers")}
                  selectorHelpText={t("userPermissionOverrideHelperDesc")}
                  emptySelectionText={t("noMembersOrGroupsAdded")}
                  initialPermission={params.initialPermission ?? CollectionPermission.View}
                />
              ) : (
                <AccessSelector
                  key="members"
                  items={state.accessItems}
                  value={access.field.value}
                  onChange={access.field.onChange}
                  onBlur={access.field.onBlur}
                  disabled={dialogReadonly}
                  permissionMode={dialogReadonly ? PermissionMode.Readonly : PermissionMode.Edit}
                  columnHeader={t("memberColumnHeader")}
                  selectorLabelText={t("selectMembers")}
                  emptySelectionText={t("noMembersAdded")}
                />
              )}
            </Tab>
          </TabGroup>
        )}
      </Dialog>
    </BitForm>
  );
}
