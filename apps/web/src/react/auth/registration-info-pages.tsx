import { ChangeEvent, ComponentProps, ReactNode, useEffect, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { LoginEmailServiceAbstraction } from "@bitwarden/auth/common";
import { AccountWarning } from "@bitwarden/assets/svg";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { OrganizationVerifyDeleteRecoverRequest } from "@bitwarden/common/admin-console/models/request/organization-verify-delete-recover.request";
import { TokenService } from "@bitwarden/common/auth/abstractions/token.service";
import { PasswordHintRequest } from "@bitwarden/common/auth/models/request/password-hint.request";
import { DeleteRecoverRequest } from "@bitwarden/common/models/request/delete-recover.request";
import { VerifyDeleteRecoverRequest } from "@bitwarden/common/models/request/verify-delete-recover.request";
import { VerifyEmailRequest } from "@bitwarden/common/models/request/verify-email.request";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { UserId } from "@bitwarden/common/types/guid";
import { ToastService } from "@bitwarden/react-components";
import { AnonLayoutWrapperDataService } from "@bitwarden/react-core";
import {
  Button,
  Callout,
  FormField,
  Icon,
  Input,
  SubmitForm,
  Typography,
  useControlState,
  useAutofocus,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useQueryParams, useService } from "@bitwarden/react-core";

function RouterButton({
  to,
  children,
  ...props
}: { to: string; children: ReactNode } & Omit<
  Extract<ComponentProps<typeof Button>, { as: "a" }>,
  "as" | "href"
>) {
  const navigate = useNavigate();
  return (
    <Button
      {...props}
      as="a"
      href={`#${to}`}
      onClick={(event) => {
        event.preventDefault();
        void navigate(to);
      }}
    >
      {children}
    </Button>
  );
}

/** `recover-delete`: request the account-deletion confirmation email. */
export function RecoverDeletePage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const api = useService(ApiService);
  const toast = useService(ToastService);
  const [email, setEmail] = useState("");
  const [touchAll, setTouchAll] = useState(0);
  const emailControl = useControlState({
    value: email,
    validators: [Validators.required],
    touchAllVersion: touchAll,
  });
  const emailRef = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(null);
  useAutofocus(emailRef as { current: HTMLElement | null });

  const submit = async () => {
    // Angular's only validator is `required`: whitespace is valid here and is trimmed below.
    if (email === "") {
      setTouchAll((version) => version + 1);
      return;
    }
    const request = new DeleteRecoverRequest();
    request.email = email.trim().toLowerCase();
    await api.postAccountRecoverDelete(request);
    toast.showToast({ variant: "success", title: null, message: t("deleteRecoverEmailSent") });
    await navigate("/");
  };

  return (
    <SubmitForm onSubmit={submit}>
      <Typography as="p" variant="body1">
        {t("deleteRecoverDesc")}
      </Typography>
      <FormField label={t("emailAddress")} control={emailControl.state}>
        <Input
          ref={emailRef}
          {...{ appautofocus: "" }}
          type="email"
          spellCheck={false}
          value={email}
          onChange={(event: ChangeEvent<HTMLInputElement>) => setEmail(event.target.value)}
          onBlur={emailControl.markAsTouched}
        />
      </FormField>
      <hr />
      <div className="tw-flex tw-gap-2">
        <Button type="submit" buttonType="primary" block formButton>
          {t("submit")}
        </Button>
        <RouterButton to="/login" buttonType="secondary" block>
          {t("cancel")}
        </RouterButton>
      </div>
    </SubmitForm>
  );
}

