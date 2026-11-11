import { useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, map, switchMap } from "rxjs";

import { ChangePasswordComponent } from "@bitwarden/angular/auth/password-management/change-password";
import { InputPasswordFlow } from "@bitwarden/auth/angular";
import { UserDecryptionOptionsServiceAbstraction } from "@bitwarden/auth/common";
import { SecurityKeyIcon, SecurityKeyWarningIcon } from "@bitwarden/assets/svg";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { WebAuthnLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/webauthn/webauthn-login.service.abstraction";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { Verification, verificationHasSecret } from "@bitwarden/common/auth/types/verification";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import {
  Badge,
  BitForm,
  Button,
  Checkbox,
  Dialog,
  DialogService,
  FormControl,
  FormField,
  Icon,
  Input,
  Link,
  Svg,
  ToastService,
  Typography,
  Validators,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useService } from "@bitwarden/react-core";

import { WebauthnLoginAdminService } from "../../app/auth/core";
import { WebauthnLoginCredentialPrfStatus } from "../../app/auth/core/enums/webauthn-login-credential-prf-status.enum";
import { PendingWebauthnLoginCredentialView } from "../../app/auth/core/views/pending-webauthn-login-credential.view";
import { UserVerificationFormInput } from "../auth/user-verification-form-input";
import { AngularComponentHost } from "../angular-component-host";

type CredentialDialogData = { credentialId: string };
type CreateStep =
  "userVerification" | "credentialCreation" | "credentialCreationFailed" | "credentialNaming";

export enum CreateCredentialDialogResult {
  Success,
}

