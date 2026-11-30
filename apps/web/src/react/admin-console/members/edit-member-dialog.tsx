import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { combineLatest, firstValueFrom, from, of, switchMap } from "rxjs";

import {
  CollectionAdminService,
  OrganizationUserUpdateRequest,
} from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PermissionsApi } from "@bitwarden/common/admin-console/models/api/permissions.api";
import {
  CollectionAccessSelectionView,
  CollectionAdminView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { OrganizationMetadataServiceAbstraction } from "@bitwarden/common/billing/abstractions/organization-metadata.service.abstraction";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ProblemDetailsErrorResponse } from "@bitwarden/common/models/response/problem-details-error.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { getById } from "@bitwarden/common/platform/misc";
import {
  Badge,
  BitForm,
  Button,
  Checkbox,
  ControlState,
  CopyClick,
  Dialog,
  DialogService,
  FormControl,
  FormField,
  Icon,
  IconButton,
  Input,
  Link,
  Menu,
  MenuItem,
  MenuTrigger,
  Select,
  SelectOption,
  Tab,
  TabGroup,
  ToastService,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { formatDate, useI18n, useService } from "@bitwarden/react-core";
import { OrganizationUserStatusType, OrganizationUserType } from "@bitwarden/sdk-internal";
import { BillingConstraintService } from "@bitwarden/web-vault/app/billing/members/billing-constraint/billing-constraint.service";

import { GroupApiService } from "../../../app/admin-console/organizations/core/services/group/group-api.service";
import { GroupDetailsView } from "../../../app/admin-console/organizations/core/views/group-details.view";
import { OrganizationUserAdminView } from "../../../app/admin-console/organizations/core/views/organization-user-admin-view";
import { UserAdminService } from "../../../app/admin-console/organizations/core/services/user-admin.service";
import {
  AccessItemType,
  AccessItemValue,
  AccessItemView,
  convertToPermission,
  convertToSelectionView,
} from "../../../app/admin-console/organizations/shared/components/access-selector/access-selector.models";
import { DeleteManagedMemberWarningService } from "../../../app/admin-console/organizations/members/services/delete-managed-member/delete-managed-member-warning.service";
import { MemberActionsService } from "../../../app/admin-console/organizations/members/services/member-actions/member-actions.service";
import {
  EditMemberDialogParams,
  MemberDialogResult,
  MemberDialogTab,
} from "../../../app/admin-console/organizations/members/components/member-dialog/member-dialog.types";
import { AccessSelector, PermissionMode, useVfo1Enabled } from "../access-selector/access-selector";

export { MemberDialogResult, MemberDialogTab };
export type { EditMemberDialogParams };

export type PermissionValues = {
  manageAllCollections: boolean;
  createNewCollections: boolean;
  editAnyCollection: boolean;
  deleteAnyCollection: boolean;
  accessEventLogs: boolean;
  accessImportExport: boolean;
  accessReports: boolean;
  manageGroups: boolean;
  manageSso: boolean;
  managePolicies: boolean;
  manageUsers: boolean;
  manageResetPassword: boolean;
  manageAccessRules: boolean;
  manageRotation: boolean;
};

export type EditMemberFormValues = {
  type: OrganizationUserType;
  name: string;
  email: string;
  externalId: string;
  ssoExternalId: string;
  accessSecretsManager: boolean;
  accessPam: boolean;
  access: AccessItemValue[];
  groups: AccessItemValue[];
  permissions: PermissionValues;
};

const emptyPermissions: PermissionValues = {
  manageAllCollections: false,
  createNewCollections: false,
  editAnyCollection: false,
  deleteAnyCollection: false,
  accessEventLogs: false,
  accessImportExport: false,
  accessReports: false,
  manageGroups: false,
  manageSso: false,
  managePolicies: false,
  manageUsers: false,
  manageResetPassword: false,
  manageAccessRules: false,
  manageRotation: false,
};

const emptyForm: EditMemberFormValues = {
  type: OrganizationUserType.User,
  name: "",
  email: "",
  externalId: "",
  ssoExternalId: "",
  accessSecretsManager: false,
  accessPam: false,
  access: [],
  groups: [],
  permissions: emptyPermissions,
};

const problemDetailFieldMap = {
  email: {
    new_email_domain_not_claimed: "emailErrorNotClaimedDomain",
    email_already_in_use: "emailErrorAlreadyInUse",
    email_claimed_by_another_organization: "emailErrorClaimedByOrg",
    email_taken_by_organization_member: "emailErrorAlreadyInUse",
    email_taken_outside_organization: "emailErrorClaimedByOrg",
    member_has_master_password: "emailErrorHasMasterPassword",
    email_change_failed: "emailErrorChangeFailed",
  },
  name: { name_member_not_claimed: "nameErrorNotClaimed" },
} as const;

export function mapMemberCollection(
  collection: CollectionAdminView,
  organization: Organization,
  accessSelection?: CollectionAccessSelectionView,
  group?: GroupDetailsView,
): AccessItemView {
  return {
    type: AccessItemType.Collection,
    id: group ? `${collection.id}-${group.id}` : collection.id,
    labelName: collection.name,
    listName: collection.name,
    readonly: group !== undefined || !collection.canEditUserAccess(organization),
    readonlyPermission: accessSelection ? convertToPermission(accessSelection) : undefined,
    viaGroupName: group?.name,
  };
}

export function mapMemberGroup(group: GroupDetailsView): AccessItemView {
  return {
    type: AccessItemType.Group,
    id: group.id,
    labelName: group.name,
    listName: group.name,
  };
}

export function memberCollectionValues(
  user: OrganizationUserAdminView,
  items: AccessItemView[],
): AccessItemValue[] {
  return user.collections
    .filter((selection) => !items.find((item) => item.id == selection.id)?.readonly)
    .map((selection) => ({
      id: selection.id,
      type: AccessItemType.Collection,
      permission: convertToPermission(selection),
    }));
}

export function memberFormValues(
  user: OrganizationUserAdminView,
  params: EditMemberDialogParams,
  collectionItems: AccessItemView[],
): EditMemberFormValues {
  // A server may omit unset permissions; the form holds booleans, as Angular's controls do.
  const p = user.permissions ?? new PermissionsApi();
  const allCollectionPermissions = !!(
    p.createNewCollections &&
    p.editAnyCollection &&
    p.deleteAnyCollection
  );
  return {
    type: user.type,
    name: params.profileName ?? "",
    email: params.email ?? "",
    externalId: user.externalId ?? "",
    ssoExternalId: user.ssoExternalId ?? "",
    accessSecretsManager: user.accessSecretsManager ?? false,
    accessPam: user.accessPam ?? false,
    access: memberCollectionValues(user, collectionItems),
    groups: user.groups.map((id) => ({ id, type: AccessItemType.Group })),
    permissions: {
      manageAllCollections: allCollectionPermissions,
      createNewCollections: p.createNewCollections ?? false,
      editAnyCollection: p.editAnyCollection ?? false,
      deleteAnyCollection: p.deleteAnyCollection ?? false,
      accessEventLogs: p.accessEventLogs ?? false,
      accessImportExport: p.accessImportExport ?? false,
      accessReports: p.accessReports ?? false,
      manageGroups: p.manageGroups ?? false,
      manageSso: p.manageSso ?? false,
      managePolicies: p.managePolicies ?? false,
      manageUsers: p.manageUsers ?? false,
      manageResetPassword: p.manageResetPassword ?? false,
      manageAccessRules: p.manageAccessRules ?? false,
      manageRotation: p.manageRotation ?? false,
    },
  };
}

export function requestPermissions(values: EditMemberFormValues): PermissionsApi {
  if (values.type !== OrganizationUserType.Custom) {
    return new PermissionsApi();
  }
  const p = values.permissions;
  return Object.assign(new PermissionsApi(), {
    accessEventLogs: p.accessEventLogs,
    accessImportExport: p.accessImportExport,
    accessReports: p.accessReports,
    manageGroups: p.manageGroups,
    manageSso: p.manageSso,
    managePolicies: p.managePolicies,
    manageUsers: p.manageUsers,
    manageResetPassword: p.manageResetPassword,
    manageAccessRules: p.manageAccessRules,
    manageRotation: p.manageRotation,
    createNewCollections: p.createNewCollections,
    editAnyCollection: p.editAnyCollection,
    deleteAnyCollection: p.deleteAnyCollection,
  });
}

function withServerError(control: ControlState, message?: string): ControlState {
  return message == null
    ? control
    : { ...control, status: "INVALID", errors: { serverError: { message } } };
}

export function PermissionCheckbox({
  label,
  checked,
  onChange,
  id,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
}) {
  return (
    <FormControl label={label}>
      <Checkbox id={id} checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </FormControl>
  );
}

export function CollectionPermissionCheckboxes({
  value,
  onChange,
  translate,
}: {
  value: PermissionValues;
  onChange: (value: PermissionValues) => void;
  translate: (legacy: string, vfo1: string) => string;
}) {
  const childKeys = ["createNewCollections", "editAnyCollection", "deleteAnyCollection"] as const;
  const setParent = (checked: boolean) =>
    onChange({
      ...value,
      manageAllCollections: checked,
      createNewCollections: checked,
      editAnyCollection: checked,
      deleteAnyCollection: checked,
    });
  const setChild = (key: (typeof childKeys)[number], checked: boolean) => {
    const next = { ...value, [key]: checked };
    next.manageAllCollections = childKeys.every((child) => next[child]);
    onChange(next);
  };
  const indeterminate =
    childKeys.some((key) => value[key]) && !childKeys.every((key) => value[key]);
  return (
    <>
      <FormControl label={translate("manageAllCollections", "manageAllSharedFolders")}>
        <Checkbox
          checked={value.manageAllCollections}
          indeterminate={indeterminate}
          onChange={(e) => setParent(e.target.checked)}
        />
      </FormControl>
      <div className="tw-ml-4">
        <PermissionCheckbox
          label={translate("createNewCollections", "createNewSharedFolders")}
          checked={value.createNewCollections}
          onChange={(checked) => setChild("createNewCollections", checked)}
        />
        <PermissionCheckbox
          label={translate("editAnyCollection", "editAnySharedFolder")}
          checked={value.editAnyCollection}
          onChange={(checked) => setChild("editAnyCollection", checked)}
        />
        <PermissionCheckbox
          label={translate("deleteAnyCollection", "deleteAnySharedFolder")}
          checked={value.deleteAnyCollection}
          onChange={(checked) => setChild("deleteAnyCollection", checked)}
        />
      </div>
    </>
  );
}

/** React port of the organization edit-member dialog. */
export function EditMemberDialog() {
  const { t } = useI18n();
  const params = useDialogData<EditMemberDialogParams>();
  const ref = useDialogRef<MemberDialogResult>();
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const collectionAdmin = useService(CollectionAdminService);
  const groupsService = useService(GroupApiService);
  const users = useService(UserAdminService);
  const actions = useService(MemberActionsService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const deleteWarning = useService(DeleteManagedMemberWarningService);
  const billing = useService(BillingConstraintService);
  const organizationMetadata = useService(OrganizationMetadataServiceAbstraction);
  const config = useService(ConfigService);
  const validation = useService(ValidationService);
  const log = useService(LogService);
  const i18n = useService(I18nService);
  const vfo1 = useVfo1Enabled();
  const tv = (legacy: string, replacement: string) => t(vfo1 ? replacement : legacy);

  const form = useBitForm<EditMemberFormValues>({ mode: "all", defaultValues: emptyForm });
  const name = useBitField({ control: form.control, name: "name" });
  const email = useBitField({ control: form.control, name: "email" });
  const role = useBitField({ control: form.control, name: "type" });
  const secretAccess = useBitField({ control: form.control, name: "accessSecretsManager" });
  const pamAccess = useBitField({ control: form.control, name: "accessPam" });
  const collectionAccess = useBitField({ control: form.control, name: "access" });
  const groupAccess = useBitField({ control: form.control, name: "groups" });
  const permissions = useBitField({ control: form.control, name: "permissions" });

  const [tabIndex, setTabIndex] = useState<number>(params.initialTab);
  const [loaded, setLoaded] = useState(false);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [collectionItems, setCollectionItems] = useState<AccessItemView[]>([]);
  const [groupItems, setGroupItems] = useState<AccessItemView[]>([]);
  const [isRevoked, setIsRevoked] = useState(false);
  const [showNoMasterPasswordWarning, setShowNoMasterPasswordWarning] = useState(false);
  const [pamEnabled, setPamEnabled] = useState(false);
  const [rotationEnabled, setRotationEnabled] = useState(false);
  const [restrictEditingSelf, setRestrictEditingSelf] = useState(false);
  const [serverErrors, setServerErrors] = useState<{ name?: string; email?: string }>({});
  const initialized = useRef(false);

  const emailEditable = !!params.claimedByOrganization && !(params.hasMasterPassword ?? true);
  const nameEditable = !!params.claimedByOrganization;
  const canAssignAccessToAnyCollection =
    organization?.canEditAnyCollection ||
    (!!organization?.permissions.manageUsers &&
      !!organization.allowAdminAccessToAllCollectionItems);

  useEffect(() => {
    let current = true;
    void Promise.all([
      config.getFeatureFlag(FeatureFlag.Pam),
      config.getFeatureFlag(FeatureFlag.PamAccessConnector),
    ]).then(([pam, rotation]) => {
      if (current) {
        setPamEnabled(pam);
        setRotationEnabled(rotation);
      }
    });
    return () => {
      current = false;
    };
  }, [config]);

  const state$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((accountId) =>
          organizations.organizations$(accountId).pipe(
            getById(params.organizationId),
            switchMap((org) => {
              if (org == null) throw new Error("Organization not found");
              return combineLatest({
                organization: of(org),
                accountId: of(accountId),
                collections: collectionAdmin.collectionAdminViews$(
                  params.organizationId,
                  accountId,
                ),
                user: from(users.get(params.organizationId, params.organizationUserId)),
                groups: org.useGroups
                  ? from(groupsService.getAllDetails(params.organizationId))
                  : of([] as GroupDetailsView[]),
              });
            }),
          ),
        ),
      ),
    [
      accounts,
      collectionAdmin,
      groupsService,
      organizations,
      params.organizationId,
      params.organizationUserId,
      users,
    ],
  );

  const { reset } = form;
  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax -- one owned dialog data subscription.
    const subscription = state$.subscribe(
      ({ organization: org, accountId, collections, user: details, groups }) => {
        if (details == null) {
          toast.showToast({
            variant: "error",
            title: t("errorOccurred"),
            message: t("orgUserDetailsNotFound"),
          });
          void ref.close(MemberDialogResult.Canceled);
          return;
        }

        const directItems = collections
          .map((collection) =>
            mapMemberCollection(
              collection,
              org,
              collection.users.find((access) => access.id === details.id),
            ),
          )
          .filter(
            (item) => !item.readonly || details.collections.some((access) => access.id == item.id),
          );
        const inheritedItems = groups
          .filter((group) => details.groups.includes(group.id))
          .flatMap((group) =>
            group.collections.map((selection) => {
              const collection = collections.find((candidate) => candidate.id === selection.id);
              if (collection == null) throw new Error("No collection found from group.");
              return mapMemberCollection(collection, org, selection, group);
            }),
          );
        const allCollectionItems = directItems.concat(inheritedItems);
        setOrganization(org);
        setRestrictEditingSelf(
          !org.allowAdminAccessToAllCollectionItems && details.userId === accountId,
        );
        setCollectionItems(allCollectionItems);
        setGroupItems(groups.map(mapMemberGroup));

        if (!initialized.current) {
          initialized.current = true;
          reset(memberFormValues(details, params, allCollectionItems));
          setIsRevoked(details.status === OrganizationUserStatusType.Revoked);
          setShowNoMasterPasswordWarning(
            [OrganizationUserStatusType.Accepted, OrganizationUserStatusType.Confirmed].includes(
              details.status,
            ) && details.hasMasterPassword === false,
          );
          setLoaded(true);
        }
      },
    );
    return () => subscription.unsubscribe();
  }, [params, ref, reset, state$, t, toast]);

  const type = form.watch("type");
  const externalId = form.watch("externalId");
  const ssoExternalId = form.watch("ssoExternalId");
  const permissionValues = form.watch("permissions");

  const applyProblemDetails = (error: ProblemDetailsErrorResponse) => {
    const next: { name?: string; email?: string } = {};
    for (const field of ["email", "name"] as const) {
      const key = error.errors[field]
        ?.map((detail) => problemDetailFieldMap[field][detail.type as never])
        .find(Boolean);
      if (key) next[field] = i18n.t(key);
    }
    setServerErrors(next);
  };

  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger())) {
      if (tabIndex !== MemberDialogTab.Details) {
        toast.showToast({
          variant: "error",
          message: t("fieldOnTabRequiresAttention", t("details")),
        });
      }
      return;
    }
    if (organization == null) return;
    const values = form.getValues();
    if (!organization.useCustomPermissions && values.type === OrganizationUserType.Custom) {
      toast.showToast({ variant: "error", message: t("customNonEnterpriseError") });
      return;
    }

    const request = new OrganizationUserUpdateRequest({
      type: values.type,
      permissions: requestPermissions(values),
      groups: restrictEditingSelf ? undefined : values.groups.map((group) => group.id),
      collections: values.access
        .filter((entry) => entry.type === AccessItemType.Collection)
        .map(convertToSelectionView),
      accessSecretsManager: values.accessSecretsManager,
      accessPam: values.accessPam,
      email: emailEditable ? values.email : undefined,
      name: nameEditable ? values.name : undefined,
    });
    try {
      await users.saveV2(request, params.organizationUserId, organization);
    } catch (error) {
      if (error instanceof ProblemDetailsErrorResponse && error.statusCode === 400) {
        applyProblemDetails(error);
        return;
      }
      throw error;
    }
    toast.showToast({ variant: "success", message: t("editedUserId", params.name) });
    await ref.close(MemberDialogResult.Saved);
  };

  const runMenuAction = (action: () => Promise<unknown>) => {
    void action().catch((error) => {
      log.error(`Async action exception: ${error}`);
      validation.showError(error);
    });
  };

  const confirmNoMasterPassword = () =>
    dialogs.openSimpleDialog({
      title: { key: "removeOrgUserNoMasterPasswordTitle" },
      content: { key: "removeOrgUserNoMasterPasswordDesc", placeholders: [params.name] },
      type: "warning",
    });

  const revoke = async () => {
    let confirmed = await dialogs.openSimpleDialog({
      title: { key: "revokeUserId", placeholders: [params.name] },
      content: { key: "revokeUserConfirmation" },
      acceptButtonText: { key: "revokeAccess" },
      type: "warning",
    });
    if (!confirmed) return false;
    if (showNoMasterPasswordWarning) {
      confirmed = await confirmNoMasterPassword();
      if (!confirmed) return false;
    }
    if (organization == null) return false;
    const result = await actions.revokeUser(organization, params.organizationUserId);
    if (result.success === false) throw new Error(result.error);
    toast.showToast({ variant: "success", message: t("revokedUserId", params.name) });
    setIsRevoked(true);
    await ref.close(MemberDialogResult.Revoked);
  };

  const restore = async () => {
    if (organization == null) return;
    const metadata = await firstValueFrom(
      organizationMetadata.getOrganizationMetadata$(organization.id),
    );
    const limit = billing.checkSeatLimit(organization, metadata);
    if (await billing.seatLimitReached(limit, organization, "restore")) return;
    const result = await actions.restoreUser(organization, params.organizationUserId);
    if (result.success === false) throw new Error(result.error);
    toast.showToast({ variant: "success", message: t("restoredUserId", params.name) });
    setIsRevoked(false);
    await ref.close(MemberDialogResult.Restored);
  };

  const remove = async () => {
    let confirmed = await dialogs.openSimpleDialog({
      title: { key: "removeUserIdAccess", placeholders: [params.name] },
      content: {
        key: params.usesKeyConnector
          ? "removeUserConfirmationKeyConnector"
          : "removeOrgUserConfirmation",
      },
      type: "warning",
    });
    if (!confirmed) return false;
    if (showNoMasterPasswordWarning) {
      confirmed = await confirmNoMasterPassword();
      if (!confirmed) return false;
    }
    if (organization == null) return false;
    const result = await actions.removeUser(organization, params.organizationUserId);
    if (result.success === false) throw new Error(result.error);
    toast.showToast({ variant: "success", message: t("removedUserId", params.name) });
    await ref.close(MemberDialogResult.Deleted);
  };

  const deleteMember = async () => {
    if (organization == null) return;
    const acknowledged = await firstValueFrom(
      deleteWarning.warningAcknowledged(params.organizationId),
    );
    if (
      organization.canManageUsers &&
      organization.productTierType === ProductTierType.Enterprise &&
      !acknowledged &&
      !(await deleteWarning.showWarning())
    ) {
      return;
    }
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "deleteOrganizationUser", placeholders: [params.name] },
      content: {
        key: vfo1
          ? "deleteOrganizationUserWarningDescSharedFolders"
          : "deleteOrganizationUserWarningDesc",
        placeholders: [params.name],
      },
      type: "warning",
      acceptButtonText: { key: "delete" },
      cancelButtonText: { key: "cancel" },
    });
    if (!confirmed) return false;
    const result = await actions.deleteUser(organization, params.organizationUserId);
    if (result.success === false) throw new Error(result.error);
    toast.showToast({ variant: "success", message: t("organizationUserDeleted", params.name) });
    await deleteWarning.acknowledgeWarning(params.organizationId);
    await ref.close(MemberDialogResult.Deleted);
  };

  const actionMenu = (
    <Menu>
      {isRevoked ? (
        <MenuItem disabled={!loaded} onClick={() => runMenuAction(restore)}>
          {t("restoreMember")}
        </MenuItem>
      ) : (
        <MenuItem disabled={!loaded} onClick={() => runMenuAction(revoke)}>
          {t("revokeMember")}
        </MenuItem>
      )}
      {!params.claimedByOrganization ? (
        <MenuItem variant="danger" disabled={!loaded} onClick={() => runMenuAction(remove)}>
          {t("removeMember")}
        </MenuItem>
      ) : (
        <MenuItem variant="danger" disabled={!loaded} onClick={() => runMenuAction(deleteMember)}>
          {t("deleteMember")}
        </MenuItem>
      )}
    </Menu>
  );

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        size="large"
        title={t("editMember")}
        subtitle={loaded ? params.name : undefined}
        headerEnd={isRevoked ? <Badge variant="subtle">{t("revoked")}</Badge> : undefined}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton disabled={!loaded}>
              {t("save")}
            </Button>
            <MenuTrigger menu={actionMenu}>
              <Button type="button" buttonType="secondary" disabled={!loaded}>
                {t("moreActions")}
                <Icon name="bwi-angle-down" className="tw-ml-1" />
              </Button>
            </MenuTrigger>
          </>
        }
      >
        {!loaded || organization == null ? (
          <Icon name="bwi-spinner" className="bwi-spin tw-text-muted" ariaLabel={t("loading")} />
        ) : (
          <TabGroup selectedIndex={tabIndex} onSelectedIndexChange={setTabIndex}>
            <Tab label={t("details")}>
              <FormField
                label={t("name")}
                hint={!nameEditable ? t("nameNotClaimedHint") : undefined}
                control={withServerError(name.control, serverErrors.name)}
              >
                <Input
                  type="text"
                  disabled={!nameEditable}
                  {...name.field}
                  value={name.field.value ?? ""}
                  onChange={(event: ChangeEvent<HTMLInputElement>) => {
                    setServerErrors((errors) => ({ ...errors, name: undefined }));
                    name.field.onChange(event);
                  }}
                />
              </FormField>
              <FormField
                label={t("email")}
                hint={
                  emailEditable
                    ? t("emailUpdateOnSave")
                    : !params.claimedByOrganization
                      ? t("emailNotClaimedHint")
                      : t("emailHasMasterPasswordHint")
                }
                control={withServerError(email.control, serverErrors.email)}
              >
                <Input
                  type="email"
                  disabled={!emailEditable}
                  {...email.field}
                  value={email.field.value ?? ""}
                  onChange={(event: ChangeEvent<HTMLInputElement>) => {
                    setServerErrors((errors) => ({ ...errors, email: undefined }));
                    email.field.onChange(event);
                  }}
                />
              </FormField>
              <FormField
                label={
                  <>
                    {t("memberRole")}{" "}
                    <Link
                      href="https://bitwarden.com/help/user-types-access-control/"
                      target="_blank"
                      rel="noreferrer"
                      title={t("learnMoreAboutMemberRoles")}
                    >
                      <Icon name="bwi-question-circle" />
                    </Link>
                  </>
                }
                control={role.control}
              >
                <Select
                  value={role.field.value}
                  onChange={role.field.onChange}
                  onBlur={role.field.onBlur}
                  data-testid="role"
                >
                  <SelectOption
                    value={OrganizationUserType.User}
                    label={t("user")}
                    description={tv("userDesc", "userDescSharedFolders")}
                  />
                  <SelectOption
                    value={OrganizationUserType.Admin}
                    label={t("admin")}
                    description={tv("adminRoleDesc", "adminRoleDescSharedFolders")}
                  />
                  <SelectOption
                    value={OrganizationUserType.Owner}
                    label={t("owner")}
                    description={t("ownerDesc")}
                  />
                  <SelectOption
                    value={OrganizationUserType.Custom}
                    label={t("custom")}
                    description={t("customDesc")}
                    disabled={!organization.useCustomPermissions}
                  />
                </Select>
              </FormField>

              {organization.useSecretsManager && (
                <FormControl
                  label={
                    <>
                      {t("userAccessSecretsManagerGA")}{" "}
                      <Link
                        href="https://bitwarden.com/help/manage-your-organization/#access-to-secrets-manager"
                        target="_blank"
                        rel="noreferrer"
                        title={t("learnMore")}
                      >
                        <Icon name="bwi-question-circle" />
                      </Link>
                    </>
                  }
                >
                  <Checkbox
                    checked={secretAccess.field.value}
                    disabled={params.isOnSecretsManagerStandalone}
                    onChange={(event) => secretAccess.field.onChange(event.target.checked)}
                    onBlur={secretAccess.field.onBlur}
                  />
                </FormControl>
              )}
              {organization.usePam && pamEnabled && (
                <FormControl label={t("userAccessPrivilegedControls")}>
                  <Checkbox
                    id="edit-member_checkbox_access-privileged-controls"
                    checked={pamAccess.field.value}
                    onChange={(event) => pamAccess.field.onChange(event.target.checked)}
                    onBlur={pamAccess.field.onBlur}
                  />
                </FormControl>
              )}

              {type === OrganizationUserType.Custom && (
                <div className="tw-grid tw-grid-cols-12 tw-gap-4">
                  <div className="tw-col-span-4">
                    <PermissionCheckbox
                      label={t("accessEventLogs")}
                      checked={permissionValues.accessEventLogs}
                      onChange={(checked) =>
                        permissions.field.onChange({
                          ...permissionValues,
                          accessEventLogs: checked,
                        })
                      }
                    />
                    <PermissionCheckbox
                      label={t("accessImportExport")}
                      checked={permissionValues.accessImportExport}
                      onChange={(checked) =>
                        permissions.field.onChange({
                          ...permissionValues,
                          accessImportExport: checked,
                        })
                      }
                    />
                    <PermissionCheckbox
                      label={t("accessReports")}
                      checked={permissionValues.accessReports}
                      onChange={(checked) =>
                        permissions.field.onChange({ ...permissionValues, accessReports: checked })
                      }
                    />
                  </div>
                  <div className="tw-col-span-4">
                    <CollectionPermissionCheckboxes
                      value={permissionValues}
                      onChange={permissions.field.onChange}
                      translate={tv}
                    />
                  </div>
                  <div className="tw-col-span-4">
                    {(
                      [
                        ["manageGroups", "manageGroups"],
                        ["manageSso", "manageSso"],
                        ["managePolicies", "managePolicies"],
                        ["manageUsers", "manageUsers"],
                        ["manageResetPassword", "manageAccountRecovery"],
                      ] as const
                    ).map(([key, label]) => (
                      <PermissionCheckbox
                        key={key}
                        id={key === "manageUsers" ? "manageUsers" : undefined}
                        label={t(label)}
                        checked={permissionValues[key]}
                        onChange={(checked) =>
                          permissions.field.onChange({ ...permissionValues, [key]: checked })
                        }
                      />
                    ))}
                    {organization.usePam && pamEnabled && (
                      <PermissionCheckbox
                        id="edit-member_checkbox_manage-access-rules"
                        label={t("manageAccessRules")}
                        checked={permissionValues.manageAccessRules}
                        onChange={(checked) =>
                          permissions.field.onChange({
                            ...permissionValues,
                            manageAccessRules: checked,
                          })
                        }
                      />
                    )}
                    {organization.usePam && pamEnabled && rotationEnabled && (
                      <PermissionCheckbox
                        id="edit-member_checkbox_manage-rotation"
                        label={t("manageRotation")}
                        checked={permissionValues.manageRotation}
                        onChange={(checked) =>
                          permissions.field.onChange({
                            ...permissionValues,
                            manageRotation: checked,
                          })
                        }
                      />
                    )}
                  </div>
                </div>
              )}

              {externalId && (
                <FormField
                  label={t("externalId")}
                  controlId="edit-member_input_external-id"
                  hint={t("externalIdDesc")}
                  readOnly
                  suffix={
                    <CopyClick value={externalId} valueLabel={t("externalId")} showToast>
                      <IconButton
                        id="edit-member_button_copy-external-id"
                        type="button"
                        icon="bwi-clone"
                        label={t("copyExternalId")}
                      />
                    </CopyClick>
                  }
                >
                  <Input
                    id="edit-member_input_external-id"
                    type="text"
                    readOnly
                    value={externalId}
                  />
                </FormField>
              )}
              {ssoExternalId && (
                <FormField
                  label={t("ssoExternalId")}
                  controlId="edit-member_input_sso-external-id"
                  hint={t("ssoExternalIdDesc")}
                  readOnly
                  suffix={
                    <CopyClick value={ssoExternalId} valueLabel={t("ssoExternalId")} showToast>
                      <IconButton
                        id="edit-member_button_copy-sso-external-id"
                        type="button"
                        icon="bwi-clone"
                        label={t("copySsoExternalId")}
                      />
                    </CopyClick>
                  }
                >
                  <Input
                    id="edit-member_input_sso-external-id"
                    type="text"
                    readOnly
                    value={ssoExternalId}
                  />
                </FormField>
              )}
              {params.createdDate && (
                <div className="tw-mt-4 tw-border-b tw-border-solid tw-border-secondary-300 tw-pb-2">
                  <p className="tw-mb-0 tw-text-sm tw-text-muted">{t("createdDate")}</p>
                  <p className="tw-mt-1">
                    {formatDate(params.createdDate, "medium", i18n.translationLocale)}
                  </p>
                </div>
              )}
            </Tab>

            {organization.useGroups && (
              <Tab label={t("groups")}>
                <div className="tw-mb-6">
                  {restrictEditingSelf
                    ? t("restrictedGroupAccess")
                    : tv("groupAccessUserDesc", "groupAccessUserDescSharedFolders")}
                </div>
                <AccessSelector
                  items={groupItems}
                  value={groupAccess.field.value}
                  onChange={groupAccess.field.onChange}
                  onBlur={groupAccess.field.onBlur}
                  disabled={restrictEditingSelf}
                  hideMultiSelect={restrictEditingSelf}
                  columnHeader={t("groups")}
                  selectorLabelText={t("selectGroups")}
                  emptySelectionText={t("noGroupsAdded")}
                />
              </Tab>
            )}

            <Tab label={tv("collections", "sharedFolders")}>
              {restrictEditingSelf && (
                <div className="tw-mb-6">
                  {tv("cannotAddYourselfToCollections", "cannotAddYourselfToSharedFolders")}
                </div>
              )}
              {!restrictEditingSelf &&
                (organization.useGroups || !canAssignAccessToAnyCollection) && (
                  <div className="tw-mb-6">
                    {organization.useGroups && <span>{t("userPermissionOverrideHelperDesc")}</span>}
                    {!canAssignAccessToAnyCollection && (
                      <span>
                        {tv(
                          "restrictedCollectionAssignmentDesc",
                          "restrictedSharedFolderAssignmentDesc",
                        )}
                      </span>
                    )}
                  </div>
                )}
              <AccessSelector
                permissionMode={PermissionMode.Edit}
                items={collectionItems}
                value={collectionAccess.field.value}
                onChange={collectionAccess.field.onChange}
                onBlur={collectionAccess.field.onBlur}
                showGroupColumn={organization.useGroups}
                hideMultiSelect={restrictEditingSelf}
                columnHeader={tv("collection", "sharedFolder")}
                selectorLabelText={tv("selectCollections", "selectSharedFolders")}
                emptySelectionText={tv("noCollectionsAdded", "noSharedFoldersAdded")}
              />
            </Tab>
          </TabGroup>
        )}
      </Dialog>
    </BitForm>
  );
}
