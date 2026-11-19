import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, map } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { OrganizationUserType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { OrganizationSponsorshipRedeemRequest } from "@bitwarden/common/admin-console/models/request/organization/organization-sponsorship-redeem.request";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { PlanSponsorshipType, PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { AvailableRegionsService } from "@bitwarden/common/platform/abstractions/available-regions.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService, ScrollLayoutService } from "@bitwarden/components";
import { ImportShellProgress } from "@bitwarden/importer-react";
import {
  Breadcrumb,
  Breadcrumbs,
  Button,
  Container,
  FormField,
  Icon,
  Input,
  Link,
  Menu,
  MenuItem,
  MenuTrigger,
  Select,
  SelectOption,
  Spinner,
  ToastService,
  Typography,
} from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useParams,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";

import {
  DeleteOrganizationDialogResult,
  openDeleteOrganizationDialog,
} from "../../app/admin-console/organizations/settings/components";
import { SmLandingApiService } from "../../app/secrets-manager/secrets-manager-landing/sm-landing-api.service";
import { RequestSMAccessRequest } from "../../app/secrets-manager/models/requests/request-sm-access.request";
import { AngularRouterOutlet } from "../angular-router-outlet";
import { OrganizationPlans } from "../billing/organization-plans";
import { WebHeader } from "../web-header";

/** The anonymous-layout region switcher, formerly the named Angular outlet leaf. */
export function EnvironmentSelectorPage() {
  const { t } = useI18n();
  const platform = useService(PlatformUtilsService);
  const environments = useService(EnvironmentService);
  const availableRegions = useService(AvailableRegionsService);
  const regions = useObservable(availableRegions.availableRegions$, []);
  const currentRegion = useMemo(() => {
    const host = Utils.getHost(window.location.href);
    return environments
      .availableRegions()
      .find((region) => Utils.getHost(region.urls.webVault) === host);
  }, [environments]);

  if (platform.isSelfHost()) {
    return null;
  }

  const routeAndParams = `/${window.location.hash || "#/"}`;
  return (
    <div className="tw-mb-1">
      <Typography as="div" variant="body2" noMargin>
        {t("accessing")}:{" "}
        <MenuTrigger
          menu={
            <Menu ariaLabel={t("accessing")}>
              {regions.map((region) => {
                const current = region === currentRegion;
                return (
                  <MenuItem
                    key={region.key}
                    as="a"
                    href={current ? undefined : `${region.urls.webVault}${routeAndParams}`}
                    aria-current={current ? "true" : undefined}
                    start={
                      <Icon
                        name="bwi-check"
                        fixedWidth
                        className={current ? undefined : "tw-invisible"}
                      />
                    }
                  >
                    {region.domain}
                  </MenuItem>
                );
              })}
            </Menu>
          }
        >
          <Link as="button" type="button" className="tw-font-medium">
            {currentRegion?.domain}
            <Icon name="bwi-angle-down" fixedWidth className="tw-ml-1" />
          </Link>
        </MenuTrigger>
      </Typography>
    </div>
  );
}

/** The authenticated Secrets Manager access-request leaf. */
export function RequestSmAccessPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const accounts = useService(AccountService);
  const organizationService = useService(OrganizationService);
  const api = useService(SmLandingApiService);
  const toast = useService(ToastService);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [emailContent, setEmailContent] = useState(() => t("requestAccessSMDefaultEmailContent"));
  const [organizationId, setOrganizationId] = useState<OrganizationId | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const values = (await firstValueFrom(organizationService.organizations$(userId)))
        .filter((organization) => organization.enabled)
        .sort((a, b) => a.name.localeCompare(b.name));
      if (!live) return;
      setOrganizations(values);
      if (values.length === 0) {
        await navigate("/create-organization");
      }
    })();
    return () => {
      live = false;
    };
  }, [accounts, navigate, organizationService]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!emailContent.trim() || !organizationId) return;
    const request = new RequestSMAccessRequest();
    request.OrganizationId = organizationId;
    request.EmailContent = emailContent;
    await api.requestSMAccessFromAdmins(request);
    toast.showToast({ variant: "success", title: null, message: t("smAccessRequestEmailSent") });
    await navigate("/");
  };

  return (
    <>
      <WebHeader title={t("requestAccessToSecretsManager")} />
      <Container>
        <form onSubmit={(event) => void submit(event)}>
          <div className="tw-grid tw-grid-cols-12 tw-gap-4">
            <div className="tw-col-span-9">
              <Typography as="p" variant="body1">
                {t("youNeedApprovalFromYourAdminToTrySecretsManager")}
              </Typography>
              <FormField label={t("addANote")} required>
                <Input
                  as="textarea"
                  rows={20}
                  id="request_access_textarea"
                  value={emailContent}
                  required
                  onChange={(event) => setEmailContent(event.currentTarget.value)}
                />
              </FormField>
              <FormField label={t("organization")} required>
                <Select
                  value={organizationId}
                  onChange={(value) => setOrganizationId(value)}
                  required
                >
                  {organizations.map((organization) => (
                    <SelectOption
                      key={organization.id}
                      value={organization.id}
                      label={organization.name}
                    />
                  ))}
                </Select>
              </FormField>
              <div className="tw-flex tw-gap-x-4 tw-mt-4">
                <Button type="submit" buttonType="primary" formButton>
                  {t("sendRequest")}
                </Button>
                <Button
                  type="button"
                  onClick={(): void => {
                    void navigate("/sm-landing");
                  }}
                >
                  {t("cancel")}
                </Button>
              </div>
            </div>
          </div>
        </form>
      </Container>
    </>
  );
}