function setDialogDisableClose(
  ref: { disableClose: boolean; setDisableClose?: (value: boolean) => void },
  value: boolean,
) {
  if (ref.setDisableClose) ref.setDisableClose(value);
  else ref.disableClose = value;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/** React port of `CreateCredentialDialogComponent`. */
export function CreateCredentialDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<CreateCredentialDialogResult>();
  const webauthn = useService(WebauthnLoginAdminService);
  const accounts = useService(AccountService);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const loading = useObservable(webauthn.loading$, true);
  const hasPasskeys = useObservable(
    useMemo(() => webauthn.getCredentials$().pipe(map((items) => items.length > 0)), [webauthn]),
    false,
  );
  const verification = useRef<Verification | null>(null);
  const [invalidSecret, setInvalidSecret] = useState(false);
  const [verificationValidation, setVerificationValidation] = useState(0);
  const [step, setStep] = useState<CreateStep>("userVerification");
  const [options, setOptions] = useState<Awaited<
    ReturnType<WebauthnLoginAdminService["getCredentialAttestationOptions"]>
  > | null>(null);
  const [pending, setPending] = useState<PendingWebauthnLoginCredentialView | null>(null);
  const form = useBitForm<{ name: string; useForEncryption: boolean }>({
    mode: "all",
    defaultValues: { name: "", useForEncryption: true },
  });
  const name = useBitField({
    control: form.control,
    name: "name",
    validators: [Validators.maxLength(50)],
  });
  const useForEncryption = useBitField({ control: form.control, name: "useForEncryption" });

  const createCredential = async (credentialOptions = options) => {
    if (!credentialOptions) return;
    const created = await webauthn.createCredential(credentialOptions);
    if (!created) {
      setStep("credentialCreationFailed");
      return;
    }
    setPending(created);
    setStep("credentialNaming");
  };

  const submit = async () => {
    setDialogDisableClose(ref, true);
    try {
      if (step === "userVerification") {
        setVerificationValidation((value) => value + 1);
        if (
          verification.current == null ||
          !verificationHasSecret(verification.current) ||
          verification.current.secret == null
        ) {
          return;
        }
        let credentialOptions;
        try {
          credentialOptions = await webauthn.getCredentialAttestationOptions(verification.current);
        } catch (error) {
          if (error instanceof ErrorResponse && error.statusCode === 400) {
            setInvalidSecret(true);
          } else {
            log.error(error);
            toast.showToast({
              variant: "error",
              title: t("unexpectedError"),
              message: errorMessage(error),
            });
          }
          return;
        }
        setOptions(credentialOptions);
        setStep("credentialCreation");
        await createCredential(credentialOptions);
        return;
      }
      if (step === "credentialCreationFailed") {
        setStep("credentialCreation");
        await createCredential();
        return;
      }
      if (step === "credentialCreation") {
        await createCredential();
        return;
      }
      if (step !== "credentialNaming" || !pending) return;
      form.markAllAsTouched();
      if (!(await form.trigger("name")) || form.formState.errors.useForEncryption) return;
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      let keySet;
      if (pending.supportsPrf && form.getValues("useForEncryption")) {
        keySet = await webauthn.createKeySet(pending, userId);
        if (!keySet) {
          form.setError("useForEncryption", {
            type: "error",
            message: t("useForVaultEncryptionErrorReadingPasskey"),
          });
          return;
        }
      }
      const credentialName = form.getValues("name");
      await webauthn.saveCredential(credentialName, pending, keySet);
      toast.showToast({
        variant: "success",
        message: hasPasskeys ? t("passkeySaved", credentialName) : t("loginWithPasskeyEnabled"),
      });
      await ref.close(CreateCredentialDialogResult.Success);
    } finally {
      setDialogDisableClose(ref, false);
    }
  };

  const submitLabel =
    step === "credentialCreationFailed"
      ? t("tryAgain")
      : step === "credentialNaming"
        ? t(hasPasskeys ? "save" : "enable")
        : t("continue");

  return (
    <BitForm form={form} onSubmit={submit} autoComplete="off">
      <Dialog
        size="large"
        loading={loading}
        title={t("logInWithPasskey")}
        subtitle={` ${t("newPasskey")}`}
        footer={
          <>
            <Button
              type="submit"
              buttonType="primary"
              formButton
              data-testid="create-passkey-submit-button"
            >
              {submitLabel}
            </Button>
            <Button type="button" formButton onClick={(): void => void ref.close()}>
              {t("cancel")}
            </Button>
          </>
        }
      >
        {step === "userVerification" && (
          <UserVerificationFormInput
            onChange={(value) => {
              verification.current = value;
            }}
            invalidSecret={invalidSecret}
            onInvalidSecretChange={setInvalidSecret}
            requestOtpOnMount={false}
            validationRequest={verificationValidation}
          />
        )}
        {step === "credentialCreation" && (
          <div className="tw-flex tw-flex-col tw-items-center">
            <div className="tw-size-24 tw-content-center tw-mb-6">
              <Svg content={SecurityKeyIcon} />
            </div>
            <Typography as="h3" variant="h3">
              {t("creatingPasskeyLoading")}
            </Typography>
            <Typography as="p" variant="body1">
              {t("creatingPasskeyLoadingInfo")}
            </Typography>
          </div>
        )}
        {step === "credentialCreationFailed" && (
          <div className="tw-flex tw-flex-col tw-items-center">
            <div className="tw-size-24 tw-content-center tw-mb-6">
              <Svg content={SecurityKeyWarningIcon} />
            </div>
            <Typography as="h3" variant="h3">
              {t("errorCreatingPasskey")}
            </Typography>
            <Typography as="p" variant="body1">
              {t("errorCreatingPasskeyInfo")}
            </Typography>
          </div>
        )}
        {step === "credentialNaming" && (
          <>
            <Typography as="h3" variant="h3">
              {t("passkeySuccessfullyCreated")}
            </Typography>
            <Typography as="p" variant="body1">
              {t("customPasskeyNameInfo")}
            </Typography>
            <FormField
              disableMargin
              label={t("name")}
              hint={t("charactersCurrentAndMaximum", name.field.value.length, 50)}
              control={name.control}
            >
              <Input
                autoFocus
                value={name.field.value}
                onChange={name.field.onChange}
                onBlur={name.field.onBlur}
                data-testid="create-passkey-name-input"
              />
            </FormField>
            {pending?.supportsPrf && (
              <FormControl
                className="!tw-mb-0 tw-mt-6"
                label={t("useForVaultEncryption")}
                hint={t("useForVaultEncryptionInfo")}
              >
                <Checkbox
                  control={useForEncryption.control}
                  checked={useForEncryption.field.value}
                  onChange={(event) => {
                    form.clearErrors("useForEncryption");
                    useForEncryption.field.onChange(event);
                  }}
                  onBlur={useForEncryption.field.onBlur}
                  data-testid="create-passkey-encryption-checkbox"
                />
              </FormControl>
            )}
          </>
        )}
      </Dialog>
    </BitForm>
  );
}

