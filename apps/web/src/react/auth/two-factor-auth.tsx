import {
  ChangeEvent,
  ClipboardEvent,
  KeyboardEvent,
  MouseEvent as ReactMouseEvent,
  Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { firstValueFrom, lastValueFrom } from "rxjs";

import {
  DuoLaunchAction,
  TwoFactorAuthComponentService,
} from "@bitwarden/auth/angular/two-factor-auth/two-factor-auth-component.service";
import {
  TwoFactorAuthComponentCacheService,
  TwoFactorAuthComponentData,
} from "@bitwarden/auth/angular/two-factor-auth/two-factor-auth-component-cache.service";
import { TwoFactorAuthDuoComponentService } from "@bitwarden/auth/angular/two-factor-auth/child-components/two-factor-auth-duo/two-factor-auth-duo-component.service";
import { TwoFactorAuthEmailComponentCacheService } from "@bitwarden/auth/angular/two-factor-auth/child-components/two-factor-auth-email/two-factor-auth-email-component-cache.service";
import { TwoFactorAuthWebAuthnComponentService } from "@bitwarden/auth/angular/two-factor-auth/child-components/two-factor-auth-webauthn/two-factor-auth-webauthn-component.service";
import {
  EmailCodeSentIcon,
  SecurityKeyIcon,
  TwoFactorAuthAuthenticatorIcon,
  TwoFactorAuthDuoIcon,
  TwoFactorAuthWebAuthnIcon,
  TwoFactorAuthYubicoIcon,
} from "@bitwarden/assets/svg";
import {
  LoginStrategyServiceAbstraction,
  LoginStrategySessionTimeoutService,
  LoginSuccessHandlerService,
  TrustedDeviceUserDecryptionOption,
  UserDecryptionOptions,
  UserDecryptionOptionsServiceAbstraction,
} from "@bitwarden/auth/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { SsoLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/sso-login.service.abstraction";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { TwoFactorProviderType } from "@bitwarden/common/auth/enums/two-factor-provider-type";
import { AuthResult } from "@bitwarden/common/auth/models/domain/auth-result";
import { ForceSetPasswordReason } from "@bitwarden/common/auth/models/domain/force-set-password-reason";
import { TokenTwoFactorRequest } from "@bitwarden/common/auth/models/request/identity-token/token-two-factor.request";
import { TwoFactorProviderDetails, TwoFactorService } from "@bitwarden/common/auth/two-factor";
import { TwoFactorEmailLoginRequest } from "@bitwarden/common/auth/two-factor/request/two-factor-email-login.request";
import { WebAuthnIFrame } from "@bitwarden/common/auth/webauthn-iframe";
import { KeyConnectorService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector.service";
import { InternalMasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { AppIdService } from "@bitwarden/common/platform/abstractions/app-id.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { UserId } from "@bitwarden/common/types/guid";
import { ToastService } from "@bitwarden/react-components";
import { AnonLayoutWrapperDataService } from "@bitwarden/react-core";
import {
  Button,
  Checkbox,
  ControlState,
  cx,
  Dialog,
  DialogService,
  FormControl,
  FormField,
  Icon,
  Input,
  Item,
  ItemContent,
  ItemGroup,
  Link,
  SubmitForm,
  Svg,
  Typography,
  typographyClasses,
  useAutofocus,
  useControlState,
  useDialogRef,
  Validators,
} from "@bitwarden/react-components";
import {
  RouteParams,
  useI18n,
  useNavigate,
  useParams,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";

type ProviderData = { [key: string]: string };
type TokenChange = { token: string };

export type TwoFactorOptionsDialogResult = { type: TwoFactorProviderType };

const AUTHENTICATION_SESSION_TIMEOUT_ROUTE = "authentication-timeout";

/** `appInputVerbatim` with its default condition (`""`). */
const verbatimInputAttributes = {
  autoComplete: "off",
  autoCapitalize: "none",
  autoCorrect: "none",
  spellCheck: false,
  inputMode: "verbatim" as "text",
};

function isDuo(type: TwoFactorProviderType | null | undefined): boolean {
  return type === TwoFactorProviderType.Duo || type === TwoFactorProviderType.OrganizationDuo;
}

/** The token input shared by the authenticator and email providers. */
function VerificationCodeInput({
  token,
  control,
  type,
  onTokenInput,
  onTokenChange,
  onPasteSubmit,
  className,
}: {
  token: string;
  control: ControlState;
  type: "text" | "password";
  onTokenInput: (value: string) => void;
  onTokenChange?: (change: TokenChange) => void;
  onPasteSubmit?: (pasted: string) => void;
  className?: string;
}) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(null);
  useAutofocus(input as { current: HTMLElement | null });

  return (
    <FormField
      label={t("verificationCode")}
      control={control}
      controlId="verificationCode"
      className={className}
    >
      <Input
        id="verificationCode"
        type={type}
        ref={input}
        value={token}
        control={control}
        {...verbatimInputAttributes}
        {...{ appautofocus: "" }}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onTokenInput(event.target.value)}
        onKeyUp={
          onTokenChange
            ? (event: KeyboardEvent<HTMLInputElement>) =>
                onTokenChange({ token: event.currentTarget.value || "" })
            : undefined
        }
        onPaste={
          onPasteSubmit
            ? (event: ClipboardEvent<HTMLInputElement>) => {
                const pastedText = event.clipboardData?.getData("text")?.trim() ?? "";
                if (!pastedText) {
                  return;
                }
                event.preventDefault();
                onPasteSubmit(pastedText);
              }
            : undefined
        }
      />
    </FormField>
  );
}

type TokenProviderProps = {
  token: string;
  control: ControlState;
  onTokenInput: (value: string) => void;
  onTokenChange: (change: TokenChange) => void;
  onPasteSubmit: (pasted: string) => void;
};

/** React port of `TwoFactorAuthAuthenticatorComponent`. */
export function TwoFactorAuthAuthenticator(props: TokenProviderProps) {
  return <VerificationCodeInput type="text" {...props} />;
}

/** React port of `TwoFactorAuthYubikeyComponent`. */
export function TwoFactorAuthYubikey({
  token,
  control,
  onTokenInput,
}: Pick<TokenProviderProps, "token" | "control" | "onTokenInput">) {
  return (
    <VerificationCodeInput
      type="password"
      token={token}
      control={control}
      onTokenInput={onTokenInput}
    />
  );
}

/** React port of `TwoFactorAuthEmailComponent`, including the one-time and resent code emails. */
export function TwoFactorAuthEmail(props: TokenProviderProps) {
  const { t } = useI18n();
  const twoFactor = useService(TwoFactorService);
  const loginStrategy = useService(LoginStrategyServiceAbstraction);
  const log = useService(LogService);
  const appId = useService(AppIdService);
  const toast = useService(ToastService);
  const cache = useService(TwoFactorAuthEmailComponentCacheService);

  const twoFactorEmail = useRef<string | undefined>(undefined);
  const emailPromise = useRef<Promise<unknown> | undefined>(undefined);
  const emailSent = useRef(false);

  const sendEmail = async (doToast: boolean) => {
    if (emailPromise.current !== undefined) {
      return;
    }

    const email = await loginStrategy.getEmail();

    if (email == null) {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("sessionTimeout"),
      });
      return;
    }

    try {
      const request = new TwoFactorEmailLoginRequest();
      request.email = email;

      request.masterPasswordHash = (await loginStrategy.getMasterPasswordHash()) ?? "";
      request.ssoEmail2FaSessionToken = (await loginStrategy.getSsoEmail2FaSessionToken()) ?? "";
      request.deviceIdentifier = await appId.getAppId();
      request.authRequestAccessCode = (await loginStrategy.getAccessCode()) ?? "";
      request.authRequestId = (await loginStrategy.getAuthRequestId()) ?? "";
      emailPromise.current = twoFactor.postTwoFactorEmail(request);
      await emailPromise.current;

      emailSent.current = true;
      cache.cacheData({ emailSent: emailSent.current });

      if (doToast) {
        toast.showToast({
          variant: "success",
          title: "",
          message: t("verificationCodeEmailSent", twoFactorEmail.current),
        });
      }
    } catch (e) {
      log.error(e);
    }

    emailPromise.current = undefined;
  };

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // Like Angular's async `ngOnInit`, missing provider data rejects unhandled.
    void (async () => {
      if (cache.getCachedData()?.emailSent) {
        emailSent.current = true;
      }

      const providers = await twoFactor.getProviders();

      if (!providers || providers.size === 0) {
        throw new Error("User has no 2FA Providers");
      }

      const email2faProviderData = providers.get(TwoFactorProviderType.Email);

      if (!email2faProviderData) {
        throw new Error("Unable to retrieve email 2FA provider data");
      }

      twoFactorEmail.current = email2faProviderData.Email;

      if (!emailSent.current) {
        await sendEmail(false);
      }
    })();
    // `ngOnInit` runs once with the services of the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <VerificationCodeInput type="text" className="!tw-mb-0" {...props} />
      <div className="tw-mb-4">
        <Link
          href="#"
          className={cx("tw-text-main", typographyClasses("helper"))}
          {...{ bittypography: "helper" }}
          onClick={(event: ReactMouseEvent<HTMLAnchorElement>) => {
            // `appStopClick`
            event.preventDefault();
            event.stopPropagation();
            void sendEmail(true);
          }}
        >
          {t("resendCode")}
        </Link>
      </div>
    </>
  );
}