/** `verify-recover-delete`: confirm deletion from the emailed account token. */
export function VerifyRecoverDeletePage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const api = useService(ApiService);
  const toast = useService(ToastService);
  const query = useQueryParams();
  const [initialQuery] = useState(query);
  const valid =
    initialQuery.userId != null && initialQuery.token != null && initialQuery.email != null;

  useEffect(() => {
    if (!valid) void navigate("/");
  }, [navigate, valid]);

  const submit = async () => {
    const request = new VerifyDeleteRecoverRequest(initialQuery.userId, initialQuery.token);
    await api.postAccountRecoverDeleteToken(request);
    toast.showToast({
      variant: "success",
      title: t("accountDeleted"),
      message: t("accountDeletedDesc"),
    });
    await navigate("/");
  };

  return (
    <SubmitForm onSubmit={submit}>
      <Callout type="warning">{t("deleteAccountWarning")}</Callout>
      <Typography as="p" variant="body1" className="tw-text-center">
        <strong>{initialQuery.email}</strong>
      </Typography>
      <Typography as="p" variant="body1">
        {t("deleteRecoverConfirmDesc")}
      </Typography>
      <hr />
      <div className="tw-flex tw-gap-2">
        <Button type="submit" buttonType="danger" block formButton>
          {t("deleteAccount")}
        </Button>
        <RouterButton to="/login" buttonType="secondary" block>
          {t("cancel")}
        </RouterButton>
      </div>
    </SubmitForm>
  );
}

/** `verify-recover-delete-org`: frontend-layout organization deletion confirmation. */
export function VerifyRecoverDeleteOrgPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const api = useService(OrganizationApiServiceAbstraction);
  const toast = useService(ToastService);
  const query = useQueryParams();
  const [initialQuery] = useState(query);
  const valid =
    initialQuery.orgId != null && initialQuery.token != null && initialQuery.name != null;

  useEffect(() => {
    if (!valid) void navigate("/");
  }, [navigate, valid]);

  const submit = async () => {
    if (!valid) return;
    await api.deleteUsingToken(
      initialQuery.orgId,
      new OrganizationVerifyDeleteRecoverRequest(initialQuery.token),
    );
    toast.showToast({
      variant: "success",
      title: t("organizationDeleted"),
      message: t("organizationDeletedDesc"),
    });
    await navigate("/");
  };

  return (
    <div className="tw-flex tw-flex-row tw-justify-center tw-mt-5">
      <div className="tw-w-1/4">
        <p className="tw-text-xl tw-text-center tw-mb-4">{t("deleteOrganization")}</p>
        <div className="tw-rounded-md tw-border tw-border-solid tw-border-secondary-300 tw-bg-background">
          <div className="tw-p-5">
            <Callout type="warning">
              {t("deletingOrganizationIsPermanentWarning", initialQuery.name)}
            </Callout>
            <p className="tw-text-center">
              <strong>{initialQuery.name}</strong>
            </p>
            <p>{t("deleteRecoverOrgConfirmDesc")}</p>
            <p>{t("deletingOrganizationActiveUserAccountsWarning")}</p>
            <hr />
            <div className="tw-flex">
              <Button type="button" buttonType="danger" block disabled={!valid} action={submit}>
                {t("deleteOrganization")}
              </Button>
              <RouterButton to="/login" buttonType="secondary" block className="tw-ml-2 tw-mt-0">
                {t("cancel")}
              </RouterButton>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** `hint`: web-only password hint request, leaving the environment outlet in Angular. */
export function PasswordHintPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const api = useService(ApiService);
  const loginEmail = useService(LoginEmailServiceAbstraction);
  const toast = useService(ToastService);
  const [email, setEmail] = useState("");
  const initialized = useRef(false);
  const emailRef = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(null);
  useAutofocus(emailRef as { current: HTMLElement | null });

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    void firstValueFrom(loginEmail.loginEmail$).then((value) => setEmail(value ?? ""));
  }, [loginEmail]);

  const submit = async () => {
    if (email === "") {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("emailRequired"),
      });
      return;
    }
    if (!email.includes("@")) {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("invalidEmail"),
      });
      return;
    }
    await api.postPasswordHint(new PasswordHintRequest(email));
    toast.showToast({ variant: "success", title: null, message: t("masterPassSent") });
    await navigate("login");
  };

  const cancel = async () => {
    await loginEmail.setLoginEmail(email);
    await navigate("login");
  };

  return (
    <SubmitForm onSubmit={submit}>
      <FormField label={t("accountEmail")}>
        <Input
          ref={emailRef}
          {...{ appautofocus: "" }}
          inputMode="email"
          spellCheck={false}
          type="email"
          value={email}
          onChange={(event: ChangeEvent<HTMLInputElement>) => setEmail(event.target.value)}
        />
      </FormField>
      <Button className="tw-mb-2" type="submit" buttonType="primary" block formButton>
        {t("requestHint")}
      </Button>
      <Button type="button" buttonType="secondary" block action={cancel}>
        {t("cancel")}
      </Button>
    </SubmitForm>
  );
}

