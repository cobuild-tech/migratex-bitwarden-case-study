import {
  ChangeEvent,
  ComponentType,
  FormEvent,
  MouseEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { firstValueFrom, lastValueFrom, map, Observable, switchMap } from "rxjs";

import {
  BitSvg,
  EmailCodeSentIcon,
  TwoFactorAuthAuthenticatorIcon,
  TwoFactorAuthDuoIcon,
  TwoFactorAuthWebAuthnIcon,
  TwoFactorAuthYubicoIcon,
} from "@bitwarden/assets/svg";
import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { TwoFactorProviderType } from "@bitwarden/common/auth/enums/two-factor-provider-type";
import { SecretVerificationRequest } from "@bitwarden/common/auth/models/request/secret-verification.request";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import {
  TwoFactorProviders,
  TwoFactorResponse,
  TwoFactorService,
  TwoFactorSetupDialogData,
} from "@bitwarden/common/auth/two-factor";
import { TwoFactorAuthenticatorDeleteRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-authenticator-delete.request";
import { TwoFactorAuthenticatorUpdateRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-authenticator-update.request";
import { TwoFactorDuoDeleteRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-duo-delete.request";
import { TwoFactorDuoUpdateRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-duo-update.request";
import { TwoFactorEmailDeleteRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-email-delete.request";
import { TwoFactorEmailSetupRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-email-setup.request";
import { TwoFactorEmailUpdateRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-email-update.request";
import { TwoFactorOrganizationDuoDeleteRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-organization-duo-delete.request";
import { TwoFactorWebAuthnChallengeRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-web-authn-challenge.request";
import { TwoFactorWebAuthnDeleteAllRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-web-authn-delete-all.request";
import { TwoFactorWebAuthnDeleteRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-web-authn-delete.request";
import { TwoFactorWebAuthnUpdateRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-web-authn-update.request";
import { TwoFactorYubiKeyDeleteRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-yubikey-delete.request";
import { TwoFactorYubiKeyUpdateRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-yubikey-update.request";
import type { TwoFactorAuthenticatorResponse } from "@bitwarden/common/auth/two-factor/response/two-factor-authenticator.response";
import type { TwoFactorDuoResponse } from "@bitwarden/common/auth/two-factor/response/two-factor-duo.response";
import type { TwoFactorEmailResponse } from "@bitwarden/common/auth/two-factor/response/two-factor-email.response";
import type { TwoFactorOrganizationDuoResponse } from "@bitwarden/common/auth/two-factor/response/two-factor-organization-duo.response";
import type { TwoFactorRecoverResponse } from "@bitwarden/common/auth/two-factor/response/two-factor-recover.response";
import type { TwoFactorWebAuthnDeleteResponse } from "@bitwarden/common/auth/two-factor/response/two-factor-web-authn-delete.response";
import type { TwoFactorWebAuthnResponse } from "@bitwarden/common/auth/two-factor/response/two-factor-web-authn.response";
import type { TwoFactorYubiKeyResponse } from "@bitwarden/common/auth/two-factor/response/two-factor-yubi-key.response";
import type { VerificationWithSecret } from "@bitwarden/common/auth/types/verification";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import {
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
  FormField,
  Icon,
  IconButton,
  Input,
  Item,
  ItemGroup,
  Link,
  Spinner,
  Svg,
  ToastService,
  Typography,
  Validators,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useParams, useService } from "@bitwarden/react-core";
import { PremiumBadge } from "@bitwarden/vault/react/vault-icon";

import { UserVerificationFormInput } from "../auth/user-verification-form-input";
import { WebHeader } from "../web-header";

type QRiousConstructor = new (options: {
  element: HTMLElement;
  value: string;
  size: number;
}) => unknown;

type ProviderRow = {
  type: TwoFactorProviderType;
  name: string;
  description: string;
  enabled: boolean;
  premium: boolean;
  sort: number;
};

const TWO_FACTOR_ICONS: Partial<Record<TwoFactorProviderType, BitSvg>> = {
  [TwoFactorProviderType.Authenticator]: TwoFactorAuthAuthenticatorIcon,
  [TwoFactorProviderType.Duo]: TwoFactorAuthDuoIcon,
  [TwoFactorProviderType.Email]: EmailCodeSentIcon,
  [TwoFactorProviderType.OrganizationDuo]: TwoFactorAuthDuoIcon,
  [TwoFactorProviderType.WebAuthn]: TwoFactorAuthWebAuthnIcon,
  [TwoFactorProviderType.Yubikey]: TwoFactorAuthYubicoIcon,
};

type VerifyDialogData = { type: TwoFactorProviderType; organizationId?: string };
type ProviderDialogData<T extends TwoFactorResponse> = TwoFactorSetupDialogData<T> & {
  onUpdated?: (enabled: boolean) => void;
  /** Set by the organization page: the Duo dialog then uses the organization Duo endpoints. */
  organizationId?: string;
};

export function formatRecoveryCode(value: string | null | undefined) {
  if (value == null) return "";
  return value
    .replace(/(.{4})/g, "$1 ")
    .trim()
    .toUpperCase();
}

export function padYubiKey(value: string | null, character = "•", size = 44) {
  if (value == null || character == null || value.length >= size) return value;
  let result = value;
  for (let i = 0; i < (size - value.length) / character.length; i++) result += character;
  return result;
}

export function findNextAvailableWebAuthnKeyId(ids: Set<number>) {
  for (let i = 1; i <= ids.size + 1; i++) if (!ids.has(i)) return i;
  throw new Error("Unable to find next available key ID");
}

export function providerDialogTitle(type: TwoFactorProviderType) {
  switch (type) {
    case -1 as TwoFactorProviderType:
      return "recoveryCodeTitle";
    case TwoFactorProviderType.Duo:
    case TwoFactorProviderType.OrganizationDuo:
      return "Duo";
    case TwoFactorProviderType.Email:
      return "emailTitle";
    case TwoFactorProviderType.WebAuthn:
      return "webAuthnTitle";
    case TwoFactorProviderType.Authenticator:
      return "authenticatorAppTitle";
    case TwoFactorProviderType.Yubikey:
      return "Yubikey";
    default:
      throw new Error(`Unknown two-factor type: ${type}`);
  }
}

function translatedProviderTitle(type: TwoFactorProviderType, t: (key: string) => string) {
  const title = providerDialogTitle(type);
  return title === "Duo" || title === "Yubikey" ? title : t(title);
}

export async function verifyApiCall(
  service: TwoFactorService,
  data: VerifyDialogData,
  request: SecretVerificationRequest,
) {
  switch (data.type) {
    case -1 as TwoFactorProviderType:
      return service.getTwoFactorRecover(request);
    case TwoFactorProviderType.Duo:
    case TwoFactorProviderType.OrganizationDuo:
      return data.organizationId
        ? service.getTwoFactorOrganizationDuo(data.organizationId, request)
        : service.getTwoFactorDuo(request);
    case TwoFactorProviderType.Email:
      return service.getTwoFactorEmail(request);
    case TwoFactorProviderType.WebAuthn:
      return service.getTwoFactorWebAuthn(request);
    case TwoFactorProviderType.Authenticator:
      return service.getTwoFactorAuthenticator(request);
    case TwoFactorProviderType.Yubikey:
      return service.getTwoFactorYubiKey(request);
    default:
      throw new Error(`Unknown two-factor type: ${data.type}`);
  }
}

/** React port of `TwoFactorVerifyComponent`. */
export function TwoFactorVerifyDialog() {
  const { t } = useI18n();
  const data = useDialogData<VerifyDialogData>();
  const ref = useDialogRef<TwoFactorSetupDialogData<TwoFactorResponse>>();
  const twoFactor = useService(TwoFactorService);
  const verification = useService(UserVerificationService);
  const secret = useRef<VerificationWithSecret | null>(null);
  const [invalidSecret, setInvalidSecret] = useState(false);
  const form = useBitForm<Record<string, never>>({ mode: "all", defaultValues: {} });

  const submit = async () => {
    try {
      if (!secret.current) throw new Error("Secret is required");
      const request = await verification.buildRequest<SecretVerificationRequest>(secret.current);
      const response = await verifyApiCall(twoFactor, data, request);
      await ref.close({
        response,
        secret: secret.current.secret,
        verificationType: secret.current.type,
      });
    } catch (error) {
      if (error instanceof ErrorResponse && error.statusCode === 400) setInvalidSecret(true);
      throw error;
    }
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        title={t("twoStepLogin")}
        subtitle={translatedProviderTitle(data.type, t)}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              {t("continue")}
            </Button>
            <Button type="button" formButton onClick={(): void => void ref.close()}>
              {t("close")}
            </Button>
          </>
        }
      >
        <UserVerificationFormInput
          onChange={(value) => {
            secret.current = value;
          }}
          invalidSecret={invalidSecret}
          onInvalidSecretChange={setInvalidSecret}
          onPasteSubmit={() => void submit()}
        />
      </Dialog>
    </BitForm>
  );
}

type PremiumDisableDialogData = {
  type: TwoFactorProviderType;
  onDisabled: () => void;
};

/** React equivalent of the custom `UserVerificationDialogComponent` premium escape hatch. */
export function DisablePremiumTwoFactorDialog() {
  const { t } = useI18n();
  const data = useDialogData<PremiumDisableDialogData>();
  const ref = useDialogRef<boolean>();
  const twoFactor = useService(TwoFactorService);
  const verification = useService(UserVerificationService);
  const toast = useService(ToastService);
  const secret = useRef<VerificationWithSecret | null>(null);
  const [invalidSecret, setInvalidSecret] = useState(false);
  const form = useBitForm<Record<string, never>>({ mode: "all", defaultValues: {} });

  const submit = async () => {
    try {
      if (!secret.current) throw new Error("Secret is required");
      const request = await verification.buildRequest<SecretVerificationRequest>(
        secret.current,
        SecretVerificationRequest,
      );
      if (data.type === TwoFactorProviderType.Yubikey) {
        const response = await twoFactor.getTwoFactorYubiKey(request);
        await twoFactor.deleteTwoFactorYubiKey(
          new TwoFactorYubiKeyDeleteRequest(response.userVerificationToken),
        );
      } else if (data.type === TwoFactorProviderType.Duo) {
        const response = await twoFactor.getTwoFactorDuo(request);
        await twoFactor.deleteTwoFactorDuo(
          new TwoFactorDuoDeleteRequest(response.userVerificationToken),
        );
      } else {
        throw new Error("disablePremium2faTypeForNonPremiumUser only supports YubiKey and Duo");
      }
      toast.showToast({ variant: "success", title: "", message: t("twoStepDisabled") });
      data.onDisabled();
      await ref.close(true);
    } catch {
      setInvalidSecret(true);
      toast.showToast({
        variant: "error",
        title: t("error"),
        message: t("userVerificationFailed"),
      });
    }
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        title={t("twoStepLogin")}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              {t("submit")}
            </Button>
            <Button type="button" formButton onClick={(): void => void ref.close(false)}>
              {t("cancel")}
            </Button>
          </>
        }
      >
        <UserVerificationFormInput
          onChange={(value) => {
            secret.current = value;
          }}
          invalidSecret={invalidSecret}
          onInvalidSecretChange={setInvalidSecret}
          onPasteSubmit={() => void submit()}
        />
      </Dialog>
    </BitForm>
  );
}

/** React port of `TwoFactorRecoveryComponent`. */
export function TwoFactorRecoveryDialog() {
  const { t } = useI18n();
  const data = useDialogData<{ response: { response: TwoFactorRecoverResponse } }>();
  const ref = useDialogRef();
  const code = formatRecoveryCode(data.response.response.code);
  const print = () => {
    const win = window.open();
    if (!win) return;
    win.document.write(
      `<div style="font-size: 18px; text-align: center;"><p>${t("twoFactorRecoveryYourCode")}:</p><code style="font-family: Menlo, Monaco, Consolas, 'Courier New', monospace;">${code}</code></div><p style="text-align: center;">${new Date()}</p>`,
    );
    win.onafterprint = () => win.close();
    win.print();
  };
  return (
    <Dialog
      title={t("twoStepLogin")}
      subtitle={t("recoveryCodeTitle")}
      footer={
        <>
          {code && (
            <Button type="button" buttonType="primary" onClick={print}>
              {t("printCode")}
            </Button>
          )}
          <Button type="button" onClick={(): void => void ref.close()}>
            {t("close")}
          </Button>
        </>
      }
    >
      {code ? (
        <>
          <Typography variant="body1" className="tw-text-center">
            {t("twoFactorRecoveryYourCode")}:
          </Typography>
          <code className="tw-text-lg tw-w-full tw-flex tw-justify-center">{code}</code>
        </>
      ) : (
        t("twoFactorRecoveryNoCode")
      )}
    </Dialog>
  );
}

function useProviderData<T extends TwoFactorResponse & { userVerificationToken: string }>() {
  const data = useDialogData<ProviderDialogData<T>>();
  const notify = (enabled: boolean) => data.onUpdated?.(enabled);
  return { data, token: data.response.userVerificationToken, notify };
}

function useProviderServices() {
  return {
    twoFactor: useService(TwoFactorService),
    dialogs: useService(DialogService),
    toast: useService(ToastService),
  };
}

function useDisableProvider(remove: () => Promise<unknown>, onDisabled: () => void) {
  const { t } = useI18n();
  const { dialogs, toast } = useProviderServices();
  return async () => {
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "disable" },
      content: { key: "twoStepDisableDesc" },
      type: "warning",
    });
    if (!confirmed) return false;
    await remove();
    toast.showToast({ variant: "success", title: "", message: t("twoStepDisabled") });
    onDisabled();
    return true;
  };
}

/** React port of `TwoFactorSetupAuthenticatorComponent`. */
export function TwoFactorAuthenticatorDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<boolean>();
  const accounts = useService(AccountService);
  const platform = useService(PlatformUtilsService);
  const log = useService(LogService);
  const { data, token: uvToken, notify } = useProviderData<TwoFactorAuthenticatorResponse>();
  const { twoFactor, dialogs } = useProviderServices();
  const [enabled, setEnabled] = useState(data.response.authenticator.enabled);
  const [key, setKey] = useState(data.response.authenticator.key);
  const [qrError, setQrError] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const form = useBitForm<{ token: string }>({ mode: "all", defaultValues: { token: "" } });
  const code = useBitField({
    control: form.control,
    name: "token",
    validators: [Validators.required, Validators.minLength(6)],
  });

  useEffect(() => {
    const script = document.createElement("script");
    script.src = "scripts/qrious.min.js";
    script.async = true;
    document.body.appendChild(script);
    let current = true;
    const draw = async () => {
      try {
        if (
          typeof (window as typeof window & { QRious?: QRiousConstructor }).QRious === "undefined"
        ) {
          await new Promise<void>((resolve, reject) => {
            script.onload = () => resolve();
            script.onerror = () => reject(new Error(t("twoStepAuthenticatorQRCanvasError")));
          });
        }
        const email = await firstValueFrom(accounts.activeAccount$.pipe(map((a) => a?.email)));
        if (!current || !canvas.current) return;
        const QRious = (window as typeof window & { QRious: QRiousConstructor }).QRious;
        new QRious({
          element: canvas.current,
          value: `otpauth://totp/Bitwarden:${Utils.encodeRFC3986URIComponent(email)}?secret=${encodeURIComponent(key)}&issuer=Bitwarden`,
          size: 160,
        });
      } catch (error) {
        log.error(error);
        if (current) setQrError(true);
      }
    };
    void draw();
    return () => {
      current = false;
      script.remove();
    };
  }, [accounts, key, log, t]);

  const disable = useDisableProvider(
    () =>
      twoFactor.deleteTwoFactorAuthenticator(new TwoFactorAuthenticatorDeleteRequest(key, uvToken)),
    () => {
      setEnabled(false);
    },
  );
  const submit = async () => {
    if (enabled) {
      const disabled = await disable();
      const status = !disabled;
      await ref.close(status);
      notify(status);
      return;
    }
    form.markAllAsTouched();
    if (!(await form.trigger())) return;
    const response = await twoFactor.putTwoFactorAuthenticator(
      new TwoFactorAuthenticatorUpdateRequest(form.getValues("token"), key, uvToken),
    );
    setEnabled(response.authenticator.enabled);
    setKey(response.authenticator.key);
    form.setValue("token", "");
    await ref.close(true);
    notify(true);
  };
  const launch = async (url: string, bitwarden = false) => {
    const confirmed = await dialogs.openSimpleDialog({
      title: bitwarden
        ? t("twoStepContinueToBitwardenUrlTitle")
        : t("continueToExternalUrlTitle", new URL(url).hostname),
      content: t(bitwarden ? "twoStepContinueToBitwardenUrlDesc" : "continueToExternalUrlDesc"),
      type: "info",
      acceptButtonText: { key: "continue" },
    });
    if (confirmed) platform.launchUri(url);
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        title={t("twoStepLogin")}
        subtitle={t("authenticatorAppTitle")}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              {t(enabled ? "disable" : "enable")}
            </Button>
            <Button type="button" formButton onClick={(): void => void ref.close(enabled)}>
              {t("close")}
            </Button>
          </>
        }
      >
        {enabled ? (
          <>
            <Callout type="success" title={t("enabled")} icon="bwi-check-circle">
              <Typography variant="body1">{t("twoStepLoginProviderEnabled")}</Typography>
              {t("twoStepAuthenticatorReaddDesc")}
            </Callout>
            <Typography variant="body1">{t("twoStepAuthenticatorNeedApp")}</Typography>
          </>
        ) : (
          <>
            <div className="tw-mb-4">
              {t("twoStepAuthenticatorInstructionPrefix")}{" "}
              <Link
                href="#"
                target="_blank"
                rel="noreferrer"
                onClick={(event: MouseEvent<HTMLAnchorElement>): void => {
                  event.preventDefault();
                  void launch("https://getaegis.app");
                }}
              >
                Aegis
              </Link>{" "}
              {t("twoStepAuthenticatorInstructionInfix1")}{" "}
              <Link
                href="#"
                target="_blank"
                rel="noreferrer"
                onClick={(event: MouseEvent<HTMLAnchorElement>): void => {
                  event.preventDefault();
                  void launch("https://2fas.com");
                }}
              >
                2FAS
              </Link>{" "}
              {t("twoStepAuthenticatorInstructionInfix2")}{" "}
              <Link
                href="#"
                target="_blank"
                rel="noreferrer"
                onClick={(event: MouseEvent<HTMLAnchorElement>): void => {
                  event.preventDefault();
                  void launch("https://bitwarden.com/products/authenticator/", true);
                }}
              >
                Bitwarden Authenticator
              </Link>{" "}
              {t("twoStepAuthenticatorInstructionSuffix")}
            </div>
            <p className="tw-text-center">
              <a
                href="https://apps.apple.com/ca/app/bitwarden-authenticator/id6497335175"
                target="_blank"
                rel="noreferrer"
              >
                <img
                  src="../../../images/download_apple_appstore.svg"
                  alt="Download on App Store"
                  height="40"
                />
              </a>
              <a
                href="https://play.google.com/store/apps/details?id=com.bitwarden.authenticator"
                target="_blank"
                rel="noreferrer"
              >
                <img
                  className="tw-ml-[10px]"
                  src="../../../images/download_google_playstore.svg"
                  alt="Get it on Google Play"
                  height="40"
                />
              </a>
            </p>
            {t("twoStepAuthenticatorScanCodeV2")}
          </>
        )}
        {enabled && <hr />}
        <p className="tw-text-center tw-mb-0">
          {qrError ? (
            <>
              <Icon name="bwi-error" className="tw-text-3xl tw-text-danger" />
              <p>{t("twoStepAuthenticatorQRCanvasError")}</p>
            </>
          ) : (
            <canvas ref={canvas} id="qr" />
          )}
          <br />
          <code title={t("key")} aria-label={t("key")}>
            {key}
          </code>
        </p>
        {!enabled && (
          <FormField
            disableMargin
            label={t("twoStepAuthenticatorEnterCodeV2")}
            control={code.control}
          >
            <Input
              value={code.field.value}
              onChange={code.field.onChange}
              onBlur={code.field.onBlur}
            />
          </FormField>
        )}
      </Dialog>
    </BitForm>
  );
}

/** React port of `TwoFactorSetupEmailComponent`. */
export function TwoFactorEmailDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<boolean>();
  const accounts = useService(AccountService);
  const { data, token: uvToken, notify } = useProviderData<TwoFactorEmailResponse>();
  const { twoFactor } = useProviderServices();
  const [enabled, setEnabled] = useState(data.response.email.enabled);
  const [sentEmail, setSentEmail] = useState("");
  const form = useBitForm<{ email: string; token: string }>({
    mode: "all",
    defaultValues: { email: data.response.email.email ?? "", token: "" },
  });
  const email = useBitField({
    control: form.control,
    name: "email",
    validators: [Validators.required, Validators.email],
  });
  const code = useBitField({
    control: form.control,
    name: "token",
    validators: [Validators.required],
  });
  useEffect(() => {
    if (!enabled && !form.getValues("email")) {
      void firstValueFrom(accounts.activeAccount$.pipe(map((a) => a?.email ?? ""))).then((value) =>
        form.setValue("email", value),
      );
    }
  }, [accounts, enabled, form]);
  const disable = useDisableProvider(
    () => twoFactor.deleteTwoFactorEmail(new TwoFactorEmailDeleteRequest(uvToken)),
    () => {
      setEnabled(false);
    },
  );
  const submit = async () => {
    form.markAllAsTouched();
    if (enabled) {
      await disable();
      // Angular emits false and the parent closes even when confirmation is declined.
      notify(false);
      await ref.close(enabled);
      return;
    }
    if (!(await form.trigger())) return;
    const response = await twoFactor.putTwoFactorEmail(
      new TwoFactorEmailUpdateRequest(form.getValues("token"), form.getValues("email"), uvToken),
    );
    setEnabled(response.email.enabled);
    form.setValue("email", response.email.email);
    form.setValue("token", "");
    notify(true);
    await ref.close(true);
  };
  const sendEmail = async () => {
    const value = form.getValues("email");
    await twoFactor.postTwoFactorEmailSetup(new TwoFactorEmailSetupRequest(value, uvToken));
    setSentEmail(value);
  };
  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        title={t("twoStepLogin")}
        subtitle={t("emailTitle")}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              {t(enabled ? "disable" : "enable")}
            </Button>
            <Button type="button" formButton onClick={(): void => void ref.close(enabled)}>
              {t("close")}
            </Button>
          </>
        }
      >
        {enabled ? (
          <>
            <Callout type="success" title={t("enabled")} icon="bwi-check-circle">
              {t("twoStepLoginProviderEnabled")}
            </Callout>
            <strong>{t("email")}:</strong> {form.getValues("email")}
          </>
        ) : (
          <>
            <p>{t("twoFactorEmailDesc")}</p>
            <FormField label={`1. ${t("twoFactorEmailEnterEmail")}`} control={email.control}>
              <Input
                inputMode="email"
                value={email.field.value}
                onChange={email.field.onChange}
                onBlur={email.field.onBlur}
              />
            </FormField>
            <div className="tw-mb-3 tw-flex tw-items-center">
              <Button type="button" buttonType="primary" action={sendEmail}>
                {t("sendEmail")}
              </Button>
              {sentEmail && <span className="tw-text-success tw-ml-3">{t("emailSent")}</span>}
            </div>
            <FormField label={`2. ${t("twoFactorEmailEnterCode")}`} control={code.control}>
              <Input
                value={code.field.value}
                onChange={code.field.onChange}
                onBlur={code.field.onBlur}
              />
            </FormField>
          </>
        )}
      </Dialog>
    </BitForm>
  );
}

/**
 * React port of `TwoFactorSetupDuoComponent`, personal and organization (`data.organizationId`).
 * Both parents close the dialog on its first status change, so it closes after enable or disable,
 * and also when the disable confirmation is declined (status still `true`).
 */
export function TwoFactorDuoDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<boolean>();
  const {
    data,
    token: uvToken,
    notify,
  } = useProviderData<TwoFactorDuoResponse | TwoFactorOrganizationDuoResponse>();
  const organizationId = data.organizationId;
  const { twoFactor } = useProviderServices();
  const [enabled, setEnabled] = useState(data.response.duo.enabled);
  const form = useBitForm<{ clientId: string; clientSecret: string; host: string }>({
    mode: "all",
    defaultValues: data.response.duo,
  });
  const clientId = useBitField({
    control: form.control,
    name: "clientId",
    validators: [Validators.required],
  });
  const clientSecret = useBitField({
    control: form.control,
    name: "clientSecret",
    validators: [Validators.required],
  });
  const host = useBitField({
    control: form.control,
    name: "host",
    validators: [Validators.required],
  });
  const disable = useDisableProvider(
    () =>
      organizationId != null
        ? twoFactor.deleteTwoFactorOrganizationDuo(
            organizationId,
            new TwoFactorOrganizationDuoDeleteRequest(uvToken),
          )
        : twoFactor.deleteTwoFactorDuo(new TwoFactorDuoDeleteRequest(uvToken)),
    () => {
      setEnabled(false);
    },
  );
  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger())) return;
    if (enabled) {
      const disabled = await disable();
      const status = !disabled;
      notify(status);
      await ref.close(status);
      return;
    }
    const values = form.getValues();
    const request = new TwoFactorDuoUpdateRequest(
      values.clientId,
      values.clientSecret,
      values.host,
      uvToken,
    );
    const response =
      organizationId != null
        ? await twoFactor.putTwoFactorOrganizationDuo(organizationId, request)
        : await twoFactor.putTwoFactorDuo(request);
    form.reset(response.duo);
    setEnabled(response.duo.enabled);
    notify(true);
    await ref.close(true);
  };
  return (
    <BitForm form={form} onSubmit={submit} autoComplete="off">
      <Dialog
        title={t("twoStepLogin")}
        subtitle="Duo"
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              {t(enabled ? "disable" : "enable")}
            </Button>
            <Button type="button" formButton onClick={(): void => void ref.close(enabled)}>
              {t("close")}
            </Button>
          </>
        }
      >
        {enabled ? (
          <>
            <Callout type="success" title={t("enabled")} icon="bwi-check-circle">
              {t("twoStepLoginProviderEnabled")}
            </Callout>
            <strong>{t("twoFactorDuoClientId")}:</strong> {form.getValues("clientId")}
            <br />
            <strong>{t("twoFactorDuoClientSecret")}:</strong> {form.getValues("clientSecret")}
            <br />
            <strong>{t("twoFactorDuoApiHostname")}:</strong> {form.getValues("host")}
          </>
        ) : (
          <>
            <Typography variant="body1">{t("twoFactorDuoDesc")}</Typography>
            <FormField label={t("twoFactorDuoClientId")} control={clientId.control}>
              <Input
                value={clientId.field.value ?? ""}
                onChange={clientId.field.onChange}
                onBlur={clientId.field.onBlur}
              />
            </FormField>
            <FormField label={t("twoFactorDuoClientSecret")} control={clientSecret.control}>
              <Input
                type="password"
                value={clientSecret.field.value ?? ""}
                onChange={clientSecret.field.onChange}
                onBlur={clientSecret.field.onBlur}
              />
            </FormField>
            <FormField label={t("twoFactorDuoApiHostname")} control={host.control}>
              <Input
                value={host.field.value ?? ""}
                placeholder={`${t("ex")} api-xxxxxxxx.duosecurity.com`}
                onChange={host.field.onChange}
                onBlur={host.field.onBlur}
              />
            </FormField>
          </>
        )}
      </Dialog>
    </BitForm>
  );
}

