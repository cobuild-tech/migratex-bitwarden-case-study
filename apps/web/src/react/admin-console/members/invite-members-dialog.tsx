import {
  ChangeEvent,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { combineLatest, firstValueFrom, of, shareReplay, switchMap } from "rxjs";

import {
  CollectionAdminService,
  OrganizationUserInviteRequest,
} from "@bitwarden/admin-console/common";
import { OrganizationDomainsService } from "@bitwarden/common/admin-console/abstractions/organization-domain/organization-domains.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { OrganizationUserType } from "@bitwarden/common/admin-console/enums";
import { PermissionsApi } from "@bitwarden/common/admin-console/models/api/permissions.api";
import { CollectionAdminView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { DefaultServerSettingsService } from "@bitwarden/common/platform/services/default-server-settings.service";
import { getById } from "@bitwarden/common/platform/misc";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { formatDate, useI18n, useObservable, useService } from "@bitwarden/react-core";
import {
  BitForm,
  Button,
  Callout,
  Checkbox,
  Dialog,
  Disclosure,
  FormControl,
  FormField,
  Icon,
  IconButton,
  Input,
  Link,
  Popover,
  PopoverAnchor,
  PopoverFooter,
  Select,
  SelectOption,
  Switch,
  Tab,
  TabGroup,
  ToastService,
  Tooltip,
  Typography,
  Validators,
  disclosureTriggerProps,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
  useDisclosure,
} from "@bitwarden/react-components";
import {
  OrganizationInviteLinkService,
  OrganizationInviteLinkView,
} from "@bitwarden/organization-invite-link";

import { GroupApiService } from "../../../app/admin-console/organizations/core/services/group/group-api.service";
import { GroupDetailsView } from "../../../app/admin-console/organizations/core/views/group-details.view";
import { OrganizationUserView } from "../../../app/admin-console/organizations/core/views/organization-user.view";
import { MemberActionsService } from "../../../app/admin-console/organizations/members/services/member-actions/member-actions.service";
import {
  AccessItemType,
  AccessItemValue,
  AccessItemView,
  convertToSelectionView,
} from "../../../app/admin-console/organizations/shared/components/access-selector/access-selector.models";
import { AccessSelector, PermissionMode, useVfo1Enabled } from "../access-selector/access-selector";

import {
  commaSeparatedEmailsValidator,
  emailLimitValidator,
  getEmailBatchLimit,
  isDynamicSeatPlan,
  isSeatConstrainedEmailBatch,
  parseCommaSeparatedEmails,
  revokedEmailsRule,
} from "./member-helpers";
import {
  CollectionPermissionCheckboxes,
  MemberDialogResult,
  PermissionCheckbox,
  PermissionValues,
} from "./edit-member-dialog";

export interface InviteMembersDialogParams {
  organizationId: string;
  isOnSecretsManagerStandalone: boolean;
  occupiedSeatCount: number;
  allOrganizationUsers: OrganizationUserView[];
  showCoachMarks?: boolean;
}

export type InviteMembersFormValues = {
  emails: string;
  type: OrganizationUserType;
  accessSecretsManager: boolean;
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

export function inviteRequestPermissions(values: InviteMembersFormValues): PermissionsApi {
  if (values.type !== OrganizationUserType.Custom) return new PermissionsApi();
  const permissions = values.permissions;
  return Object.assign(new PermissionsApi(), {
    createNewCollections: permissions.createNewCollections,
    editAnyCollection: permissions.editAnyCollection,
    deleteAnyCollection: permissions.deleteAnyCollection,
    accessEventLogs: permissions.accessEventLogs,
    accessImportExport: permissions.accessImportExport,
    accessReports: permissions.accessReports,
    manageGroups: permissions.manageGroups,
    manageSso: permissions.manageSso,
    managePolicies: permissions.managePolicies,
    manageUsers: permissions.manageUsers,
    manageResetPassword: permissions.manageResetPassword,
    manageAccessRules: permissions.manageAccessRules,
    manageRotation: permissions.manageRotation,
  });
}

export function mapInviteCollection(
  collection: CollectionAdminView,
  organization: Organization,
): AccessItemView {
  return {
    type: AccessItemType.Collection,
    id: collection.id,
    labelName: collection.name,
    listName: collection.name,
    readonly: !collection.canEditUserAccess(organization),
  };
}

export function mapInviteGroup(group: GroupDetailsView): AccessItemView {
  return {
    type: AccessItemType.Group,
    id: group.id,
    labelName: group.name,
    listName: group.name,
  };
}

export function parseInviteLinkDomains(rawDomains: string | null | undefined): string[] {
  return (rawDomains ?? "")
    .split(",")
    .map((domain) => domain.trim())
    .filter(Boolean);
}

export type ByLinkTabHandle = {
  copyLink: () => Promise<void>;
  deactivateLink: () => Promise<void>;
  isDirty: () => boolean;
  hasUrl: () => boolean;
};

/** React port of the invite dialog's live by-link tab. */
export const ByLinkTab = forwardRef<
  ByLinkTabHandle,
  {
    organizationId: OrganizationId;
    onStateChange?: (state: { dirty: boolean; hasUrl: boolean }) => void;
  }
>(function ByLinkTab({ organizationId, onStateChange }, ref) {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const links = useService(OrganizationInviteLinkService);
  const domainsService = useService(OrganizationDomainsService);
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  const log = useService(LogService);
  const platform = useService(PlatformUtilsService);
  const events = useService(EventCollectionService);
  const serverSettings = useService(DefaultServerSettingsService);
  const config = useService(ConfigService);
  const validation = useService(ValidationService);

  const account = useObservable(accounts.activeAccount$, null);
  const userId = account?.id;
  const inviteLink$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((id) => links.inviteLink$(id, organizationId)),
        shareReplay({ bufferSize: 1, refCount: true }),
      ),
    [accounts, links, organizationId],
  );
  const inviteLink = useObservable<OrganizationInviteLinkView | undefined>(inviteLink$, undefined);
  const autoConfirm$ = useMemo(
    () => config.getFeatureFlag$(FeatureFlag.InviteLinkAutoConfirm),
    [config],
  );
  const autoConfirmEnabled = useObservable(autoConfirm$, false);
  const emailVerificationDisabled = useObservable(
    serverSettings.isEmailVerificationDisabled$,
    false,
  );

  const form = useBitForm<{ domains: string }>({
    mode: "all",
    defaultValues: { domains: "" },
  });
  const domains = useBitField({
    control: form.control,
    name: "domains",
    validators: [Validators.required],
  });
  const [requireAdminConfirmation, setRequireAdminConfirmation] = useState(false);
  const [confirmationSaving, setConfirmationSaving] = useState(false);
  const prefillAttempted = useRef(false);
  const confirmationQueue = useRef(Promise.resolve());
  const parsedDomains = parseInviteLinkDomains(domains.field.value);
  const domainsEmpty = parsedDomains.length === 0;
  // Field-level dirty state: `form.formState.isDirty` is not re-rendered for this form, which
  // would let server emissions overwrite unsaved edits and leave Copy enabled while dirty.
  const isDirty = domains.fieldState.isDirty;
  const { setValue, reset, trigger, markAllAsTouched } = form;

  useEffect(() => {
    if (inviteLink) {
      // The loaded service value is the source of truth for this independently-saved switch,
      // so it syncs even while the domains form has unsaved edits (Angular parity).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRequireAdminConfirmation(!inviteLink.supportsConfirmation);
    }
    if (inviteLink && !isDirty) {
      prefillAttempted.current = true;
      reset({ domains: inviteLink.allowedDomains.join(", ") });
      return;
    }
    if (inviteLink != null || isDirty || prefillAttempted.current || !userId) {
      return;
    }
    prefillAttempted.current = true;
    void firstValueFrom(domainsService.verifiedDomains$(userId, organizationId))
      .then((verified) => {
        if (verified.length > 0) {
          setValue("domains", verified.join(", "), {
            shouldDirty: true,
            shouldValidate: true,
          });
        }
      })
      .catch((error) =>
        log.error("Failed to prefill invite link domains from org domains.", error),
      );
  }, [domainsService, inviteLink, isDirty, log, organizationId, reset, setValue, userId]);

  const saveConfirmation = (required: boolean) => {
    setRequireAdminConfirmation(required);
    setConfirmationSaving(true);
    confirmationQueue.current = confirmationQueue.current
      .then(async () => {
        if (!userId) return;
        try {
          await links.setInviteConfirmation(userId, organizationId, !required);
          toast.showToast({
            variant: "success",
            message: i18n.t("inviteLinkConfirmationUpdated"),
          });
        } catch (error) {
          setRequireAdminConfirmation(!required);
          validation.showError(error);
        }
      })
      .finally(() => setConfirmationSaving(false));
  };

  const save = async () => {
    markAllAsTouched();
    if (!(await trigger()) || domainsEmpty || !userId) return;
    if (inviteLink) {
      await links.updateAllowedDomains(userId, organizationId, parsedDomains);
    } else {
      await links.create(userId, organizationId, parsedDomains, autoConfirmEnabled);
    }
    reset({ domains: parsedDomains.join(", ") });
    toast.showToast({ variant: "success", message: i18n.t("domainsEdited") });
  };

  const copyLink = async () => {
    if (!inviteLink?.url) return;
    platform.copyToClipboard(inviteLink.url);
    toast.showToast({ variant: "success", message: i18n.t("inviteLinkCopied") });
    await events.collect(
      EventType.Organization_InviteLinkClientCopied,
      undefined,
      false,
      organizationId,
    );
  };

  const refreshLink = async () => {
    if (!userId) return;
    await links.refresh(userId, organizationId, autoConfirmEnabled && !requireAdminConfirmation);
    toast.showToast({ variant: "success", message: i18n.t("inviteLinkRegenerated") });
  };

  const deactivateLink = async () => {
    if (!userId) return;
    await links.delete(userId, organizationId);
    toast.showToast({ variant: "success", message: i18n.t("inviteLinkInvalidated") });
  };

  useImperativeHandle(ref, () => ({
    copyLink,
    deactivateLink,
    isDirty: () => isDirty,
    hasUrl: () => !!inviteLink?.url,
  }));

  useEffect(() => {
    onStateChange?.({ dirty: isDirty, hasUrl: !!inviteLink?.url });
  }, [isDirty, inviteLink?.url, onStateChange]);

  return (
    <>
      <Typography as="p" variant="body1">
        {t("inviteByLinkDesc")}{" "}
        <Link
          href="https://bitwarden.com/help/managing-users/#add-new-members"
          target="_blank"
          rel="noreferrer"
          endIcon="bwi-external-link"
        >
          {t("learnMore")}
        </Link>
      </Typography>
      <FormField
        className="tw-flex-1"
        label={t("allowedDomains")}
        hint={t("allowedDomainsHint")}
        control={domains.control}
        inlineEnd={
          <Tooltip
            content={domainsEmpty ? t("mustEnterAtLeastOneDomain") : ""}
            position="left-center"
          >
            <Button
              type="button"
              buttonType="primary"
              action={save}
              disabled={domainsEmpty}
              data-testid="saveDomains"
            >
              {t("save")}
            </Button>
          </Tooltip>
        }
      >
        <Input
          type="text"
          data-testid="allowedDomains"
          {...domains.field}
          value={domains.field.value ?? ""}
        />
      </FormField>

      {platform.isSelfHost() && emailVerificationDisabled && (
        <Callout
          type="warning"
          title={null}
          accessibleName={t("inviteLinkSelfHostEmailVerificationWarning")}
        >
          <div className="tw-flex tw-items-center tw-justify-between tw-gap-4">
            <span>{t("inviteLinkSelfHostEmailVerificationWarning")}</span>
            <Link
              linkType="warning"
              href="https://bitwarden.com/help/environment-variables"
              target="_blank"
              rel="noreferrer"
              endIcon="bwi-arrow-right"
              className="tw-shrink-0"
            >
              {t("learnMore")}
            </Link>
          </div>
        </Callout>
      )}

      {!inviteLink ? (
        <Callout type="info">
          <strong>{t("enterAllowedDomainsToGenerateInviteLink")}</strong>
        </Callout>
      ) : !inviteLink.url ? null : (
        <>
          <FormField
            label={t("inviteLink")}
            hint={t(
              "lastGenerated",
              formatDate(inviteLink.creationDate, "shortDate", i18n.translationLocale),
            )}
            readOnly
            suffix={
              <span className="tw-flex">
                <IconButton
                  type="button"
                  icon="bwi-refresh"
                  label={t("regenerateInviteLink")}
                  action={refreshLink}
                  disabled={domainsEmpty}
                />
                <IconButton
                  type="button"
                  icon="bwi-clone"
                  label={t("copyLink")}
                  action={copyLink}
                  disabled={domainsEmpty || isDirty}
                />
              </span>
            }
          >
            <Input
              type="text"
              readOnly
              value={inviteLink.url}
              className={domainsEmpty ? "tw-select-none" : undefined}
              data-testid="inviteLink"
            />
          </FormField>
          {autoConfirmEnabled && (
            <FormControl
              label={t("requireAdminConfirmation")}
              hint={t("requireAdminConfirmationHint")}
            >
              <Switch
                id="by-link-tab_switch_require-admin-confirmation"
                selected={requireAdminConfirmation}
                disabled={confirmationSaving}
                onChange={saveConfirmation}
              />
            </FormControl>
          )}
        </>
      )}
    </>
  );
});

const TOUR_STEPS = 3;
const DUMMY_DOMAINS = "acme.com, acme.eu, acme.fr, acme.uk";
const DUMMY_URL = "https://vault.bitwarden.com/invite-link/example";

/** Static, inert by-link preview used by the temporary coach-mark tour. */
export function ByLinkTabTour({ onFinished }: { onFinished: () => void }) {
  const { t } = useI18n();
  const [step, setStep] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setStep(1), 250);
    return () => clearTimeout(timer);
  }, []);

  const back = () => setStep((current) => Math.max(1, current - 1));
  const next = () => {
    if (step === TOUR_STEPS) onFinished();
    else setStep((current) => current + 1);
  };
  const footer = (
    <PopoverFooter>
      <div className="tw-flex tw-w-full tw-items-center tw-justify-between">
        <Typography as="span" variant="body2" className="tw-text-muted">
          {t("coachMarkStepOfTotal", step, TOUR_STEPS)}
        </Typography>
        <div className="tw-flex tw-gap-2">
          <Button type="button" disabled={step === 1} onClick={back}>
            {t("back")}
          </Button>
          <Button type="button" buttonType="primary" onClick={next}>
            {step === TOUR_STEPS ? t("finish") : t("next")}
          </Button>
        </div>
      </div>
    </PopoverFooter>
  );

  return (
    <>
      <div inert aria-hidden="true">
        <Typography as="p" variant="body1">
          {t("inviteByLinkDesc")}{" "}
          <Link href="https://bitwarden.com/help/managing-users/#add-new-members">
            {t("learnMore")}
          </Link>
        </Typography>
        <FormField
          className="tw-flex-1"
          label={t("allowedDomains")}
          hint={t("allowedDomainsHint")}
          inlineEnd={
            <PopoverAnchor
              host={null}
              open={step === 1}
              onOpenChange={(open) => !open && onFinished()}
              position="right-center"
              closeOnBackdropClick={false}
              popover={
                <Popover title={t("setYourAllowedDomains")} footer={footer}>
                  <p>{t("setYourAllowedDomainsCoachMarkBody")}</p>
                  <p className="tw-mb-0 tw-flex tw-items-center tw-gap-2 tw-text-fg-body-subtle">
                    <Icon name="bwi-info-circle" /> {t("tourPreviewExampleDomainsNotice")}
                  </p>
                </Popover>
              }
            >
              <button type="button" disabled data-testid="saveDomains">
                {t("save")}
              </button>
            </PopoverAnchor>
          }
        >
          <Input type="text" readOnly value={DUMMY_DOMAINS} data-testid="allowedDomains" />
        </FormField>
        <PopoverAnchor
          host={null}
          open={step === 2}
          onOpenChange={(open) => !open && onFinished()}
          position="right-start"
          closeOnBackdropClick={false}
          popover={
            <Popover title={t("adjustTheLink")} footer={footer}>
              {t("adjustTheLinkCoachMarkBody")}
            </Popover>
          }
        >
          <div>
            <FormField
              label={t("inviteLink")}
              suffix={
                <span className="tw-flex">
                  <IconButton
                    type="button"
                    icon="bwi-refresh"
                    label={t("regenerateInviteLink")}
                    disabled
                  />
                  <PopoverAnchor
                    host={null}
                    open={step === 3}
                    onOpenChange={(open) => !open && onFinished()}
                    position="right-start"
                    closeOnBackdropClick={false}
                    popover={
                      <Popover title={t("shareTheLinkAnywhere")} footer={footer}>
                        <p>{t("shareTheLinkAnywhereCoachMarkBody")}</p>
                        <Link
                          href="https://bitwarden.com/help/bitwarden-onboarding-playbook/"
                          target="_blank"
                          rel="noreferrer"
                          endIcon="bwi-arrow-right"
                        >
                          {t("viewBitwardenOnboardingGuide")}
                        </Link>
                      </Popover>
                    }
                  >
                    <IconButton type="button" icon="bwi-clone" label={t("copyLink")} disabled />
                  </PopoverAnchor>
                </span>
              }
            >
              <Input type="text" readOnly value={DUMMY_URL} data-testid="inviteLink" />
            </FormField>
          </div>
        </PopoverAnchor>
      </div>
    </>
  );
}