/** `verify-email`: token landing; intentionally navigates without awaiting, as Angular does. */
export function VerifyEmailTokenPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const api = useService(ApiService);
  const log = useService(LogService);
  const tokenService = useService(TokenService);
  const toast = useService(ToastService);
  const query = useQueryParams();
  const [initialQuery] = useState(query);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      if (initialQuery.userId != null && initialQuery.token != null) {
        try {
          await api.postAccountVerifyEmailToken(
            new VerifyEmailRequest(initialQuery.userId, initialQuery.token),
          );
          if (await firstValueFrom(tokenService.hasAccessToken$(initialQuery.userId as UserId))) {
            await api.refreshIdentityToken();
          }
          toast.showToast({ variant: "success", title: null, message: t("emailVerified") });
          void navigate("/");
          return;
        } catch (error) {
          log.error(error);
        }
      }
      toast.showToast({ variant: "error", title: null, message: t("emailVerifiedFailed") });
      void navigate("/");
    })();
  }, [api, initialQuery, log, navigate, t, toast, tokenService]);

  return (
    <div className="tw-p-8 tw-flex">
      <img className="new-logo-themed" alt="Bitwarden" />
      <div className="spinner-container tw-justify-center">
        <Icon
          name="bwi-spinner"
          className="bwi-spin bwi-3x tw-text-muted"
          ariaLabel={t("loading")}
        />
      </div>
    </div>
  );
}

/** `signup-link-expired`: route data is passed as a prop by the web route. */
export function RegistrationLinkExpiredPage({ loginRoute }: { loginRoute: string }) {
  const { t } = useI18n();
  return (
    <div className="tw-flex tw-flex-col tw-items-center tw-justify-center">
      <Typography
        as="p"
        variant="body1"
        className="tw-text-center tw-mb-3 tw-text-main"
        id="restart_registration_body"
      >
        {t("pleaseRestartRegistrationOrTryLoggingIn")}
        <br />
        {t("youMayAlreadyHaveAnAccount")}
      </Typography>
      <RouterButton to="/signup" buttonType="primary" block className="tw-mb-3">
        {t("restartRegistration")}
      </RouterButton>
      <RouterButton to={loginRoute} buttonType="secondary" block>
        {t("logIn")}
      </RouterButton>
    </div>
  );
}

export function SignupLinkExpiredPage() {
  return <RegistrationLinkExpiredPage loginRoute="/login" />;
}

/** `organization-invite-link-invalid`: terminal open-invite error page. */
export function InviteLinkInvalidPage() {
  const { t } = useI18n();
  const query = useQueryParams();
  const [initialQuery] = useState(query);
  const layout = useService(AnonLayoutWrapperDataService);
  const returnToLogin = initialQuery.returnTo === "login";
  const configured = useRef(false);

  useEffect(() => {
    if (configured.current) return;
    configured.current = true;
    layout.setAnonLayoutWrapperData({
      pageTitle: {
        key: "unableToJoinOrganizationName",
        placeholders: [initialQuery.orgName ?? ""],
      },
      pageIcon: AccountWarning,
    });
  }, [initialQuery, layout]);

  return (
    <>
      <Typography as="p" variant="body1" className="tw-text-main tw-mb-4">
        {t("openOrgInviteLinkNoLongerValid")}
      </Typography>
      <RouterButton
        to={returnToLogin ? "/login" : "/signup"}
        block
        buttonType="primary"
        data-testid="open-org-invite-link-invalid-return-button"
      >
        {t(returnToLogin ? "returnToLogin" : "returnToRegistration")}
      </RouterButton>
    </>
  );
}