type WebAuthnKey = {
  id: number;
  name: string;
  configured: boolean;
  migrated?: boolean;
  removePromise: Promise<TwoFactorWebAuthnDeleteResponse> | null;
};

/** React port of `TwoFactorSetupWebAuthnComponent`. */
export function TwoFactorWebAuthnDialog() {
  const { t } = useI18n();
  const ref = useDialogRef();
  const log = useService(LogService);
  const { data, token: uvToken, notify } = useProviderData<TwoFactorWebAuthnResponse>();
  const { twoFactor, toast } = useProviderServices();
  const makeState = (
    details: TwoFactorWebAuthnResponse["webAuthn"],
  ): { enabled: boolean; keys: WebAuthnKey[]; next: number } => {
    const configured: WebAuthnKey[] = (details.keys ?? []).map((key) => ({
      ...key,
      configured: true,
      removePromise: null as Promise<TwoFactorWebAuthnDeleteResponse> | null,
    }));
    const next = findNextAvailableWebAuthnKeyId(new Set(configured.map((key) => key.id)));
    return {
      enabled: details.enabled,
      keys: [
        ...configured,
        {
          id: next,
          name: "",
          configured: false,
          removePromise: null as Promise<TwoFactorWebAuthnDeleteResponse> | null,
        },
      ],
      next,
    };
  };
  const initial = makeState(data.response.webAuthn);
  const [enabled, setEnabled] = useState(initial.enabled);
  const [keys, setKeys] = useState(initial.keys);
  const [keyId, setKeyId] = useState<number | null>(initial.next);
  const [credential, setCredential] = useState<PublicKeyCredential | null>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(false);
  const form = useBitForm<{ name: string }>({ mode: "all", defaultValues: { name: "" } });
  const name = useBitField({
    control: form.control,
    name: "name",
    validators: [Validators.required],
  });
  const apply = (details: TwoFactorWebAuthnResponse["webAuthn"]) => {
    const state = makeState(details);
    setEnabled(state.enabled);
    setKeys(state.keys);
    setKeyId(state.next);
    setCredential(null);
    setListening(false);
    setError(false);
    form.setValue("name", "");
    notify(state.enabled);
  };
  const submit = async () => {
    if (!credential || keyId == null) return;
    const response = await twoFactor.putTwoFactorWebAuthn(
      new TwoFactorWebAuthnUpdateRequest(credential, form.getValues("name"), keyId, uvToken),
    );
    apply(response.webAuthn);
    toast.showToast({
      title: t("success"),
      message: t("twoFactorProviderEnabled"),
      variant: "success",
    });
    await ref.close();
  };
  const readKey = async () => {
    if (keyId == null) return;
    const challenge = await twoFactor.getTwoFactorWebAuthnChallenge(
      new TwoFactorWebAuthnChallengeRequest(uvToken),
    );
    if (!challenge.options) {
      setError(true);
      return;
    }
    setCredential(null);
    setError(false);
    setListening(true);
    try {
      setCredential(
        (await navigator.credentials.create({
          publicKey: challenge.options,
        })) as PublicKeyCredential,
      );
      setListening(false);
    } catch (reason) {
      console.error(reason);
      setCredential(null);
      setListening(false);
      setError(true);
    }
  };
  const dialogs = useService(DialogService);
  const removeKey = async (key: WebAuthnKey) => {
    if (keys.filter((item) => item.configured).length <= 1 || key.removePromise) return;
    const confirmed = await dialogs.openSimpleDialog({
      title: key.name || t("webAuthnkeyX", key.id),
      content: { key: "removeU2fConfirmation" },
      type: "warning",
    });
    if (!confirmed) return;
    try {
      const promise = twoFactor.deleteTwoFactorWebAuthn(
        new TwoFactorWebAuthnDeleteRequest(key.id, uvToken),
      );
      setKeys((current) =>
        current.map((item) => (item.id === key.id ? { ...item, removePromise: promise } : item)),
      );
      const response = await promise;
      apply(response.webAuthn);
    } catch (reason) {
      log.error(reason);
    }
  };
  const disable = useDisableProvider(
    () => twoFactor.deleteTwoFactorWebAuthnAll(new TwoFactorWebAuthnDeleteAllRequest(uvToken)),
    () => {
      setEnabled(false);
      notify(false);
    },
  );
  const disableAll = async () => {
    if (await disable()) await ref.close();
  };
  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        size="large"
        title={t("twoStepLogin")}
        subtitle={t("webAuthnTitle")}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton disabled={!credential}>
              {t("save")}
            </Button>
            {enabled && (
              <Button type="button" formButton action={disableAll}>
                {t("disableAllKeys")}
              </Button>
            )}
            <Button type="button" formButton onClick={(): void => void ref.close()}>
              {t("close")}
            </Button>
          </>
        }
      >
        {enabled && (
          <Callout type="success" title={t("enabled")} icon="bwi-check-circle">
            {t("twoStepLoginProviderEnabled")}
          </Callout>
        )}
        <ul className="bwi-ul">
          {keys
            .filter((key) => key.configured)
            .map((key) => (
              <li key={key.id}>
                <Icon name="bwi-key" className="bwi-li" />{" "}
                <Typography as="span" variant="body1" className="tw-font-medium">
                  {key.name || t("unnamedKey")}
                </Typography>{" "}
                {!key.removePromise && key.migrated && <span>{t("webAuthnMigrated")}</span>}{" "}
                {key.removePromise && <Spinner size="sm" aria-label={t("loading")} />}
                {!key.removePromise && keys.filter((item) => item.configured).length > 1 && (
                  <>
                    -{" "}
                    <Link
                      href="#"
                      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                        event.preventDefault();
                        void removeKey(key);
                      }}
                    >
                      {t("remove")}
                    </Link>
                  </>
                )}
              </li>
            ))}
        </ul>
        <hr />
        <Typography variant="body1">{t("twoFactorWebAuthnAdd")}:</Typography>
        <ol>
          <li>{t("twoFactorU2fGiveName")}</li>
          <li>{t("twoFactorU2fPlugInReadKey")}</li>
          <li>{t("twoFactorU2fTouchButton")}</li>
          <li>{t("twoFactorU2fSaveForm")}</li>
        </ol>
        <div className="tw-flex">
          <FormField className="tw-basis-1/2" label={t("name")} control={name.control}>
            <Input
              value={name.field.value}
              onChange={name.field.onChange}
              onBlur={name.field.onBlur}
            />
          </FormField>
        </div>
        <Button
          type="button"
          className="tw-mr-2"
          action={readKey}
          disabled={listening || keyId == null || !name.field.value}
        >
          {t("readKey")}
        </Button>
        {listening && (
          <>
            <Spinner size="sm" /> {t("twoFactorU2fWaiting")}...
          </>
        )}
        {credential && (
          <>
            <Icon name="bwi-check-circle" className="tw-text-success" />{" "}
            {t("twoFactorU2fClickSave")}
          </>
        )}
        {error && (
          <>
            <Icon name="bwi-exclamation-triangle" className="tw-text-danger" />{" "}
            {t("twoFactorU2fProblemReadingTryAgain")}
          </>
        )}
      </Dialog>
    </BitForm>
  );
}

