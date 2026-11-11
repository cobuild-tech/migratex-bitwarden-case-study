import { Injector } from "@angular/core";
import { MouseEvent, ReactNode, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { EMPTY, firstValueFrom, lastValueFrom, map, Observable, switchMap } from "rxjs";

import { PremiumBadgeComponent } from "@bitwarden/angular/billing/components/premium-badge";
import { IconComponent as VaultIconComponent } from "@bitwarden/angular/vault/components/icon.component";
import {
  InputPasswordComponent,
  InputPasswordFlow,
  PasswordInputResult,
} from "@bitwarden/auth/angular";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { OrganizationManagementPreferencesService } from "@bitwarden/common/admin-console/abstractions/organization-management-preferences/organization-management-preferences.service";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { MasterPasswordPolicyOptions } from "@bitwarden/common/admin-console/models/domain/master-password-policy-options";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { EmergencyAccessId } from "@bitwarden/common/types/guid";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { ViewPasswordHistoryService } from "@bitwarden/common/vault/abstractions/view-password-history.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import {
  Avatar,
  Badge,
  BitForm,
  Breadcrumb,
  Breadcrumbs,
  Button,
  Callout,
  Checkbox,
  Container,
  Dialog,
  DialogService,
  FormControl,
  FormControlGroup,
  FormField,
  Icon,
  IconButton,
  Input,
  Link,
  Menu,
  MenuItem,
  MenuTrigger,
  RadioButton,
  Section,
  Select,
  SelectOption,
  Table,
  TableCell,
  TableHeaderCell,
  TableRow,
  ToastService,
  Typography,
  Validators,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useParams, useService } from "@bitwarden/react-core";
import { CipherViewComponent, VaultViewPasswordHistoryService } from "@bitwarden/vault";

import { EmergencyAccessService } from "../../app/auth/emergency-access";
import { EmergencyAccessStatusType } from "../../app/auth/emergency-access/enums/emergency-access-status-type";
import { EmergencyAccessType } from "../../app/auth/emergency-access/enums/emergency-access-type";
import {
  GranteeEmergencyAccess,
  GrantorEmergencyAccess,
} from "../../app/auth/emergency-access/models/emergency-access";
import { AngularComponentHost } from "../angular-component-host";
import { WebHeader } from "../web-header";

/** `UserNamePipe.transform`. */
export function userName(user?: { name?: string; email?: string } | null): string | null {
  if (user == null) return null;
  if (user.name == null && user.email == null) return null;
  return user.name == null || user.name.trim() === "" ? (user.email ?? null) : user.name;
}

/** Mirrors `Vfo1TerminologyService`'s icon map, applied by the Angular `vfo1Icon` pipe. */
const vfo1Icon = (icon: string, enabled: boolean) =>
  enabled && (icon === "bwi-collection-shared" || icon === "bwi-collection")
    ? "bwi-shared-folder"
    : icon;

// ---------------------------------------------------------------------------------------------
// Add / edit dialog
// ---------------------------------------------------------------------------------------------

export type EmergencyAccessAddEditDialogData = {
  name: string | null;
  emergencyAccessId: string | undefined;
  readOnly: boolean;
};

export const EmergencyAccessAddEditDialogResult = {
  Saved: "saved",
  Canceled: "canceled",
  Deleted: "deleted",
} as const;
export type EmergencyAccessAddEditDialogResult =
  (typeof EmergencyAccessAddEditDialogResult)[keyof typeof EmergencyAccessAddEditDialogResult];

type AddEditForm = {
  email: string;
  emergencyAccessType: EmergencyAccessType;
  waitTime: number | null;
};

