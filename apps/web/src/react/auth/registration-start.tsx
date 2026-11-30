import { MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, map } from "rxjs";

import { RegistrationCheckEmailIcon } from "@bitwarden/assets/svg";
import { LoginEmailServiceAbstraction } from "@bitwarden/auth/common";
import { AccountApiService } from "@bitwarden/common/auth/abstractions/account-api.service";
import { RegisterSendVerificationEmailRequest } from "@bitwarden/common/auth/models/request/registration/register-send-verification-email.request";
import { RegisterStartOpenOrgInviteRequest } from "@bitwarden/common/auth/models/request/registration/register-start-open-org-invite.request";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { ClientType } from "@bitwarden/common/enums";
import { AvailableRegionsService } from "@bitwarden/common/platform/abstractions/available-regions.service";
import {
  EnvironmentService,
  Region,
  RegionConfig,
} from "@bitwarden/common/platform/abstractions/environment.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ToastService } from "@bitwarden/react-components";
import { ANON_LAYOUT_DEFAULTS, AnonLayoutWrapperDataService } from "@bitwarden/react-core";
import {
  BitForm,
  Button,
  Checkbox,
  ControlState,
  DialogService,
  ErrorSummary,
  FormControl,
  FormField,
  Input,
  Link,
  Select,
  Typography,
  useBitField,
  useBitForm,
  Validators,
} from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";
import { SelfHostedEnvironmentDialog } from "./self-hosted-env-dialog";

export type SelectedRegion = RegionConfig | typeof Region.SelfHosted;

const DEFAULT_MARKETING_EMAILS_PREF_BY_REGION: Record<Region, boolean> = {
  [Region.US]: true,
  [Region.EU]: false,
  [Region.Gov]: false,
  [Region.SelfHosted]: false,
};

/**
 * Web-only React port of `RegistrationEnvSelectorComponent`: the "Creating account on" region
 * select. Reports the environment's region on every `environment$` emission and on each user
 * choice; a user choice of a cloud region calls `EnvironmentService.setEnvironment`.
 */
