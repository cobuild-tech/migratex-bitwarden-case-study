import { ReactNode, useMemo } from "react";
import { combineLatest, lastValueFrom, map, Observable, of } from "rxjs";

import { SYSTEM_THEME_OBSERVABLE } from "@bitwarden/angular/services/injection-tokens";
import { Integration } from "@bitwarden/bit-common/dirt/organization-integrations/models/integration";
import {
  OrgIntegrationBuilder,
  OrgIntegrationConfiguration,
  OrgIntegrationTemplate,
  Schemas,
} from "@bitwarden/bit-common/dirt/organization-integrations/models/integration-builder";
import { OrganizationIntegrationServiceName } from "@bitwarden/bit-common/dirt/organization-integrations/models/organization-integration-service-type";
import { OrganizationIntegrationType } from "@bitwarden/bit-common/dirt/organization-integrations/models/organization-integration-type";
import {
  IntegrationModificationResult,
  OrganizationIntegrationService,
} from "@bitwarden/bit-common/dirt/organization-integrations/services/organization-integration-service";
import { IntegrationStateService } from "@bitwarden/bit-common/dirt/organization-integrations/shared/integration-state.service";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { IntegrationType } from "@bitwarden/common/enums/integration-type.enum";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ThemeType } from "@bitwarden/common/platform/enums";
import { ThemeStateService } from "@bitwarden/common/platform/theming/theme-state.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  Badge,
  BaseCard,
  Button,
  CardContent,
  DialogService,
  Icon,
  Link,
  TabNavBar,
  ToastService,
  Typography,
} from "@bitwarden/react-components";
import {
  ServiceToken,
  useI18n,
  useIsActive,
  useNavigate,
  useObservable,
  useOptionalService,
  useParams,
  useService,
} from "@bitwarden/react-core";
import { AngularRouterOutlet } from "@bitwarden/web-vault/react/angular-router-outlet";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import {
  openReactDatadogConnectDialog,
  openReactHecConnectDialog,
  openReactHecTokenConnectDialog,
} from "./integration-dialog/connect-dialog/connect-dialogs.react";
import { IntegrationDialogResultStatus } from "./integration-dialog/integration-dialog-result-status";

const SystemTheme = SYSTEM_THEME_OBSERVABLE as unknown as ServiceToken<Observable<ThemeType>>;

/** Observable mirrors of the state's signals, exposed by `OrganizationIntegrationsState`. */
type ObservableIntegrationState = {
  integrations$?: Observable<Integration[]>;
  organization$?: Observable<Organization | undefined>;
};

/**
 * Reads the shared `IntegrationStateService` (the same instance the resolver fills). Signals are
 * read through their observable mirrors; a state without mirrors falls back to a signal snapshot.
 */
export function useIntegrationState() {
  const state = useService(IntegrationStateService);
  const mirrors = state as IntegrationStateService & ObservableIntegrationState;
  const integrations$ = useMemo(
    () => mirrors.integrations$ ?? of(state.integrations()),
    [mirrors, state],
  );
  const organization$ = useMemo(
    () => mirrors.organization$ ?? of(state.organization()),
    [mirrors, state],
  );
  return {
    state,
    integrations: useObservable(integrations$, state.integrations()),
    organization: useObservable(organization$, state.organization()),
  };
}

/** `routerLink` relative to the current route, rendered as the SSO page's link (package e). */
function RelativeLink({
  to,
  className,
  children,
}: {
  to: string;
  className?: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <Link
      as="button"
      type="button"
      className={className}
      onClick={() => {
        void navigate(to, { relative: true });
      }}
    >
      {children}
    </Link>
  );
}

/** React port of `AdminConsoleIntegrationsComponent`; the tab pages stay routed children. */
export function AdminConsoleIntegrationsPage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const { organization } = useIntegrationState();
  const base = `/organizations/${organizationId ?? ""}/integrations`;
  // Hooks run unconditionally; visibility is applied when building the list.
  const ssoActive = useIsActive([base, "single-sign-on"]);
  const provisioningActive = useIsActive([base, "user-provisioning"]);
  const eventsActive = useIsActive([base, "event-management"]);
  const devicesActive = useIsActive([base, "device-management"]);
  const link = (segment: string, label: string, active: boolean) => ({
    label,
    href: `#${base}/${segment}`,
    active,
  });

  const tabs = organization
    ? [
        link("single-sign-on", t("singleSignOn"), ssoActive),
        ...(organization.useScim || organization.useDirectory
          ? [link("user-provisioning", t("userProvisioning"), provisioningActive)]
          : []),
        ...(organization.useEvents
          ? [link("event-management", t("eventManagement"), eventsActive)]
          : []),
        link("device-management", t("deviceManagement"), devicesActive),
      ]
    : [];

  return (
    <>
      <WebHeader
        title={t("integrations")}
        tabs={organization ? <TabNavBar links={tabs} /> : undefined}
      />
      <AngularRouterOutlet />
    </>
  );
}