/** Sponsored Families redemption, including the existing-vault and create-vault paths. */
export function FamiliesForEnterpriseSetupPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const query = useQueryParams();
  const api = useService(ApiService);
  const accounts = useService(AccountService);
  const config = useService(ConfigService);
  const organizationsService = useService(OrganizationService);
  const sync = useService(SyncService);
  const validation = useService(ValidationService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const log = useService(LogService);
  const vfo1 = useObservable(
    useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]),
    false,
  );
  const [loading, setLoading] = useState(true);
  const [badToken, setBadToken] = useState(false);
  const [token, setToken] = useState("");
  const [sponsoringOrganizationName, setSponsoringOrganizationName] = useState<string>();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [selected, setSelected] = useState("");
  const initialized = useRef(false);

  useEffect(() => {
    document.body.classList.remove("layout_frontend");
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const values = await firstValueFrom(
        organizationsService
          .organizations$(userId)
          .pipe(
            map((items) =>
              items.filter(
                (organization) =>
                  organization.productTierType === ProductTierType.Families &&
                  organization.type === OrganizationUserType.Owner,
              ),
            ),
          ),
      );
      if (live) setOrganizations(values);
    })();
    return () => {
      live = false;
    };
  }, [accounts, organizationsService]);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    void (async () => {
      const queryToken = query.token;
      if (!queryToken) {
        log.warning("[Sponsorship] No token found in query params");
        toast.showToast({
          variant: "error",
          title: undefined,
          message: t("sponsoredFamiliesAcceptFailed"),
          timeout: 10000,
        });
        await navigate("/");
        return;
      }
      setToken(queryToken);
      log.info(`[Sponsorship] Token present (length=${queryToken.length}), starting validation`);
      await sync.fullSync(true);
      const response = await api.postPreValidateSponsorshipToken(queryToken);
      log.info(
        `[Sponsorship] Pre-validation result: isTokenValid=${response.isTokenValid}, isFreeFamilyPolicyEnabled=${response.isFreeFamilyPolicyEnabled}`,
      );
      if (response.isFreeFamilyPolicyEnabled) {
        toast.showToast({
          variant: "error",
          title: t("errorOccured"),
          message: t("offerNoLongerValid"),
        });
        await navigate("/");
        return;
      }
      setBadToken(!response.isTokenValid);
      setSponsoringOrganizationName(response.sponsoringOrganizationName);
      setLoading(false);
    })();
  }, [api, log, navigate, query.token, sync, t, toast]);

  const redeem = async (organizationId: string, newlyCreated: boolean) => {
    log.info(
      `[Sponsorship] Redeem started: organizationId=${organizationId}, showNewOrganization=${newlyCreated}, tokenLength=${token.length}`,
    );
    try {
      await api.postRedeemSponsorship(
        token,
        new OrganizationSponsorshipRedeemRequest({
          planSponsorshipType: PlanSponsorshipType.FamiliesForEnterprise,
          sponsoredOrganizationId: organizationId,
        }),
      );
      log.info("[Sponsorship] Redeem succeeded");
      toast.showToast({
        variant: "success",
        title: undefined,
        message: t("sponsoredFamiliesOfferRedeemed"),
      });
      await sync.fullSync(true);
      await navigate("/");
    } catch (error) {
      if (error instanceof ErrorResponse) {
        log.error(
          `[Sponsorship] Redeem failed: statusCode=${error.statusCode}, message="${error.message}", validationErrors=${JSON.stringify(error.validationErrors)}`,
        );
      } else {
        log.error(`[Sponsorship] Redeem failed with unexpected error: ${error}`);
      }
      if (newlyCreated) {
        const dialog = openDeleteOrganizationDialog(dialogs, {
          data: { organizationId, requestType: "InvalidFamiliesForEnterprise" },
        });
        if ((await firstValueFrom(dialog.closed)) === DeleteOrganizationDialogResult.Deleted) {
          await navigate("/");
        }
      }
      validation.showError(t("sponsorshipTokenHasExpired"));
    }
  };

  const selectedValue = selected || (vfo1 ? "createNew" : "");
  const showNewOrganization =
    selectedValue === "createNew" || (!vfo1 && organizations.length === 0);
  const breadcrumbs = vfo1 ? (
    <Breadcrumbs>
      <Breadcrumb icon="bwi-cog" onClick={() => void navigate("/settings")}>
        {t("settings")}
      </Breadcrumb>
      <Breadcrumb active>{t("acceptSponsoredFamiliesPlan")}</Breadcrumb>
    </Breadcrumbs>
  ) : undefined;

  return (
    <>
      {vfo1 && <WebHeader title={t("acceptSponsoredFamiliesPlan")} breadcrumbs={breadcrumbs} />}
      <div className="tw-container">
        {!vfo1 && (
          <Typography as="h1" variant="h1">
            {t("sponsoredFamiliesOffer")}
          </Typography>
        )}
        {loading ? (
          <div className="tw-mt-5 tw-flex tw-justify-center">
            <Spinner size="base" />
            <span className="tw-sr-only">{t("loading")}</span>
          </div>
        ) : badToken ? (
          <div className="tw-mt-5 tw-flex tw-justify-center">{t("badToken")}</div>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (selectedValue && selectedValue !== "createNew") {
                void redeem(selectedValue, false);
              }
            }}
          >
            <Typography as="p" variant="body1" className={vfo1 ? "tw-mb-6" : undefined}>
              {vfo1
                ? sponsoringOrganizationName
                  ? t("acceptSponsoredFamiliesPlanHelp", sponsoringOrganizationName)
                  : t("acceptSponsoredFamiliesPlanHelpNoOrg")
                : t("acceptBitwardenFamiliesHelp")}
            </Typography>
            <FormField
              className="tw-w-1/2"
              label={t(vfo1 ? "selectAFamilyVault" : "sponsoredFamiliesSelectOffer")}
              required
            >
              <Select
                value={selectedValue || null}
                placeholder={vfo1 ? t("select") : undefined}
                onChange={(value) => setSelected(value ?? "")}
                required
              >
                {!vfo1 && <SelectOption value="" label={`-- ${t("select")} --`} disabled />}
                {organizations.map((organization) => (
                  <SelectOption
                    key={organization.id}
                    value={organization.id}
                    label={organization.name}
                    icon={vfo1 ? "bwi-business" : undefined}
                  />
                ))}
                <SelectOption
                  value="createNew"
                  label={t(vfo1 ? "createVault" : "newFamiliesOrganization")}
                  icon={vfo1 ? "bwi-plus" : undefined}
                />
              </Select>
            </FormField>
            {showNewOrganization ? (
              <OrganizationPlans
                initialPlan={PlanType.FamiliesAnnually}
                initialProductTier={ProductTierType.Families}
                acceptingSponsorship
                onSuccess={(value) => void redeem(value.organizationId, true)}
              />
            ) : (
              <div className={`tw-w-1/2 ${vfo1 ? "tw-pt-2" : ""}`}>
                <Button type="submit" buttonType="primary" formButton>
                  {t(vfo1 ? "applySponsorship" : "acceptOffer")}
                </Button>
              </div>
            )}
          </form>
        )}
      </div>
    </>
  );
}

/** React frame around the legacy Angular importer children. */
export function ImportShellWebPage() {
  const { t } = useI18n();
  const params = useParams();
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const step = params.importType || /\/tools\/import\/[^/?#]+/.test(hash) ? 2 : 1;
  // Resolve this service here, as the Angular shell did indirectly, so a missing shell provider
  // is caught while this route is still QA'd under Angular.
  useService(ScrollLayoutService);
  return (
    <>
      <WebHeader title={t("importNoun")} />
      <div className="tw-max-w-6xl">
        <ImportShellProgress step={step} />
        <AngularRouterOutlet />
      </div>
    </>
  );
}