export function RegistrationEnvSelector({
  onSelectedRegionChange,
}: {
  onSelectedRegionChange: (region: SelectedRegion | null) => void;
}) {
  const { t } = useI18n();
  const environmentService = useService(EnvironmentService);
  const availableRegionsService = useService(AvailableRegionsService);
  const platformUtils = useService(PlatformUtilsService);
  const dialogService = useService(DialogService);
  const toast = useService(ToastService);

  const [{ isDesktopOrBrowserExtension, hideEnvSelector }] = useState(() => {
    const clientType = platformUtils.getClientType();
    return {
      isDesktopOrBrowserExtension:
        clientType === ClientType.Desktop || clientType === ClientType.Browser,
      hideEnvSelector: clientType === ClientType.Web && platformUtils.isSelfHost(),
    };
  });

  const regionConfigs = useObservable(availableRegionsService.availableRegions$, []);
  const regionFromEnv$ = useMemo(
    () =>
      environmentService.environment$.pipe(
        // A fresh wrapper per emission, so a repeated region is still reported (and resets the
        // marketing default) as Angular's subscription does.
        map((env): { region: SelectedRegion } => {
          const region = env.getRegion();
          const regionConfig = environmentService
            .availableRegions()
            .find((availableRegionConfig) => availableRegionConfig.key === region);
          // Self hosted does not have a region config.
          return { region: regionConfig === undefined ? Region.SelfHosted : regionConfig };
        }),
      ),
    [environmentService],
  );
  const envEmission = useObservable<{ region: SelectedRegion } | null>(regionFromEnv$, null);

  const [selectedRegion, setSelectedRegion] = useState<SelectedRegion | null>(null);
  const selectedRegionFromEnv = useRef<SelectedRegion | null>(null);
  const onChangeRef = useRef(onSelectedRegionChange);
  useEffect(() => {
    onChangeRef.current = onSelectedRegionChange;
  });

  // `environment$` emissions set the value without counting as a user choice.
  const [seenEnvEmission, setSeenEnvEmission] = useState<typeof envEmission>(null);
  if (!hideEnvSelector && envEmission !== null && envEmission !== seenEnvEmission) {
    setSeenEnvEmission(envEmission);
    setSelectedRegion(envEmission.region);
  }

  // ...and are remembered for a cancelled self-hosted dialog and reported to the page.
  useEffect(() => {
    if (hideEnvSelector || envEmission === null) {
      return;
    }
    selectedRegionFromEnv.current = envEmission.region;
    onChangeRef.current(envEmission.region);
  }, [hideEnvSelector, envEmission]);

  const onUserChange = (region: SelectedRegion | null | undefined) => {
    const value = region ?? null;
    setSelectedRegion(value);
    if (value === null) {
      onChangeRef.current(null);
      return;
    }
    if (value !== Region.SelfHosted) {
      onChangeRef.current(value);
      void environmentService.setEnvironment(value.key);
    }
  };

  const handleSelfHostedEnvConfigDialogResult = (
    result: boolean | undefined,
    prevSelectedRegion: SelectedRegion | null,
  ) => {
    if (result === true) {
      onChangeRef.current(Region.SelfHosted);
      toast.showToast({ variant: "success", title: null, message: t("environmentSaved") });
      return;
    }
    // Angular passes the current value as the "previous" one, which is always self-hosted here,
    // so a cancelled dialog always falls back to the environment's region.
    if (prevSelectedRegion !== null && prevSelectedRegion !== Region.SelfHosted) {
      onChangeRef.current(prevSelectedRegion);
      setSelectedRegion(prevSelectedRegion);
    } else {
      onChangeRef.current(selectedRegionFromEnv.current);
      setSelectedRegion(selectedRegionFromEnv.current);
    }
  };

  const onSelectClosed = async () => {
    if (selectedRegion === Region.SelfHosted) {
      const result = await firstValueFrom(
        dialogService.open<boolean>(SelfHostedEnvironmentDialog).closed,
      );
      handleSelfHostedEnvConfigDialogResult(result, selectedRegion);
    }
  };

  if (hideEnvSelector) {
    return null;
  }

  const items: { value: SelectedRegion; label: string }[] = [
    ...regionConfigs.map((regionConfig) => ({
      value: regionConfig as SelectedRegion,
      label: regionConfig.domain,
    })),
    ...(isDesktopOrBrowserExtension
      ? [{ value: Region.SelfHosted as SelectedRegion, label: t("selfHostedServer") }]
      : []),
  ];

  return (
    <FormField label={t("creatingAccountOn")}>
      <Select<SelectedRegion>
        items={items}
        value={selectedRegion}
        onChange={onUserChange}
        onClosed={() => void onSelectClosed()}
        required
      />
    </FormField>
  );
}

type RegistrationStartForm = {
  email: string;
  name: string;
  receiveMarketingEmails: boolean;
};

/**
 * `signup`: web-only React port of `RegistrationStartComponent`. Data entry, then either the
 * finish page (email verification off) or the "check your email" state.
 */