/** React port of `TwoFactorSetupYubiKeyComponent`. */
export function TwoFactorYubiKeyDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<boolean>();
  const { data, token: uvToken, notify } = useProviderData<TwoFactorYubiKeyResponse>();
  const { twoFactor, toast } = useProviderServices();
  const details = data.response.yubiKey;
  const [enabled, setEnabled] = useState(details.enabled);
  const [keys, setKeys] = useState([
    details.key1,
    details.key2,
    details.key3,
    details.key4,
    details.key5,
  ]);
  const [existing, setExisting] = useState(keys.map((key) => padYubiKey(key) ?? ""));
  const [nfc, setNfc] = useState(details.nfc || !details.enabled);
  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const response = await twoFactor.putTwoFactorYubiKey(
      new TwoFactorYubiKeyUpdateRequest(keys[0], keys[1], keys[2], keys[3], keys[4], nfc, uvToken),
    );
    const next = response.yubiKey;
    const values = [next.key1, next.key2, next.key3, next.key4, next.key5];
    setEnabled(next.enabled);
    setKeys(values);
    setExisting(values.map((key) => padYubiKey(key) ?? ""));
    toast.showToast({ title: t("success"), message: t("yubikeysUpdated"), variant: "success" });
    notify(next.enabled);
  };
  const disable = useDisableProvider(
    () => twoFactor.deleteTwoFactorYubiKey(new TwoFactorYubiKeyDeleteRequest(uvToken)),
    () => {
      setEnabled(false);
      setKeys(["", "", "", "", ""]);
      setExisting(["", "", "", "", ""]);
      notify(false);
    },
  );
  return (
    <form onSubmit={(event) => void submit(event)}>
      <Dialog
        size="large"
        title={t("twoStepLogin")}
        subtitle="YubiKey"
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              {t("save")}
            </Button>
            {enabled && (
              <Button type="button" formButton action={disable}>
                {t("disableAllKeys")}
              </Button>
            )}
            <Button type="button" formButton onClick={(): void => void ref.close(enabled)}>
              {t("close")}
            </Button>
          </>
        }
      >
        {enabled && (
          <Callout type="success" title={t("enabled")} icon="bwi-check-circle">
            {t("twoStepLoginProviderEnabled")}
          </Callout>
        )}
        <Callout type="warning">
          <Typography variant="body1">{t("twoFactorYubikeyWarning")}</Typography>
          <ul className="tw-mb-0">
            <li>{t("twoFactorYubikeySupportUsb")}</li>
            <li>{t("twoFactorYubikeySupportMobile")}</li>
          </ul>
        </Callout>
        <Typography variant="body1">{t("twoFactorYubikeyAdd")}:</Typography>
        <ol>
          <li>{t("twoFactorYubikeyPlugIn")}</li>
          <li>{t("twoFactorYubikeySelectKey")}</li>
          <li>{t("twoFactorYubikeyTouchButton")}</li>
          <li>{t("twoFactorYubikeySaveForm")}</li>
        </ol>
        <hr />
        <div className="tw-flex tw-flex-col tw-mt-4">
          {keys.map((key, index) => (
            <div key={index}>
              {existing[index] ? (
                <>
                  <label className="tw-block">{t("yubikeyX", String(index + 1))}</label>
                  <div className="tw-flex tw-justify-between tw-mb-4">
                    <span className="tw-mr-2 tw-self-center">{existing[index]}</span>
                    <IconButton
                      type="button"
                      icon="bwi-minus-circle"
                      buttonType="dangerGhost"
                      label={t("remove")}
                      onClick={() => {
                        setKeys((values) => values.map((value, i) => (i === index ? "" : value)));
                        setExisting((values) =>
                          values.map((value, i) => (i === index ? "" : value)),
                        );
                      }}
                    />
                  </div>
                </>
              ) : (
                <FormField label={t("yubikeyX", String(index + 1))}>
                  <Input
                    type="password"
                    aria-label={t("yubikeyX", String(index + 1))}
                    value={key}
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      setKeys((values) =>
                        values.map((value, i) => (i === index ? event.target.value : value)),
                      )
                    }
                  />
                </FormField>
              )}
            </div>
          ))}
        </div>
        <Typography variant="body1" className="tw-font-medium tw-mb-2">
          {t("nfcSupport")}
        </Typography>
        <FormControl
          disableMargin
          label={t("twoFactorYubikeySupportsNfc")}
          hint={t("twoFactorYubikeySupportsNfcDesc")}
        >
          <Checkbox checked={nfc} onChange={(event) => setNfc(event.target.checked)} />
        </FormControl>
      </Dialog>
    </form>
  );
}