/** React port of `EmergencyAccessAddEditComponent`. */
export function EmergencyAccessAddEditDialog() {
  const { t } = useI18n();
  const params = useDialogData<EmergencyAccessAddEditDialogData>();
  const ref = useDialogRef<EmergencyAccessAddEditDialogResult>();
  const emergencyAccess = useService(EmergencyAccessService);
  const log = useService(LogService);
  const toast = useService(ToastService);

  const editMode = params.emergencyAccessId != null;
  // Angular's `readOnly` field is never assigned from `params`; only the template reads it.
  // Kept for parity: `params.readOnly` is ignored, so Save stays enabled and no badge shows.
  const readOnly = false as boolean;
  const [loading, setLoading] = useState(editMode);

  const waitTimes = useMemo(
    () => [
      { name: t("oneDay"), value: 1 },
      { name: t("days", "2"), value: 2 },
      { name: t("days", "7"), value: 7 },
      { name: t("days", "14"), value: 14 },
      { name: t("days", "30"), value: 30 },
      { name: t("days", "90"), value: 90 },
    ],
    [t],
  );

  const form = useBitForm<AddEditForm>({
    mode: "all",
    defaultValues: {
      email: "",
      emergencyAccessType: EmergencyAccessType.View,
      waitTime: editMode ? null : 7,
    },
  });
  // In edit mode the email input is not rendered, but its control (and validators) stay on the
  // form, so `addEditForm.invalid` still depends on the patched email.
  const email = useBitField({
    control: form.control,
    name: "email",
    validators: [Validators.email, Validators.required],
  });
  const accessType = useBitField({ control: form.control, name: "emergencyAccessType" });
  const waitTime = useBitField({
    control: form.control,
    name: "waitTime",
    validators: [Validators.required],
  });

  const { setValue } = form;
  useEffect(() => {
    if (!editMode) return;
    let current = true;
    void (async () => {
      try {
        const details = await emergencyAccess.getEmergencyAccess(params.emergencyAccessId!);
        if (!current) return;
        // `patchValue` does not mark the controls dirty or touched.
        setValue("email", details.email, { shouldValidate: true });
        setValue("waitTime", details.waitTimeDays, { shouldValidate: true });
        setValue("emergencyAccessType", details.type, { shouldValidate: true });
      } catch (e) {
        log.error(e);
      }
      if (current) setLoading(false);
    })();
    return () => {
      current = false;
    };
  }, [editMode, emergencyAccess, log, params.emergencyAccessId, setValue]);

  const submit = async () => {
    if (!(await form.trigger())) {
      form.markAllAsTouched();
      return;
    }
    const value = form.getValues();
    if (editMode) {
      await emergencyAccess.update(
        params.emergencyAccessId!,
        value.emergencyAccessType,
        value.waitTime!,
      );
    } else {
      await emergencyAccess.invite(value.email, value.emergencyAccessType, value.waitTime!);
    }
    toast.showToast({
      variant: "success",
      title: null as never,
      message: t(editMode ? "editedUserId" : "invitedUsers", params.name),
    });
    await ref.close(EmergencyAccessAddEditDialogResult.Saved);
  };

  const title = t(editMode ? "editEmergencyContact" : "inviteEmergencyContact");

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        size="large"
        loading={loading}
        headerStart={
          readOnly ? <AngularComponentHost component={PremiumBadgeComponent} /> : undefined
        }
        title={title}
        subtitle={params.name ? ` ${params.name}` : undefined}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton disabled={readOnly}>
              {t("save")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              formButton
              onClick={(): void => void ref.close()}
            >
              {t("cancel")}
            </Button>
            {editMode && (
              <IconButton
                type="button"
                formButton
                className="tw-ml-auto"
                icon="bwi-trash"
                buttonType="dangerGhost"
                label={t("delete")}
                action={async () => {
                  await ref.close(EmergencyAccessAddEditDialogResult.Deleted);
                }}
              />
            )}
          </>
        }
      >
        {!editMode && (
          <>
            <Typography as="p" variant="body1">
              {t("inviteEmergencyContactDesc")}
            </Typography>
            <FormField label={t("email")} control={email.control}>
              <Input {...email.field} value={email.field.value ?? ""} />
            </FormField>
          </>
        )}
        <FormControlGroup
          as="bit-radio-group"
          block
          name="emergencyAccessType"
          label={
            <>
              {t("userAccess")}
              <Link
                target="_blank"
                rel="noreferrer"
                linkType="primary"
                title={t("learnMoreAboutUserAccess")}
                aria-label={t("learnMoreAboutUserAccess")}
                href="https://bitwarden.com/help/emergency-access/#user-access"
                slot="end"
              >
                <Icon name="bwi-question-circle" />
              </Link>
            </>
          }
          value={accessType.field.value}
          onChange={(value) => accessType.field.onChange(value as EmergencyAccessType)}
          onBlur={accessType.field.onBlur}
          control={accessType.control}
        >
          <RadioButton
            id="emergencyTypeView"
            value={EmergencyAccessType.View}
            label={t("view")}
            hint={t("viewDesc")}
          />
          <RadioButton
            id="emergencyTypeTakeover"
            value={EmergencyAccessType.Takeover}
            label={t("takeover")}
            hint={t("takeoverDesc")}
          />
        </FormControlGroup>
        <FormField
          className="tw-w-1/2 tw-relative tw-px-2.5"
          label={t("waitTime")}
          hint={<span className="tw-text-sm">{t("waitTimeDesc")}</span>}
          control={waitTime.control}
        >
          <Select<number | null>
            value={waitTime.field.value}
            onChange={(value) => waitTime.field.onChange(value ?? null)}
            onBlur={waitTime.field.onBlur}
          >
            {waitTimes.map((o) => (
              <SelectOption key={o.value} value={o.value} label={o.name} />
            ))}
          </Select>
        </FormField>
      </Dialog>
    </BitForm>
  );
}

// ---------------------------------------------------------------------------------------------
// Confirm dialog
// ---------------------------------------------------------------------------------------------

export const EmergencyAccessConfirmDialogResult = { Confirmed: "confirmed" } as const;
export type EmergencyAccessConfirmDialogResult =
  (typeof EmergencyAccessConfirmDialogResult)[keyof typeof EmergencyAccessConfirmDialogResult];