export type TwoFactorAuthDuoHandle = {
  launchDuoFrameless: (duoLaunchAction: DuoLaunchAction) => Promise<void>;
};

/** React port of the template-less `TwoFactorAuthDuoComponent`; the page launches it by ref. */
export function TwoFactorAuthDuo({
  providerData,
  onToken,
  ref,
}: {
  providerData: ProviderData | undefined;
  onToken: (token: string) => void;
  ref?: Ref<TwoFactorAuthDuoHandle>;
}): null {
  const { t } = useI18n();
  const toast = useService(ToastService);
  const duoComponentService = useService(TwoFactorAuthDuoComponentService);

  const duoFramelessUrl = useRef<string | undefined>(undefined);
  const latestOnToken = useRef(onToken);
  useLayoutEffect(() => {
    latestOnToken.current = onToken;
  });

  useEffect(() => {
    // This is an event stream: every Duo result submits, as the Angular subscription does.
    // eslint-disable-next-line no-restricted-syntax
    const subscription = duoComponentService.listenForDuo2faResult$().subscribe((result) => {
      latestOnToken.current(result.token);
    });
    return () => subscription.unsubscribe();
  }, [duoComponentService]);

  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    // The flow must be launched by the user so they can choose to remember the device or not.
    duoFramelessUrl.current = providerData?.AuthUrl;
    // `ngOnInit` reads the input once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      launchDuoFrameless: async (duoLaunchAction: DuoLaunchAction) => {
        switch (duoLaunchAction) {
          case DuoLaunchAction.DIRECT_LAUNCH:
            if (duoFramelessUrl.current === null || duoFramelessUrl.current === undefined) {
              toast.showToast({
                variant: "error",
                title: "",
                message: t("duoHealthCheckResultsInNullAuthUrlError"),
              });
              return;
            }
            await duoComponentService.launchDuoFrameless(duoFramelessUrl.current);
            break;
          case DuoLaunchAction.SINGLE_ACTION_POPOUT:
            await duoComponentService.openTwoFactorAuthDuoPopout?.();
            break;
          default:
            break;
        }
      },
    }),
    [duoComponentService, t, toast],
  );

  return null;
}

