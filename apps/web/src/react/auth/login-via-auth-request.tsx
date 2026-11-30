import { MouseEvent as ReactMouseEvent, useCallback, useEffect, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import {
  AuthRequestApiServiceAbstraction,
  AuthRequestLoginCredentials,
  AuthRequestServiceAbstraction,
  LoginEmailServiceAbstraction,
  LoginStrategyServiceAbstraction,
  LoginSuccessHandlerService,
} from "@bitwarden/auth/common";
import { LoginViaAuthRequestCacheService } from "@bitwarden/auth/common/services/auth-request/default-login-via-auth-request-cache.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AnonymousHubService } from "@bitwarden/common/auth/abstractions/anonymous-hub.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthRequestType } from "@bitwarden/common/auth/enums/auth-request-type";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { AdminAuthRequestStorable } from "@bitwarden/common/auth/models/domain/admin-auth-req-storable";
import { AuthResult } from "@bitwarden/common/auth/models/domain/auth-result";
import { AuthRequest } from "@bitwarden/common/auth/models/request/auth.request";
import { AuthRequestResponse } from "@bitwarden/common/auth/models/response/auth-request.response";
import { ClientType, HttpStatusCode } from "@bitwarden/common/enums";
import { DeviceTrustServiceAbstraction } from "@bitwarden/common/key-management/device-trust/abstractions/device-trust.service.abstraction";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { AppIdService } from "@bitwarden/common/platform/abstractions/app-id.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { UserId } from "@bitwarden/common/types/guid";
import { ToastService } from "@bitwarden/react-components";
import { PasswordGenerationServiceAbstraction } from "@bitwarden/generator-legacy";
import { CryptoFunctionService } from "@bitwarden/legacy-crypto";
import { Button, Icon, Link, Typography } from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useService } from "@bitwarden/react-core";

type Flow = "standard" | "admin";
type AuthRequestKeyPair = {
  publicKey: Uint8Array | undefined;
  privateKey: Uint8Array | undefined;
};

/** `#/login-with-device`, including request creation, resumption and approval handling. */
export function LoginWithDevicePage() {
  return <LoginViaAuthRequestPage flow="standard" />;
}

/** `#/admin-approval-requested`, including pending admin-request resumption. */
export function AdminApprovalRequestedPage() {
  return <LoginViaAuthRequestPage flow="admin" />;
}