export function RegistrationStartPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const platformUtils = useService(PlatformUtilsService);
  const accountApi = useService(AccountApiService);
  const loginEmailService = useService(LoginEmailServiceAbstraction);
  const layout = useService(AnonLayoutWrapperDataService);
  const organizationInviteService = useService(OrganizationInviteService);
  const validationService = useService(ValidationService);
  const query = useQueryParams();
  const loginEmail = useObservable(loginEmailService.loginEmail$, null);

  const [checkEmail, setCheckEmail] = useState(false);
  const [isSelfHost, setIsSelfHost] = useState(() => platformUtils.isSelfHost());
  const [emailReadonly, setEmailReadonly] = useState(false);
  const [showErrorSummary, setShowErrorSummary] = useState(false);
  // `email.setErrors(...)` from the domain pre-check; Angular drops it on the next value change.
  const [domainError, setDomainError] = useState<{ email: string; message: string } | null>(null);

  const form = useBitForm<RegistrationStartForm>({
    defaultValues: { email: "", name: "", receiveMarketingEmails: false },
    mode: "all",
  });
  const email = useBitField({
    control: form.control,
    name: "email",
    validators: [Validators.required, Validators.email],
  });
  const name = useBitField({ control: form.control, name: "name" });
  const marketing = useBitField({ control: form.control, name: "receiveMarketingEmails" });

  const emailValue = email.field.value;
  const emailControl: ControlState =
    domainError != null && domainError.email === emailValue
      ? {
          ...email.control,
          status: "INVALID",
          errors: { error: { message: domainError.message } },
        }
      : email.control;

  // Query params keep being applied on every change, as Angular's `queryParams` subscription is.
  const queryEmailApplies = query.email != null && query.email.indexOf("@") > -1;
  const [seenQuery, setSeenQuery] = useState<typeof query | null>(null);
  if (query !== seenQuery) {
    setSeenQuery(query);
    if (queryEmailApplies) {
      setEmailReadonly(query.emailReadonly === "true");
    }
  }
  useEffect(() => {
    if (queryEmailApplies) {
      form.setValue("email", query.email);
    }
  }, [form, query, queryEmailApplies]);

  useEffect(() => {
    if (loginEmail) {
      form.setValue("email", loginEmail);
    }
  }, [form, loginEmail]);

  // Open-org-invite title override, once (StrictMode-safe).
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    void (async () => {
      const invite = await organizationInviteService.getOpenOrgInvite();
      if (invite == null) {
        return;
      }
      layout.setAnonLayoutWrapperData({
        pageTitle: { key: "joinOrganizationName", placeholders: [invite.organizationName] },
      });
    })();
  }, [layout, organizationInviteService]);

  const handleSelectedRegionChange = (region: SelectedRegion | null) => {
    setIsSelfHost(region === Region.SelfHosted);
    if (region !== null) {
      const regionKey = region === Region.SelfHosted ? region : region.key;
      form.setValue("receiveMarketingEmails", DEFAULT_MARKETING_EMAILS_PREF_BY_REGION[regionKey]);
    }
  };

  const openOrgInviteDomainAllowed = async (emailAddress: string): Promise<boolean> => {
    const invite = await organizationInviteService.getOpenOrgInvite();
    if (invite == null) {
      return true;
    }
    const result = await organizationInviteService.validateOpenOrgInviteEmailDomain(
      invite.organizationId,
      invite.inviteLinkCode,
      emailAddress,
    );
    switch (result.kind) {
      case "allowed":
        return true;
      case "not-allowed":
        setDomainError({ email: emailAddress, message: t("openOrgInviteEmailDomainNotAllowed") });
        return false;
      case "link-invalid":
        await organizationInviteService.clearOpenOrgInvite();
        await navigate(["/organization-invite-link-invalid"], {
          queryParams: { orgName: invite.organizationName, returnTo: "registration" },
        });
        return false;
      case "unexpected":
        validationService.showError(result.errorMessage);
        return true;
    }
  };

  const buildOpenOrgInviteRequestIfPresent = async (
    emailAddress: string,
  ): Promise<RegisterStartOpenOrgInviteRequest | undefined> => {
    const invite = await organizationInviteService.getOpenOrgInvite();
    if (invite == null) {
      return undefined;
    }
    const sealed = await organizationInviteService.sealOpenOrgInvite(emailAddress, {
      organizationId: invite.organizationId,
      inviteLinkCode: invite.inviteLinkCode,
      inviteKey: invite.inviteKey,
    });
    if (sealed == null) {
      return undefined;
    }
    return new RegisterStartOpenOrgInviteRequest(
      invite.organizationId,
      invite.inviteLinkCode,
      sealed,
    );
  };

  const submit = async () => {
    form.markAllAsTouched();
    const values = form.getValues();
    const valid = (await form.trigger()) && !(domainError?.email === values.email);
    if (!valid) {
      setShowErrorSummary(true);
      return;
    }

    if (values.email && !(await openOrgInviteDomainAllowed(values.email))) {
      return;
    }

    // The app expects null for name and not empty string.
    const sanitizedName = values.name === "" ? null : values.name;
    const openOrgInviteRequest = await buildOpenOrgInviteRequestIfPresent(values.email);
    const request = new RegisterSendVerificationEmailRequest(
      values.email,
      sanitizedName,
      values.receiveMarketingEmails,
      openOrgInviteRequest,
    );

    const result = await accountApi.registerSendVerificationEmail(request);

    if (typeof result === "string") {
      // The environment doesn't verify emails: go straight to finish with the token.
      await navigate(["/finish-signup"], { queryParams: { token: result, email: values.email } });
      return;
    }

    setCheckEmail(true);
    layout.setAnonLayoutWrapperData({
      pageTitle: { key: "checkYourEmail" },
      pageIcon: RegistrationCheckEmailIcon,
      hidePageIcon: ANON_LAYOUT_DEFAULTS.hidePageIcon,
      heroTextAlignment: ANON_LAYOUT_DEFAULTS.heroTextAlignment,
      contentVerticalPadding: ANON_LAYOUT_DEFAULTS.contentVerticalPadding,
      footerVerticalPadding: ANON_LAYOUT_DEFAULTS.footerVerticalPadding,
    });
  };

  const goBack = () => {
    setCheckEmail(false);
    layout.resetToCachedRouteData();
  };

  if (checkEmail) {
    return (
      <div className="tw-flex tw-flex-col tw-items-center tw-justify-center">
        <Typography
          as="p"
          variant="body1"
          className="tw-text-center tw-mb-3 tw-text-main"
          id="follow_the_link_body"
        >
          {t("followTheLinkInTheEmailSentTo")} <span className="tw-font-medium">{emailValue}</span>{" "}
          {t("andContinueCreatingYourAccount")}
        </Typography>
        <Typography as="p" variant="helper" className="tw-text-center tw-text-main">
          {t("noEmail")}{" "}
          <Link
            linkType="primary"
            className="tw-cursor-pointer"
            tabIndex={0}
            onClick={() => goBack()}
          >
            {t("goBack")}
          </Link>{" "}
          {t("toEditYourEmailAddress")}
        </Typography>
      </div>
    );
  }

  return (
    <BitForm form={form} onSubmit={submit}>
      <RegistrationEnvSelector onSelectedRegionChange={handleSelectedRegionChange} />

      <FormField
        label={t("emailAddress")}
        control={emailControl}
        controlId="register-start_form_input_email"
      >
        <Input type="email" readOnly={emailReadonly || undefined} {...email.field} />
      </FormField>

      <FormField
        label={t("name")}
        control={name.control}
        controlId="register-start_form_input_name"
      >
        <Input type="text" {...name.field} />
      </FormField>

      {!isSelfHost && (
        <FormControl
          label={
            <>
              {t("receiveMarketingEmails")}{" "}
              <Link
                linkType="primary"
                href="https://bitwarden.com/email-preferences"
                target="_blank"
                rel="noreferrer"
              >
                {t("unsubscribe")}
              </Link>{" "}
              {t("atAnyTime")}
            </>
          }
        >
          <Checkbox
            id="register-start-form-input-receive-marketing-emails"
            control={marketing.control}
            checked={!!marketing.field.value}
            onChange={(event) => marketing.field.onChange(event.target.checked)}
            onBlur={marketing.field.onBlur}
            name={marketing.field.name}
          />
        </FormControl>
      )}

      <Button type="submit" buttonType="primary" block formButton className="tw-mb-3">
        {t("continue")}
      </Button>

      <Typography as="p" variant="helper" className="tw-text-main tw-text-xs tw-mb-0">
        {t("byContinuingYouAgreeToThe")}{" "}
        <Link
          linkType="primary"
          href="https://bitwarden.com/terms/"
          target="_blank"
          rel="noreferrer"
        >
          {t("termsOfService")}
        </Link>{" "}
        {t("and")}{" "}
        <Link
          linkType="primary"
          href="https://bitwarden.com/privacy/"
          target="_blank"
          rel="noreferrer"
        >
          {t("privacyPolicy")}
        </Link>
        .
      </Typography>

      {showErrorSummary && (
        <ErrorSummary
          controls={{
            email: emailControl,
            name: name.control,
            receiveMarketingEmails: marketing.control,
          }}
        />
      )}
    </BitForm>
  );
}

/** `signup` outlet `secondary`: "Already have an account? Log in". */
export function RegistrationStartSecondary({ loginRoute }: { loginRoute: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <span>
      {t("alreadyHaveAccount")}{" "}
      <Link
        href={`#${loginRoute}`}
        onClick={(event: MouseEvent<HTMLAnchorElement>) => {
          event.preventDefault();
          void navigate(loginRoute);
        }}
      >
        {t("logIn")}
      </Link>
    </span>
  );
}

export function RegistrationStartSecondaryPage() {
  return <RegistrationStartSecondary loginRoute="/login" />;
}
