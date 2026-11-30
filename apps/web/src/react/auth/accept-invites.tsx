import { ComponentProps, ReactNode, useEffect, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import {
  AcceptFlowConfig,
  AcceptFlowService,
} from "@bitwarden/angular/auth/accept-flow/accept-flow.service";
import { OpenOrgInviteAcceptRenderableErrorKind } from "@bitwarden/angular/auth/organization-invite/open-org-invite-accept-renderable-error-kind.type";
import { OpenOrgInviteErrorButton } from "@bitwarden/angular/auth/organization-invite/open-org-invite-error-button.type";
import {
  OpenOrgInviteErrorUi,
  getOpenOrgInviteAcceptErrorUi,
  getOpenOrgInviteStatusErrorUi,
} from "@bitwarden/angular/auth/organization-invite";
import { BitwardenLogo } from "@bitwarden/assets/svg";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import {
  DirectOrganizationInvite,
  OpenOrganizationInvite,
  OpenOrgInviteLinkData,
  OpenOrgInviteStatus,
  OrganizationInviteService,
} from "@bitwarden/common/auth/organization-invite";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { isId } from "@bitwarden/common/types/guid";
import { ToastService, Button, Icon, Spinner, Svg, Typography } from "@bitwarden/react-components";
import {
  AnonLayoutWrapperDataService,
  RouteParams,
  useCurrentUrl,
  useI18n,
  useNavigate,
  useParams,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";
import { EmergencyAccessService } from "@bitwarden/web-vault/app/auth/emergency-access/services/emergency-access.service";

function useAcceptFlow<TInvite>(params: RouteParams, config: AcceptFlowConfig<TInvite>): void {
  const acceptFlow = useService(AcceptFlowService);
  const [initialParams] = useState(params);
  const configRef = useRef(config);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void acceptFlow.run(initialParams, configRef.current);
  }, [acceptFlow, initialParams]);
}

/** Angular `UrlSerializer`'s `encodeUriQuery`: keeps `@ : $ ,` literal and spaces as `%20`. */
function encodeAngularQuery(value: string): string {
  return encodeURIComponent(value)
    .replace(/%40/g, "@")
    .replace(/%3A/gi, ":")
    .replace(/%24/g, "$")
    .replace(/%2C/gi, ",");
}

function RouterButton({
  to,
  queryParams,
  children,
  ...props
}: {
  to: string;
  queryParams?: Record<string, string>;
  children: ReactNode;
} & Omit<Extract<ComponentProps<typeof Button>, { as: "a" }>, "as" | "href">) {
  const navigate = useNavigate();
  // Match Angular `routerLink` under hash routing: `#/path?query`, nullish params dropped.
  const query = Object.entries(queryParams ?? {})
    .filter(([, v]) => v != null)
    .map(([k, v]) => `${encodeAngularQuery(k)}=${encodeAngularQuery(v)}`)
    .join("&");
  return (
    <Button
      {...props}
      as="a"
      href={`#${to}${query ? `?${query}` : ""}`}
      onClick={(event) => {
        event.preventDefault();
        void navigate(to, { queryParams });
      }}
    >
      {children}
    </Button>
  );
}

function LegacyInviteSpinner() {
  const { t } = useI18n();
  return (
    <div className="tw-mt-5 tw-flex tw-justify-center">
      <div>
        <img src="../../images/logo-dark@2x.png" className="logo" alt="Bitwarden" />
        <p className="tw-text-center tw-my-4">
          <Icon
            name="bwi-spinner"
            className="bwi-spin bwi-2x tw-text-muted"
            ariaLabel={t("loading")}
          />
        </p>
      </div>
    </div>
  );
}

