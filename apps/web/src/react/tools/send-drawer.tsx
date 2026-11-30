import {
  ChangeEvent,
  useEffect,
  useId,
  useEffectEvent,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { combineLatest, filter, firstValueFrom, lastValueFrom, map, of, switchMap } from "rxjs";

import { ActiveSendIcon } from "@bitwarden/assets/svg";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import {
  asDatePreset,
  isDatePreset,
  SendDeletionDatePreset,
} from "@bitwarden/common/tools/models/send-deletion-date-preset";
import { SendDisabledReason } from "@bitwarden/common/tools/models/send-disabled-reason";
import { WhoCanAccessType } from "@bitwarden/common/tools/models/send-who-can-access-type";
import { SendView } from "@bitwarden/common/tools/send/models/view/send.view";
import { SendApiService } from "@bitwarden/common/tools/send/services/send-api.service.abstraction";
import { MAX_SDK_FILE_SEND_SIZE_BYTES } from "@bitwarden/common/tools/send/services/send-sdk-api.service";
import { AuthType } from "@bitwarden/common/tools/send/types/auth-type";
import { SendType } from "@bitwarden/common/tools/send/types/send-type";
import { I18nKeyOrLiteral } from "@bitwarden/common/tools/types";
import { isI18nKey } from "@bitwarden/common/tools/util";
import {
  BitForm,
  Button,
  Callout,
  Card,
  Checkbox,
  ColorPassword,
  Dialog,
  DialogService,
  FileUpload,
  FormControl,
  FormField,
  IconButton,
  Input,
  PasswordInputToggle,
  Section,
  SectionHeader,
  Select,
  SelectOption,
  SimpleDialog,
  Svg,
  ToastService,
  Toggle,
  ToggleGroup,
  Typography,
  useBitField,
  useBitForm,
  useCopyClick,
  useDialogData,
  useDialogRef,
  ValidatorFn,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";
import {
  AlgorithmMetadata,
  CredentialGeneratorService,
  GeneratedCredential,
} from "@bitwarden/generator-core";
import { GeneratorHistoryService } from "@bitwarden/generator-history";
import { SendItemDialogResult } from "@bitwarden/send-ui/add-edit/send-item-dialog-result";
import { SendFormConfig } from "@bitwarden/send-ui/send-form/abstractions/send-form-config.service";
import { SendPolicyService } from "@bitwarden/send-ui/services/send-policy.service";

import { generateOnce } from "./generate-once";
import { GeneratorSettings } from "./generator-settings";
import { SendFormStore } from "./send-form-store";

function translate(value: I18nKeyOrLiteral, i18n: I18nService): string {
  return isI18nKey(value) ? i18n.t(value) : value.literal;
}

const MASKED_PASSWORD = "************";

const sendAuthTypes = Object.freeze([
  { nameKey: "noAuth", value: AuthType.None },
  { nameKey: "specificPeople", value: AuthType.Email },
  { nameKey: "anyOneWithPassword", value: AuthType.Password },
] as const);

export type SendDrawerData = {
  formConfig: SendFormConfig;
  store: SendFormStore;
};

type SendFormValues = {
  name: string;
  selectedDeletionDatePreset: SendDeletionDatePreset | string;
  authType: AuthType;
  password: string | null;
  emails: string | null;
  text: string;
  hidden: boolean;
  file: File | null;
  maxAccessCount: string;
  accessCount: number | null;
  notes: string | null;
  hideEmail: boolean | null;
};

function useStore(store: SendFormStore) {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}

/** Angular `DatePipe` with the `short` format. */
function formatShortDate(date: Date | null | undefined, locale: string) {
  if (date == null) return "";
  return new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }).format(
    new Date(date),
  );
}

function formattedDeletionDate(selected: SendDeletionDatePreset | string): string {
  const now = new Date();
  if (typeof selected === "string") {
    return selected;
  }
  const preset = asDatePreset(selected);
  if (!isDatePreset(preset)) {
    return new Date(now).toString();
  }
  const milliseconds = now.setTime(now.getTime() + preset * 60 * 60 * 1000);
  return new Date(milliseconds).toString();
}

function isIntegerValidator(i18n: I18nService): ValidatorFn {
  return ({ value }) => {
    if (value == null || value == "") {
      return null;
    }
    const numVal = Number.parseFloat(value);
    if (isNaN(numVal)) {
      return { numberValidation: { message: i18n.t("numericInputError") } };
    }
    if (numVal !== Number.parseInt(value)) {
      return { numberValidation: { message: i18n.t("integerInputError") } };
    }
    return null;
  };
}

function emailsMaxLengthValidator(i18n: I18nService): ValidatorFn {
  return ({ value }) =>
    typeof value !== "string" || value.length < 2500
      ? null
      : { emailsMaxLength: { message: i18n.t("sendEmailsCharacterLimitReached") } };
}