const providerDialogs: Partial<Record<TwoFactorProviderType, ComponentType>> = {
  [TwoFactorProviderType.Authenticator]: TwoFactorAuthenticatorDialog,
  [TwoFactorProviderType.Email]: TwoFactorEmailDialog,
  [TwoFactorProviderType.Duo]: TwoFactorDuoDialog,
  [TwoFactorProviderType.WebAuthn]: TwoFactorWebAuthnDialog,
  [TwoFactorProviderType.Yubikey]: TwoFactorYubiKeyDialog,
};

/** The provider rows `TwoFactorSetupComponent.ngOnInit` builds, sorted, before statuses load. */
export function twoFactorProviderRows(
  include: (type: TwoFactorProviderType) => boolean,
): ProviderRow[] {
  return Object.values(TwoFactorProviders)
    .filter((provider) => provider && include(provider.type))
    .map((provider) => ({
      type: provider!.type,
      name: provider!.name ?? "",
      description: provider!.description ?? "",
      enabled: false,
      premium: provider!.premium,
      sort: provider!.sort,
    }))
    .sort((a, b) => a.sort - b.sort);
}

/**
 * Provider rows and their enabled status, loaded once per `load` identity (the Angular
 * `getTwoFactorProviders()` + `load()`), with `update` as `updateStatus`.
 */
