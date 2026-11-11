import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { firstValueFrom } from "rxjs";

import {
  emailAndOtpRequired,
  emailRequired,
  passwordHashB64Invalid,
  passwordHashB64Required,
  SendAccessDomainCredentials,
  SendAccessToken,
  SendHashedPasswordB64,
  sendIdInvalid,
  SendOtp,
  SendTokenService,
} from "@bitwarden/common/auth/send-access";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { SendAccessView } from "@bitwarden/common/tools/send/models/view/send-access.view";
import { SendApiService } from "@bitwarden/common/tools/send/services/send-api.service.abstraction";
import { SendDecryptionService } from "@bitwarden/common/tools/send/services/send-decryption.service";
import { SEND_KDF_ITERATIONS } from "@bitwarden/common/tools/send/send-kdf";
import { AuthType } from "@bitwarden/common/tools/send/types/auth-type";
import { SendType } from "@bitwarden/common/tools/send/types/send-type";
import { unsafeUrlReason } from "@bitwarden/common/tools/url-safety";
import {
  Button,
  Callout,
  ControlState,
  FormField,
  Input,
  Link,
  PasswordInputToggle,
  Spinner,
  ToastService,
  Typography,
  useControlState,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useParams, useService } from "@bitwarden/react-core";
import {
  CryptoFunctionService,
  EncArrayBuffer,
  EncryptService,
  SymmetricCryptoKey,
} from "@bitwarden/legacy-crypto";

import { SendAccessItemComponent } from "../../app/tools/send/send-access/send-access-item.component";
import { AngularComponentHost } from "../angular-component-host";

import { AnonLayoutWrapperDataService } from "@bitwarden/components";

type ViewState = { kind: "auth" } | { kind: "view"; token: SendAccessToken };

export function isValidSendAccessEmail(value: string): boolean {
  const candidate = value.trim();
  if (!candidate || candidate.length > 254) return false;
  const [local, ...rest] = candidate.split("@");
  if (rest.length !== 1 || local.length > 64) return false;
  return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/.test(
    candidate,
  );
}

export function SendAccessPage() {
  const params = useParams();
  const id = String(params.sendId ?? "");
  const key = String(params.key ?? "");
  const [view, setView] = useState<ViewState>({ kind: "auth" });

  // Angular reuses this route for sequential Send URLs. Keying the children resets every local
  // auth/decryption state just as the old component's null/next-tick transition did.
  const routeKey = `${id}:${key}`;
  return view.kind === "auth" ? (
    <SendAuth
      key={routeKey}
      id={id}
      keyValue={key}
      onGranted={(token) => setView({ kind: "view", token })}
    />
  ) : (
    <SendView
      key={routeKey}
      id={id}
      keyValue={key}
      token={view.token}
      onAuthRequired={() => setView({ kind: "auth" })}
    />
  );
}

export function SendAccessExplainerPage() {
  const { t } = useI18n();
  return (
    <div className="tw-text-center tw-text-muted">
      <Typography as="p" variant="body2" className="tw-mb-0">
        {t("sendAccessTaglineProductDesc")} {t("sendAccessTaglineLearnMore")}{" "}
        <Link
          href="https://www.bitwarden.com/products/send?source=web-vault"
          target="_blank"
          rel="noreferrer"
        >
          Bitwarden Send
        </Link>{" "}
        {t("sendAccessTaglineOr")}{" "}
        <Link href="#/signup" target="_blank" rel="noreferrer">
          {t("sendAccessTaglineSignUp")}
        </Link>{" "}
        {t("sendAccessTaglineTryToday")}
      </Typography>
    </div>
  );
}

