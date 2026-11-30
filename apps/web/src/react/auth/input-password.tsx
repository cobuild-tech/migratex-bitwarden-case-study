import { ChangeEvent, FormEvent, forwardRef, useImperativeHandle, useState } from "react";
import { firstValueFrom } from "rxjs";

import { InputPasswordFlow } from "@bitwarden/auth/common";
import { PasswordInputResult } from "@bitwarden/auth/angular/input-password/password-input-result";
import { AuditService } from "@bitwarden/common/abstractions/audit.service";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { MasterPasswordPolicyOptions } from "@bitwarden/common/admin-console/models/domain/master-password-policy-options";
import { MasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { PasswordStrengthServiceAbstraction } from "@bitwarden/common/tools/password-strength";
import { UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import {
  Button,
  Callout,
  Checkbox,
  DialogService,
  FormControl,
  FormField,
  IconButton,
  Input,
  Link,
  PasswordInputToggle,
  ToastService,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { PasswordGenerationServiceAbstraction } from "@bitwarden/generator-legacy";
import { KdfConfigService } from "@bitwarden/key-management";
import { DEFAULT_KDF_CONFIG } from "@bitwarden/legacy-crypto";

import { PasswordStrength } from "../tools/password-strength";

type Translation = { key: string; placeholders?: Array<string | number> };

export type InputPasswordProps = {
  flow: InputPasswordFlow;
  email?: string;
  userId?: UserId;
  loading?: boolean;
  masterPasswordPolicyOptions?: MasterPasswordPolicyOptions | null;
  inlineButtons?: boolean;
  primaryButtonText?: Translation;
  secondaryButtonText?: Translation;
  onPasswordFormSubmit?: (result: PasswordInputResult) => void;
  onSecondaryButtonClick?: () => void;
  isSubmitting?: (value: boolean) => void;
};

export type InputPasswordHandle = { submit: () => Promise<PasswordInputResult | undefined> };

/** React port of auth's shared `InputPasswordComponent`. */
export const InputPassword = forwardRef<InputPasswordHandle, InputPasswordProps>(
  function InputPassword(
    {
      flow,
      email,
      userId,
      loading = false,
      masterPasswordPolicyOptions,
      inlineButtons = false,
      primaryButtonText,
      secondaryButtonText,
      onPasswordFormSubmit,
      onSecondaryButtonClick,
      isSubmitting,
    },
    ref,
  ) {
    const { t } = useI18n();
    const audit = useService(AuditService);
    const policy = useService(PolicyService);
    const masterPassword = useService(MasterPasswordServiceAbstraction);
    const i18n = useService(I18nService);
    const platform = useService(PlatformUtilsService);
    const validation = useService(ValidationService);
    const ciphers = useService(CipherService);
    const dialogs = useService(DialogService);
    const toast = useService(ToastService);
    const generator = useService(PasswordGenerationServiceAbstraction);
    const kdf = useService(KdfConfigService);
    const strength = useService(PasswordStrengthServiceAbstraction);
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [hint, setHint] = useState("");
    const [checkBreaches, setCheckBreaches] = useState(true);
    const [rotateUserKey, setRotateUserKey] = useState(false);
    const [touched, setTouched] = useState(false);

    const delegation = flow === InputPasswordFlow.ChangePasswordDelegation;
    const changing =
      flow === InputPasswordFlow.ChangePassword ||
      flow === InputPasswordFlow.ChangePasswordWithOptionalUserKeyRotation;
    const registration =
      flow === InputPasswordFlow.SetInitialPasswordAccountRegistration ||
      flow === InputPasswordFlow.SetInitialPasswordAuthedUser;
    const minLength = Math.max(
      Utils.minimumPasswordLength,
      masterPasswordPolicyOptions?.minLength ?? 0,
    );
    const error = !newPassword
      ? t("required")
      : newPassword.length < minLength
        ? t("characterMinimum", minLength)
        : newPassword !== confirm
          ? t("masterPassDoesntMatch")
          : hint === newPassword && hint !== ""
            ? t("hintEqualsPassword")
            : changing && !currentPassword
              ? t("required")
              : changing && currentPassword === newPassword
                ? t("yourNewPasswordCannotBeTheSameAsYourCurrentPassword")
                : hint.length > 50
                  ? t("maxLength", 50)
                  : null;

    const verify = async (score: number, breaches: boolean) => {
      const breached = breaches && (await audit.passwordLeaked(newPassword)) > 0;
      const weak = score < 3;
      const accepted =
        breached && weak
          ? await dialogs.openSimpleDialog({
              title: { key: "weakAndExposedMasterPassword" },
              content: { key: "weakAndBreachedMasterPasswordDesc" },
              type: "warning",
            })
          : weak
            ? await dialogs.openSimpleDialog({
                title: { key: "weakMasterPassword" },
                content: { key: "weakMasterPasswordDesc" },
                type: "warning",
              })
            : breached
              ? await dialogs.openSimpleDialog({
                  title: { key: "exposedMasterPassword" },
                  content: { key: "exposedMasterPasswordDesc" },
                  type: "warning",
                })
              : true;
      if (!accepted) return false;
      if (
        masterPasswordPolicyOptions &&
        !policy.evaluateMasterPassword(score, newPassword, masterPasswordPolicyOptions)
      ) {
        toast.showToast({
          variant: "error",
          title: t("errorOccurred"),
          message: t("masterPasswordPolicyRequirementsNotMet"),
        });
        return false;
      }
      return true;
    };

    const submit = async (): Promise<PasswordInputResult | undefined> => {
      isSubmitting?.(true);
      setTouched(true);
      try {
        if (error) return;
        if (delegation && (userId || email))
          throw new Error("Delegated password flow cannot receive an active account.");
        if (!delegation && !email) throw new Error("This flow requires an email.");
        if (
          !delegation &&
          flow !== InputPasswordFlow.SetInitialPasswordAccountRegistration &&
          !userId
        )
          throw new Error("This flow requires an active account userId.");
        const score =
          strength.getPasswordStrength(newPassword, email?.trim().toLowerCase())?.score ?? 0;
        if (!(await verify(score, delegation ? false : checkBreaches))) return;
        if (delegation) {
          const result = { newPassword };
          onPasswordFormSubmit?.(result);
          return result;
        }
        const kdfConfig =
          flow === InputPasswordFlow.SetInitialPasswordAccountRegistration
            ? DEFAULT_KDF_CONFIG
            : await firstValueFrom(kdf.getKdfConfig$(userId!));
        const salt = userId
          ? await firstValueFrom(masterPassword.saltForUser$(userId))
          : masterPassword.emailToSalt(email!.trim().toLowerCase());
        if (!salt) throw new Error("Salt not found.");
        const result: PasswordInputResult = { newPassword, kdfConfig, salt, newPasswordHint: hint };
        if (changing) result.currentPassword = currentPassword;
        if (flow === InputPasswordFlow.ChangePasswordWithOptionalUserKeyRotation)
          result.rotateUserKey = rotateUserKey;
        onPasswordFormSubmit?.(result);
        return result;
      } catch (caught) {
        validation.showError(caught);
      } finally {
        isSubmitting?.(false);
      }
    };
    useImperativeHandle(ref, () => ({ submit }));

    const toggleRotation = async (checked: boolean) => {
      if (!checked) return setRotateUserKey(false);
      if (!userId) throw new Error("userId not passed down");
      const items = await ciphers.getAllDecrypted(userId);
      if (items?.some((cipher) => cipher.organizationId == null && cipher.hasOldAttachments)) {
        const learn = await dialogs.openSimpleDialog({
          title: { key: "warning" },
          content: { key: "oldAttachmentsNeedFixDesc" },
          acceptButtonText: { key: "learnMore" },
          cancelButtonText: { key: "close" },
          type: "warning",
        });
        if (learn) platform.launchUri("https://bitwarden.com/help/attachments/#add-storage-space");
        return;
      }
      const accepted = await dialogs.openSimpleDialog({
        title: { key: "rotateEncKeyTitle" },
        content: `${t("updateEncryptionKeyWarning")} ${t("updateEncryptionKeyAccountExportWarning")} ${t("rotateEncKeyConfirmation")}`,
        type: "warning",
      });
      setRotateUserKey(accepted);
    };
    const translate = (value?: Translation) =>
      value ? i18n.t(value.key, ...(value.placeholders ?? [])) : "";
    const generate = async () => {
      const options = (await generator.getOptions())?.[0] ?? {};
      setNewPassword(await generator.generatePassword(options));
    };
    const onSubmit = (event: FormEvent) => {
      event.preventDefault();
      void submit();
    };

    return (
      <form noValidate onSubmit={onSubmit}>
        {masterPasswordPolicyOptions && (
          <Callout type="warning">
            {t(
              delegation
                ? "changePasswordDelegationMasterPasswordPolicyInEffect"
                : "masterPasswordPolicyInEffect",
            )}
          </Callout>
        )}
        {changing && (
          <FormField label={t("currentMasterPass")}>
            <Input
              id="input-password-form_current-password"
              type="password"
              value={currentPassword}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setCurrentPassword(event.target.value)
              }
            />
          </FormField>
        )}
        <div className="tw-mb-6">
          <FormField
            label={t(registration ? "masterPassword" : "newMasterPass")}
            hint={
              !delegation ? (
                <>
                  <strong>{t("important")}</strong> {t("masterPassImportant")}{" "}
                  {t("characterMinimum", minLength)}.
                </>
              ) : undefined
            }
            suffix={<PasswordInputToggle />}
          >
            <Input
              id="input-password-form_new-password"
              type="password"
              value={newPassword}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setNewPassword(event.target.value)
              }
            />
          </FormField>
          {delegation && (
            <div className="tw-flex tw-gap-1">
              <IconButton
                type="button"
                icon="bwi-generate"
                label={t("generatePassword")}
                onClick={() => void generate()}
              />
              <IconButton
                type="button"
                icon="bwi-clone"
                label={t("copyPassword")}
                onClick={() => {
                  platform.copyToClipboard(newPassword, { window });
                  toast.showToast({ variant: "info", message: t("valueCopied", t("password")) });
                }}
              />
            </div>
          )}
          <PasswordStrength password={newPassword} email={email} showText />
        </div>
        <FormField
          label={t(registration ? "confirmMasterPassword" : "confirmNewMasterPass")}
          suffix={<PasswordInputToggle />}
        >
          <Input
            id="input-password-form_new-password-confirm"
            type="password"
            value={confirm}
            onChange={(event: ChangeEvent<HTMLInputElement>) => setConfirm(event.target.value)}
          />
        </FormField>
        {!delegation && (
          <>
            <FormField
              label={t("masterPassHintLabel")}
              hint={t("masterPassHintText", hint.length, 50)}
            >
              <Input
                id="input-password-form_new-password-hint"
                value={hint}
                onChange={(event: ChangeEvent<HTMLInputElement>) => setHint(event.target.value)}
              />
            </FormField>
            <FormControl label={t("checkForBreaches")}>
              <Checkbox
                id="input-password-form_check-for-breaches"
                checked={checkBreaches}
                onChange={(event) => setCheckBreaches(event.target.checked)}
              />
            </FormControl>
          </>
        )}
        {flow === InputPasswordFlow.ChangePasswordWithOptionalUserKeyRotation && (
          <FormControl
            label={
              <>
                {t("rotateAccountEncKey")}{" "}
                <Link
                  href="https://bitwarden.com/help/account-encryption-key/#rotate-your-encryption-key"
                  target="_blank"
                  rel="noreferrer"
                >
                  ?
                </Link>
              </>
            }
          >
            <Checkbox
              id="input-password-form_rotate-user-key"
              checked={rotateUserKey}
              onChange={(event) => void toggleRotation(event.target.checked)}
            />
          </FormControl>
        )}
        {!delegation && (
          <div className={`tw-flex tw-gap-2 ${inlineButtons ? "tw-flex-row" : "tw-flex-col"}`}>
            <Button type="submit" buttonType="primary" loading={loading}>
              {translate(primaryButtonText) || t("setMasterPassword")}
            </Button>
            {secondaryButtonText && (
              <Button
                type="button"
                buttonType="secondary"
                loading={loading}
                onClick={onSecondaryButtonClick}
              >
                {translate(secondaryButtonText)}
              </Button>
            )}
          </div>
        )}
        {touched && error && (
          <div role="alert" className="tw-text-danger tw-mt-2">
            {error}
          </div>
        )}
      </form>
    );
  },
);