export type WebAuthnResult = { token: string; remember?: boolean };

/** React port of `TwoFactorAuthWebAuthnComponent`: the connector iframe or the new-tab fallback. */
export function TwoFactorAuthWebAuthn({
  onResult,
  onInNewTab,
}: {
  onResult: (result: WebAuthnResult) => void;
  onInNewTab: (inNewTab: boolean) => void;
}) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const platform = useService(PlatformUtilsService);
  const environment = useService(EnvironmentService);
  const twoFactor = useService(TwoFactorService);
  const toast = useService(ToastService);
  const webAuthnComponentService = useService(TwoFactorAuthWebAuthnComponentService);
  const log = useService(LogService);
  const params = useParams();
  const initialParams = useRef<RouteParams>(params);

  // Constructor fields.
  const [webAuthnSupported] = useState(() => platform.supportsWebAuthn(window));
  const [webAuthnNewTab] = useState(() => webAuthnComponentService.shouldOpenWebAuthnInNewTab());
  const [webAuthnReady, setWebAuthnReady] = useState(false);
  const webAuthnIframe = useRef<WebAuthnIFrame | undefined>(undefined);
  const latestOnResult = useRef(onResult);
  useLayoutEffect(() => {
    latestOnResult.current = onResult;
  });

  const authWebAuthn = useCallback(async () => {
    const providers = await twoFactor.getProviders();

    if (providers == null) {
      log.error("No 2FA providers found. Unable to authenticate with WebAuthn.");
      return;
    }

    const providerData = providers?.get(TwoFactorProviderType.WebAuthn);

    if (!webAuthnSupported || webAuthnIframe.current == null) {
      return;
    }

    webAuthnIframe.current.init(providerData);
  }, [log, twoFactor, webAuthnSupported]);

  const newTabResponseSubmitted = useRef(false);
  useEffect(() => {
    onInNewTab(webAuthnNewTab);

    const query = initialParams.current;
    if (webAuthnNewTab && query.webAuthnResponse !== undefined) {
      if (!newTabResponseSubmitted.current) {
        newTabResponseSubmitted.current = true;
        latestOnResult.current({
          token: query.webAuthnResponse,
          remember: query.remember === "true",
        });
      }
      return;
    }

    // Build the iframe for this mount; teardown stops and removes its listener (`ngOnDestroy`).
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      if (window == null || !webAuthnSupported) {
        return;
      }
      const env = await firstValueFrom(environment.environment$);
      if (!active) {
        return;
      }
      const webVaultUrl = env.getWebVaultUrl();
      webAuthnIframe.current = new WebAuthnIFrame(
        window,
        webVaultUrl,
        webAuthnNewTab,
        platform,
        i18n,
        (token: string) => {
          latestOnResult.current({ token });
        },
        (error: string) => {
          log.error("WebAuthn error: ", error);
          toast.showToast({
            variant: "error",
            title: t("errorOccurred"),
            message: t("webauthnCancelOrTimeout"),
          });
        },
        (info: string) => {
          if (info === "ready") {
            setWebAuthnReady(true);
          }
        },
      );

      if (!webAuthnNewTab) {
        timer = setTimeout(() => void authWebAuthn(), 500);
      }
    })();

    return () => {
      active = false;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      if (webAuthnIframe.current != null) {
        webAuthnIframe.current.stop();
        webAuthnIframe.current.cleanup();
        webAuthnIframe.current = undefined;
      }
    };
    // `ngOnInit`/`ngOnDestroy` with the services of the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (webAuthnNewTab) {
    return (
      <Button
        className="tw-mb-3"
        buttonType="primary"
        block
        type="button"
        onClick={(event: ReactMouseEvent<HTMLElement>) => {
          // `appStopClick`
          event.preventDefault();
          event.stopPropagation();
          void authWebAuthn();
        }}
      >
        {t("openInNewTab")}
      </Button>
    );
  }

  return (
    <div id="web-authn-frame" className="tw-mb-3">
      {!webAuthnReady && (
        <div className="tw-flex tw-items-center tw-justify-center">
          <Icon name="bwi-spinner" className="bwi-spin bwi-3x" ariaLabel={t("loading")} />
        </div>
      )}
      <iframe
        id="webauthn_iframe"
        sandbox="allow-scripts allow-same-origin"
        className={cx(!webAuthnReady && "tw-hidden")}
      ></iframe>
    </div>
  );
}