function SendAuth({
  id,
  keyValue,
  onGranted,
}: {
  id: string;
  keyValue: string;
  onGranted: (token: SendAccessToken) => void;
}) {
  const { t } = useI18n();
  const tokenService = useService(SendTokenService);
  const crypto = useService(CryptoFunctionService);
  const toast = useService(ToastService);
  const layout = useService(AnonLayoutWrapperDataService);
  const [authType, setAuthType] = useState<AuthType>(AuthType.None);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [enterOtp, setEnterOtp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [passwordInvalid, setPasswordInvalid] = useState(false);
  const [otpSubmitted, setOtpSubmitted] = useState(false);

  const updateTitle = useCallback(
    (type: AuthType, isOtp = enterOtp, currentEmail = email) => {
      if (type === AuthType.Email) {
        layout.setAnonLayoutWrapperData(
          isOtp
            ? {
                pageTitle: { key: "enterTheCodeSentToYourEmail" },
                pageSubtitle: currentEmail || null,
              }
            : { pageTitle: { key: "verifyYourEmailToViewThisSend" }, pageSubtitle: null },
        );
      } else if (type === AuthType.Password) {
        layout.setAnonLayoutWrapperData({ pageTitle: { key: "sendAccessPasswordTitle" } });
      }
    },
    [email, enterOtp, layout],
  );

  const getToken = useCallback(
    async (credentials: SendAccessDomainCredentials | null, expiredAttempt = 0): Promise<void> => {
      let response = credentials
        ? await firstValueFrom(tokenService.getSendAccessToken$(id, credentials))
        : await firstValueFrom(tokenService.tryGetSendAccessToken$(id));
      for (
        let attempt = expiredAttempt;
        !(response instanceof SendAccessToken) && response.kind === "expired" && attempt <= 2;
        attempt++
      ) {
        response = credentials
          ? await firstValueFrom(tokenService.getSendAccessToken$(id, credentials))
          : await firstValueFrom(tokenService.tryGetSendAccessToken$(id));
      }
      if (response instanceof SendAccessToken) {
        onGranted(response);
        return;
      }
      if (response.kind === "expired") {
        return;
      }
      if (response.kind !== "expected_server") {
        setError(true);
        toast.showToast({ variant: "error", title: t("errorOccurred"), message: response.error });
        return;
      }
      if (emailRequired(response.error)) {
        setAuthType(AuthType.Email);
        updateTitle(AuthType.Email, false);
      } else if (emailAndOtpRequired(response.error)) {
        if (credentials?.kind === "email" && enterOtp) {
          toast.showToast({ variant: "success", message: t("codeResent") });
        } else if (otpSubmitted) {
          toast.showToast({ variant: "error", message: t("invalidVerificationCode") });
        }
        setOtpSubmitted(true);
        setEnterOtp(true);
        updateTitle(AuthType.Email, true, email);
      } else if (passwordHashB64Required(response.error)) {
        setAuthType(AuthType.Password);
        updateTitle(AuthType.Password);
      } else if (passwordHashB64Invalid(response.error)) {
        setPasswordInvalid(true);
      } else if (sendIdInvalid(response.error)) {
        setUnavailable(true);
      } else {
        setError(true);
        toast.showToast({
          variant: "error",
          title: t("errorOccurred"),
          message: response.error.error_description ?? "",
        });
      }
    },
    [email, enterOtp, id, onGranted, otpSubmitted, t, toast, tokenService, updateTitle],
  );

  const submit = useCallback(async () => {
    setLoading(true);
    setError(false);
    setUnavailable(false);
    try {
      if (authType === AuthType.None) {
        await getToken(null);
      } else if (authType === AuthType.Email) {
        if (!enterOtp) {
          if (isValidSendAccessEmail(email)) await getToken({ kind: "email", email: email.trim() });
        } else if (!otp.trim()) {
          toast.showToast({ variant: "error", message: t("invalidVerificationCode") });
        } else {
          await getToken({ kind: "email_otp", email: email.trim(), otp: otp as SendOtp });
        }
      } else if (password) {
        const hash = await crypto.pbkdf2(
          password,
          Utils.fromUrlB64ToArray(keyValue),
          "sha256",
          SEND_KDF_ITERATIONS,
        );
        await getToken({
          kind: "password",
          passwordHashB64: Utils.fromBufferToB64(hash) as SendHashedPasswordB64,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [authType, crypto, email, enterOtp, getToken, keyValue, otp, password, t, toast]);

  useEffect(() => {
    const timer = setTimeout(() => void submit());
    return () => clearTimeout(timer);
    // Initial token discovery runs once for this route key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // `bitSubmit`: every submit marks the form touched; an invalid form is not submitted.
  const [touchAll, setTouchAll] = useState(0);
  const passwordState = useControlState({
    value: password,
    validators: [Validators.required],
    touchAllVersion: touchAll,
  });
  // The server's rejection is `setErrors({ invalidPassword: { message } })` until the next edit.
  const passwordControl: ControlState = passwordInvalid
    ? {
        ...passwordState.state,
        status: "INVALID",
        errors: { invalidPassword: { message: t("sendPasswordInvalidAskOwner") } },
      }
    : passwordState.state;
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTouchAll((count) => count + 1);
    if (authType === AuthType.Password && passwordState.state.status === "INVALID") {
      return;
    }
    void submit();
  };
  return (
    // Angular forms are `novalidate`: the field errors show instead of the browser's bubble.
    <form noValidate onSubmit={onSubmit}>
      {error && <Typography variant="body1">{t("unexpectedErrorSend")}</Typography>}
      {unavailable ? (
        <Typography variant="body1">{t("sendAccessUnavailable")}</Typography>
      ) : authType === AuthType.Password ? (
        <>
          <FormField
            label={t("password")}
            control={passwordControl}
            hint={t("sendProtectedPasswordDontKnow")}
            suffix={<PasswordInputToggle />}
          >
            <Input
              autoFocus
              type="password"
              value={password}
              onBlur={passwordState.markAsTouched}
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                setPasswordInvalid(false);
                setPassword(event.currentTarget.value);
              }}
            />
          </FormField>
          <Button
            block
            type="submit"
            buttonType="primary"
            loading={loading}
            startIcon="bwi-sign-in"
          >
            {t("continue")}
          </Button>
        </>
      ) : authType === AuthType.Email ? (
        !enterOtp ? (
          <>
            <FormField label={t("email")}>
              <Input
                autoFocus
                required
                type="text"
                value={email}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  setEmail(event.currentTarget.value)
                }
              />
            </FormField>
            <Button
              block
              type="submit"
              buttonType="primary"
              loading={loading}
              disabled={!isValidSendAccessEmail(email)}
            >
              {t("sendCode")}
            </Button>
          </>
        ) : (
          <>
            <FormField
              label={t("verificationCode")}
              hint={
                <>
                  {t("didNotReceiveCodeContactSenderOr")}{" "}
                  <button
                    type="button"
                    className="tw-border-0 tw-bg-transparent tw-p-0 tw-text-primary-600"
                    onClick={() => void getToken({ kind: "email", email: email.trim() })}
                  >
                    {t("resendCode").toLocaleLowerCase()}
                  </button>
                </>
              }
            >
              <Input
                autoFocus
                type="text"
                value={otp}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  setOtp(event.currentTarget.value)
                }
              />
            </FormField>
            <Button block className="tw-mb-3" type="submit" buttonType="primary" loading={loading}>
              {t("viewSend")}
            </Button>
            <Button
              block
              type="button"
              onClick={() => {
                setEnterOtp(false);
                setOtpSubmitted(false);
                setOtp("");
                updateTitle(AuthType.Email, false);
              }}
            >
              {t("back")}
            </Button>
          </>
        )
      ) : loading ? (
        <div className="tw-text-center">
          <Spinner />
        </div>
      ) : null}
    </form>
  );
}

function SendView({
  keyValue,
  token,
  onAuthRequired,
}: {
  id: string;
  keyValue: string;
  token: SendAccessToken;
  onAuthRequired: () => void;
}) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const api = useService(SendApiService);
  const decryption = useService(SendDecryptionService);
  const toast = useService(ToastService);
  const layout = useService(AnonLayoutWrapperDataService);
  const [send, setSend] = useState<SendAccessView | null>(null);
  const [decKey, setDecKey] = useState<SymmetricCryptoKey | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    layout.setAnonLayoutWrapperData({ pageTitle: { key: "sendAccessContentTitle" } });
    void (async () => {
      try {
        const response = await api.postSendAccess(token);
        const [nextSend, nextKey] = await decryption.decryptSendAccess(
          response,
          Utils.fromUrlB64ToArray(keyValue),
        );
        if (!active) return;
        setSend(nextSend);
        setDecKey(nextKey);
        const item = nextSend.type === SendType.Item;
        layout.setAnonLayoutWrapperData({
          ...(item ? { pageTitle: { key: "viewItem" } } : {}),
          ...(nextSend.creatorIdentifier
            ? {
                pageSubtitle: {
                  key: item ? "sendAccessItemSubtitle" : "sendAccessCreatorIdentifier",
                  placeholders: [nextSend.creatorIdentifier],
                },
              }
            : {}),
        });
      } catch (caught) {
        if (!active) return;
        if (caught instanceof ErrorResponse && caught.statusCode === 401) onAuthRequired();
        else if (caught instanceof ErrorResponse && caught.statusCode === 404) setUnavailable(true);
        else if (caught instanceof ErrorResponse && caught.statusCode === 400) {
          toast.showToast({ variant: "error", title: t("errorOccurred"), message: caught.message });
        } else setError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [api, decryption, keyValue, layout, onAuthRequired, t, toast, token]);

  if (loading)
    return (
      <div className="tw-text-center">
        <Spinner />
      </div>
    );
  if (unavailable) return <Typography variant="body1">{t("sendAccessUnavailable")}</Typography>;
  if (error) return <Typography variant="body1">{t("unexpectedErrorSend")}</Typography>;
  if (!send) return null;
  return (
    <>
      {!send.creatorIdentifier && (
        <Callout type="warning" title={t("warning")}>
          {t("viewSendHiddenEmailWarning")}{" "}
          <a href="https://bitwarden.com/help/receive-send/" target="_blank" rel="noreferrer">
            {t("learnMore")}
          </a>
        </Callout>
      )}
      {send.type !== SendType.Item && (
        <>
          <p className="tw-text-center">
            <b>{send.name}</b>
          </p>
          <hr />
        </>
      )}
      {send.type === SendType.Text && <SendText send={send} />}
      {send.type === SendType.File && decKey && (
        <SendFile send={send} decKey={decKey} token={token} />
      )}
      {send.type === SendType.Item && <SendItem send={send} />}
      {send.expirationDate && (
        <p className="tw-text-center tw-text-muted tw-text-sm">
          {t(
            "sendExpiresOn",
            // `date: "shortTime"` and `date: "mediumDate"`
            new Intl.DateTimeFormat(i18n.translationLocale, { timeStyle: "short" }).format(
              send.expirationDate,
            ),
            new Intl.DateTimeFormat(i18n.translationLocale, { dateStyle: "medium" }).format(
              send.expirationDate,
            ),
          )}
        </p>
      )}
    </>
  );
}

function SendText({ send }: { send: SendAccessView }) {
  const { t } = useI18n();
  const platform = useService(PlatformUtilsService);
  const toast = useService(ToastService);
  const [visible, setVisible] = useState(!send.text.hidden);
  return (
    <>
      <FormField readOnly>
        <Input
          as="textarea"
          rows={8}
          readOnly
          value={visible ? send.text.text : send.text.maskedText}
        />
      </FormField>
      {send.text.hidden && (
        <Button
          block
          className="tw-mb-3"
          type="button"
          onClick={() => setVisible((value) => !value)}
        >
          {t("toggleVisibility")}
        </Button>
      )}
      <Button
        block
        className="tw-mb-3"
        type="button"
        buttonType="primary"
        startIcon="bwi-clone"
        onClick={() => {
          platform.copyToClipboard(send.text.text);
          toast.showToast({ variant: "success", message: t("valueCopied", t("sendTypeText")) });
        }}
      >
        {t("copyValue")}
      </Button>
    </>
  );
}

function SendFile({
  send,
  decKey,
  token,
}: {
  send: SendAccessView;
  decKey: SymmetricCryptoKey;
  token: SendAccessToken;
}) {
  const { t } = useI18n();
  const api = useService(SendApiService);
  const environment = useService(EnvironmentService);
  const encryption = useService(EncryptService);
  const downloads = useService(FileDownloadService);
  const toast = useService(ToastService);
  const download = async () => {
    const data = await api.getSendFileDownloadData(send, token);
    if (Utils.isNullOrWhitespace(data.url)) {
      toast.showToast({ variant: "error", message: t("missingSendFile") });
      return;
    }
    const currentEnvironment = await firstValueFrom(environment.environment$);
    if (unsafeUrlReason(data.url, currentEnvironment.getApiUrl())) {
      toast.showToast({ variant: "error", message: t("sendDownloadBlocked") });
      return;
    }
    const response = await fetch(new Request(data.url, { cache: "no-store", redirect: "manual" }));
    if (response.status !== 200) {
      toast.showToast({ variant: "error", message: t("errorOccurred") });
      return;
    }
    try {
      const encrypted = await EncArrayBuffer.fromResponse(response);
      const decrypted = await encryption.decryptFileData(encrypted, decKey);
      downloads.download({
        fileName: send.file.fileName,
        blobData: decrypted as BlobPart,
        downloadMethod: "save",
      });
    } catch {
      toast.showToast({ variant: "error", message: t("errorOccurred") });
    }
  };
  return (
    <>
      <p className="tw-text-wrap tw-break-all">{send.file.fileName}</p>
      <Button block type="button" buttonType="primary" startIcon="bwi-download" action={download}>
        {t("downloadAttachments")} ({send.file.sizeName})
      </Button>
    </>
  );
}

/**
 * The anonymous item viewer is Angular's full `app-cipher-view`, hosted until the React cipher
 * viewer lands in u29-vault-item-ui.
 */
function SendItem({ send }: { send: SendAccessView }) {
  const inputs = useMemo(() => ({ send }), [send]);
  return <AngularComponentHost component={SendAccessItemComponent} inputs={inputs} />;
}