function useTwoFactorProviders(
  include: (type: TwoFactorProviderType) => boolean,
  load: (() => Promise<{ data: { type: TwoFactorProviderType; enabled: boolean }[] }>) | null,
) {
  const [providers, setProviders] = useState<ProviderRow[]>(() => twoFactorProviderRows(include));
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (load == null) return;
    let current = true;
    void load().then((response) => {
      if (!current) return;
      setProviders((rows) =>
        rows.map((row) => ({
          ...row,
          enabled: response.data.find((item) => item.type === row.type)?.enabled ?? false,
        })),
      );
      setLoading(false);
    });
    return () => {
      current = false;
    };
  }, [load]);
  const update = (type: TwoFactorProviderType, enabled: boolean) =>
    setProviders((rows) => rows.map((row) => (row.type === type ? { ...row, enabled } : row)));
  return { providers, loading, update };
}

function useCanAccessPremium() {
  const accounts = useService(AccountService);
  const billing = useService(BillingAccountProfileStateService);
  const premium$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        switchMap((account) => billing.hasPremiumFromAnySource$(account.id)),
      ),
    [accounts, billing],
  );
  return useObservable(premium$, false);
}

type ProviderListProps = {
  providers: ProviderRow[];
  canAccessPremium: boolean;
  onManage: (type: TwoFactorProviderType) => void;
  onDisablePremium: (type: TwoFactorProviderType) => void;
};