/** `accept-organization`: direct organization invite landing. */
export function AcceptOrgDirectInvitePage() {
  const query = useQueryParams();
  const navigate = useNavigate();
  const { t } = useI18n();
  const currentUrl = useCurrentUrl();
  const organizationInvite = useService(OrganizationInviteService);
  const account = useService(AccountService);
  const toast = useService(ToastService);

  useAcceptFlow<DirectOrganizationInvite>(query, {
    failedMessage: "inviteAcceptFailed",
    parse: (params) => DirectOrganizationInvite.fromUrlParams(params ?? {}),
    authedHandler: async (invite) => {
      const activeUserId = await firstValueFrom(getUserId(account.activeAccount$));
      const success = await organizationInvite.validateAndAcceptDirectOrgInvite(
        invite,
        activeUserId,
        currentUrl,
      );
      if (!success) return;

      toast.showToast({
        message: invite.initOrganization
          ? t("inviteInitAcceptedDesc")
          : t("invitationAcceptedDesc"),
        variant: "success",
        timeout: 10000,
      });
      await navigate("/");
    },
    unauthedHandler: async (invite) => {
      await organizationInvite.setOrganizationInvite(invite);
      if (invite.orgUserHasExistingUser) {
        await navigate("/login", { queryParams: { email: invite.email } });
      } else if (invite.orgSsoIdentifier) {
        await navigate("/sso", {
          queryParams: { email: invite.email, identifier: invite.orgSsoIdentifier },
        });
      } else {
        await navigate("/finish-signup", { queryParams: { email: invite.email } });
      }
    },
    getErrorMessage: (errorMessage) =>
      errorMessage === "Expired token."
        ? t("inviteAcceptFailed")
        : errorMessage != null
          ? t("inviteAcceptFailedShort", errorMessage)
          : t("inviteAcceptFailed"),
    onError: () => organizationInvite.clearOrganizationInvite(),
  });

  return <LegacyInviteSpinner />;
}

type OpenInviteErrorState = { body: string; button: OpenOrgInviteErrorButton };

/** `join/:organizationId/:inviteLinkCode`: reusable open organization invite landing. */
export function AcceptOrgOpenInvitePage() {
  const params = useParams();
  const query = useQueryParams();
  const [linkParams] = useState<RouteParams>({ ...params, ...query });
  const navigate = useNavigate();
  const { t } = useI18n();
  const currentUrl = useCurrentUrl();
  const organizationInvite = useService(OrganizationInviteService);
  const layout = useService(AnonLayoutWrapperDataService);
  const account = useService(AccountService);
  const toast = useService(ToastService);
  const log = useService(LogService);
  const config = useService(ConfigService);
  const [error, setError] = useState<OpenInviteErrorState | null>(null);

  const renderError = (errorUi: OpenOrgInviteErrorUi, body: string) => {
    layout.setAnonLayoutWrapperData(errorUi.anonLayoutData);
    setError({ body, button: errorUi.button });
  };

  const fetchStatus = async (
    organizationId: string,
    inviteLinkCode: string,
    isAuthed: boolean,
  ): Promise<OpenOrgInviteStatus | null> => {
    const result = await organizationInvite.getOpenOrgInviteStatus(organizationId, inviteLinkCode);
    if (result.kind === "ok") return result.status;
    if (result.kind === "unexpected") {
      log.error(
        `AcceptOrgOpenInviteComponent: open-org-invite status fetch failed: ${result.errorMessage}`,
      );
    }
    const errorUi = getOpenOrgInviteStatusErrorUi(result.kind, isAuthed);
    renderError(errorUi, t(errorUi.bodyMessageI18nKey));
    return null;
  };

  const renderMappedError = async (kind: OpenOrgInviteAcceptRenderableErrorKind) => {
    const vfo1Enabled = await config.getFeatureFlag(FeatureFlag.VFO1Foundation);
    const errorUi = getOpenOrgInviteAcceptErrorUi(kind, vfo1Enabled);
    renderError(errorUi, t(errorUi.bodyMessageI18nKey));
  };

  useAcceptFlow<OpenOrgInviteLinkData>(linkParams, {
    failedMessage: "openOrgInviteAcceptFailed",
    parse: (value) =>
      value?.organizationId && value.inviteLinkCode && value.key
        ? {
            organizationId: value.organizationId,
            inviteLinkCode: value.inviteLinkCode,
            inviteKey: value.key,
          }
        : null,
    unauthedHandler: async (linkData) => {
      const status = await fetchStatus(linkData.organizationId, linkData.inviteLinkCode, false);
      if (status == null) return;

      const invite = OpenOrganizationInvite.fromLinkDataAndStatus(linkData, status);
      await organizationInvite.setOrganizationInvite(invite);
      if (invite.sso?.required) {
        await navigate("/sso", { queryParams: { identifier: invite.sso.orgSsoId } });
      } else {
        await navigate("/signup");
      }
    },
    authedHandler: async (linkData) => {
      const status = await fetchStatus(linkData.organizationId, linkData.inviteLinkCode, true);
      if (status == null) return;

      const invite = OpenOrganizationInvite.fromLinkDataAndStatus(linkData, status);
      const activeUserId = await firstValueFrom(getUserId(account.activeAccount$));
      const result = await organizationInvite.acceptOpenOrgInvite(invite, activeUserId, currentUrl);

      switch (result.kind) {
        case "accepted":
          toast.showToast({
            message: t("invitationAcceptedDesc"),
            variant: "success",
            timeout: 10000,
          });
          await navigate("/");
          return;
        case "already-member":
          toast.showToast({
            message: t("openOrgInviteAcceptAlreadyMember"),
            variant: "info",
            timeout: 10000,
          });
          await navigate("/");
          return;
        case "stashed-for-mp-policy-detour":
          return;
        case "email-domain-not-allowed": {
          const vfo1Enabled = await config.getFeatureFlag(FeatureFlag.VFO1Foundation);
          const errorUi = getOpenOrgInviteAcceptErrorUi(result.kind, vfo1Enabled);
          const activeAccount = await firstValueFrom(account.activeAccount$);
          const email = activeAccount?.email ?? "";
          const domain = email.includes("@") ? email.split("@")[1] : email;
          renderError(errorUi, t(errorUi.bodyMessageI18nKey, domain));
          return;
        }
        case "recovery-key-mismatch":
          log.error(
            "AcceptOrgOpenInviteComponent: recovery-key-mismatch — invite-bound org key differs from account-recovery public key.",
          );
          await renderMappedError("unexpected");
          return;
        case "unexpected":
          log.error(
            "AcceptOrgOpenInviteComponent: unexpected accept-endpoint failure.",
            result.errorMessage,
          );
          await renderMappedError("unexpected");
          return;
        default:
          await renderMappedError(result.kind);
      }
    },
    onError: () => organizationInvite.clearOpenOrgInvite(),
  });

  if (error == null) {
    return (
      <div className="tw-flex tw-justify-center tw-py-8">
        <Spinner variant="primary" title={t("loading")} />
      </div>
    );
  }

  const onErrorButtonClick = (): void => {
    void navigate(error.button.navigateTo);
  };

  return (
    <>
      <p data-testid="accept-org-open-invite-error-message">{error.body}</p>
      <Button
        type="button"
        buttonType="primary"
        block
        onClick={onErrorButtonClick}
        data-testid="accept-org-open-invite-error-button"
      >
        {t(error.button.labelI18nKey)}
      </Button>
    </>
  );
}