function emailListValidator(i18n: I18nService, allowedDomains: string[] | null): ValidatorFn {
  return ({ value }) => {
    if (!value) {
      return null;
    }
    const nonEmptyEmails = String(value)
      .split(",")
      .map((e) => e.trim())
      .filter((e) => e.length > 0);
    if (nonEmptyEmails.length === 0) {
      return { required: true };
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (nonEmptyEmails.some((e) => !emailRegex.test(e))) {
      return { multipleEmails: true };
    }
    if (allowedDomains && allowedDomains.length > 0) {
      const disallowed = nonEmptyEmails.some(
        (email) => !allowedDomains.includes(email.split("@")[1]?.toLowerCase()),
      );
      if (disallowed) {
        return {
          domainNotAllowed: {
            value,
            domains: allowedDomains.join(", "),
            message: i18n.t("domainNotAllowed", allowedDomains.join(", ")),
          },
        };
      }
    }
    return null;
  };
}

/** React port of `tools-send-form` with its details, text, file and options sections. */
function SendFormFields({
  formId,
  store,
  editing,
  onCreated,
  onUpdated,
  onOpenGenerator,
  onSubmitting,
}: {
  formId: string;
  store: SendFormStore;
  editing: boolean;
  onCreated: (send: SendView) => void;
  onUpdated: (send: SendView) => void;
  onOpenGenerator: () => void;
  onSubmitting: (submitting: boolean) => void;
}) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const toast = useService(ToastService);
  const environment = useService(EnvironmentService);
  const accounts = useService(AccountService);
  const billing = useService(BillingAccountProfileStateService);
  const policy = useService(SendPolicyService);
  const organizations = useService(OrganizationService);
  const configService = useService(ConfigService);
  const validation = useService(ValidationService);
  const log = useService(LogService);
  const snapshot = useStore(store);
  const config = snapshot.config as SendFormConfig;
  const original = snapshot.originalSendView;
  const [initial] = useState(() => snapshot.updatedSendView as SendView);
  const originalHadPassword = original?.password != null;
  const sendsAllowed = config.areSendsAllowed;

  const env = useObservable(environment.environment$, null);
  const sendLink = `${env?.getSendUrl()}${original?.accessId}/${original?.urlB64Key}`;
  const copySendLink = useCopyClick({
    value: sendLink,
    valueLabel: t("sendLink"),
    showToast: true,
  });
  const hidingEmailDisabled = useObservable(policy.disableHideEmail$, false);
  const allowedDomains = useObservable(policy.allowedDomains$, null);
  const policyAllowedDomains = allowedDomains && allowedDomains.length > 0 ? allowedDomains : null;
  const useSdkSendsApi = useObservable(
    useMemo(() => configService.getFeatureFlag$(FeatureFlag.Pm30110SdkSendsApi), [configService]),
    false,
  );
  const deletionPolicy$ = useMemo(
    () =>
      combineLatest([
        policy.deletionDatePolicyInfo$,
        accounts.activeAccount$.pipe(
          getUserId,
          switchMap((userId) => organizations.organizations$(userId)),
        ),
      ]),
    [accounts, organizations, policy],
  );
  const deletionPolicy = useObservable(deletionPolicy$, null);
  const deletionHoursOrgName =
    deletionPolicy?.[0]?.deletionHours != null
      ? (deletionPolicy[1].find((o) => o.id === deletionPolicy[0]?.orgId)?.name ?? null)
      : null;
  const deletionLockedByPolicy = deletionPolicy?.[0]?.deletionHours != null;

  const availableAuthTypes$ = useMemo(
    () =>
      combineLatest([
        accounts.activeAccount$.pipe(
          switchMap((account) =>
            account ? billing.hasPremiumFromAnySource$(account.id) : of(false),
          ),
        ),
        policy.whoCanAccess$,
      ]).pipe(
        map(([hasPremium, whoCanAccess]) => {
          const anyAllowed = whoCanAccess === WhoCanAccessType.Any || whoCanAccess === null;
          const originalView = store.originalSendView();
          const includeEmail =
            hasPremium &&
            (whoCanAccess === WhoCanAccessType.SpecificPeople ||
              anyAllowed ||
              originalView?.authType === AuthType.Email);
          const includePassword =
            (whoCanAccess === WhoCanAccessType.PasswordProtected ||
              anyAllowed ||
              originalView?.authType === AuthType.Password) &&
            originalView?.type !== SendType.Item;
          const includeAny =
            (anyAllowed || originalView?.authType === AuthType.None) &&
            originalView?.type !== SendType.Item;
          return sendAuthTypes.filter(
            (at) =>
              (includeEmail && at.value === AuthType.Email) ||
              (includePassword && at.value === AuthType.Password) ||
              (includeAny && at.value === AuthType.None),
          );
        }),
      ),
    [accounts, billing, policy, store],
  );
  const availableAuthTypes = useObservable(availableAuthTypes$, []);

  const [passwordRemoved, setPasswordRemoved] = useState(false);
  const [datePresetOptions] = useState(() => {
    const options: { label: string; value: SendDeletionDatePreset | string }[] = [
      { label: t("oneHour"), value: SendDeletionDatePreset.OneHour },
      { label: t("oneDay"), value: SendDeletionDatePreset.OneDay },
      { label: t("days", "2"), value: SendDeletionDatePreset.TwoDays },
      { label: t("days", "3"), value: SendDeletionDatePreset.ThreeDays },
      { label: t("days", "7"), value: SendDeletionDatePreset.SevenDays },
      { label: t("days", "14"), value: SendDeletionDatePreset.FourteenDays },
      { label: t("days", "30"), value: SendDeletionDatePreset.ThirtyDays },
    ];
    if (initial.deletionDate && config.mode !== "add") {
      options.unshift({
        label: formatShortDate(initial.deletionDate, i18n.translationLocale),
        value: initial.deletionDate.toString(),
      });
    }
    return options;
  });

  const form = useBitForm<SendFormValues>({
    mode: "all",
    defaultValues: {
      name: initial.name ?? "",
      selectedDeletionDatePreset:
        initial.deletionDate?.toString() ?? SendDeletionDatePreset.SevenDays,
      authType: initial.authType ?? AuthType.None,
      password: originalHadPassword ? MASKED_PASSWORD : null,
      emails: initial.emails?.join(", ") ?? null,
      text: initial.text?.text ?? "",
      hidden: initial.text?.hidden ?? false,
      file: null,
      maxAccessCount: initial.maxAccessCount?.toString() ?? "",
      accessCount: initial.accessCount ?? null,
      notes: initial.notes ?? null,
      hideEmail: initial.hideEmail ?? null,
    },
  });
  const authType = form.watch("authType");
  const passwordDisabled = !sendsAllowed || (editing && originalHadPassword);
  const textDisabled = !editing || !sendsAllowed;

  const touch = (onBlur: () => void) => () => {
    onBlur();
    store.markAsTouched();
  };
  const name = useBitField({
    control: form.control,
    name: "name",
    validators: [Validators.required],
    disabled: !sendsAllowed,
  });
  const deletion = useBitField({
    control: form.control,
    name: "selectedDeletionDatePreset",
    validators: [Validators.required],
    disabled: !sendsAllowed || deletionLockedByPolicy,
  });
  const auth = useBitField({ control: form.control, name: "authType", disabled: !sendsAllowed });
  const password = useBitField({
    control: form.control,
    name: "password",
    validators: authType === AuthType.Password ? [Validators.required] : [],
    disabled: passwordDisabled,
  });
  const emails = useBitField({
    control: form.control,
    name: "emails",
    validators:
      authType === AuthType.Email
        ? [
            Validators.required,
            emailsMaxLengthValidator(i18n),
            emailListValidator(i18n, policyAllowedDomains),
          ]
        : [],
    disabled: !sendsAllowed,
  });
  const text = useBitField({
    control: form.control,
    name: "text",
    validators: config.sendType === SendType.Text ? [Validators.required] : [],
    disabled: !sendsAllowed || config.sendType !== SendType.Text,
  });
  const hidden = useBitField({
    control: form.control,
    name: "hidden",
    disabled: textDisabled || config.sendType !== SendType.Text,
  });
  const file = useBitField({
    control: form.control,
    name: "file",
    validators: config.sendType === SendType.File ? [Validators.required] : [],
    disabled: !sendsAllowed || config.mode === "edit" || config.sendType !== SendType.File,
  });
  const maxAccessCount = useBitField({
    control: form.control,
    name: "maxAccessCount",
    validators: [isIntegerValidator(i18n), Validators.min(1)],
  });
  const notes = useBitField({ control: form.control, name: "notes" });
  const hideEmail = useBitField({ control: form.control, name: "hideEmail", disabled: !editing });

  // `sendDetailsForm.valueChanges`: disabled controls are left out of `value`.
  const patchDetails = () => {
    const value = form.getValues();
    const passwordValue = passwordDisabled ? null : value.password;
    store.patchSend((send) =>
      Object.assign(send, {
        name: sendsAllowed ? value.name : undefined,
        deletionDate: new Date(formattedDeletionDate(value.selectedDeletionDatePreset)),
        expirationDate: new Date(formattedDeletionDate(value.selectedDeletionDatePreset)),
        password: Utils.isNullOrWhitespace(passwordValue) ? null : passwordValue,
        authType: sendsAllowed ? value.authType : undefined,
        emails:
          sendsAllowed && value.emails
            ? value.emails
                .split(",")
                .map((e) => e.trim())
                .filter((e) => e.length > 0)
            : [],
      } as unknown as SendView),
    );
  };
  // `sendTextDetailsForm` / `sendOptionsForm` patch from `getRawValue()`.
  const patchText = () => {
    const value = form.getValues();
    store.patchSend((send) =>
      Object.assign(send, { text: { text: value.text, hidden: value.hidden } }),
    );
  };
  const patchOptions = () => {
    const value = form.getValues();
    store.patchSend((send) =>
      Object.assign(send, {
        maxAccessCount:
          value.maxAccessCount == null || value.maxAccessCount === ""
            ? null
            : Number(value.maxAccessCount),
        accessCount: value.accessCount,
        hideEmail: value.hideEmail,
        notes: value.notes,
      }),
    );
  };
  const setDetail = <K extends keyof SendFormValues>(key: K, value: SendFormValues[K]) => {
    form.setValue(key, value as never, { shouldValidate: true });
    patchDetails();
  };

  const applyAuthType = (type: AuthType) => {
    if (type === AuthType.Password) {
      form.setValue("emails", null);
      if (originalHadPassword) {
        form.setValue("password", MASKED_PASSWORD);
      }
    } else if (type === AuthType.Email) {
      form.setValue("password", null);
    } else {
      form.setValue("emails", null);
      form.setValue("password", null);
    }
  };

  // Angular's policy subscription patches (add mode) and enables/disables the deletion date,
  // which emits `valueChanges` once the policy is known.
  useEffect(() => {
    if (!deletionPolicy) return;
    if (config.mode === "add") {
      form.setValue(
        "selectedDeletionDatePreset",
        deletionPolicy[0]?.deletionHours ?? SendDeletionDatePreset.SevenDays,
      );
    }
    patchDetails();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deletionPolicy]);

  // View mode always shows the saved Send (`initializeFormFromOriginal` and the child effects).
  useEffect(() => {
    if (editing || !original) return;
    form.setValue("name", original.name);
    form.setValue("selectedDeletionDatePreset", original.deletionDate.toString());
    form.setValue("password", original.password != null ? MASKED_PASSWORD : null);
    form.setValue("authType", original.authType);
    form.setValue("emails", original.emails?.join(", ") ?? null);
    form.setValue("text", original.text?.text || "");
    form.setValue("hidden", original.text?.hidden || false);
    form.setValue("maxAccessCount", original.maxAccessCount?.toString() ?? "");
    form.setValue("accessCount", original.accessCount);
    form.setValue("hideEmail", original.hideEmail);
    form.setValue("notes", original.notes);
    patchDetails();
    if (config.sendType === SendType.Text) patchText();
    patchOptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, original]);

  useEffect(() => {
    applyAuthType(form.getValues("authType"));
    return store.attachForm({
      invalid: async () => !(await form.trigger()),
      markAllAsTouched: () => {
        form.markAllAsTouched();
        store.markAsTouched();
      },
      setGeneratedPassword: (value) => setDetail("password", value),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    onSubmitting(true);
    try {
      const sendView = await store.submitSendForm();
      if (!sendView) return;
      if (config.mode === "add") {
        onCreated(sendView);
        return;
      }
      toast.showToast({ variant: "success", message: t("editedItem") });
      onUpdated(sendView);
    } catch (error) {
      // `bitSubmit` reports failures through ValidationService.
      validation.showError(error);
      log.error(error);
    } finally {
      onSubmitting(false);
    }
  };

  const viewsLeft = String((original?.maxAccessCount ?? 0) - (original?.accessCount ?? 0));
  const maxAccessCountVisible = editing || original?.maxAccessCount != null;
  const hideEmailVisible = !hidingEmailDisabled && (editing || !!original?.hideEmail);
  const privateNoteVisible = editing || (original?.notes?.length ?? 0) > 0;
  const authHintKey =
    authType === AuthType.Password
      ? "sendPasswordHelperText"
      : authType === AuthType.Email
        ? "emailVerificationDesc"
        : "";

  return (
    <BitForm
      form={form}
      id={formId}
      onSubmit={submit}
      className={editing ? "" : "[&_[bitfieldcontainer]]:!tw-transition-none"}
    >
      {!original?.disabled && !editing && (
        <Card>
          <Typography variant="h4">{t("sendLink")}</Typography>
          <Typography
            variant="body2"
            className="tw-text-muted tw-mt-2 tw-mb-4 tw-truncate"
            aria-hidden="true"
          >
            {sendLink}
          </Typography>
          <Button
            className="tw-w-full"
            type="button"
            buttonType="primary"
            startIcon="bwi-clone"
            onClick={copySendLink}
          >
            {t("copy")}
          </Button>
        </Card>
      )}
      <Section disableMargin>
        <SectionHeader className="tw-mt-2">
          <Typography variant="h6" as="h2">
            {t("sendDetails")}
          </Typography>
        </SectionHeader>
        <Card>
          <FormField
            readOnly={!editing}
            label={`Send ${t("name").toLowerCase()}`}
            control={name.control}
          >
            <Input
              type="text"
              {...name.field}
              value={name.field.value ?? ""}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setDetail("name", event.currentTarget.value)
              }
              onBlur={touch(name.field.onBlur)}
              readOnly={!editing}
            />
          </FormField>

          {config.sendType === SendType.Text && (
            <Section disableMargin>
              <FormField
                readOnly={textDisabled}
                label={t("sendTypeTextToShare")}
                control={text.control}
              >
                <Input
                  as="textarea"
                  id="text"
                  rows={3}
                  value={text.field.value}
                  disabled={text.field.disabled}
                  onChange={(event) => {
                    form.setValue("text", event.currentTarget.value, { shouldValidate: true });
                    patchText();
                  }}
                  onBlur={touch(text.field.onBlur)}
                  readOnly={textDisabled}
                />
              </FormField>
              {(editing || config.originalSend?.text?.hidden) && (
                <FormControl label={t("hideTextByDefault")}>
                  <Checkbox
                    control={hidden.control}
                    checked={!!hidden.field.value}
                    disabled={hidden.field.disabled}
                    onChange={(event) => {
                      form.setValue("hidden", event.currentTarget.checked);
                      patchText();
                    }}
                    onBlur={touch(hidden.field.onBlur)}
                  />
                </FormControl>
              )}
            </Section>
          )}

          {config.sendType === SendType.File && (
            <Section>
              {config.mode === "edit" ? (
                <div
                  className={
                    !editing
                      ? "tw-border-secondary-300/50 tw-border-b tw-border-0 tw-border-solid tw-pb-[2px]"
                      : ""
                  }
                >
                  <Typography variant="body2" className="tw-text-muted">
                    {t("file")}
                  </Typography>
                  <div className="tw-text-wrap tw-break-all" data-testid="file-name">
                    {original?.file?.fileName}
                  </div>
                  <div data-testid="file-size" className="tw-text-muted">
                    {original?.file?.sizeName}
                  </div>
                </div>
              ) : (
                <FileUpload
                  label={t("fileToShare")}
                  hint={t("maxFileSize")}
                  value={file.field.value}
                  control={file.control}
                  disabled={file.field.disabled}
                  onBlur={touch(file.field.onBlur)}
                  onChange={(value) => {
                    if (!value) {
                      form.setValue("file", null, { shouldValidate: true });
                      return;
                    }
                    if (useSdkSendsApi && value.size > MAX_SDK_FILE_SEND_SIZE_BYTES) {
                      toast.showToast({ variant: "error", message: t("maxFileSize") });
                      form.setValue("file", null, { shouldValidate: true });
                      return;
                    }
                    form.setValue("file", value, { shouldValidate: true });
                    store.setFile(value);
                  }}
                />
              )}
            </Section>
          )}

          <FormField
            readOnly={!editing}
            label={t("deletionDate")}
            // The view-mode input isn't bound to the form control, so it isn't marked required.
            control={editing ? deletion.control : undefined}
            hint={
              editing
                ? deletionHoursOrgName
                  ? t("sendDeletionDateSetByOrg", deletionHoursOrgName)
                  : t("deletionDateDescV2")
                : undefined
            }
          >
            {!editing ? (
              <Input
                type="text"
                value={formatShortDate(original?.deletionDate, i18n.translationLocale)}
                readOnly
              />
            ) : (
              <Select
                id="deletionDate"
                value={deletion.field.value}
                disabled={deletion.field.disabled}
                onChange={(value) => {
                  if (value != null) setDetail("selectedDeletionDatePreset", value);
                }}
                onBlur={touch(deletion.field.onBlur)}
              >
                {datePresetOptions.map((option) => (
                  <SelectOption key={option.label} value={option.value} label={option.label} />
                ))}
              </Select>
            )}
          </FormField>

          <FormField
            readOnly={!editing}
            label={t("whoCanView")}
            control={auth.control}
            disableMargin={authType === AuthType.None}
            hidden={availableAuthTypes.length === 1}
            hint={editing && authHintKey !== "" ? t(authHintKey) : undefined}
          >
            {!editing ? (
              <Input
                type="text"
                value={t(
                  sendAuthTypes.find((a) => a.value === original?.authType)?.nameKey ?? "unknown",
                )}
                readOnly
              />
            ) : (
              <Select
                value={auth.field.value}
                disabled={auth.field.disabled}
                onChange={(value) => {
                  if (value == null) return;
                  form.setValue("authType", value);
                  applyAuthType(value);
                  void form.trigger(["password", "emails"]);
                  patchDetails();
                }}
                onBlur={touch(auth.field.onBlur)}
              >
                {availableAuthTypes.map((option) => (
                  <SelectOption key={option.value} value={option.value} label={t(option.nameKey)} />
                ))}
              </Select>
            )}
          </FormField>

          {authType === AuthType.Password && (
            <SendPasswordField
              label={t(passwordRemoved ? "newPassword" : "password")}
              field={password}
              editing={editing}
              sendsAllowed={sendsAllowed}
              originalHadPassword={originalHadPassword}
              onChange={(value) => setDetail("password", value)}
              onBlur={touch(password.field.onBlur)}
              onGenerate={onOpenGenerator}
              onRemove={async () => {
                if (await store.removeSendPassword()) {
                  setPasswordRemoved(true);
                  form.setValue("authType", AuthType.None);
                  applyAuthType(AuthType.None);
                  patchDetails();
                }
              }}
            />
          )}

          {authType === AuthType.Email && (
            <FormField
              readOnly={!editing}
              label={t("emails")}
              control={emails.control}
              disableMargin
              className="tw-mt-4"
              hint={editing ? t("enterMultipleEmailsSeparatedByComma") : undefined}
            >
              <Input
                as="textarea"
                rows={3}
                maxLength={2500}
                placeholder={t("emailPlaceholderMultiple")}
                value={emails.field.value ?? ""}
                disabled={emails.field.disabled}
                readOnly={!editing}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setDetail("emails", value);
                  if (value.length >= 2500) {
                    setTimeout(() => emails.field.onBlur(), 0);
                  }
                }}
                onBlur={touch(emails.field.onBlur)}
              />
            </FormField>
          )}
        </Card>

        {(maxAccessCountVisible || hideEmailVisible || privateNoteVisible) && (
          <Section disableMargin>
            <SectionHeader>
              <Typography variant="h6" as="h2" className="tw-mt-4">
                {t("additionalOptions")}
              </Typography>
            </SectionHeader>
            <Card>
              {maxAccessCountVisible && (
                <FormField
                  readOnly={!editing}
                  label={t("maxAccessCount")}
                  control={maxAccessCount.control}
                  disableMargin={!hideEmailVisible && !privateNoteVisible}
                  hint={
                    <>
                      {editing && t("limitSendViewsHint")}
                      {original?.maxAccessCount != null && (
                        <>&nbsp;{t("limitSendViewsCount", viewsLeft)}</>
                      )}
                    </>
                  }
                >
                  <Input
                    type="number"
                    step="1"
                    min="1"
                    id="send-options_input_max-access-count"
                    value={maxAccessCount.field.value ?? ""}
                    readOnly={!editing}
                    onChange={(event: ChangeEvent<HTMLInputElement>) => {
                      form.setValue("maxAccessCount", event.currentTarget.value, {
                        shouldValidate: true,
                      });
                      patchOptions();
                    }}
                    onBlur={touch(maxAccessCount.field.onBlur)}
                  />
                </FormField>
              )}
              {hideEmailVisible && (
                <FormControl
                  label={t("hideMyEmail")}
                  disableMargin={!privateNoteVisible}
                  className="tw-flex tw-align-middle"
                >
                  <Checkbox
                    control={hideEmail.control}
                    checked={!!hideEmail.field.value}
                    disabled={hideEmail.field.disabled}
                    onChange={(event) => {
                      form.setValue("hideEmail", event.currentTarget.checked);
                      patchOptions();
                    }}
                    onBlur={touch(hideEmail.field.onBlur)}
                  />
                </FormControl>
              )}
              {privateNoteVisible && (
                <FormField
                  readOnly={!editing}
                  label={t("privateNote")}
                  control={notes.control}
                  disableMargin
                >
                  <Input
                    as="textarea"
                    rows={3}
                    value={notes.field.value ?? ""}
                    readOnly={!editing}
                    onChange={(event) => {
                      form.setValue("notes", event.currentTarget.value);
                      patchOptions();
                    }}
                    onBlur={touch(notes.field.onBlur)}
                  />
                </FormField>
              )}
            </Card>
          </Section>
        )}
      </Section>
    </BitForm>
  );
}