function LoginViaAuthRequestPage({ flow }: { flow: Flow }) {
  const { t } = useI18n();
  const navigate = useNavigate();

  const account = useService(AccountService);
  const anonymousHub = useService(AnonymousHubService);
  const appId = useService(AppIdService);
  const authRequestApi = useService(AuthRequestApiServiceAbstraction);
  const authRequests = useService(AuthRequestServiceAbstraction);
  const auth = useService(AuthService);
  const crypto = useService(CryptoFunctionService);
  const deviceTrust = useService(DeviceTrustServiceAbstraction);
  const environment = useService(EnvironmentService);
  const log = useService(LogService);
  const loginEmail = useService(LoginEmailServiceAbstraction);
  const loginViewCache = useService(LoginViaAuthRequestCacheService);
  const loginStrategy = useService(LoginStrategyServiceAbstraction);
  const loginSuccess = useService(LoginSuccessHandlerService);
  const passwordGeneration = useService(PasswordGenerationServiceAbstraction);
  const platform = useService(PlatformUtilsService);
  const toast = useService(ToastService);
  const validation = useService(ValidationService);

  const [clientType] = useState(() => platform.getClientType());
  const authRequestKeyPair = useRef<AuthRequestKeyPair | undefined>(undefined);
  const accessCode = useRef<string | undefined>(undefined);
  const authStatus = useRef<AuthenticationStatus | undefined>(undefined);
  const email = useRef<string | undefined>(undefined);
  const backToRoute = useRef("/login");
  const [backLinkRoute, setBackLinkRoute] = useState("/login");
  const initialized = useRef(false);
  const mounted = useRef(true);

  const [loading, setLoading] = useState(true);
  const [fingerprintPhrase, setFingerprintPhrase] = useState<string>();
  const [showResendNotification, setShowResendNotification] = useState(false);
  const currentEnvironment = useObservable(environment.environment$, null);
  const deviceManagementUrl = currentEnvironment
    ? `${currentEnvironment.getWebVaultUrl()}/#/settings/security/device-management`
    : undefined;

  const clearLoginView = useCallback(() => {
    loginViewCache.clearCacheLoginView();
  }, [loginViewCache]);

  const handleSuccessfulLoginNavigation = useCallback(
    async (userId: UserId) => {
      await loginSuccess.run(userId, null);
      await navigate(["vault"]);
    },
    [loginSuccess, navigate],
  );

  const handlePostLoginNavigation = useCallback(
    async (result: AuthResult) => {
      if (result.requiresTwoFactor) {
        await navigate(["2fa"]);
      } else {
        await handleSuccessfulLoginNavigation(result.userId);
      }
    },
    [handleSuccessfulLoginNavigation, navigate],
  );

  const buildAuthRequest = useCallback(
    async (requestEmail: string, type: AuthRequestType): Promise<AuthRequest> => {
      const keyPair = await crypto.rsaGenerateKeyPair(2048);
      authRequestKeyPair.current = { publicKey: keyPair[0], privateKey: keyPair[1] };
      const deviceIdentifier = await appId.getAppId();

      if (!authRequestKeyPair.current.publicKey) {
        const message = "No public key when building an auth request.";
        log.error(message);
        throw new Error(message);
      }

      const phrase = await authRequests.getFingerprintPhrase(
        requestEmail,
        authRequestKeyPair.current.publicKey,
      );
      setFingerprintPhrase(phrase);
      accessCode.current = await passwordGeneration.generatePassword({
        type: "password",
        length: 25,
      });

      return new AuthRequest(
        requestEmail,
        deviceIdentifier,
        Utils.fromBufferToB64(authRequestKeyPair.current.publicKey),
        type,
        accessCode.current,
      );
    },
    [appId, authRequests, crypto, log, passwordGeneration],
  );

  const handleMissingEmail = useCallback(async () => {
    toast.showToast({ variant: "error", message: t("userEmailMissing") });
    await navigate([backToRoute.current]);
  }, [navigate, t, toast]);

  const handleNewStandardAuthRequestLogin = useCallback(async () => {
    setShowResendNotification(false);
    try {
      if (!email.current) {
        log.error("Email not defined when starting standard auth request login.");
        return;
      }

      const request = await buildAuthRequest(email.current, AuthRequestType.AuthenticateAndUnlock);
      if (!request) {
        log.error("AuthRequest failed to initialize from buildAuthRequest.");
        return;
      }
      if (!authRequestKeyPair.current) {
        log.error("KeyPair failed to initialize from buildAuthRequest.");
        return;
      }

      const response = await authRequestApi.postAuthRequest(request);
      if (!authRequestKeyPair.current.privateKey) {
        log.error("No private key when trying to cache the login view.");
        return;
      }
      if (!accessCode.current) {
        log.error("No access code when trying to cache the login view.");
        return;
      }

      loginViewCache.cacheLoginView(
        response.id,
        authRequestKeyPair.current.privateKey,
        accessCode.current,
      );
      if (response.id) await anonymousHub.createHubConnection(response.id);
    } catch (error) {
      log.error(error);
    }

    setTimeout(() => {
      if (mounted.current) setShowResendNotification(true);
    }, 12_000);
  }, [anonymousHub, authRequestApi, buildAuthRequest, log, loginViewCache]);

  const handleNewAdminAuthRequestLogin = useCallback(async () => {
    try {
      if (!email.current) {
        log.error("No email when starting admin auth request login.");
        return;
      }
      const request = await buildAuthRequest(email.current, AuthRequestType.AdminApproval);
      if (!request) {
        log.error("Auth request failed to build.");
        return;
      }
      if (!authRequestKeyPair.current) {
        log.error("Key pairs failed to initialize from buildAuthRequest.");
        return;
      }

      const response = await authRequestApi.postAdminAuthRequest(request);
      const stored = new AdminAuthRequestStorable({
        id: response.id,
        privateKey: authRequestKeyPair.current.privateKey,
      });
      const userId = (await firstValueFrom(account.activeAccount$))?.id;
      if (!userId) {
        log.error("Not able to get a user id from the account service active account observable.");
        return;
      }
      await authRequests.setAdminAuthRequest(stored, userId);
      if (response.id) await anonymousHub.createHubConnection(response.id);
    } catch (error) {
      log.error(error);
    }
  }, [account, anonymousHub, authRequestApi, authRequests, buildAuthRequest, log]);

  const decryptViaApprovedAuthRequest = useCallback(
    async (response: AuthRequestResponse, privateKey: Uint8Array, userId: UserId) => {
      await authRequests.setUserKeyAfterDecryptingSharedUserKey(response, privateKey, userId);
      await authRequests.clearAdminAuthRequest(userId);
      clearLoginView();
      toast.showToast({ variant: "success", message: t("loginApproved") });

      const activeAccount = await firstValueFrom(account.activeAccount$);
      if (!activeAccount) {
        log.error("No active account defined from the account service.");
        return;
      }
      await deviceTrust.trustDeviceIfRequired(activeAccount.id);
      await handleSuccessfulLoginNavigation(userId);
    },
    [
      account,
      authRequests,
      clearLoginView,
      deviceTrust,
      handleSuccessfulLoginNavigation,
      log,
      t,
      toast,
    ],
  );

  const handleExistingAdminAuthRequestLogin = useCallback(
    async (stored: AdminAuthRequestStorable, userId: UserId) => {
      let response: AuthRequestResponse;
      try {
        response = await authRequestApi.getAuthRequest(stored.id);
      } catch (error) {
        if (error instanceof ErrorResponse && error.statusCode === HttpStatusCode.NotFound) {
          await authRequests.clearAdminAuthRequest(userId);
          await handleNewAdminAuthRequestLogin();
          return;
        }
        log.error(error);
        return;
      }

      if (!response || (response.isAnswered && !response.requestApproved)) {
        await authRequests.clearAdminAuthRequest(userId);
        await handleNewAdminAuthRequestLogin();
        return;
      }
      if (response.requestApproved) {
        await decryptViaApprovedAuthRequest(response, stored.privateKey, userId);
        return;
      }
      if (!email.current) {
        log.error("Email not defined when handling an existing an admin auth request.");
        return;
      }

      const publicKey = await crypto.rsaExtractPublicKey(stored.privateKey);
      setFingerprintPhrase(await authRequests.getFingerprintPhrase(email.current, publicKey));
      authRequestKeyPair.current = { privateKey: stored.privateKey, publicKey: undefined };
      await anonymousHub.createHubConnection(stored.id);
    },
    [
      anonymousHub,
      authRequestApi,
      authRequests,
      crypto,
      decryptViaApprovedAuthRequest,
      handleNewAdminAuthRequestLogin,
      log,
    ],
  );

  const buildAuthRequestLoginCredentials = useCallback(
    async (requestId: string, response: AuthRequestResponse) => {
      if (!authRequestKeyPair.current?.privateKey) {
        log.error("No private key set when building auth request login credentials.");
        return undefined;
      }
      if (!email.current) {
        log.error("Email not defined.");
        return undefined;
      }
      if (!accessCode.current) {
        log.error("Access code not defined when building auth request login credentials.");
        return undefined;
      }
      const userKey = await authRequests.decryptPubKeyEncryptedUserKey(
        response.key,
        authRequestKeyPair.current.privateKey,
      );
      return new AuthRequestLoginCredentials(email.current, accessCode.current, requestId, userKey);
    },
    [authRequests, log],
  );

  const handleExistingAuthRequestLogin = useCallback(
    async (requestId: string) => {
      setShowResendNotification(false);
      try {
        let response: AuthRequestResponse | undefined;
        try {
          if (authStatus.current === AuthenticationStatus.Locked) {
            response = await authRequestApi.getAuthRequest(requestId);
          } else {
            if (!accessCode.current) {
              const message = "No access code available when handling approved auth request.";
              log.error(message);
              throw new Error(message);
            }
            response = await authRequestApi.getAuthResponse(requestId, accessCode.current);
          }
        } catch (error) {
          if (!(error instanceof ErrorResponse && error.statusCode === HttpStatusCode.NotFound)) {
            log.error(error);
          }
        }
        if (!response) throw new Error("Auth request response not generated");

        if (response.isAnswered && !response.requestApproved) {
          clearLoginView();
          await handleNewStandardAuthRequestLogin();
          return;
        }
        if (response.requestApproved) {
          if (authStatus.current === AuthenticationStatus.Locked) {
            const userId = (await firstValueFrom(account.activeAccount$))?.id;
            if (!userId) {
              log.error(
                "Not able to get a user id from the account service active account observable.",
              );
              return;
            }
            if (!authRequestKeyPair.current?.privateKey) {
              log.error("No private key set when handling the authenticated flows.");
              return;
            }
            await decryptViaApprovedAuthRequest(
              response,
              authRequestKeyPair.current.privateKey,
              userId,
            );
          } else {
            const credentials = await buildAuthRequestLoginCredentials(requestId, response);
            if (!credentials) {
              log.error("Didn't set up auth request login credentials properly.");
              return;
            }
            clearLoginView();
            await handlePostLoginNavigation(await loginStrategy.logIn(credentials));
          }
          return;
        }
        await anonymousHub.createHubConnection(requestId);
      } catch (error) {
        if (error instanceof ErrorResponse) {
          await navigate([backToRoute.current]);
          validation.showError(error);
        }
        log.error(error);
      }

      setTimeout(() => {
        if (mounted.current) setShowResendNotification(true);
      }, 12_000);
    },
    [
      account,
      anonymousHub,
      authRequestApi,
      buildAuthRequestLoginCredentials,
      clearLoginView,
      decryptViaApprovedAuthRequest,
      handleNewStandardAuthRequestLogin,
      handlePostLoginNavigation,
      log,
      loginStrategy,
      navigate,
      validation,
    ],
  );

  useEffect(() => {
    mounted.current = true;
    // This is an event stream: repeated approval notifications must each run the side effect.
    // eslint-disable-next-line no-restricted-syntax
    const pushSubscription = authRequests.authRequestPushNotification$.subscribe((requestId) => {
      setLoading(true);
      void handleExistingAuthRequestLogin(requestId).catch((error: Error) => {
        toast.showToast({ variant: "error", title: t("error"), message: error.message });
        setLoading(false);
        log.error("Failed to use approved auth request: " + error.message);
      });
    });
    return () => {
      mounted.current = false;
      pushSubscription.unsubscribe();
      void anonymousHub.stopHubConnection();
      clearLoginView();
    };
  }, [anonymousHub, authRequests, clearLoginView, handleExistingAuthRequestLogin, log, t, toast]);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    void (async () => {
      authStatus.current = await firstValueFrom(auth.activeAccountStatus$);
      if (authStatus.current === AuthenticationStatus.Locked) {
        backToRoute.current = "/login-initiated";
        setBackLinkRoute("/login-initiated");
      }

      if (flow === "admin") {
        const activeAccount = await firstValueFrom(account.activeAccount$);
        if (!activeAccount?.id) {
          log.error(
            "Not able to get a user id from the account service active account observable.",
          );
        } else {
          // Angular reads the active account again while restoring the admin request.
          email.current = (await firstValueFrom(account.activeAccount$))?.email;
          let stored: AdminAuthRequestStorable | null = null;
          if (!email.current) {
            await handleMissingEmail();
          } else {
            stored = await authRequests.getAdminAuthRequest(activeAccount.id);
          }
          if (stored) await handleExistingAdminAuthRequestLogin(stored, activeAccount.id);
          else await handleNewAdminAuthRequestLogin();
        }
      } else {
        email.current = (await firstValueFrom(loginEmail.loginEmail$)) ?? undefined;
        if (!email.current) email.current = (await firstValueFrom(account.activeAccount$))?.email;

        if (!email.current) {
          await handleMissingEmail();
        } else if (loginViewCache.getCachedLoginViaAuthRequestView()) {
          const cached = loginViewCache.getCachedLoginViaAuthRequestView()!;
          log.info("Found cached auth request.");
          if (!cached.id) {
            log.error("No id on the cached auth request when in the standard auth request flow.");
          } else if (!cached.privateKey) {
            log.error(
              "No private key on the cached auth request when trying to reload cached standard auth request.",
            );
          } else if (!cached.accessCode) {
            log.error(
              "No access code on the cached auth request when trying to reload cached standard auth request.",
            );
          } else {
            const privateKey = Utils.fromB64ToArray(cached.privateKey);
            const publicKey = await crypto.rsaExtractPublicKey(privateKey);
            setFingerprintPhrase(await authRequests.getFingerprintPhrase(email.current, publicKey));
            authRequestKeyPair.current = { privateKey, publicKey: undefined };
            accessCode.current = cached.accessCode;
            await handleExistingAuthRequestLogin(cached.id);
          }
        } else {
          await handleNewStandardAuthRequestLogin();
        }
      }

      if (mounted.current) setLoading(false);
    })();
  }, [
    account,
    auth,
    authRequests,
    crypto,
    flow,
    handleExistingAdminAuthRequestLogin,
    handleExistingAuthRequestLogin,
    handleMissingEmail,
    handleNewAdminAuthRequestLogin,
    handleNewStandardAuthRequestLogin,
    log,
    loginEmail,
    loginViewCache,
  ]);

  const routeLink = (label: string) => (
    <Link
      href={`#${backLinkRoute}`}
      onClick={(event: ReactMouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        void navigate([backLinkRoute]);
      }}
    >
      {label}
    </Link>
  );

  if (loading) {
    return (
      <div className="tw-flex tw-items-center tw-justify-center">
        <Icon name="bwi-spinner" className="bwi-spin bwi-3x" ariaLabel={t("loading")} />
      </div>
    );
  }

  return (
    <div className="tw-text-center">
      {flow === "standard" ? (
        <>
          {clientType === ClientType.Web ? (
            <Typography as="p" variant="body1">
              {t("notificationSentDeviceComplete")}
            </Typography>
          ) : (
            <Typography as="div" variant="body1">
              {t("notificationSentDevicePart1")}{" "}
              <Link
                href={deviceManagementUrl}
                target="_blank"
                rel="noreferrer"
                className="tw-cursor-pointer"
              >
                {t("notificationSentDeviceAnchor")}
              </Link>
              . {t("notificationSentDevicePart2")}
            </Typography>
          )}

          <div className="tw-font-medium">{t("fingerprintPhraseHeader")}</div>
          <code className="tw-text-code">{fingerprintPhrase}</code>

          {showResendNotification && (
            <Button
              type="button"
              block
              buttonType="secondary"
              className="tw-mt-4"
              onClick={function resendNotification(): void {
                void handleNewStandardAuthRequestLogin();
              }}
            >
              {t("resendNotification")}
            </Button>
          )}

          {clientType !== ClientType.Browser && (
            <div className="tw-mt-4">
              <span>{t("needAnotherOptionV1")}</span>&nbsp;
              {routeLink(t("viewAllLogInOptions"))}
            </div>
          )}
        </>
      ) : (
        <>
          <Typography as="p" variant="body1">
            {t("youWillBeNotifiedOnceTheRequestIsApproved")}
          </Typography>
          <div className="tw-font-medium">{t("fingerprintPhraseHeader")}</div>
          <code className="tw-text-code">{fingerprintPhrase}</code>
          <div className="tw-mt-4">
            <span>{t("troubleLoggingIn")}</span>&nbsp;
            {routeLink(t("viewAllLogInOptions"))}
          </div>
        </>
      )}
    </div>
  );
}