export type BaseAcceptConfig = {
  requiredParameters: readonly string[];
  failedShortMessage: string;
  failedMessage: string;
  authedHandler: (query: RouteParams) => Promise<unknown>;
  unauthedHandler: (query: RouteParams) => Promise<unknown>;
};

function readThrownMessage(error: unknown): string | null {
  if (error == null || typeof error !== "object" || !("message" in error)) return null;
  const message = (error as { message?: unknown }).message;
  return message == null ? null : String(message);
}

export function useBaseAcceptFlow(config: BaseAcceptConfig) {
  const query = useQueryParams();
  const [initialQuery] = useState(query);
  const configRef = useRef(config);
  const auth = useService(AuthService);
  const platform = useService(PlatformUtilsService);
  const i18n = useService(I18nService);
  const navigate = useNavigate();
  const started = useRef(false);
  const [loading, setLoading] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [email, setEmail] = useState("");

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const flow = configRef.current;
      let hasError = flow.requiredParameters.some(
        (parameter) => initialQuery[parameter] == null || initialQuery[parameter] === "",
      );
      let apiErrorMessage: string | null = null;

      if (!hasError) {
        setEmail(initialQuery.email);
        const status = await firstValueFrom(auth.activeAccountStatus$);
        if (status !== AuthenticationStatus.LoggedOut) {
          setAuthed(true);
          try {
            await flow.authedHandler(initialQuery);
          } catch (error: unknown) {
            hasError = true;
            // Angular reads `e.message` from anything thrown. API failures throw
            // `ErrorResponse`, which carries `message` but does not extend `Error`.
            apiErrorMessage = readThrownMessage(error);
          }
        } else {
          await flow.unauthedHandler(initialQuery);
        }
      }

      if (hasError) {
        const message =
          apiErrorMessage != null
            ? i18n.t(flow.failedShortMessage, apiErrorMessage)
            : i18n.t(flow.failedMessage);
        platform.showToast("error", null, message, { timeout: 10000 });
        void navigate("/");
      }
      setLoading(false);
    })();
  }, [auth, i18n, initialQuery, navigate, platform]);

  return { loading, authed, email };
}