function SendPasswordField({
  label,
  field,
  editing,
  sendsAllowed,
  originalHadPassword,
  onChange,
  onBlur,
  onGenerate,
  onRemove,
}: {
  label: string;
  field: ReturnType<typeof useBitField<SendFormValues, "password">>;
  editing: boolean;
  sendsAllowed: boolean;
  originalHadPassword: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
  onGenerate: () => void;
  onRemove: () => Promise<void>;
}) {
  const { t } = useI18n();
  const platform = useService(PlatformUtilsService);
  const toast = useService(ToastService);
  const [visible, setVisible] = useState(false);
  const value = field.field.value;
  return (
    <FormField
      readOnly={!editing}
      label={label}
      control={field.control}
      disableMargin
      suffix={
        <div className="tw-flex tw-items-center">
          {!originalHadPassword ? (
            <>
              <PasswordInputToggle
                data-testid="toggle-visibility-for-password"
                size="small"
                toggled={visible}
                onToggledChange={setVisible}
              />
              <IconButton
                type="button"
                icon="bwi-generate"
                size="small"
                label={t("generatePassword")}
                disabled={!sendsAllowed}
                onClick={onGenerate}
                data-testid="generate-password"
              />
              <IconButton
                type="button"
                icon="bwi-clone"
                size="small"
                label={t("copyPassword")}
                disabled={!sendsAllowed || !value}
                onClick={() => {
                  platform.copyToClipboard(value ?? "");
                  toast.showToast({
                    variant: "success",
                    message: t("valueCopied", t("password")),
                  });
                }}
              />
            </>
          ) : (
            editing && (
              <IconButton
                className="tw-border-l-0 last:tw-rounded-r focus-visible:tw-border-l focus-visible:tw-ml-[-1px]"
                type="button"
                buttonType="dangerGhost"
                icon="bwi-minus-circle"
                size="small"
                label={t("removePassword")}
                action={onRemove}
                disabled={!sendsAllowed}
              />
            )
          )}
        </div>
      }
    >
      <Input
        type={visible ? "text" : "password"}
        value={value ?? ""}
        disabled={field.field.disabled}
        readOnly={!editing}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.currentTarget.value)}
        onBlur={onBlur}
      />
    </FormField>
  );
}