/** The `bit-item-group` of providers shared by the personal and organization templates. */
function TwoFactorProviderList({
  providers,
  canAccessPremium,
  onManage,
  onDisablePremium,
}: ProviderListProps) {
  const { t } = useI18n();
  return (
    <ItemGroup aria-label={t("providers")}>
      {providers.map((provider) => (
        <Item
          key={provider.type}
          className="tw-py-4"
          end={
            provider.premium && provider.enabled && !canAccessPremium ? (
              <Button
                type="button"
                buttonType="danger"
                onClick={(): void => onDisablePremium(provider.type)}
              >
                {t("disable")}
              </Button>
            ) : (
              <Button
                type="button"
                disabled={!canAccessPremium && provider.premium}
                onClick={(): void => onManage(provider.type)}
              >
                {t("manage")}
              </Button>
            )
          }
        >
          <div slot="start" className="tw-min-w-[120px] tw-flex tw-justify-center">
            {TWO_FACTOR_ICONS[provider.type] && (
              <Svg content={TWO_FACTOR_ICONS[provider.type]!} ariaLabel={provider.name} />
            )}
          </div>
          <div bit-item-content="" className="tw-px-4">
            <h3 className="tw-mb-0">
              <div
                className="tw-font-medium tw-text-base"
                style={provider.enabled || provider.premium ? { display: "inline-block" } : {}}
              >
                {provider.name}
              </div>
              {provider.enabled && (
                <Icon
                  name="bwi-check"
                  className="tw-text-success-600 bwi-fw tw-ml-2"
                  ariaLabel={t("enabled")}
                />
              )}
              {provider.premium && <PremiumBadge />}
            </h3>
            <div className="tw-mt-2 tw-text-wrap">{provider.description}</div>
          </div>
        </Item>
      ))}
    </ItemGroup>
  );
}