/** React port of InviteMembersDialogComponent. */
export function InviteMembersDialog() {
  const { t } = useI18n();
  const params = useDialogData<InviteMembersDialogParams>();
  const dialog = useDialogRef<MemberDialogResult>();
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const collections = useService(CollectionAdminService);
  const groups = useService(GroupApiService);
  const actions = useService(MemberActionsService);
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  const config = useService(ConfigService);
  const vfo1 = useVfo1Enabled();
  const tv = (legacy: string, replacement: string) => t(vfo1 ? replacement : legacy);

  const form = useBitForm<InviteMembersFormValues>({
    mode: "all",
    defaultValues: {
      emails: "",
      type: OrganizationUserType.User,
      accessSecretsManager: params.isOnSecretsManagerStandalone,
      access: [],
      groups: [],
      permissions: emptyPermissions,
    },
  });
  const [selectedTab, setSelectedTab] = useState(params.showCoachMarks ? 1 : 0);
  const [loaded, setLoaded] = useState<{
    organization: Organization;
    collections: CollectionAdminView[];
    groups: GroupDetailsView[];
  } | null>(null);
  const moreSettings = useDisclosure();
  const linkTab = useRef<ByLinkTabHandle>(null);
  const [linkState, setLinkState] = useState({ dirty: false, hasUrl: false });

  const role = useBitField({ control: form.control, name: "type" });
  const secretAccess = useBitField({ control: form.control, name: "accessSecretsManager" });
  const collectionAccess = useBitField({ control: form.control, name: "access" });
  const groupAccess = useBitField({ control: form.control, name: "groups" });
  const permissions = useBitField({ control: form.control, name: "permissions" });
  const type = form.watch("type");
  const permissionValues = form.watch("permissions");

  const state$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) =>
          organizations.organizations$(userId).pipe(
            getById(params.organizationId),
            switchMap((org) => {
              if (!org) throw new Error("Organization not found");
              return combineLatest({
                organization: of(org),
                collections: collections.collectionAdminViews$(params.organizationId, userId),
                groups: org.useGroups
                  ? groups.getAllDetails(params.organizationId)
                  : of([] as GroupDetailsView[]),
              });
            }),
          ),
        ),
      ),
    [accounts, collections, groups, organizations, params.organizationId],
  );
  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax -- one owned dialog data subscription.
    const subscription = state$.subscribe(setLoaded);
    return () => subscription.unsubscribe();
  }, [state$]);
  const organization = loaded?.organization ?? null;
  const collectionItems = useMemo(
    () =>
      loaded == null
        ? []
        : loaded.collections
            .map((collection) => mapInviteCollection(collection, loaded.organization))
            .filter((item) => !item.readonly),
    [loaded],
  );
  const groupItems = useMemo(() => loaded?.groups.map(mapInviteGroup) ?? [], [loaded]);
  const emailValidators = useMemo(() => {
    if (!organization) return [Validators.required, commaSeparatedEmailsValidator];
    const limit = getEmailBatchLimit(organization, params.occupiedSeatCount);
    const constrained = isSeatConstrainedEmailBatch(organization, params.occupiedSeatCount);
    return [
      Validators.required,
      commaSeparatedEmailsValidator,
      emailLimitValidator(
        limit,
        (maximum) =>
          i18n.t(constrained ? "tooManyEmailsForRemainingSeats" : "tooManyEmails", maximum),
        params.allOrganizationUsers.map((user) => user.email),
      ),
      revokedEmailsRule(params.allOrganizationUsers, i18n.t("revokedEmailError")),
    ];
  }, [i18n, organization, params.allOrganizationUsers, params.occupiedSeatCount]);
  const emails = useBitField({
    control: form.control,
    name: "emails",
    validators: emailValidators,
  });

  const pam$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.Pam), [config]);
  const rotation$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.PamAccessConnector), [config]);
  const pamEnabled = useObservable(pam$, false);
  const rotationEnabled = useObservable(rotation$, false);

  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger()) || !organization) return;
    const values = form.getValues();
    if (!organization.useCustomPermissions && values.type === OrganizationUserType.Custom) {
      toast.showToast({ variant: "error", message: t("customNonEnterpriseError") });
      return;
    }
    const request = new OrganizationUserInviteRequest({
      emails: [...new Set(parseCommaSeparatedEmails(values.emails))],
      type: values.type,
      groups: values.groups.map((group) => group.id),
      accessSecretsManager: values.accessSecretsManager,
      permissions: inviteRequestPermissions(values),
      collections: values.access
        .filter((entry) => entry.type === AccessItemType.Collection)
        .map(convertToSelectionView),
    });
    const result = await actions.invite(organization.id, request);
    if (result.success === false) {
      toast.showToast({ variant: "error", message: result.error });
      return;
    }
    toast.showToast({ variant: "success", message: t("invitedUsers") });
    await dialog.close(MemberDialogResult.Saved);
  };

  const remainingSeats = organization ? organization.seats - params.occupiedSeatCount : 0;
  const batchLimit = organization ? getEmailBatchLimit(organization, params.occupiedSeatCount) : 0;
  const dynamicPlan =
    organization?.productTierType != null && isDynamicSeatPlan(organization.productTierType);

  const byEmail = organization && (
    <>
      <Typography as="p" variant="body1">
        {tv("inviteUserDesc", "inviteUserDescSharedFolders")}
      </Typography>
      <FormField
        label={t("email")}
        controlId="emails"
        control={emails.control}
        hint={
          dynamicPlan
            ? t("inviteMultipleEmailsNoSeatLimit", batchLimit)
            : remainingSeats > 1
              ? t("inviteMultipleEmailsWithSeatLimit", batchLimit, remainingSeats)
              : remainingSeats === 1
                ? t("inviteSingleEmailDesc")
                : t("inviteZeroEmailDesc")
        }
      >
        <Input
          id="emails"
          type="text"
          autoFocus
          {...emails.field}
          value={emails.field.value ?? ""}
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

      {type === OrganizationUserType.Custom && (
        <div className="tw-grid tw-grid-cols-12 tw-gap-4">
          <div className="tw-col-span-4">
            {(["accessEventLogs", "accessImportExport", "accessReports"] as const).map((key) => (
              <PermissionCheckbox
                key={key}
                label={t(key)}
                checked={permissionValues[key]}
                onChange={(checked) =>
                  permissions.field.onChange({ ...permissionValues, [key]: checked })
                }
              />
            ))}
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
                id="invite-members_checkbox_manage-access-rules"
                label={t("manageAccessRules")}
                checked={permissionValues.manageAccessRules}
                onChange={(checked) =>
                  permissions.field.onChange({ ...permissionValues, manageAccessRules: checked })
                }
              />
            )}
            {organization.usePam && pamEnabled && rotationEnabled && (
              <PermissionCheckbox
                id="invite-members_checkbox_manage-rotation"
                label={t("manageRotation")}
                checked={permissionValues.manageRotation}
                onChange={(checked) =>
                  permissions.field.onChange({ ...permissionValues, manageRotation: checked })
                }
              />
            )}
          </div>
        </div>
      )}
      {organization.useSecretsManager && (
        <FormControl
          label={
            <>
              {t("grantSecretsManager")}{" "}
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
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              secretAccess.field.onChange(event.target.checked)
            }
            onBlur={secretAccess.field.onBlur}
          />
        </FormControl>
      )}
      <Button
        type="button"
        buttonType="primaryGhost"
        className="tw-mb-4 tw-block"
        {...disclosureTriggerProps(moreSettings)}
      >
        {t("moreSettings")} <Icon name={moreSettings.open ? "bwi-angle-up" : "bwi-angle-down"} />
      </Button>
      <Disclosure state={moreSettings}>
        {organization.useGroups && (
          <AccessSelector
            items={groupItems}
            value={groupAccess.field.value}
            onChange={groupAccess.field.onChange}
            onBlur={groupAccess.field.onBlur}
            columnHeader={t("groups")}
            selectorLabelText={t("groups")}
            hideTable
            multiSelectTestId="groups"
          />
        )}
        <AccessSelector
          permissionMode={PermissionMode.Edit}
          items={collectionItems}
          value={collectionAccess.field.value}
          onChange={collectionAccess.field.onChange}
          onBlur={collectionAccess.field.onBlur}
          showGroupColumn={organization.useGroups}
          columnHeader={tv("collection", "sharedFolder")}
          selectorLabelText={tv("collections", "sharedFolders")}
          emptySelectionText={tv("noCollectionsAdded", "noSharedFoldersAdded")}
          multiSelectTestId="collections"
        />
      </Disclosure>
    </>
  );

  const footer =
    selectedTab === 0 ? (
      <>
        <Button
          type="submit"
          buttonType="primary"
          formButton
          disabled={emails.control.status === "INVALID"}
        >
          {t("invite")}
        </Button>
        <Button
          type="button"
          onClick={() => {
            void dialog.close(MemberDialogResult.Canceled);
          }}
        >
          {t("cancel")}
        </Button>
      </>
    ) : !params.showCoachMarks ? (
      <>
        <Button
          type="button"
          buttonType="primary"
          action={() => linkTab.current?.copyLink()}
          disabled={linkState.dirty || !linkState.hasUrl}
        >
          {t("copyLink")}
        </Button>
        {linkState.hasUrl && (
          <Button
            type="button"
            buttonType="dangerGhost"
            startIcon="bwi-trash"
            action={() => linkTab.current?.deactivateLink()}
          >
            {t("deactivateLink")}
          </Button>
        )}
      </>
    ) : undefined;

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog title={t("inviteMembers")} size="large" loading={!organization} footer={footer}>
        {organization?.useInviteLinks ? (
          <TabGroup
            selectedIndex={selectedTab}
            onSelectedIndexChange={setSelectedTab}
            preserveContent
          >
            <Tab label={t("byEmail")} disabled={params.showCoachMarks}>
              {byEmail}
            </Tab>
            <Tab label={t("byLink")}>
              {params.showCoachMarks ? (
                <ByLinkTabTour onFinished={() => void dialog.close(MemberDialogResult.Canceled)} />
              ) : (
                <ByLinkTab
                  ref={linkTab}
                  organizationId={params.organizationId as OrganizationId}
                  onStateChange={setLinkState}
                />
              )}
            </Tab>
          </TabGroup>
        ) : (
          byEmail
        )}
      </Dialog>
    </BitForm>
  );
}