/** React port of `tools-password-generator`, as `vault-cipher-form-generator type="password"`. */
export function SendPasswordGenerator({
  onGenerated,
  onAlgorithm,
}: {
  onGenerated: (value: string) => void;
  onAlgorithm: (algorithm: AlgorithmMetadata | undefined) => void;
}) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const generator = useService(CredentialGeneratorService);
  const history = useService(GeneratorHistoryService);
  const accounts = useService(AccountService);
  const toast = useService(ToastService);
  const platform = useService(PlatformUtilsService);
  const log = useService(LogService);
  const account = useObservable(accounts.activeAccount$, null);
  const account$ = useMemo(
    () => accounts.activeAccount$.pipe(filter((value): value is Account => value != null)),
    [accounts],
  );
  const algorithms = useObservable<AlgorithmMetadata[]>(
    useMemo(() => generator.algorithms$("password", { account$ }), [account$, generator]),
    [],
  );
  const preferences$ = useMemo(() => generator.preferences({ account$ }), [account$, generator]);
  const preferences = useObservable(preferences$, null);
  const algorithm = preferences ? generator.algorithm(preferences.password.algorithm) : undefined;
  const [output, setOutput] = useState<{ algorithm: unknown; value: string } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const algorithmId = algorithm?.id;
  // Shows "-" whenever the algorithm changes and doesn't autogenerate.
  const value = output && output.algorithm === algorithmId ? output.value : "-";

  const generate = async (source: string) => {
    if (!algorithm || !account) return;
    try {
      const generated: GeneratedCredential = await generateOnce(
        generator,
        { source, algorithm: algorithm.id },
        account$,
      );
      history
        .track(account.id, generated.credential, generated.category, generated.generationDate)
        .catch((e: unknown) => log.error(e));
      if (generated.source === "user request") {
        setAnnouncement(translate(algorithm.i18nKeys.credentialGenerated, i18n));
      }
      onGenerated(generated.credential);
      setOutput({ algorithm: algorithm.id, value: generated.credential });
    } catch (error) {
      if (typeof error === "string") toast.showToast({ variant: "error", message: error });
      else log.error(error);
    }
  };

  const algorithmSelected = useEffectEvent((selected: AlgorithmMetadata) => {
    onAlgorithm(selected);
    if (selected.capabilities?.autogenerate) {
      void generate("autogenerate");
    }
  });
  useEffect(() => {
    if (!algorithm) return;
    const timer = setTimeout(() => algorithmSelected(algorithm));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [algorithmId]);

  const selectType = (id: AlgorithmMetadata["id"]) => {
    if (!preferences || id === algorithmId) return;
    preferences$.next({
      ...preferences,
      password: { algorithm: id as typeof preferences.password.algorithm, updated: new Date() },
    });
  };

  return (
    <>
      {algorithms.length > 1 && (
        <ToggleGroup
          fullWidth
          className="tw-mb-4"
          selected={algorithmId}
          onSelectedChange={selectType}
          label={t("type")}
        >
          {algorithms.map((option) => (
            <Toggle key={String(option.id)} value={option.id}>
              {translate(option.i18nKeys.name, i18n)}
            </Toggle>
          ))}
        </ToggleGroup>
      )}
      <Card className="tw-flex tw-justify-between tw-mb-4">
        <div className="tw-grow tw-flex tw-flex-col tw-justify-center tw-min-w-0">
          <ColorPassword className="tw-font-mono" password={value} />
          {algorithm?.id === "passphrase" && (
            <p className="tw-mb-0 tw-mt-2 tw-text-sm tw-text-muted">
              {t("length")}: {value.length}
            </p>
          )}
        </div>
        <div className="tw-flex tw-items-center tw-space-x-1">
          <IconButton
            type="button"
            icon="bwi-generate"
            buttonType="primaryGhost"
            label={algorithm ? translate(algorithm.i18nKeys.generateCredential, i18n) : ""}
            disabled={!algorithm}
            onClick={() => {
              void generate("user request");
            }}
          />
          <IconButton
            type="button"
            icon="bwi-clone"
            buttonType="primaryGhost"
            label={algorithm ? translate(algorithm.i18nKeys.copyCredential, i18n) : ""}
            disabled={!algorithm}
            onClick={() => {
              if (!algorithm) return;
              platform.copyToClipboard(value);
              toast.showToast({
                variant: "success",
                message: t("valueCopied", translate(algorithm.i18nKeys.credentialType, i18n)),
              });
            }}
          />
        </div>
      </Card>
      <span className="tw-sr-only" aria-live="polite">
        {announcement}
      </span>
      {account && algorithm && (
        <GeneratorSettings
          account={account}
          algorithm={algorithm}
          onUpdated={() => void generate(`${String(algorithm.id)} settings`)}
        />
      )}
    </>
  );
}