/** React port of `DeleteCredentialDialogComponent`. */
export function DeleteCredentialDialog() {
  const { t } = useI18n();
  const { credentialId } = useDialogData<CredentialDialogData>();
  const ref = useDialogRef();
  const webauthn = useService(WebauthnLoginAdminService);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const credential = useObservable(
    useMemo(() => webauthn.getCredential$(credentialId), [credentialId, webauthn]),
    undefined,
  );
  const loading = useObservable(webauthn.loading$, true);
  const verification = useRef<Verification | null>(null);
  const [invalidSecret, setInvalidSecret] = useState(false);
  const form = useBitForm<Record<string, never>>({ mode: "all", defaultValues: {} });

  const submit = async () => {
    if (!credential) return;
    setDialogDisableClose(ref, true);
    try {
      await webauthn.deleteCredential(credential.id, verification.current);
      toast.showToast({ variant: "success", message: t("passkeyRemoved") });
    } catch (error) {
      if (error instanceof ErrorResponse && error.statusCode === 400) setInvalidSecret(true);
      else {
        log.error(error);
        toast.showToast({
          variant: "error",
          title: t("unexpectedError"),
          message: errorMessage(error),
        });
      }
      return;
    } finally {
      setDialogDisableClose(ref, false);
    }
    await ref.close();
  };

  return (
    <BitForm form={form} onSubmit={submit} autoComplete="off">
      <Dialog
        size="large"
        loading={loading}
        title={t("removePasskey")}
        subtitle={credential ? ` ${credential.name}` : undefined}
        footer={
          <>
            <Button
              type="submit"
              buttonType="danger"
              formButton
              data-testid="delete-passkey-submit-button"
            >
              {t("remove")}
            </Button>
            <Button type="button" formButton onClick={(): void => void ref.close()}>
              {t("cancel")}
            </Button>
          </>
        }
      >
        {!credential ? (
          <Icon name="bwi-spinner" className="bwi-spin tw-ml-1" ariaLabel={t("loading")} />
        ) : (
          <>
            <Typography as="p" variant="body1">
              {t("removePasskeyInfo")}
            </Typography>
            <UserVerificationFormInput
              onChange={(value) => {
                verification.current = value;
              }}
              invalidSecret={invalidSecret}
              onInvalidSecretChange={setInvalidSecret}
              requestOtpOnMount={false}
            />
          </>
        )}
      </Dialog>
    </BitForm>
  );
}

/** React port of `EnableEncryptionDialogComponent`. */
export function EnableEncryptionDialog() {
  const { t } = useI18n();
  const { credentialId } = useDialogData<CredentialDialogData>();
  const ref = useDialogRef();
  const webauthn = useService(WebauthnLoginAdminService);
  const login = useService(WebAuthnLoginServiceAbstraction);
  const accounts = useService(AccountService);
  const credential = useObservable(
    useMemo(() => webauthn.getCredential$(credentialId), [credentialId, webauthn]),
    undefined,
  );
  const loading = useObservable(webauthn.loading$, true);
  const verification = useRef<Verification | null>(null);
  const [invalidSecret, setInvalidSecret] = useState(false);
  const [verificationValidation, setVerificationValidation] = useState(0);
  const form = useBitForm<Record<string, never>>({ mode: "all", defaultValues: {} });

  const submit = async () => {
    setVerificationValidation((value) => value + 1);
    if (
      !credential ||
      verification.current == null ||
      !verificationHasSecret(verification.current) ||
      verification.current.secret == null
    ) {
      return;
    }
    const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
    setDialogDisableClose(ref, true);
    try {
      const options = await webauthn.getCredentialAssertOptions(verification.current);
      await webauthn.enableCredentialEncryption(await login.assertCredential(options), userId);
    } catch (error) {
      if (error instanceof ErrorResponse && error.statusCode === 400) setInvalidSecret(true);
      throw error;
    }
    await ref.close();
  };

  return (
    <BitForm form={form} onSubmit={submit} autoComplete="off">
      <Dialog
        size="large"
        loading={loading}
        title={t("enablePasskeyEncryption")}
        subtitle={credential ? ` ${credential.name}` : undefined}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              {t("submit")}
            </Button>
            <Button type="button" formButton onClick={(): void => void ref.close()}>
              {t("cancel")}
            </Button>
          </>
        }
      >
        {!credential ? (
          <Icon name="bwi-spinner" className="bwi-spin tw-ml-1" ariaLabel={t("loading")} />
        ) : (
          <>
            <Typography as="p" variant="body1">
              {t("useForVaultEncryptionInfo")}
            </Typography>
            <UserVerificationFormInput
              onChange={(value) => {
                verification.current = value;
              }}
              invalidSecret={invalidSecret}
              onInvalidSecretChange={setInvalidSecret}
              requestOtpOnMount={false}
              validationRequest={verificationValidation}
            />
          </>
        )}
      </Dialog>
    </BitForm>
  );
}