function filterIntegrations(integrations: Integration[], type: IntegrationType) {
  return integrations.filter((integration) => integration.type === type);
}

function IntegrationSection({
  title,
  description,
  integrations,
}: {
  title: string;
  description: ReactNode;
  integrations: Integration[];
}) {
  return (
    <section className="tw-mb-9">
      <Typography as="h2" variant="h2">
        {title}
      </Typography>
      <Typography as="p" variant="body1">
        {description}
      </Typography>
      <IntegrationGrid integrations={integrations} />
    </section>
  );
}

export function SingleSignOnPage() {
  const { t } = useI18n();
  const { integrations } = useIntegrationState();
  return (
    <IntegrationSection
      title={t("singleSignOn")}
      integrations={filterIntegrations(integrations, IntegrationType.SSO)}
      description={
        <>
          {t("ssoDescStart")}{" "}
          <RelativeLink to="../settings/sso" className="tw-lowercase">
            {t("singleSignOn")}
          </RelativeLink>{" "}
          {t("ssoDescEnd")}
        </>
      }
    />
  );
}

export function UserProvisioningPage() {
  const { t } = useI18n();
  const { integrations, organization } = useIntegrationState();
  return (
    <>
      {organization?.useScim && (
        <IntegrationSection
          title={t("scimIntegration")}
          integrations={filterIntegrations(integrations, IntegrationType.SCIM)}
          description={
            <>
              {t("scimIntegrationDescStart")}{" "}
              <RelativeLink to="../settings/scim">{t("scimIntegration")}</RelativeLink>{" "}
              {t("scimIntegrationDescEnd")}
            </>
          }
        />
      )}
      {organization?.useDirectory && (
        <IntegrationSection
          title={t("bwdc")}
          description={t("bwdcDesc")}
          integrations={filterIntegrations(integrations, IntegrationType.BWDC)}
        />
      )}
    </>
  );
}

export function EventManagementPage() {
  const { t } = useI18n();
  const { integrations } = useIntegrationState();
  return (
    <IntegrationSection
      title={t("eventManagement")}
      description={t("eventManagementDesc")}
      integrations={filterIntegrations(integrations, IntegrationType.EVENT)}
    />
  );
}

export function DeviceManagementPage() {
  const { t } = useI18n();
  const { integrations } = useIntegrationState();
  return (
    <IntegrationSection
      title={t("deviceManagement")}
      description={t("deviceManagementDesc")}
      integrations={filterIntegrations(integrations, IntegrationType.DEVICE)}
    />
  );
}