const HEADER_KEYS = {
  [SendType.Text]: {
    view: "viewTextSendHeader",
    edit: "editItemHeaderTextSendV2",
    add: "newItemHeaderTextSendV2",
  },
  [SendType.File]: {
    view: "viewFileSendHeader",
    edit: "editItemHeaderFileSendV2",
    add: "newItemHeaderFileSendV2",
  },
  [SendType.Item]: { view: "viewItem", edit: "editItem", add: "addItem" },
} as const;

/** `dialogRef.disableClose`, set outside render. */
function setDisableClose(ref: { disableClose: boolean }, value: boolean) {
  ref.disableClose = value;
}

type DisabledSendConfig = { title: string; message: string; showMakeCopyButton: boolean };

/** React port of `SendAddEditDialogComponent`, opened as a drawer. */
export function SendAddEditDrawer() {
  const { t } = useI18n();
  const data = useDialogData<SendDrawerData>();
  const ref = useDialogRef<SendItemDialogResult, SendDrawerData>();
  const { store } = data;
  const api = useService(SendApiService);
  const toast = useService(ToastService);
  const dialogs = useService(DialogService);
  const policy = useService(SendPolicyService);
  const i18n = useService(I18nService);
  const snapshot = useStore(store);
  const formId = `sendForm-${useId()}`;
  const [config, setConfig] = useState<SendFormConfig>(data.formConfig);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [disabledSendConfig, setDisabledSendConfig] = useState<DisabledSendConfig | null>(null);
  const [showGenerator, setShowGenerator] = useState(false);
  const [generatedValue, setGeneratedValue] = useState("");
  const [generatorButtonLabel, setGeneratorButtonLabel] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      if (config.originalSend) {
        const reason = await policy.sendDisabledReason(config.originalSend);
        if (cancelled) return;
        if (reason === SendDisabledReason.RestrictedType) {
          setDisabledSendConfig({
            title:
              config.originalSend.type === SendType.Text
                ? "orgDoesNotAllowTextSends"
                : "orgDoesNotAllowFileSends",
            message: "sendWillAutomaticallyExpire",
            showMakeCopyButton: false,
          });
        } else if (reason === SendDisabledReason.Other) {
          const showMakeCopyButton = config.originalSend.type === SendType.Text;
          setDisabledSendConfig({
            title: "sendNotCompliantWithYourOrgsPolicy",
            message: showMakeCopyButton
              ? "sendDisabledNonCompliantBannerMessage"
              : "sendWillAutomaticallyExpire",
            showMakeCopyButton,
          });
        } else {
          setDisabledSendConfig(null);
        }
      } else {
        setDisabledSendConfig(null);
      }
      setEditing(config.mode === "add");
      await store.initializeSendForm(config);
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [config, policy, store]);

  const headerKey = showGenerator
    ? "passwordGenerator"
    : HEADER_KEYS[config.sendType][
        !editing
          ? "view"
          : config.mode === "edit" || config.mode === "partial-edit"
            ? "edit"
            : "add"
      ];

  const openGenerator = () => {
    setShowGenerator(true);
    setDisableClose(ref, true);
  };
  const closeGenerator = () => {
    setShowGenerator(false);
    setGeneratedValue("");
    setDisableClose(ref, false);
  };
  const useGeneratedPassword = () => {
    if (generatedValue) {
      store.setGeneratedPassword(generatedValue);
    }
    closeGenerator();
  };

  const deleteSend = async () => {
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "deleteSend" },
      content: { key: "deleteSendPermanentConfirmation" },
      type: "warning",
    });
    if (!confirmed) return;
    try {
      await api.delete(config.originalSend?.id as string);
    } catch (e) {
      toast.showToast({ variant: "error", message: (e as Error).message });
      return;
    }
    await ref.close({ result: SendItemDialogResult.Deleted });
    toast.showToast({ variant: "success", message: t("deletedSend") });
  };

  const cancelEditSend = async () => {
    if (config.mode === "add") {
      // The closePredicate shows the discard prompt exactly once.
      void ref.close();
      return;
    }
    if (!(await store.promptForUnsavedEdits())) return;
    setEditing(false);
  };

  const makeCopy = async () => {
    const original = store.originalSendView();
    if (!original) return;
    const hideEmailDisabled = await firstValueFrom(policy.disableHideEmail$);
    const whoCanAccess = await firstValueFrom(policy.whoCanAccess$);
    setConfig({
      areSendsAllowed: true,
      mode: "add",
      sendType: original.type,
      presetSendFields: {
        name: original.name,
        text: original.text,
        maxAccessCount: original.maxAccessCount,
        hideEmail: !hideEmailDisabled && original.hideEmail,
        notes: original.notes,
        authType:
          whoCanAccess === WhoCanAccessType.SpecificPeople
            ? AuthType.Email
            : whoCanAccess === WhoCanAccessType.PasswordProtected
              ? AuthType.Password
              : AuthType.None,
      },
    });
  };

  const trashButton = (
    <div className="tw-ml-auto">
      <IconButton
        type="button"
        buttonType="dangerGhost"
        icon="bwi-trash"
        label={t("delete")}
        action={deleteSend}
      />
    </div>
  );

  const footer = showGenerator ? (
    <>
      <Button
        type="button"
        buttonType="primary"
        onClick={useGeneratedPassword}
        disabled={!(generatorButtonLabel && generatedValue)}
      >
        {generatorButtonLabel}
      </Button>
      <Button type="button" buttonType="secondary" onClick={closeGenerator}>
        {t("cancel")}
      </Button>
    </>
  ) : disabledSendConfig ? (
    disabledSendConfig.showMakeCopyButton ? (
      <>
        <Button
          type="button"
          buttonType="primary"
          onClick={() => {
            void makeCopy();
          }}
        >
          {t("makeACopy")}
        </Button>
        {trashButton}
      </>
    ) : (
      <Button type="button" buttonType="danger" action={deleteSend}>
        {t("delete")}
      </Button>
    )
  ) : (
    <>
      {editing ? (
        <>
          <Button type="submit" form={formId} buttonType="primary" loading={submitting}>
            {t("save")}
          </Button>
          <Button
            type="button"
            buttonType="secondary"
            onClick={() => {
              void cancelEditSend();
            }}
          >
            {t("cancel")}
          </Button>
        </>
      ) : (
        <Button type="button" buttonType="secondary" onClick={() => setEditing(true)}>
          {t("edit")}
        </Button>
      )}
      {config.mode !== "add" && trashButton}
    </>
  );

  return (
    <Dialog
      size="large"
      background="alt"
      title={t(headerKey)}
      headerEnd={
        showGenerator ? (
          <IconButton
            type="button"
            icon="bwi-close"
            buttonType="primaryGhost"
            size="default"
            label={t("close")}
            onClick={closeGenerator}
          />
        ) : undefined
      }
      footer={footer}
    >
      {showGenerator && (
        <SendPasswordGenerator
          onGenerated={setGeneratedValue}
          onAlgorithm={(selected) => {
            setGeneratorButtonLabel(
              selected ? translate(selected.i18nKeys.useCredential, i18n) : t("useThisPassword"),
            );
            setGeneratedValue("");
          }}
        />
      )}
      <div hidden={showGenerator}>
        {disabledSendConfig && (
          <Callout type="info" title={t(disabledSendConfig.title)}>
            <div>{t(disabledSendConfig.message)}</div>
            {disabledSendConfig.showMakeCopyButton && (
              <Button
                className="tw-mt-4"
                type="button"
                buttonType="primary"
                onClick={() => {
                  void makeCopy();
                }}
              >
                {t("makeACopy")}
              </Button>
            )}
          </Callout>
        )}
        {!loading && snapshot.config === config && (
          <SendFormFields
            key={snapshot.version}
            formId={formId}
            store={store}
            editing={editing}
            onSubmitting={setSubmitting}
            onOpenGenerator={openGenerator}
            onCreated={(send) => void ref.close({ result: SendItemDialogResult.Created, send })}
            onUpdated={(send) => void ref.close({ result: SendItemDialogResult.Updated, send })}
          />
        )}
      </div>
    </Dialog>
  );
}

