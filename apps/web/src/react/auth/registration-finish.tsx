import { useEffect, useMemo, useRef, useState } from "react";

import { AuthRoute } from "@bitwarden/angular/auth/constants";
import { getOpenOrgInviteStatusErrorUi } from "@bitwarden/angular/auth/organization-invite";
import { PremiumInterestStateService } from "@bitwarden/angular/billing/services/premium-interest/premium-interest-state.service.abstraction";
import { ExpiredIcon } from "@bitwarden/assets/svg";
import {
  InputPasswordComponent,
  InputPasswordFlow,
  PasswordInputResult,
  RegistrationFinishService,
} from "@bitwarden/auth/angular";
import {
  LoginStrategyServiceAbstraction,
  LoginSuccessHandlerService,
  PasswordLoginCredentials,
} from "@bitwarden/auth/common";
import { MasterPasswordPolicyOptions } from "@bitwarden/common/admin-console/models/domain/master-password-policy-options";
import { AccountApiService } from "@bitwarden/common/auth/abstractions/account-api.service";
import { DeepLinkRedirectService } from "@bitwarden/common/auth/deep-link-redirect";
import { RegisterVerificationEmailClickedRequest } from "@bitwarden/common/auth/models/request/registration/register-verification-email-clicked.request";
import {
  OpenOrganizationInvite,
  OpenOrgInviteUnsealError,
  OrganizationInviteService,
} from "@bitwarden/common/auth/organization-invite";
import { HttpStatusCode } from "@bitwarden/common/enums";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { AnonLayoutWrapperDataService, ToastService } from "@bitwarden/components";
import { Button, Icon } from "@bitwarden/react-components";
import {
  RouteParams,
  useI18n,
  useNavigate,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";

import { AngularComponentHost } from "../angular-component-host";

/** The query-param inputs of the finish page, read once on first render. */
type FinishParams = {
  email?: string;
  emailVerificationToken?: string;
  orgSponsoredFreeFamilyPlanToken?: string;
  acceptEmergencyAccessInviteToken?: string;
  emergencyAccessId?: string;
  providerInviteToken?: string;
  providerUserId?: string;
  premiumInterest: boolean;
  sealedOpenOrgInviteData: string | null;
};

function parseFinishParams(qParams: RouteParams): FinishParams {
  const params: FinishParams = { premiumInterest: false, sealedOpenOrgInviteData: null };
  if (qParams.email != null && qParams.email.indexOf("@") > -1) {
    params.email = qParams.email;
  }
  if (qParams.token != null) {
    params.emailVerificationToken = qParams.token;
  }
  if (qParams.orgSponsoredFreeFamilyPlanToken != null) {
    params.orgSponsoredFreeFamilyPlanToken = qParams.orgSponsoredFreeFamilyPlanToken;
  }
  if (qParams.acceptEmergencyAccessInviteToken != null && qParams.emergencyAccessId) {
    params.acceptEmergencyAccessInviteToken = qParams.acceptEmergencyAccessInviteToken;
    params.emergencyAccessId = qParams.emergencyAccessId;
  }
  if (qParams.providerInviteToken != null && qParams.providerUserId != null) {
    params.providerInviteToken = qParams.providerInviteToken;
    params.providerUserId = qParams.providerUserId;
  }
  if (qParams.fromMarketing === "premium") {
    params.premiumInterest = true;
  }
  if (qParams.sealedOpenOrgInviteData != null && qParams.sealedOpenOrgInviteData !== "") {
    params.sealedOpenOrgInviteData = qParams.sealedOpenOrgInviteData;
  }
  return params;
}

type ViewState =
  | { kind: "loading" }
  | {
      kind: "error";
      messageKey: string;
      button: { labelI18nKey: string; navigateTo: string } | null;
    }
  | { kind: "password-form" };

const PRIMARY_BUTTON_TEXT = { key: "createAccount" };

/**
 * `finish-signup`: web-only React port of `RegistrationFinishComponent`. Unseals an open-invite
 * handoff, applies invite or default titles, then hosts the Angular `InputPasswordComponent` and
 * finishes registration, auto-login and the post-login redirect.
 */
export function RegistrationFinishPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const query = useQueryParams();
  const toast = useService(ToastService);
  const registrationFinish = useService(RegistrationFinishService);
  const validation = useService(ValidationService);
  const accountApi = useService(AccountApiService);
  const loginStrategy = useService(LoginStrategyServiceAbstraction);
  const log = useService(LogService);
  const layout = useService(AnonLayoutWrapperDataService);
  const loginSuccessHandler = useService(LoginSuccessHandlerService);
  const premiumInterestState = useService(PremiumInterestStateService);
  const deepLinkRedirect = useService(DeepLinkRedirectService);
  const organizationInvite = useService(OrganizationInviteService);

  // `firstValueFrom(activatedRoute.queryParams)`: later changes are ignored.
  const [initialQuery] = useState(query);
  const [params] = useState(() => parseFinishParams(initialQuery));
  const [viewState, setViewState] = useState<ViewState>({ kind: "loading" });
  const [submitting, setSubmitting] = useState(false);
  const [masterPasswordPolicyOptions, setMasterPasswordPolicyOptions] =
    useState<MasterPasswordPolicyOptions | null>(null);
  // Read by the submit handler for the `/join` replay; set during init.
  const unsealedOpenOrgInvite = useRef<OpenOrganizationInvite | null>(null);

  const setDefaultPageTitleAndSubtitle = () =>
    layout.setAnonLayoutWrapperData({
      pageTitle: { key: "setAStrongPassword" },
      pageSubtitle: { key: "finishCreatingYourAccountBySettingAPassword" },
    });

  const handleRegisterVerificationEmailClickedError = async (e: unknown) => {
    if (e instanceof ErrorResponse) {
      if (e.statusCode === HttpStatusCode.BadRequest && e.message.includes("Expired link")) {
        await navigate(["/signup-link-expired"]);
      } else {
        validation.showError(e);
      }
    } else {
      validation.showError(e);
    }
  };

  const registerVerificationEmailClicked = async (email: string, token: string) => {
    const request = new RegisterVerificationEmailClickedRequest(email, token);
    try {
      const result = await accountApi.registerVerificationEmailClicked(request);
      if (result == null) {
        toast.showToast({ title: null, message: t("emailVerifiedV2"), variant: "success" });
      }
    } catch (e) {
      await handleRegisterVerificationEmailClickedError(e);
    }
  };

  const logOpenOrgInviteUnsealError = (result: OpenOrgInviteUnsealError) => {
    switch (result.kind) {
      case "secret-miss":
        log.warning(
          "RegistrationFinishComponent: no HighEntropySecret stored for email during open-org-invite handoff.",
        );
        return;
      case "crypto-failure":
        log.error("RegistrationFinishComponent: SDK crypto failure unsealing open-org-invite.");
        return;
      case "unexpected":
        log.error(
          `RegistrationFinishComponent: unexpected open-org-invite unseal failure: ${result.errorMessage}`,
        );
        return;
    }
  };

  /** Returns `false` when an error view has been rendered and init must stop. */
  const tryHydrateOpenInviteFromSealedData = async (): Promise<boolean> => {
    const { email, sealedOpenOrgInviteData } = params;
    if (sealedOpenOrgInviteData == null || !email) {
      return true;
    }
    const unsealResult = await organizationInvite.unsealOpenOrgInvite(
      email,
      sealedOpenOrgInviteData,
    );
    // Both single-use: invalidate before any early return so refresh/back-nav can't retry.
    await organizationInvite.clearSealedOpenOrgInviteSecret(email);
    await navigate([], {
      relative: true,
      queryParams: { sealedOpenOrgInviteData: null },
      queryParamsHandling: "merge",
      replaceUrl: true,
    });

    if (unsealResult.kind !== "ok") {
      logOpenOrgInviteUnsealError(unsealResult);
      layout.setAnonLayoutWrapperData({
        pageTitle: { key: "registrationSealedOpenOrgInviteDecryptionFailedTitle" },
        pageIcon: ExpiredIcon,
      });
      setViewState({
        kind: "error",
        messageKey: "registrationSealedOpenOrgInviteDecryptionFailedMessage",
        button: { labelI18nKey: "goToLogin", navigateTo: `/${AuthRoute.Login}` },
      });
      return false;
    }

    const linkData = unsealResult.invite;
    const statusResult = await organizationInvite.getOpenOrgInviteStatus(
      linkData.organizationId,
      linkData.inviteLinkCode,
    );

    if (statusResult.kind !== "ok") {
      if (statusResult.kind === "unexpected") {
        log.error(
          `RegistrationFinishComponent: open-org-invite status fetch failed: ${statusResult.errorMessage}`,
        );
      }
      const statusErrorUi = getOpenOrgInviteStatusErrorUi(statusResult.kind, false);
      layout.setAnonLayoutWrapperData(statusErrorUi.anonLayoutData);
      let button: { labelI18nKey: string; navigateTo: string } | null = null;
      // `isAuthed: false` pins the mapper's button to `go-to-login`.
      if (statusErrorUi.button.kind === "go-to-login") {
        button = statusErrorUi.button;
      } else {
        log.error(
          `RegistrationFinishComponent: unexpected mapper button kind '${statusErrorUi.button.kind}' — expected 'go-to-login'.`,
        );
      }
      setViewState({ kind: "error", messageKey: statusErrorUi.bodyMessageI18nKey, button });
      return false;
    }

    const invite = OpenOrganizationInvite.fromLinkDataAndStatus(linkData, statusResult.status);
    await organizationInvite.setOrganizationInvite(invite);
    unsealedOpenOrgInvite.current = invite;
    return true;
  };

  const initOrgInviteFlowIfPresent = async (): Promise<boolean> => {
    const orgInvite = await organizationInvite.getOrganizationInvite();
    if (orgInvite == null) {
      return false;
    }
    setMasterPasswordPolicyOptions(
      (await organizationInvite.getMasterPasswordPolicyOptionsForInvite(orgInvite)) ?? null,
    );
    layout.setAnonLayoutWrapperData({
      pageTitle: { key: "joinOrganizationName", placeholders: [orgInvite.organizationName] },
      pageSubtitle: { key: "finishJoiningThisOrganizationBySettingAMasterPassword" },
    });
    return true;
  };

  const init = async () => {
    if (!(await tryHydrateOpenInviteFromSealedData())) {
      return;
    }

    const invitePresent = await initOrgInviteFlowIfPresent();
    const fromEmailLink =
      initialQuery.fromEmail === "true" && !!params.email && !!params.emailVerificationToken;

    if (!invitePresent && fromEmailLink) {
      setDefaultPageTitleAndSubtitle();
      await registerVerificationEmailClicked(params.email!, params.emailVerificationToken!);
    } else if (!invitePresent) {
      setDefaultPageTitleAndSubtitle();
    } else if (fromEmailLink) {
      // The invite path also marks the email verified when it came from the email link.
      await registerVerificationEmailClicked(params.email!, params.emailVerificationToken!);
    }

    setViewState({ kind: "password-form" });
  };
  const initRef = useRef(init);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void initRef.current();
  }, []);

  // The new master password lives only in this handler's scope; never store or log it.
  const handlePasswordFormSubmit = async (
    passwordInputResult: PasswordInputResult,
  ): Promise<void> => {
    setSubmitting(true);
    try {
      await registrationFinish.finishRegistration(
        params.email!,
        passwordInputResult,
        params.emailVerificationToken,
        params.orgSponsoredFreeFamilyPlanToken,
        params.acceptEmergencyAccessInviteToken,
        params.emergencyAccessId,
        params.providerInviteToken,
        params.providerUserId,
      );
    } catch (e) {
      const error = (e as Error)?.message === "Expired token." ? t("inviteAcceptFailed") : e;
      validation.showError(error);
      setSubmitting(false);
      return;
    }

    toast.showToast({ variant: "success", title: null, message: t("newAccountCreated2") });

    try {
      const credentials = new PasswordLoginCredentials(
        params.email!,
        passwordInputResult.newPassword,
      );

      // Persist before login so the deep-link guard on `/vault` replays it after auth.
      const invite = unsealedOpenOrgInvite.current;
      if (invite != null) {
        const { organizationId, inviteLinkCode, inviteKey } = invite;
        await deepLinkRedirect.persistPostLoginRedirectUrl(
          `/join/${encodeURIComponent(organizationId)}/${encodeURIComponent(inviteLinkCode)}?key=${encodeURIComponent(inviteKey)}`,
        );
      }

      const authenticationResult = await loginStrategy.logIn(credentials);

      // `submitting` intentionally stays true on the way to 2FA, as in Angular.
      if (authenticationResult?.requiresTwoFactor) {
        await navigate(["/2fa"]);
        return;
      }

      await loginSuccessHandler.run(
        authenticationResult.userId,
        authenticationResult.masterPassword ?? null,
      );

      if (params.premiumInterest) {
        await premiumInterestState.setPremiumInterest(authenticationResult.userId, true);
      }

      await navigate(["/vault"]);
    } catch (e) {
      // A login failure goes to the login page without an error, per product.
      log.error("Error logging in after registration: ", (e as Error).message);
      await navigate(["/login"], { queryParams: { email: params.email } });
    }
    setSubmitting(false);
  };
  const submitRef = useRef(handlePasswordFormSubmit);
  useEffect(() => {
    submitRef.current = handlePasswordFormSubmit;
  });

  const inputs = useMemo(
    () => ({
      email: params.email,
      flow: InputPasswordFlow.SetInitialPasswordAccountRegistration,
      masterPasswordPolicyOptions,
      loading: submitting,
      primaryButtonText: PRIMARY_BUTTON_TEXT,
    }),
    [params.email, masterPasswordPolicyOptions, submitting],
  );
  const outputs = useMemo(
    () => ({
      onPasswordFormSubmit: (result: PasswordInputResult): void => void submitRef.current(result),
    }),
    [],
  );

  switch (viewState.kind) {
    case "loading":
      return (
        <div className="tw-flex tw-items-center tw-justify-center">
          <Icon name="bwi-spinner" className="bwi-spin bwi-3x" ariaLabel={t("loading")} />
        </div>
      );
    case "error": {
      const { button } = viewState;
      return (
        <>
          <p data-testid="registration-finish-error-message">{t(viewState.messageKey)}</p>
          {button && (
            <Button
              type="button"
              buttonType="primary"
              block
              onClick={(): void => void navigate([button.navigateTo])}
              data-testid="registration-finish-error-button"
            >
              {t(button.labelI18nKey)}
            </Button>
          )}
        </>
      );
    }
    case "password-form":
      return (
        <AngularComponentHost
          component={InputPasswordComponent}
          inputs={inputs}
          outputs={outputs}
        />
      );
  }
}