type EmergencyAccessConfirmDialogData = {
  name: string | null;
  userId: string;
  emergencyAccessId: string;
  publicKey: Uint8Array;
};

/** React port of `EmergencyAccessConfirmComponent`. */
export function EmergencyAccessConfirmDialog() {
  const { t } = useI18n();
  const params = useDialogData<EmergencyAccessConfirmDialogData>();
  const ref = useDialogRef<EmergencyAccessConfirmDialogResult>();
  const keys = useService(LegacyCompatKeyService);
  const preferences = useService(OrganizationManagementPreferencesService);
  const log = useService(LogService);
  const [loading, setLoading] = useState(true);
  const [fingerprint, setFingerprint] = useState<string | undefined>(undefined);
  const form = useBitForm<{ dontAskAgain: boolean }>({
    mode: "all",
    defaultValues: { dontAskAgain: false },
  });
  const dontAskAgain = useBitField({ control: form.control, name: "dontAskAgain" });

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const phrase = await keys.getFingerprint(params.userId, params.publicKey);
        if (current && phrase != null) setFingerprint(phrase.join("-"));
      } catch (e) {
        log.error(e);
      }
      if (current) setLoading(false);
    })();
    return () => {
      current = false;
    };
  }, [keys, log, params.publicKey, params.userId]);

  const submit = async () => {
    if (loading) return;
    if (form.getValues("dontAskAgain")) {
      await preferences.autoConfirmFingerPrints.set(true);
    }
    try {
      await ref.close(EmergencyAccessConfirmDialogResult.Confirmed);
    } catch (e) {
      log.error(e);
    }
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        size="large"
        loading={loading}
        title={t("confirmUser")}
        subtitle={` ${params.name ?? ""}`}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              <span>{t("confirm")}</span>
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              formButton
              onClick={(): void => void ref.close()}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        <Typography as="p" variant="body1">
          {t("fingerprintEnsureIntegrityVerify")}{" "}
          <Link
            href="https://bitwarden.com/help/fingerprint-phrase/"
            target="_blank"
            rel="noreferrer"
          >
            {t("learnMore")}
          </Link>
        </Typography>
        <Typography as="p" variant="body1">
          <code>{fingerprint}</code>
        </Typography>
        <FormControl label={` ${t("dontAskFingerprintAgain")}`}>
          <Checkbox
            control={dontAskAgain.control}
            checked={dontAskAgain.field.value}
            onChange={dontAskAgain.field.onChange}
            onBlur={dontAskAgain.field.onBlur}
          />
        </FormControl>
      </Dialog>
    </BitForm>
  );
}

// ---------------------------------------------------------------------------------------------
// Takeover dialog
// ---------------------------------------------------------------------------------------------

type EmergencyAccessTakeoverDialogData = {
  grantorName: string | null;
  grantorEmail: string;
  emergencyAccessId: string;
};

export const EmergencyAccessTakeoverDialogResultType = { Done: "done" } as const;
export type EmergencyAccessTakeoverDialogResultType =
  (typeof EmergencyAccessTakeoverDialogResultType)[keyof typeof EmergencyAccessTakeoverDialogResultType];

/**
 * React port of `EmergencyAccessTakeoverDialogComponent`. The password form stays the Angular
 * `InputPasswordComponent` (u20), driven through its instance as the `@ViewChild` was.
 */