const UnsavedEditsResult = Object.freeze({ Discard: "discard", Back: "back" } as const);
type UnsavedEditsResult = (typeof UnsavedEditsResult)[keyof typeof UnsavedEditsResult];

/** React port of `UnsavedEditsDialogComponent`. */
export function UnsavedEditsDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<{ result: UnsavedEditsResult }>();
  return (
    <SimpleDialog
      hideIcon
      title={t("discardEditsTitle")}
      content={t("discardEditsConfirmation")}
      footer={
        <>
          <Button
            type="button"
            buttonType="danger"
            onClick={() => {
              void ref.close({ result: UnsavedEditsResult.Discard });
            }}
          >
            {t("discardEdits")}
          </Button>
          <Button
            type="button"
            buttonType="secondary"
            onClick={() => {
              void ref.close({ result: UnsavedEditsResult.Back });
            }}
          >
            {t("keepEditing")}
          </Button>
        </>
      }
    />
  );
}

export async function openUnsavedEditsDialog(dialogs: DialogService): Promise<boolean> {
  const ref = dialogs.open<{ result: UnsavedEditsResult }>(UnsavedEditsDialog);
  const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
  return result?.result === UnsavedEditsResult.Discard;
}

/** React port of `SendSuccessDrawerDialogComponent`. */
export function SendSuccessDrawer() {
  const { t } = useI18n();
  const send = useDialogData<SendView>();
  const ref = useDialogRef();
  const environment = useService(EnvironmentService);
  const platform = useService(PlatformUtilsService);
  const toast = useService(ToastService);
  const env = useObservable(environment.environment$, null);
  const sendLink = env ? `${env.getSendUrl()}${send.accessId}/${send.urlB64Key}` : "";

  const [formattedExpirationTime] = useState(() => {
    if (!send.deletionDate) return "";
    const hoursAvailable = Math.max(
      0,
      Math.ceil((new Date(send.deletionDate).getTime() - Date.now()) / (1000 * 60 * 60)),
    );
    if (hoursAvailable < 24) {
      return hoursAvailable === 1
        ? t("oneHour").toLowerCase()
        : t("durationTimeHours", String(hoursAvailable)).toLowerCase();
    }
    const daysAvailable = Math.ceil(hoursAvailable / 24);
    return daysAvailable === 1
      ? t("oneDay").toLowerCase()
      : t("days", String(daysAvailable)).toLowerCase();
  });

  const copyLink = () => {
    if (!sendLink) return;
    platform.copyToClipboard(sendLink);
    toast.showToast({ variant: "success", message: t("valueCopied", t("sendLink")) });
  };

  const descriptionKey =
    send.authType === AuthType.Email
      ? "sendCreatedDescriptionEmail"
      : send.authType === AuthType.Password
        ? "sendCreatedDescriptionPassword"
        : "sendCreatedDescriptionV2";

  return (
    <Dialog
      size="large"
      background="alt"
      title={t("sendCreated")}
      footer={
        <>
          <Button type="button" buttonType="primary" onClick={copyLink}>
            {t("copyLink")}
          </Button>
          <Button
            type="button"
            buttonType="secondary"
            onClick={() => {
              void ref.close();
            }}
          >
            {t("close")}
          </Button>
        </>
      }
    >
      <div className="tw-flex tw-flex-col tw-items-center tw-justify-center tw-text-center tw-h-full tw-px-4 tw-pt-20">
        <div className="tw-mb-6 tw-mt-8">
          <div className="tw-size-[95px] tw-content-center">
            <Svg content={ActiveSendIcon} />
          </div>
        </div>
        <Typography variant="h3" className="tw-mb-2 tw-font-bold">
          {t("sendCreatedSuccessfully")}
        </Typography>
        <Typography variant="body1" as="p" className="tw-mb-6 tw-max-w-sm">
          {t(descriptionKey, formattedExpirationTime)}
        </Typography>
        <FormField
          label={t("sendLink")}
          className="tw-w-full tw-max-w-sm tw-mb-4"
          suffix={
            <IconButton type="button" icon="bwi-clone" label={t("copyLink")} onClick={copyLink} />
          }
        >
          <Input readOnly type="text" value={sendLink} />
        </FormField>
      </div>
    </Dialog>
  );
}