function providerIcon(type: TwoFactorProviderType) {
  switch (type) {
    case TwoFactorProviderType.Authenticator:
      return TwoFactorAuthAuthenticatorIcon;
    case TwoFactorProviderType.Email:
      return EmailCodeSentIcon;
    case TwoFactorProviderType.Duo:
    case TwoFactorProviderType.OrganizationDuo:
      return TwoFactorAuthDuoIcon;
    case TwoFactorProviderType.Yubikey:
      return TwoFactorAuthYubicoIcon;
    case TwoFactorProviderType.WebAuthn:
      return TwoFactorAuthWebAuthnIcon;
    default:
      return undefined;
  }
}

/** React port of `TwoFactorOptionsComponent`, the "select another method" dialog. */
export function TwoFactorOptionsDialog() {
  const { t } = useI18n();
  const twoFactor = useService(TwoFactorService);
  const ref = useDialogRef<TwoFactorOptionsDialogResult>();
  const [providers, setProviders] = useState<TwoFactorProviderDetails[]>([]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const supported = await twoFactor.getSupportedProviders(window);
      supported.sort((a: TwoFactorProviderDetails, b: TwoFactorProviderDetails) => a.sort - b.sort);
      setProviders(supported);
    })();
  }, [twoFactor]);

  return (
    <Dialog
      background="alt"
      size="large"
      title={t("selectTwoStepLoginMethod")}
      footer={
        <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
          {t("cancel")}
        </Button>
      }
    >
      <ItemGroup>
        {providers.map((provider) => (
          <Item key={provider.type} onClick={(): void => void ref.close({ type: provider.type })}>
            <ItemContent
              as="button"
              type="button"
              truncate={false}
              className="tw-h-auto md:tw-h-20"
              start={
                <div className="tw-w-16 md:tw-w-20 tw-mr-2 sm:tw-mr-4">
                  {providerIcon(provider.type) && <Svg content={providerIcon(provider.type)} />}
                </div>
              }
              secondary={provider.description}
            >
              {provider.name}
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
    </Dialog>
  );
}

/** `#/2fa`: two-factor token entry for every provider, then post-login routing. */
export function TwoFactorAuthPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryParams = useQueryParams();
  const params = useParams();
  const initialQuery = useRef<RouteParams>(queryParams);
  const initialParams = useRef<RouteParams>(params);
  const currentQuery = useRef<RouteParams>(queryParams);
  useEffect(() => {
    currentQuery.current = queryParams;
  }, [queryParams]);

  const loginStrategy = useService(LoginStrategyServiceAbstraction);
  const platform = useService(PlatformUtilsService);
  const dialogs = useService(DialogService);
  const log = useService(LogService);
  const twoFactor = useService(TwoFactorService);
  const userDecryptionOptions = useService(UserDecryptionOptionsServiceAbstraction);
  const ssoLogin = useService(SsoLoginServiceAbstraction);
  const masterPassword = useService(InternalMasterPasswordServiceAbstraction);
  const accountService = useService(AccountService);
  const toast = useService(ToastService);
  const componentService = useService(TwoFactorAuthComponentService);
  const layout = useService(AnonLayoutWrapperDataService);
  const environment = useService(EnvironmentService);
  const loginSuccess = useService(LoginSuccessHandlerService);
  const cache = useService(TwoFactorAuthComponentCacheService);
  const authService = useService(AuthService);
  const keyConnector = useService(KeyConnectorService);
  const sessionTimeout = useService(LoginStrategySessionTimeoutService);

  const [loading, setLoading] = useState(true);
  const orgSsoIdentifier = useRef<string | undefined>(undefined);

  const [selectedProviderType, setSelectedProviderTypeState] = useState<TwoFactorProviderType>(
    TwoFactorProviderType.Authenticator,
  );
  const selectedProviderTypeRef = useRef<TwoFactorProviderType>(selectedProviderType);
  const setSelectedProviderType = (type: TwoFactorProviderType) => {
    selectedProviderTypeRef.current = type;
    setSelectedProviderTypeState(type);
  };
  const [twoFactorProviders, setTwoFactorProviders] = useState<Map<
    TwoFactorProviderType,
    ProviderData
  > | null>(null);
  const [selectedProviderData, setSelectedProviderData] = useState<ProviderData | undefined>();
  const [duoLaunchAction, setDuoLaunchAction] = useState<DuoLaunchAction | undefined>(undefined);
  const [webAuthInNewTab, setWebAuthInNewTab] = useState(false);

  // Form group: `token` (required, updateOn submit) and `remember`.
  const [token, setTokenState] = useState("");
  const tokenRef = useRef("");
  const setToken = (value: string) => {
    tokenRef.current = value;
    setTokenState(value);
  };
  const [remember, setRememberState] = useState(false);
  const rememberRef = useRef(false);
  const setRemember = (value: boolean) => {
    rememberRef.current = value;
    setRememberState(value);
  };
  const [touchAll, setTouchAll] = useState(0);
  const tokenControl = useControlState({
    value: token,
    validators: [Validators.required],
    touchAllVersion: touchAll,
  });

  const formContent = useRef<HTMLDivElement | null>(null);
  const duoComponent = useRef<TwoFactorAuthDuoHandle | null>(null);

  const clickContinueButton = () => {
    formContent.current?.querySelector<HTMLButtonElement>("button[data-continue-button]")?.click();
  };

  const saveFormDataWithPartialData = (data: Partial<TwoFactorAuthComponentData>) => {
    const currentData = cache.getCachedData();

    cache.cacheData({
      token: data?.token ?? currentData?.token ?? "",
      remember: data?.remember ?? currentData?.remember ?? false,
      selectedProviderType: data?.selectedProviderType ?? currentData?.selectedProviderType,
    });
  };

  const onRememberChange = (value: boolean) => {
    setRemember(value);
    saveFormDataWithPartialData({ remember: !!value });
  };

  const setAnonLayoutDataByTwoFactorProviderType = (type: TwoFactorProviderType) => {
    switch (type) {
      case TwoFactorProviderType.Authenticator:
        layout.setAnonLayoutWrapperData({
          pageSubtitle: t("enterTheCodeFromYourAuthenticatorApp"),
          pageIcon: TwoFactorAuthAuthenticatorIcon,
        });
        break;
      case TwoFactorProviderType.Email:
        layout.setAnonLayoutWrapperData({
          pageSubtitle: t("enterTheCodeSentToYourEmail"),
          pageIcon: EmailCodeSentIcon,
        });
        break;
      case TwoFactorProviderType.Duo:
      case TwoFactorProviderType.OrganizationDuo:
        layout.setAnonLayoutWrapperData({
          pageSubtitle: t("duoTwoFactorRequiredPageSubtitle"),
          pageIcon: TwoFactorAuthDuoIcon,
        });
        break;
      case TwoFactorProviderType.Yubikey:
        layout.setAnonLayoutWrapperData({
          pageSubtitle: t("pressYourYubiKeyToAuthenticate"),
          pageIcon: SecurityKeyIcon,
        });
        break;
      case TwoFactorProviderType.WebAuthn:
        layout.setAnonLayoutWrapperData({
          pageSubtitle: t("followTheStepsBelowToFinishLoggingInWithSecurityKey"),
          pageIcon: TwoFactorAuthWebAuthnIcon,
        });
        break;
      default:
        log.error("setAnonLayoutDataByTwoFactorProviderType: Unhandled 2FA provider type", type);
        break;
    }
  };

  const initializeSelected2faProviderType = async (): Promise<TwoFactorProviderType> => {
    const webAuthnSupported = platform.supportsWebAuthn(window);

    if (componentService.shouldCheckForWebAuthnQueryParamResponse() && webAuthnSupported) {
      const webAuthn2faResponse = initialParams.current.webAuthnResponse;
      if (webAuthn2faResponse) {
        return TwoFactorProviderType.WebAuthn;
      }
    }

    return await twoFactor.getDefaultProvider(webAuthnSupported);
  };

  const determineDefaultSuccessRoute = async (userId: UserId): Promise<string> => {
    const activeAccountStatus = await firstValueFrom(authService.activeAccountStatus$);
    if (activeAccountStatus === AuthenticationStatus.Locked) {
      return "lock";
    }

    const forceSetPasswordReason = await firstValueFrom(
      masterPassword.forceSetPasswordReason$(userId),
    );

    if (
      forceSetPasswordReason === ForceSetPasswordReason.WeakMasterPassword ||
      forceSetPasswordReason === ForceSetPasswordReason.AdminForcePasswordReset
    ) {
      return "change-password";
    }

    return "vault";
  };

  const isTrustedDeviceEncEnabled = (
    trustedDeviceOption: TrustedDeviceUserDecryptionOption | undefined,
  ): boolean => {
    const ssoTo2faFlowActive = currentQuery.current.sso === "true";
    // `!== undefined`: a null option counts as enabled, as in Angular.
    return ssoTo2faFlowActive && trustedDeviceOption !== undefined;
  };

  const handleTrustedDeviceEncryptionEnabled = async (
    userId: UserId,
    userDecryptionOpts: UserDecryptionOptions,
  ): Promise<void> => {
    // TDE offboarding takes precedence.
    if (
      !userDecryptionOpts.hasMasterPassword &&
      userDecryptionOpts.trustedDeviceOption?.isTdeOffboarding
    ) {
      await masterPassword.setForceSetPasswordReason(ForceSetPasswordReason.TdeOffboarding, userId);
    } else if (
      !userDecryptionOpts.hasMasterPassword &&
      userDecryptionOpts.trustedDeviceOption?.hasManageResetPasswordPermission
    ) {
      // The auth guard redirects to set password after decryption; setting one before decryption
      // would create a new user key.
      await masterPassword.setForceSetPasswordReason(
        ForceSetPasswordReason.TdeUserWithoutPasswordHasPasswordResetPermission,
        userId,
      );
    }

    componentService.reloadOpenWindows?.();

    const inSingleActionPopoutWhichWasClosed = await componentService.closeSingleActionPopouts?.();

    if (inSingleActionPopoutWhichWasClosed) {
      return;
    }

    await navigate(["login-initiated"]);
  };

  const handleAuthResult = async (authResult: AuthResult) => {
    cache.clearCachedData();

    if (authResult.requiresEncryptionKeyMigration) {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("legacyEncryptionUnsupported"),
      });
      return;
    }

    // The user is fully logged in, so run post-login logic before navigating.
    await loginSuccess.run(authResult.userId, authResult.masterPassword);

    // Saved for the TDE flows (login decryption options, browser SSO on extension open).
    if (orgSsoIdentifier.current !== undefined) {
      const userId = (await firstValueFrom(accountService.activeAccount$))?.id;
      await ssoLogin.setActiveUserOrganizationSsoIdentifier(orgSsoIdentifier.current, userId);
    }

    if (
      (await firstValueFrom(keyConnector.requiresDomainConfirmation$(authResult.userId))) != null
    ) {
      await navigate(["confirm-key-connector-domain"]);
      return;
    }

    const userDecryptionOpts = await firstValueFrom(
      userDecryptionOptions.userDecryptionOptionsById$(authResult.userId),
    );

    if (isTrustedDeviceEncEnabled(userDecryptionOpts.trustedDeviceOption)) {
      return await handleTrustedDeviceEncryptionEnabled(authResult.userId, userDecryptionOpts);
    }

    // Without TDE or key connector, a user with no master password must set one.
    if (
      !userDecryptionOpts.hasMasterPassword &&
      userDecryptionOpts.keyConnectorOption === undefined
    ) {
      await navigate(["set-initial-password"], {
        queryParams: { identifier: orgSsoIdentifier.current },
      });
      return;
    }

    componentService.reloadOpenWindows?.();

    const inSingleActionPopoutWhichWasClosed = await componentService.closeSingleActionPopouts?.();

    if (inSingleActionPopoutWhichWasClosed) {
      return;
    }

    const defaultSuccessRoute = await determineDefaultSuccessRoute(authResult.userId);

    await navigate([defaultSuccessRoute], {
      queryParams: { identifier: orgSsoIdentifier.current },
    });
  };

  const submit = async (submittedToken?: string, submittedRemember?: boolean) => {
    // Duo and WebAuthn submit programmatically with a token; the other providers use the form.
    let tokenValue: string;
    if (submittedToken !== undefined) {
      if (submittedToken === "" || submittedToken === null) {
        toast.showToast({
          variant: "error",
          title: t("errorOccurred"),
          message: t("verificationCodeRequired"),
        });
        return;
      }
      tokenValue = submittedToken;
    } else {
      // `updateOn: "submit"`: validity and touched state change only on submit.
      setTouchAll((version) => version + 1);

      const tokenFormValue = tokenRef.current;
      // `Validators.required`: null and the empty string are missing; whitespace is a value.
      if (tokenFormValue == null || tokenFormValue === "") {
        return;
      }

      tokenValue = tokenFormValue.trim();
    }

    // In all flows but WebAuthn, the remember value is taken from the form.
    const rememberValue = submittedRemember ?? rememberRef.current ?? false;

    cache.cacheData({
      token: tokenValue,
      remember: rememberValue,
      selectedProviderType: selectedProviderTypeRef.current,
    });

    try {
      const authResult: AuthResult = await loginStrategy.logInTwoFactor(
        new TokenTwoFactorRequest(selectedProviderTypeRef.current, tokenValue, rememberValue),
      );
      log.info("Successfully submitted two factor token");

      await handleAuthResult(authResult);
    } catch {
      log.error("Error submitting two factor token");
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("invalidVerificationCode"),
      });
    }
  };
  const latestSubmit = useRef(submit);
  useLayoutEffect(() => {
    latestSubmit.current = submit;
  });

  const selectOtherTwoFactorMethod = async () => {
    const dialogRef = dialogs.open<TwoFactorOptionsDialogResult>(TwoFactorOptionsDialog);
    const response: TwoFactorOptionsDialogResult | string | undefined = await lastValueFrom(
      dialogRef.closed,
    );

    if (response !== undefined && response !== null && typeof response !== "string") {
      const providerData = await twoFactor.getProviders().then((providers) => {
        return providers?.get(response.type);
      });
      setSelectedProviderData(providerData);
      setSelectedProviderType(response.type);
      setAnonLayoutDataByTwoFactorProviderType(response.type);

      cache.cacheData({
        token: "",
        remember: false,
        selectedProviderType: response.type,
      });

      // `form.reset()`
      setToken("");
      setRemember(false);
      tokenControl.state.markAsUntouched?.();
    }
  };

  const launchDuo = async () => {
    if (duoComponent.current != null && duoLaunchAction !== undefined) {
      await duoComponent.current.launchDuoFrameless(duoLaunchAction);
    }
  };

  // `use2faRecoveryCode` (renamed: the `use` prefix is reserved for hooks).
  const openRecoveryCode = async () => {
    const env = await firstValueFrom(environment.environment$);
    const webVault = env.getWebVaultUrl();
    platform.launchUri(webVault + "/#/recover-2fa");
  };

  const handleEnterKeyPress = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== "Enter") {
      return;
    }
    switch (selectedProviderTypeRef.current) {
      case TwoFactorProviderType.Authenticator:
      case TwoFactorProviderType.Email:
        // Angular clicks Continue and filters the native implicit submit that follows (the form is
        // already submitting). Suppressing an input's implicit submit gives the same single submit.
        if (event.target instanceof HTMLInputElement) {
          event.preventDefault();
        }
        clickContinueButton();
        break;
      case TwoFactorProviderType.Duo:
      case TwoFactorProviderType.OrganizationDuo:
      case TwoFactorProviderType.WebAuthn:
      case TwoFactorProviderType.Yubikey:
        break;
      default:
        log.error(
          "handleEnterKeyPress: Unhandled 2FA provider type",
          selectedProviderTypeRef.current,
        );
        break;
    }
  };

  const onPasteSubmit = (pasted: string) => {
    setToken(pasted);
    clickContinueButton();
  };

  // `listenForAuthnSessionTimeout`: every timeout emission navigates.
  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax
    const subscription = sessionTimeout.loginSessionTimeout$.subscribe(() => {
      void (async () => {
        try {
          await navigate([AUTHENTICATION_SESSION_TIMEOUT_ROUTE]);
        } catch (err) {
          log.error(`Failed to navigate to ${AUTHENTICATION_SESSION_TIMEOUT_ROUTE} route`, err);
        }
      })();
    });
    return () => subscription.unsubscribe();
  }, [log, navigate, sessionTimeout]);

  // `ngOnDestroy`
  useEffect(() => {
    return () => componentService.removePopupWidthExtension?.();
  }, [componentService]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;

    void (async () => {
      orgSsoIdentifier.current = initialQuery.current.identifier ?? undefined;

      let type: TwoFactorProviderType = selectedProviderTypeRef.current;
      let loadedCachedProviderType = false;
      const cachedData = cache.getCachedData();
      if (cachedData) {
        if (cachedData.token) {
          setToken(cachedData.token);
        }
        if (cachedData.remember !== undefined) {
          setRemember(cachedData.remember);
        }
        if (cachedData.selectedProviderType !== undefined) {
          type = cachedData.selectedProviderType;
          setSelectedProviderType(type);
          loadedCachedProviderType = true;
        }
      }

      if (!loadedCachedProviderType) {
        type = await initializeSelected2faProviderType();
        setSelectedProviderType(type);
        cache.cacheData({ selectedProviderType: type });
      }

      const providers = await twoFactor.getProviders();
      setTwoFactorProviders(providers);
      if (type !== undefined) {
        setSelectedProviderData(providers?.get(type));
      }

      setAnonLayoutDataByTwoFactorProviderType(type);

      await componentService.extendPopupWidthIfRequired?.(type);

      setDuoLaunchAction(componentService.determineDuoLaunchAction());

      setLoading(false);
    })();
    // `ngOnInit` runs once with the services and route of the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) {
    return (
      <div className="tw-flex tw-items-center tw-justify-center">
        <Icon name="bwi-spinner" className="bwi-spin bwi-3x" ariaLabel={t("loading")} />
      </div>
    );
  }

  const showContinueButton =
    selectedProviderType != null &&
    selectedProviderType !== TwoFactorProviderType.WebAuthn &&
    !isDuo(selectedProviderType);

  // No "remember" when the flow has to pop out of the extension.
  const hideRememberMe =
    (isDuo(selectedProviderType) && duoLaunchAction === DuoLaunchAction.SINGLE_ACTION_POPOUT) ||
    (selectedProviderType === TwoFactorProviderType.WebAuthn && webAuthInNewTab);

  const tokenProps: TokenProviderProps = {
    token,
    control: tokenControl.state,
    onTokenInput: setToken,
    onTokenChange: saveFormDataWithPartialData,
    onPasteSubmit,
  };

  return (
    <SubmitForm onSubmit={() => submit()} autoComplete="off" onKeyDown={handleEnterKeyPress}>
      {/* `display: contents` keeps the form's layout while giving the page a handle on Continue. */}
      <div ref={formContent} className="tw-contents">
        {selectedProviderType === TwoFactorProviderType.Email && (
          <TwoFactorAuthEmail key="email" {...tokenProps} />
        )}

        {selectedProviderType === TwoFactorProviderType.Authenticator && (
          <TwoFactorAuthAuthenticator key="authenticator" {...tokenProps} />
        )}
        {selectedProviderType === TwoFactorProviderType.Yubikey && (
          <TwoFactorAuthYubikey
            key="yubikey"
            token={token}
            control={tokenControl.state}
            onTokenInput={setToken}
          />
        )}

        {isDuo(selectedProviderType) && (
          <TwoFactorAuthDuo
            key="duo"
            ref={duoComponent}
            providerData={selectedProviderData}
            onToken={(duoToken) => void latestSubmit.current(duoToken)}
          />
        )}
        {!hideRememberMe && (
          <FormControl label={t("dontAskAgainOnThisDeviceFor30Days")}>
            <Checkbox
              checked={remember}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                onRememberChange(event.target.checked)
              }
            />
          </FormControl>
        )}

        {selectedProviderType === TwoFactorProviderType.WebAuthn && (
          <TwoFactorAuthWebAuthn
            key="webauthn"
            onResult={(result) => void latestSubmit.current(result.token, result.remember)}
            onInNewTab={setWebAuthInNewTab}
          />
        )}

        {selectedProviderType == null && (
          <>
            <Typography as="p" variant="body1">
              {t("noTwoStepProviders")}
            </Typography>
            <Typography as="p" variant="body1">
              {t("noTwoStepProviders2")}
            </Typography>
          </>
        )}

        <div className="tw-flex tw-flex-col tw-space-y-3">
          {showContinueButton && (
            <Button
              type="submit"
              buttonType="primary"
              formButton
              {...{ "data-continue-button": "" }}
            >
              <span> {t("continueLoggingIn")} </span>
            </Button>
          )}

          {isDuo(selectedProviderType) && (
            <Button type="button" buttonType="primary" onClick={(): void => void launchDuo()}>
              {duoLaunchAction === DuoLaunchAction.DIRECT_LAUNCH && <span> {t("launchDuo")}</span>}
              {duoLaunchAction === DuoLaunchAction.SINGLE_ACTION_POPOUT && (
                <span> {t("popoutExtension")}</span>
              )}
            </Button>
          )}

          <p className="tw-text-center tw-mb-0">{t("or")}</p>

          {(twoFactorProviders?.size ?? 0) > 1 && (
            <Button
              type="button"
              buttonType="secondary"
              formButton
              onClick={(): void => void selectOtherTwoFactorMethod()}
            >
              <span> {t("selectAnotherMethod")} </span>
            </Button>
          )}

          <Button
            type="button"
            buttonType="secondary"
            formButton
            onClick={(): void => void openRecoveryCode()}
          >
            <span> {t("useYourRecoveryCode")} </span>
          </Button>
        </div>
      </div>
    </SubmitForm>
  );
}