function ProvidersHeading({ loading, className }: { loading: boolean; className?: string }) {
  const { t } = useI18n();
  return (
    <h2 className={className}>
      {t("providers")} {loading && <Spinner size="sm" aria-label={t("loading")} />}
    </h2>
  );
}

function useVerifyTwoFactor() {
  const dialogs = useService(DialogService);
  return async (type: TwoFactorProviderType, organizationId?: string) => {
    const data: VerifyDialogData = organizationId == null ? { type } : { type, organizationId };
    const verifyRef = dialogs.open<TwoFactorSetupDialogData<TwoFactorResponse>, VerifyDialogData>(
      TwoFactorVerifyDialog,
      { data },
    );
    return await lastValueFrom(verifyRef.closed);
  };
}

const isPersonalProvider = (type: TwoFactorProviderType) =>
  type !== TwoFactorProviderType.OrganizationDuo;
const isOrganizationProvider = (type: TwoFactorProviderType) =>
  type === TwoFactorProviderType.OrganizationDuo;

/** React route for personal `#/settings/security/two-factor`. */
export function TwoFactorSetupPage() {
  const { t } = useI18n();
  const twoFactor = useService(TwoFactorService);
  const dialogs = useService(DialogService);
  const accounts = useService(AccountService);
  const policies = useService(PolicyService);
  const canAccessPremium = useCanAccessPremium();
  const policy$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((id) => policies.policyAppliesToUser$(PolicyType.TwoFactorAuthentication, id)),
      ),
    [accounts, policies],
  );
  const policyApplies = useObservable(policy$, false);
  const load = useMemo(() => () => twoFactor.getEnabledTwoFactorProviders(), [twoFactor]);
  const { providers, loading, update } = useTwoFactorProviders(isPersonalProvider, load);
  const verify = useVerifyTwoFactor();
  const manage = async (type: TwoFactorProviderType) => {
    const result = await verify(type);
    if (!result) return;
    const component = providerDialogs[type];
    if (!component) return;
    dialogs.open(component, {
      data: { ...result, onUpdated: (enabled: boolean) => update(type, enabled) },
    });
  };
  const recovery = async () => {
    const result = await verify(-1 as TwoFactorProviderType);
    if (result) dialogs.open(TwoFactorRecoveryDialog, { data: { response: result } });
  };
  const disablePremium = (type: TwoFactorProviderType) => {
    dialogs.open(DisablePremiumTwoFactorDialog, {
      data: { type, onDisabled: () => update(type, false) },
    });
  };
  const showPolicyWarning =
    providers.filter((provider) => provider.enabled).length === 1 && policyApplies;
  return (
    <div className="tw-mt-6">
      <h1 className="tw-mb-2 tw-pb-2.5">{t("twoStepLogin")}</h1>
      <p>{t("twoStepLoginDesc")}</p>
      <Callout type="warning">
        <p>{t("yourSingleUseRecoveryCode")}</p>
        <Button type="button" buttonType="warning" onClick={(): void => void recovery()}>
          {t("viewRecoveryCode")}
        </Button>
      </Callout>
      <ProvidersHeading loading={loading} className="mt-5" />
      {showPolicyWarning && <Callout type="warning">{t("twoStepLoginPolicyUserWarning")}</Callout>}
      <TwoFactorProviderList
        providers={providers}
        canAccessPremium={canAccessPremium}
        onManage={(type) => void manage(type)}
        onDisablePremium={disablePremium}
      />
    </div>
  );
}