export function EmergencyAccessTakeoverDialog() {
  const { t } = useI18n();
  const data = useDialogData<EmergencyAccessTakeoverDialogData>();
  const ref = useDialogRef<EmergencyAccessTakeoverDialogResultType>();
  const accounts = useService(AccountService);
  const emergencyAccess = useService(EmergencyAccessService);
  const policies = useService(PolicyService);
  const log = useService(LogService);
  const toast = useService(ToastService);

  const [initializing, setInitializing] = useState(true);
  const [policyOptions, setPolicyOptions] = useState<MasterPasswordPolicyOptions | undefined>();
  const [parentSubmitting, setParentSubmitting] = useState(false);
  const [childSubmitting, setChildSubmitting] = useState(false);
  const inputPassword = useRef<InputPasswordComponent | null>(null);

  useEffect(() => {
    let current = true;
    void (async () => {
      const activeUserId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
      const grantorPolicies = await emergencyAccess.getGrantorPolicies(data.emergencyAccessId);
      const options = await firstValueFrom(
        policies.masterPasswordPolicyOptions$(activeUserId, grantorPolicies),
      );
      if (!current) return;
      setPolicyOptions(options);
      setInitializing(false);
    })();
    return () => {
      current = false;
    };
  }, [accounts, data.emergencyAccessId, emergencyAccess, policies]);

  const handlePrimaryButtonClick = async () => {
    if (!inputPassword.current) {
      throw new Error("InputPasswordComponent is not initialized");
    }
    await inputPassword.current.submit();
  };

  const handlePasswordFormSubmit = async (result: PasswordInputResult) => {
    setParentSubmitting(true);
    try {
      const activeUserId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
      await emergencyAccess.takeover(
        data.emergencyAccessId,
        result.newPassword,
        data.grantorEmail,
        activeUserId,
      );
    } catch (e) {
      log.error(e);
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("unexpectedError"),
      });
    } finally {
      setParentSubmitting(false);
    }
    // Angular closes with Done even after a failed takeover.
    await ref.close(EmergencyAccessTakeoverDialogResultType.Done);
  };

  const inputs = useMemo(
    () => ({
      flow: InputPasswordFlow.ChangePasswordDelegation,
      masterPasswordPolicyOptions: policyOptions,
    }),
    [policyOptions],
  );
  const outputs = useMemo(
    () => ({
      onPasswordFormSubmit: (value: PasswordInputResult): void =>
        void handlePasswordFormSubmit(value),
      isSubmitting: (value: boolean): void => setChildSubmitting(value),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <Dialog
      title={t("takeover")}
      subtitle={data.grantorName ? ` ${data.grantorName}` : undefined}
      footer={
        <>
          <Button
            type="button"
            buttonType="primary"
            disabled={parentSubmitting || childSubmitting}
            onClick={(): void => void handlePrimaryButtonClick()}
          >
            {t("save")}
          </Button>
          <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
            {t("cancel")}
          </Button>
        </>
      }
    >
      {initializing ? (
        <div className="tw-flex tw-items-center tw-justify-center">
          <Icon
            name="bwi-spinner"
            className="bwi-spin bwi-2x tw-text-muted"
            ariaLabel={t("loading")}
          />
        </div>
      ) : (
        <AngularComponentHost
          component={InputPasswordComponent}
          inputs={inputs}
          outputs={outputs}
          onComponentRef={(instance) => {
            inputPassword.current = instance;
          }}
        />
      )}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// List page
// ---------------------------------------------------------------------------------------------

function StatusBadges({
  status,
  invitedVariant,
  approvedVariant,
}: {
  status: EmergencyAccessStatusType;
  invitedVariant?: "secondary";
  approvedVariant?: "success";
}) {
  const { t } = useI18n();
  return (
    <>
      {status === EmergencyAccessStatusType.Invited && (
        <Badge variant={invitedVariant}>{t("invited")}</Badge>
      )}
      {status === EmergencyAccessStatusType.Accepted && (
        <Badge variant="warning">{t("needsConfirmation")}</Badge>
      )}
      {status === EmergencyAccessStatusType.RecoveryInitiated && (
        <Badge variant="warning">{t("emergencyAccessRecoveryInitiated")}</Badge>
      )}
      {status === EmergencyAccessStatusType.RecoveryApproved && (
        <Badge variant={approvedVariant}>{t("emergencyAccessRecoveryApproved")}</Badge>
      )}
    </>
  );
}

function AccessLevelBadge({ type }: { type: EmergencyAccessType }) {
  const { t } = useI18n();
  return (
    <>
      {type === EmergencyAccessType.View && <Badge>{t("view")}</Badge>}
      {type === EmergencyAccessType.Takeover && <Badge>{t("takeover")}</Badge>}
    </>
  );
}

function OptionsMenu({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <MenuTrigger menu={<Menu>{children}</Menu>}>
      <IconButton
        type="button"
        icon="bwi-ellipsis-v"
        buttonType="primaryGhost"
        label={t("options")}
      />
    </MenuTrigger>
  );
}

function LoadingIcon() {
  const { t } = useI18n();
  return <Icon name="bwi-spinner" className="bwi-spin tw-text-muted" ariaLabel={t("loading")} />;
}

/** React port of `EmergencyAccessComponent` (`#/settings/emergency-access`). */
export function EmergencyAccessPage() {
  const { t } = useI18n();
  const emergencyAccess = useService(EmergencyAccessService);
  const log = useService(LogService);
  const organizations = useService(OrganizationService);
  const dialogs = useService(DialogService);
  const billing = useService(BillingAccountProfileStateService);
  const preferences = useService(OrganizationManagementPreferencesService);
  const toast = useService(ToastService);
  const api = useService(ApiService);
  const accounts = useService(AccountService);
  const config = useService(ConfigService);
  const navigate = useNavigate();

  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const showBreadcrumbs = useObservable(vfo1$, false);
  const canAccessPremium$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        switchMap((account) => billing.hasPremiumFromAnySource$(account!.id)),
      ),
    [accounts, billing],
  );
  // `| async` is null until the first emission, which keeps the invite button disabled.
  const canAccessPremium = useObservable<boolean | null>(canAccessPremium$, null);

  const [loaded, setLoaded] = useState(false);
  const [isOrganizationOwner, setIsOrganizationOwner] = useState(false);
  const [trustedContacts, setTrustedContacts] = useState<GranteeEmergencyAccess[] | undefined>();
  const [grantedContacts, setGrantedContacts] = useState<GrantorEmergencyAccess[] | undefined>();
  // Angular mutates the contact objects in place (status, splice); this re-renders after that.
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const actionPromise = useRef<Promise<unknown> | null>(null);

  const load = async () => {
    const trusted = await emergencyAccess.getEmergencyAccessTrusted();
    setTrustedContacts(trusted);
    const granted = await emergencyAccess.getEmergencyAccessGranted();
    setGrantedContacts(granted);
    setLoaded(true);
  };

  useEffect(() => {
    let current = true;
    void (async () => {
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const orgs = await firstValueFrom(organizations.organizations$(userId));
      if (!current) return;
      setIsOrganizationOwner(orgs.some((o) => o.isOwner));
      void load();
    })();
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const removeFrom = <T,>(list: T[] | undefined, item: T) => {
    const index = list?.indexOf(item) ?? -1;
    if (list && index > -1) list.splice(index, 1);
  };

  const remove = async (details: GranteeEmergencyAccess | GrantorEmergencyAccess) => {
    const confirmed = await dialogs.openSimpleDialog({
      title: userName(details) ?? "",
      content: { key: "removeUserConfirmation" },
      type: "warning",
    });
    if (!confirmed) return false;
    try {
      await emergencyAccess.delete(details.id);
      toast.showToast({
        variant: "success",
        title: null as never,
        message: t("removedUserId", userName(details)),
      });
      if (details instanceof GranteeEmergencyAccess) removeFrom(trustedContacts, details);
      else removeFrom(grantedContacts, details);
      rerender();
    } catch (e) {
      log.error(e);
    }
  };

  const edit = async (details: GranteeEmergencyAccess | null) => {
    const premium = await firstValueFrom(canAccessPremium$);
    const ref = dialogs.open<EmergencyAccessAddEditDialogResult, EmergencyAccessAddEditDialogData>(
      EmergencyAccessAddEditDialog,
      {
        data: {
          name: userName(details),
          emergencyAccessId: details?.id,
          readOnly: !premium,
        },
      },
    );
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (result === EmergencyAccessAddEditDialogResult.Saved) {
      await load();
    } else if (result === EmergencyAccessAddEditDialogResult.Deleted) {
      await remove(details!);
    }
  };

  const reinvite = async (contact: GranteeEmergencyAccess) => {
    if (actionPromise.current != null) return;
    actionPromise.current = emergencyAccess.reinvite(contact.id);
    await actionPromise.current;
    toast.showToast({
      variant: "success",
      title: null as never,
      message: t("hasBeenReinvited", contact.email),
    });
    actionPromise.current = null;
  };

  const confirm = async (contact: GranteeEmergencyAccess) => {
    const updateUser = () => {
      contact.status = EmergencyAccessStatusType.Confirmed;
      rerender();
    };
    if (actionPromise.current != null) return;

    const publicKeyResponse = await api.getUserPublicKey(contact.granteeId);
    const publicKey = Utils.fromB64ToArray(publicKeyResponse.publicKey);

    const autoConfirm = await firstValueFrom(preferences.autoConfirmFingerPrints.state$);
    if (autoConfirm == null || !autoConfirm) {
      const ref = dialogs.open<
        EmergencyAccessConfirmDialogResult,
        EmergencyAccessConfirmDialogData
      >(EmergencyAccessConfirmDialog, {
        data: {
          name: userName(contact),
          emergencyAccessId: contact.id,
          userId: contact?.granteeId,
          publicKey,
        },
      });
      const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
      if (result === EmergencyAccessConfirmDialogResult.Confirmed) {
        const activeUserId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
        await emergencyAccess.confirm(contact.id, contact.granteeId, publicKey, activeUserId);
        updateUser();
        toast.showToast({
          variant: "success",
          title: null as never,
          message: t("hasBeenConfirmed", userName(contact)),
        });
      }
      return;
    }

    const activeUserId = await firstValueFrom(accounts.activeAccount$.pipe(map((a) => a?.id)));
    actionPromise.current = emergencyAccess.confirm(
      contact.id,
      contact.granteeId,
      publicKey,
      activeUserId!,
    );
    await actionPromise.current;
    updateUser();
    toast.showToast({
      variant: "success",
      title: null as never,
      message: t("hasBeenConfirmed", userName(contact)),
    });
    actionPromise.current = null;
  };

  const requestAccess = async (details: GrantorEmergencyAccess) => {
    const confirmed = await dialogs.openSimpleDialog({
      title: userName(details) ?? "",
      content: {
        key: "requestAccessConfirmation",
        placeholders: [details.waitTimeDays.toString()],
      },
      acceptButtonText: { key: "requestAccess" },
      type: "warning",
    });
    if (!confirmed) return false;
    await emergencyAccess.requestAccess(details.id);
    details.status = EmergencyAccessStatusType.RecoveryInitiated;
    rerender();
    toast.showToast({
      variant: "success",
      title: null as never,
      message: t("requestSent", userName(details)),
    });
  };

  const approve = async (details: GranteeEmergencyAccess) => {
    const type = t(details.type === EmergencyAccessType.View ? "view" : "takeover");
    const confirmed = await dialogs.openSimpleDialog({
      title: userName(details) ?? "",
      content: {
        key: "approveAccessConfirmation",
        placeholders: [userName(details) ?? "", type],
      },
      acceptButtonText: { key: "approve" },
      type: "warning",
    });
    if (!confirmed) return false;
    await emergencyAccess.approve(details.id);
    details.status = EmergencyAccessStatusType.RecoveryApproved;
    rerender();
    toast.showToast({
      variant: "success",
      title: null as never,
      message: t("emergencyApproved", userName(details)),
    });
  };

  const reject = async (details: GranteeEmergencyAccess) => {
    await emergencyAccess.reject(details.id);
    details.status = EmergencyAccessStatusType.Confirmed;
    rerender();
    toast.showToast({
      variant: "success",
      title: null as never,
      message: t("emergencyRejected", userName(details)),
    });
  };

  const takeover = async (details: GrantorEmergencyAccess) => {
    if (!details || !details.email || !details.id) {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("grantorDetailsNotFound"),
      });
      log.error("Grantor details not found when attempting emergency access takeover");
      return;
    }
    const grantorName = userName(details);
    const ref = dialogs.open<
      EmergencyAccessTakeoverDialogResultType,
      EmergencyAccessTakeoverDialogData
    >(EmergencyAccessTakeoverDialog, {
      data: { grantorName, grantorEmail: details.email, emergencyAccessId: details.id },
    });
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (result === EmergencyAccessTakeoverDialogResultType.Done) {
      toast.showToast({
        variant: "success",
        title: "",
        message: t("passwordResetFor", grantorName),
      });
    }
  };

  const breadcrumbs = showBreadcrumbs ? (
    <Breadcrumbs>
      <Breadcrumb icon="bwi-cog" onClick={(): void => void navigate("/settings")}>
        {t("settings")}
      </Breadcrumb>
      <Breadcrumb active>{t("emergencyAccess")}</Breadcrumb>
    </Breadcrumbs>
  ) : undefined;

  const header = (
    <tr>
      <TableHeaderCell>{t("name")}</TableHeaderCell>
      <TableHeaderCell>{t("accessLevel")}</TableHeaderCell>
      <TableHeaderCell className="tw-text-right">{t("options")}</TableHeaderCell>
    </tr>
  );

  return (
    <>
      <WebHeader title={t("emergencyAccess")} breadcrumbs={breadcrumbs} />
      <Container>
        <Section>
          <Typography as="p" variant="body1">
            <span className="tw-text-main">{t("emergencyAccessDesc")}</span>{" "}
            <Link
              href="https://bitwarden.com/help/emergency-access/"
              target="_blank"
              rel="noreferrer"
            >
              {t("learnMoreAboutEmergencyAccess")}
            </Link>
          </Typography>
          {isOrganizationOwner && (
            <Callout type="warning" title={t("warning")}>
              {t("emergencyAccessOwnerWarning")}
            </Callout>
          )}
        </Section>

        <Section>
          <div className="tw-flex tw-items-center tw-gap-2 tw-mb-2">
            <Typography as="h2" variant="h2" noMargin className="tw-mb-0">
              {t("trustedEmergencyContacts")}
            </Typography>
            <AngularComponentHost component={PremiumBadgeComponent} />
            <div className="tw-ml-auto tw-flex">
              <Button
                type="button"
                buttonType="primary"
                action={() => edit(null)}
                disabled={!canAccessPremium}
              >
                <Icon name="bwi-plus" className="bwi-fw" />
                {t("addEmergencyContact")}
              </Button>
            </div>
          </div>
          {trustedContacts && trustedContacts.length > 0 ? (
            <Table header={header}>
              {trustedContacts.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="tw-flex tw-items-center tw-gap-4">
                    <Avatar
                      text={userName(c) ?? undefined}
                      id={c.granteeId}
                      color={c.avatarColor}
                    />
                    <span className="tw-inline-flex tw-gap-2">
                      <Link
                        href="#"
                        onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                          event.preventDefault();
                          event.stopPropagation();
                          void edit(c);
                        }}
                      >
                        {c.email}
                      </Link>
                      <StatusBadges status={c.status} invitedVariant="secondary" />
                      {c.name && <small className="tw-text-muted tw-block">{c.name}</small>}
                    </span>
                  </TableCell>
                  <TableCell>
                    <AccessLevelBadge type={c.type} />
                  </TableCell>
                  <TableCell className="tw-text-right">
                    <OptionsMenu>
                      {c.status === EmergencyAccessStatusType.Invited && (
                        <MenuItem onClick={(): void => void reinvite(c)}>
                          <Icon name="bwi-envelope" className="bwi-fw" />
                          {t("resendInvitation")}
                        </MenuItem>
                      )}
                      {c.status === EmergencyAccessStatusType.Accepted && (
                        <MenuItem onClick={(): void => void confirm(c)}>
                          <Icon name="bwi-check" className="bwi-fw" />
                          {t("confirm")}
                        </MenuItem>
                      )}
                      {c.status === EmergencyAccessStatusType.RecoveryInitiated && (
                        <MenuItem onClick={(): void => void approve(c)}>
                          <Icon name="bwi-check" className="bwi-fw" />
                          {t("approve")}
                        </MenuItem>
                      )}
                      {(c.status === EmergencyAccessStatusType.RecoveryInitiated ||
                        c.status === EmergencyAccessStatusType.RecoveryApproved) && (
                        <MenuItem onClick={(): void => void reject(c)}>
                          <Icon name="bwi-close" className="bwi-fw" />
                          {t("reject")}
                        </MenuItem>
                      )}
                      <MenuItem onClick={(): void => void remove(c)}>
                        <Icon name="bwi-close" className="bwi-fw" />
                        {t("remove")}
                      </MenuItem>
                    </OptionsMenu>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          ) : loaded ? (
            <Typography as="p" variant="body1" className="tw-mt-2">
              {t("noTrustedContacts")}
            </Typography>
          ) : (
            <LoadingIcon />
          )}
        </Section>

        <Section>
          <Typography as="h2" variant="h2">
            {t("designatedEmergencyContacts")}
          </Typography>
          {grantedContacts && grantedContacts.length > 0 ? (
            <Table header={header}>
              {grantedContacts.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="tw-flex tw-items-center tw-gap-4">
                    <Avatar
                      text={userName(c) ?? undefined}
                      id={c.grantorId}
                      color={c.avatarColor}
                    />
                    <span className="tw-inline-flex tw-gap-2">
                      <span>{c.email}</span>
                      <StatusBadges status={c.status} approvedVariant="success" />
                      {c.name && <small className="tw-text-muted tw-block">{c.name}</small>}
                    </span>
                  </TableCell>
                  <TableCell>
                    <AccessLevelBadge type={c.type} />
                  </TableCell>
                  <TableCell className="tw-text-right">
                    <OptionsMenu>
                      {c.status === EmergencyAccessStatusType.Confirmed && (
                        <MenuItem onClick={(): void => void requestAccess(c)}>
                          <Icon name="bwi-envelope" className="bwi-fw" />
                          {t("requestAccess")}
                        </MenuItem>
                      )}
                      {c.status === EmergencyAccessStatusType.RecoveryApproved &&
                        c.type === EmergencyAccessType.Takeover && (
                          <MenuItem onClick={(): void => void takeover(c)}>
                            <Icon name="bwi-key" className="bwi-fw" />
                            {t("takeover")}
                          </MenuItem>
                        )}
                      {c.status === EmergencyAccessStatusType.RecoveryApproved &&
                        c.type === EmergencyAccessType.View && (
                          <MenuItem
                            onClick={(): void =>
                              void navigate(`/settings/emergency-access/${c.id}`)
                            }
                          >
                            <Icon name="bwi-eye" className="bwi-fw" />
                            {t("view")}
                          </MenuItem>
                        )}
                      <MenuItem onClick={(): void => void remove(c)}>
                        <Icon name="bwi-close" className="bwi-fw" />
                        {t("remove")}
                      </MenuItem>
                    </OptionsMenu>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          ) : loaded ? (
            <Typography as="p" variant="body1">
              {t("noGrantedAccess")}
            </Typography>
          ) : (
            <LoadingIcon />
          )}
        </Section>
      </Container>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// View page and view dialog
// ---------------------------------------------------------------------------------------------

/** Stubbed class, premium upgrade is not applicable for emergency viewing. */
class PremiumUpgradePromptNoop implements PremiumUpgradePromptService {
  readonly upgradeConfirmed$: Observable<boolean> = EMPTY;
  async promptForPremium() {
    return Promise.resolve();
  }
}

export interface EmergencyViewDialogParams {
  cipher: CipherView;
  emergencyAccessId: EmergencyAccessId;
}

/** `EmergencyViewDialogComponent.updateTitle`. */
export function emergencyViewTitleKey(type: CipherType, newItemTypesEnabled?: boolean) {
  switch (type) {
    case CipherType.Login:
      return "viewItemHeaderLogin";
    case CipherType.Card:
      return "viewItemHeaderCard";
    case CipherType.Identity:
      return "viewItemHeaderIdentity";
    case CipherType.SecureNote:
      return newItemTypesEnabled ? "viewItemHeaderSecureNote" : "viewItemHeaderNote";
    case CipherType.SshKey:
      return "viewItemHeaderSshKey";
    case CipherType.BankAccount:
      return "viewItemHeaderBankAccount";
    case CipherType.Passport:
      return "viewItemHeaderPassport";
    case CipherType.DriversLicense:
      return "viewItemHeaderLicense";
    default:
      return null;
  }
}

/**
 * React port of `EmergencyViewDialogComponent`. `app-cipher-view` stays Angular (u29), with the
 * dialog's own `ViewPasswordHistoryService` / `PremiumUpgradePromptService` providers.
 */
export function EmergencyViewDialog() {
  const { t } = useI18n();
  const params = useDialogData<EmergencyViewDialogParams>();
  const ref = useDialogRef();
  const config = useService(ConfigService);
  const injector = useService(Injector);
  const newItemTypes$ = useMemo(
    () => config.getFeatureFlag$(FeatureFlag.PM32009NewItemTypes),
    [config],
  );
  // The constructor sets the title before the flag emits, as `updateTitle()` with no argument.
  const newItemTypesEnabled = useObservable<boolean | undefined>(newItemTypes$, undefined);
  const titleKey = emergencyViewTitleKey(params.cipher.type, newItemTypesEnabled);

  const elementInjector = useMemo(
    () =>
      Injector.create({
        parent: injector,
        providers: [
          {
            provide: ViewPasswordHistoryService,
            useClass: VaultViewPasswordHistoryService,
            deps: [AngularDialogService],
          },
          { provide: PremiumUpgradePromptService, useClass: PremiumUpgradePromptNoop, deps: [] },
        ],
      }),
    [injector],
  );
  const inputs = useMemo(
    () => ({ emergencyAccessId: params.emergencyAccessId, cipher: params.cipher }),
    [params],
  );

  return (
    <Dialog
      size="large"
      background="alt"
      title={titleKey ? t(titleKey) : ""}
      footer={
        <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
          {t("cancel")}
        </Button>
      }
    >
      <AngularComponentHost
        component={CipherViewComponent}
        inputs={inputs}
        elementInjector={elementInjector}
      />
    </Dialog>
  );
}

/** React port of `EmergencyAccessViewComponent` (`#/settings/emergency-access/:id`). */
export function EmergencyAccessViewPage() {
  const { t } = useI18n();
  const { id } = useParams();
  const navigate = useNavigate();
  const emergencyAccess = useService(EmergencyAccessService);
  const dialogs = useService(DialogService);
  const accounts = useService(AccountService);
  const config = useService(ConfigService);
  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1 = useObservable(vfo1$, false);
  const [ciphers, setCiphers] = useState<CipherView[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let current = true;
    if (id == null) {
      void navigate("/settings/emergency-access");
      return;
    }
    void (async () => {
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const result = await emergencyAccess.getViewOnlyCiphers(id, userId);
      if (!current) return;
      setCiphers(result);
      setLoaded(true);
    })();
    return () => {
      current = false;
    };
  }, [accounts, emergencyAccess, id, navigate]);

  const selectCipher = (cipher: CipherView) => {
    dialogs.open<unknown, EmergencyViewDialogParams>(EmergencyViewDialog, {
      data: { cipher, emergencyAccessId: id as EmergencyAccessId },
    });
  };

  return (
    <>
      {vfo1 ? (
        <WebHeader
          title={t("vault")}
          breadcrumbs={
            <Breadcrumbs>
              <Breadcrumb icon="bwi-cog" onClick={(): void => void navigate("/settings")}>
                {t("settings")}
              </Breadcrumb>
              <Breadcrumb onClick={(): void => void navigate("/settings/emergency-access")}>
                {t("emergencyAccess")}
              </Breadcrumb>
              <Breadcrumb active>{t("vault")}</Breadcrumb>
            </Breadcrumbs>
          }
        />
      ) : (
        <Typography as="h1" variant="h1">
          {t("vault")}
        </Typography>
      )}
      <div className="tw-mt-6">
        {ciphers.length > 0 && (
          <Table>
            {ciphers.map((cipher) => (
              <TableRow key={cipher.id}>
                <TableCell>
                  <AngularComponentHost component={VaultIconComponent} inputs={{ cipher }} />
                </TableCell>
                <TableCell className="tw-w-full">
                  <Link
                    href="#"
                    title={t("editItem")}
                    onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                      event.preventDefault();
                      event.stopPropagation();
                      selectCipher(cipher);
                    }}
                  >
                    {cipher.name}
                  </Link>
                  {cipher.organizationId && (
                    <span onClick={(event) => event.stopPropagation()}>
                      <Icon
                        name={vfo1Icon("bwi-collection-shared", vfo1) as never}
                        className="tw-ml-1"
                        ariaLabel={t("shared")}
                      />
                    </span>
                  )}
                  {cipher.hasAttachments && (
                    <span onClick={(event) => event.stopPropagation()}>
                      <Icon name="bwi-paperclip" className="tw-ml-1" ariaLabel={t("attachments")} />
                    </span>
                  )}
                  <br />
                  <small className="tw-text-xs">{cipher.subTitle}</small>
                </TableCell>
              </TableRow>
            ))}
          </Table>
        )}
        {!loaded && <LoadingIcon />}
      </div>
    </>
  );
}