/** React port of `WebauthnLoginSettingsComponent`. */
export function WebauthnLoginSettings() {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const policies = useService(PolicyService);
  const webauthn = useService(WebauthnLoginAdminService);
  const dialogs = useService(DialogService);
  const credentials = useObservable(webauthn.getCredentials$(), undefined);
  const loading = useObservable(webauthn.loading$, true);
  const requireSso$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => policies.policyAppliesToUser$(PolicyType.RequireSso, userId)),
      ),
    [accounts, policies],
  );
  const requireSso = useObservable(requireSso$, false);
  const hasCredentials = (credentials?.length ?? 0) > 0;
  const limitReached = (credentials?.length ?? 0) >= WebauthnLoginAdminService.MaxCredentialCount;

  return (
    <section aria-live="polite" aria-busy={loading}>
      <Typography as="h2" variant="h2">
        {t("logInWithPasskey")}{" "}
        <span className="tw-inline-flex tw-gap-1 tw-align-middle">
          {credentials !== undefined && (
            <Badge
              variant={requireSso || !hasCredentials ? "secondary" : "success"}
              className={requireSso ? "tw-max-w-full !tw-align-middle" : "!tw-align-middle"}
            >
              {t(requireSso || !hasCredentials ? "off" : "on")}
              {requireSso && ` - ${t("ssoLoginIsRequired")}`}
            </Badge>
          )}
        </span>
        {loading && (
          <Icon name="bwi-spinner" className="bwi-spin tw-ml-1" ariaLabel={t("loading")} />
        )}
      </Typography>
      <Typography variant="body1">
        {t("loginWithPasskeyInfo")}{" "}
        <Link href="https://bitwarden.com/help/login-with-passkeys">
          {t("learnMoreAboutPasswordless")}
        </Link>
      </Typography>
      {hasCredentials && (
        <table className="tw-mb-5">
          <tbody>
            {credentials?.map((credential) => (
              <tr key={credential.id} data-testid="passkey-row">
                <td className="tw-p-2 tw-pl-0 tw-font-medium" data-testid="passkey-name">
                  {credential.name}
                </td>
                <td className="tw-p-2 tw-pr-10 tw-text-left">
                  {credential.prfStatus === WebauthnLoginCredentialPrfStatus.Enabled && (
                    <>
                      <Icon name="bwi-lock-encrypted" />
                      <Typography
                        as="span"
                        variant="body1"
                        className="tw-text-muted"
                        data-testid="passkey-used-for-encryption"
                      >
                        {t("usedForEncryption")}
                      </Typography>
                    </>
                  )}
                  {credential.prfStatus === WebauthnLoginCredentialPrfStatus.Supported && (
                    <Link
                      as="button"
                      type="button"
                      disabled={loading}
                      aria-label={`${t("enablePasskeyEncryption")} ${credential.name}`}
                      onClick={() =>
                        dialogs.open(EnableEncryptionDialog, {
                          data: { credentialId: credential.id },
                        })
                      }
                    >
                      <Icon name="bwi-lock-encrypted" /> {t("enablePasskeyEncryption")}
                    </Link>
                  )}
                  {credential.prfStatus === WebauthnLoginCredentialPrfStatus.Unsupported && (
                    <Typography as="span" variant="body1" className="tw-text-muted">
                      {t("encryptionNotSupported")}
                    </Typography>
                  )}
                </td>
                <td className="tw-py-2">
                  <Link
                    as="button"
                    type="button"
                    disabled={loading}
                    aria-label={`${t("remove")} ${credential.name}`}
                    data-testid="passkey-remove-button"
                    onClick={() =>
                      dialogs.open(DeleteCredentialDialog, {
                        data: { credentialId: credential.id },
                      })
                    }
                  >
                    {t("remove")}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {limitReached && (
        <Typography as="p" variant="body2" data-testid="passkey-limit-reached">
          {t("passkeyLimitReachedInfo")}
        </Typography>
      )}
      {credentials !== undefined && !limitReached && !requireSso && (
        <Button
          type="button"
          disabled={loading}
          aria-label={!hasCredentials ? `${t("enable")} ${t("logInWithPasskey")}` : undefined}
          data-testid={hasCredentials ? "passkey-new-button" : "passkey-enable-button"}
          onClick={() => dialogs.open(CreateCredentialDialog)}
        >
          {t(hasCredentials ? "newPasskey" : "enable")}
        </Button>
      )}
    </section>
  );
}

/** React route for `#/settings/security/password`. */
export function PasswordSettingsPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const accounts = useService(AccountService);
  const decryption = useService(UserDecryptionOptionsServiceAbstraction);

  useEffect(() => {
    let current = true;
    void firstValueFrom(accounts.activeAccount$.pipe(getUserId))
      .then((userId) => firstValueFrom(decryption.hasMasterPasswordById$(userId)))
      .then((hasMasterPassword) => {
        if (current && !hasMasterPassword) navigate("/settings/security/two-factor");
      });
    return () => {
      current = false;
    };
  }, [accounts, decryption, navigate]);

  return (
    <>
      <h1 className="tw-mt-6 tw-mb-2 tw-pb-2.5">{t("changeMasterPassword")}</h1>
      <div className="tw-max-w-lg tw-mb-12">
        <AngularComponentHost
          component={ChangePasswordComponent}
          inputs={{
            inputPasswordFlow: InputPasswordFlow.ChangePasswordWithOptionalUserKeyRotation,
          }}
        />
      </div>
      <WebauthnLoginSettings />
    </>
  );
}