/** `accept-emergency`: emergency-access invite landing. */
export function AcceptEmergencyPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const emergencyAccess = useService(EmergencyAccessService);
  const toast = useService(ToastService);
  const [name, setName] = useState("");
  const [invite, setInvite] = useState({ id: "", token: "" });

  const handleInvalidInvite = async () => {
    toast.showToast({
      message: t("emergencyInviteAcceptFailed"),
      variant: "error",
      timeout: 10000,
    });
    await navigate("/");
  };

  const { loading, email } = useBaseAcceptFlow({
    requiredParameters: ["id", "name", "email", "token"],
    failedShortMessage: "emergencyInviteAcceptFailedShort",
    failedMessage: "emergencyInviteAcceptFailed",
    authedHandler: async (query) => {
      if (!isId(query.id)) {
        await handleInvalidInvite();
        return;
      }
      await emergencyAccess.accept(query.id, query.token);
      toast.showToast({
        variant: "success",
        title: t("inviteAccepted"),
        message: t("emergencyInviteAcceptedDesc"),
        timeout: 10000,
      });
      void navigate("/vault");
    },
    unauthedHandler: async (query) => {
      if (!isId(query.id)) {
        await handleInvalidInvite();
        return;
      }
      setName(query.name.replace(/\+/g, " "));
      setInvite({ id: query.id, token: query.token });
    },
  });

  const register = (): void => {
    void navigate("/finish-signup", {
      queryParams: {
        email,
        acceptEmergencyAccessInviteToken: invite.token,
        emergencyAccessId: invite.id,
      },
    });
  };

  if (loading) {
    return (
      <div className="tw-mt-5 tw-flex tw-justify-center">
        <div>
          <p className="tw-text-center">
            <Icon
              name="bwi-spinner"
              className="bwi-spin bwi-2x tw-text-muted"
              ariaLabel={t("loading")}
            />
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Typography as="p" variant="body1" className="tw-text-center">
        {name}
      </Typography>
      <Typography as="p" variant="body1">
        {t("acceptEmergencyAccess")}
      </Typography>
      <hr />
      <div className="tw-flex tw-gap-2">
        <RouterButton to="/login" queryParams={{ email }} buttonType="primary" block>
          {t("logIn")}
        </RouterButton>
        <Button type="button" buttonType="primary" block onClick={register}>
          {t("createAccount")}
        </Button>
      </div>
    </div>
  );
}

/** `accept-families-for-enterprise`: sponsored-family invite dispatcher. */
export function AcceptFamilySponsorshipPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { loading } = useBaseAcceptFlow({
    requiredParameters: ["email", "token"],
    failedShortMessage: "inviteAcceptFailedShort",
    failedMessage: "inviteAcceptFailed",
    authedHandler: (query) =>
      navigate("/setup/families-for-enterprise", { queryParams: { ...query } }).then(() => {}),
    unauthedHandler: async (query) => {
      if (!query.register) {
        await navigate("/login", { queryParams: { email: query.email } });
      } else {
        await navigate("/finish-signup", {
          queryParams: {
            email: query.email,
            orgSponsoredFreeFamilyPlanToken: query.token,
          },
        });
      }
    },
  });

  if (!loading) return null;
  return (
    <div className="tw-mt-10 tw-flex tw-justify-center">
      <div>
        <Svg
          className="tw-w-72 tw-block tw-mb-4"
          content={BitwardenLogo}
          ariaLabel={t("appLogoLabel")}
        />
        <div className="tw-flex tw-justify-center">
          <i
            className="bwi bwi-spinner bwi-spin bwi-2x tw-text-muted"
            title={t("loading")}
            aria-hidden="true"
          ></i>
          <span className="tw-sr-only">{t("loading")}</span>
        </div>
      </div>
    </div>
  );
}