/** React port of `IntegrationGridComponent`. */
export function IntegrationGrid({
  integrations,
  ariaI18nKey = "integrationCardAriaLabel",
  tooltipI18nKey = "integrationCardTooltip",
}: {
  integrations: Integration[];
  ariaI18nKey?: string;
  tooltipI18nKey?: string;
}) {
  const { t } = useI18n();
  return (
    <ul className="tw-inline-grid tw-grid-cols-3 tw-gap-6 tw-m-0 tw-p-0 tw-w-full tw-auto-cols-auto tw-list-none lg:tw-grid-cols-4 lg:tw-gap-10 lg:tw-w-auto">
      {integrations.map((integration, index) => (
        <li
          key={`${integration.name}-${index}`}
          title={t(tooltipI18nKey, integration.name)}
          aria-label={t(ariaI18nKey, integration.name)}
        >
          <IntegrationCard integration={integration} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Image source as the Angular card sets it: `image` until a dark-mode image exists, then chosen
 * by the selected theme (the system theme when "system").
 */
function useCardImage(image: string, imageDarkMode: string | undefined) {
  const themes = useService(ThemeStateService);
  const system$ = useOptionalService(SystemTheme);
  const src$ = useMemo(
    () =>
      combineLatest([themes.selectedTheme$, system$ ?? of<ThemeType>(ThemeType.Light)]).pipe(
        map(([theme, system]) => {
          if (!imageDarkMode) {
            return image;
          }
          if (theme === ThemeType.System) {
            return system === ThemeType.Dark ? imageDarkMode : image;
          }
          return theme === ThemeType.Dark ? imageDarkMode : image;
        }),
      ),
    [image, imageDarkMode, system$, themes],
  );
  return useObservable(src$, image);
}

function showNewBadge(expiration: string | undefined) {
  if (!expiration) {
    return false;
  }
  const date = new Date(expiration);
  return !isNaN(date.getTime()) && date > new Date();
}

function integrationTypeName(type: OrganizationIntegrationType | null | undefined): string {
  return Object.entries(OrganizationIntegrationType).find(([, value]) => value === type)?.[0] ?? "";
}

/** React port of `IntegrationCardComponent`, including the connect/update/delete flows. */
export function IntegrationCard({ integration }: { integration: Integration }) {
  const { t } = useI18n();
  const { organizationId: organizationIdParam } = useParams();
  const organizationId = organizationIdParam as OrganizationId;
  const service = useService(OrganizationIntegrationService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  const { state } = useIntegrationState();
  const src = useCardImage(integration.image, integration.imageDarkMode);
  const connected = !!integration.organizationIntegration?.configuration;
  const updateAvailable = !!integration.organizationIntegration;
  const name = integration.name;
  const serviceName = name as OrganizationIntegrationServiceName;

  const errorToast = (message: string) => toast.showToast({ variant: "error", title: "", message });

  const saveIntegration = async (
    type: OrganizationIntegrationType,
    config: OrgIntegrationConfiguration,
    template: OrgIntegrationTemplate,
  ) => {
    let response: IntegrationModificationResult;
    if (updateAvailable) {
      const integrationId = integration.organizationIntegration?.id;
      const configurationId = integration.organizationIntegration?.integrationConfiguration[0]?.id;
      if (!integrationId || !configurationId) {
        throw Error("Organization Integration ID or Configuration ID is missing");
      }
      response = await service.update(
        organizationId,
        integrationId,
        type,
        configurationId,
        config,
        template,
      );
    } else {
      response = await service.save(organizationId, type, config, template);
    }

    if (response.mustBeOwner) {
      errorToast(i18n.t("mustBeOrgOwnerToPerformAction"));
      return;
    }
    if (response.anotherIntegrationWithSameTypeExists) {
      errorToast(i18n.t("anotherIntegrationWithSameTypeExists", integrationTypeName(type)));
      return;
    }
    if (response.success && response.organizationIntegrationResult) {
      state.updateIntegrationSettings(name, response.organizationIntegrationResult);
    }
    if (response.success) {
      toast.showToast({
        variant: "success",
        title: "",
        message: i18n.t("integrationConnectedSuccessfully", name),
      });
    } else {
      errorToast(i18n.t("failedToSaveIntegration"));
    }
  };

  const deleteIntegration = async () => {
    const integrationId = integration.organizationIntegration?.id;
    const configurationId = integration.organizationIntegration?.integrationConfiguration[0]?.id;
    if (!integrationId || !configurationId) {
      throw Error("Organization Integration ID or Configuration ID is missing");
    }
    const response = await service.delete(organizationId, integrationId, configurationId);
    if (response.mustBeOwner) {
      errorToast(i18n.t("mustBeOrgOwnerToPerformAction"));
      return;
    }
    if (response.success) {
      state.deleteIntegrationSettings(name);
      toast.showToast({ variant: "success", title: "", message: i18n.t("success") });
    } else {
      errorToast(i18n.t("failedToDeleteIntegration"));
    }
  };

  const handleResult = async <T extends { success: string | null }>(
    result: T | undefined,
    save: (result: T) => Promise<void>,
  ) => {
    if (!result || !result.success) {
      return;
    }
    if (result.success === IntegrationDialogResultStatus.Delete) {
      try {
        await deleteIntegration();
      } catch {
        errorToast(i18n.t("failedToDeleteIntegration"));
      }
      return;
    }
    if (result.success === IntegrationDialogResultStatus.Edited) {
      try {
        await save(result);
      } catch {
        errorToast(i18n.t("failedToSaveIntegration"));
      }
    }
  };

  const setupConnection = async () => {
    // Parity: only `null` exits here; an `undefined` type falls through to the HEC dialog.
    if (integration.integrationType === null) {
      return;
    }

    const integrationType = integration.integrationType;
    if (integrationType) {
      const conflict = state
        .integrations()
        .filter((i) => i.name !== name && i.integrationType === integrationType)
        .find((i) => i.organizationIntegration?.configuration !== undefined);
      const sameOrganization = state.organization()?.id === organizationId;
      if (conflict || !sameOrganization) {
        errorToast(
          i18n.t(
            "onlyOneIntegrationOfTypeAllowed",
            integrationTypeName(integrationType),
            conflict?.name ?? "",
          ),
        );
        return;
      }
    }

    const data = { settings: integration };
    if (integrationType === OrganizationIntegrationType.Datadog) {
      const result = await lastValueFrom(openReactDatadogConnectDialog(dialogs, data).closed, {
        defaultValue: undefined,
      });
      await handleResult(result, (res) =>
        saveIntegration(
          OrganizationIntegrationType.Datadog,
          OrgIntegrationBuilder.buildDataDogConfiguration(res.url, res.apiKey),
          OrgIntegrationBuilder.buildDataDogTemplate(serviceName),
        ),
      );
    } else if (
      integrationType === OrganizationIntegrationType.Hec &&
      name !== OrganizationIntegrationServiceName.CrowdStrike
    ) {
      const result = await lastValueFrom(openReactHecTokenConnectDialog(dialogs, data).closed, {
        defaultValue: undefined,
      });
      await handleResult(result, (res) =>
        saveIntegration(
          OrganizationIntegrationType.Hec,
          OrgIntegrationBuilder.buildHecConfiguration(
            res.url,
            res.token,
            serviceName,
            Schemas.Splunk,
          ),
          OrgIntegrationBuilder.buildHecTemplate("", serviceName),
        ),
      );
    } else {
      const result = await lastValueFrom(openReactHecConnectDialog(dialogs, data).closed, {
        defaultValue: undefined,
      });
      await handleResult(result, (res) =>
        saveIntegration(
          OrganizationIntegrationType.Hec,
          OrgIntegrationBuilder.buildHecConfiguration(res.url, res.bearerToken, serviceName),
          OrgIntegrationBuilder.buildHecTemplate(res.index, serviceName),
        ),
      );
    }
  };

  return (
    <BaseCard className="tw-block tw-h-full tw-overflow-hidden tw-relative tw-transition-all hover:tw-scale-105 focus-within:tw-outline-none focus-within:tw-ring focus-within:tw-ring-primary-700 focus-within:tw-ring-offset-2">
      <div className="tw-flex tw-bg-secondary-100 tw-items-center tw-justify-end tw-pt-4 tw-pr-4">
        <Icon name="bwi-external-link" />
      </div>
      <div className="tw-flex tw-h-32 tw-bg-secondary-100 tw-items-center tw-justify-center tw-pb-2 tw-px-6 lg:tw-pb-4 lg:tw-px-12">
        <div className="tw-flex tw-items-center tw-justify-center tw-size-28 lg:tw-w-40">
          <img
            src={src}
            alt=""
            className="tw-block tw-mx-auto tw-h-auto tw-max-w-full tw-max-h-full"
          />
        </div>
        {integration.linkURL && (
          <a
            className="tw-block tw-mb-0 tw-font-medium hover:tw-no-underline focus:tw-outline-none after:tw-content-[''] after:tw-block after:tw-absolute after:tw-size-full after:tw-left-0 after:tw-top-0 after:tw-w-full after:tw-h-40"
            href={integration.linkURL}
            rel="noopener noreferrer"
            target="_blank"
            title={integration.linkURL}
          />
        )}
      </div>
      <CardContent>
        <h3 className="tw-text-main tw-m-0 tw-text-lg tw-font-medium">
          {name}
          {integration.canSetupConnection && (
            <span className="tw-ml-3">
              {connected ? (
                <Badge variant="success">{t("connected")}</Badge>
              ) : (
                <Badge>{t("off")}</Badge>
              )}
            </span>
          )}
        </h3>
        {integration.description && (
          <p className="tw-mb-0 tw-mt-2 tw-font-medium">{t(integration.description)}</p>
        )}
        {integration.canSetupConnection && (
          <Button
            type="button"
            className="tw-mt-3"
            onClick={() => {
              void setupConnection();
            }}
          >
            <span>
              {t(
                updateAvailable ? "updateIntegrationButtonDesc" : "connectIntegrationButtonDesc",
                name,
              )}
            </span>
          </Button>
        )}
        {showNewBadge(integration.newBadgeExpiration) && (
          <Badge className="tw-mt-3" variant="secondary">
            {t("new")}
          </Badge>
        )}
      </CardContent>
    </BaseCard>
  );
}