/**
 * React port of the organization `TwoFactorSetupComponent`
 * (`organizations/:organizationId/settings/two-factor`): the shared template with only the
 * organization Duo provider, no recovery code and no policy warning.
 */
export function OrganizationTwoFactorSetupPage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const navigate = useNavigate();
  const twoFactor = useService(TwoFactorService);
  const dialogs = useService(DialogService);
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const config = useService(ConfigService);
  const canAccessPremium = useCanAccessPremium();
  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const showBreadcrumbs = useObservable(vfo1$, false);
  const organization$ = useMemo<Observable<Organization | undefined>>(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => organizations.organizations$(userId)),
        getOrganizationById(organizationId),
      ),
    [accounts, organizations, organizationId],
  );
  const organization = useObservable(organization$, undefined);
  // Angular loads the providers once the organization has emitted.
  const hasOrganization = organization !== undefined;
  const load = useMemo(
    () =>
      hasOrganization ? () => twoFactor.getTwoFactorOrganizationProviders(organizationId) : null,
    [hasOrganization, twoFactor, organizationId],
  );
  const { providers, loading, update } = useTwoFactorProviders(isOrganizationProvider, load);
  const verify = useVerifyTwoFactor();
  const manage = async (type: TwoFactorProviderType) => {
    if (type !== TwoFactorProviderType.OrganizationDuo) return;
    const result = await verify(type, organizationId);
    if (!result) return;
    dialogs.open(TwoFactorDuoDialog, {
      data: {
        ...result,
        organizationId,
        onUpdated: (enabled: boolean) => update(type, enabled),
      },
    });
  };
  const isEnterpriseOrg = organization?.productTierType === ProductTierType.Enterprise;
  const policiesPath = ["/organizations", organizationId, "settings", "policies"];

  const breadcrumbs = showBreadcrumbs ? (
    <Breadcrumbs>
      <Breadcrumb icon="bwi-cog" href={`#/organizations/${organizationId}/settings`}>
        {t("settings")}
      </Breadcrumb>
      <Breadcrumb active>{t("twoStepLogin")}</Breadcrumb>
    </Breadcrumbs>
  ) : undefined;

  return (
    <>
      <WebHeader title={t("twoStepLogin")} breadcrumbs={breadcrumbs} />
      <Container>
        <p>
          {isEnterpriseOrg ? (
            <>
              {t("twoStepLoginEnterpriseDescStart")}{" "}
              <Link
                href={`#${policiesPath.join("/")}`}
                onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                  event.preventDefault();
                  void navigate(policiesPath);
                }}
              >
                {t("twoStepLoginPolicy")}.
              </Link>
              <br />
              {t("twoStepLoginOrganizationDuoDesc")}
              <br />
              <br />
              {t("twoStepLoginOrganizationSsoDesc")}
            </>
          ) : (
            <>
              {t("twoStepLoginTeamsDesc")}
              <br />
              {t("twoStepLoginOrganizationDuoDesc")}
            </>
          )}
        </p>
        <ProvidersHeading loading={loading} />
        <TwoFactorProviderList
          providers={providers}
          canAccessPremium={canAccessPremium}
          onManage={(type) => void manage(type)}
          // No organization provider is premium, so this button never shows.
          onDisablePremium={() => undefined}
        />
      </Container>
    </>
  );
}
