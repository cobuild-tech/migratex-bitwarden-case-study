import { useEffect, useMemo, useState } from "react";
import { firstValueFrom, map, switchMap } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { Container } from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useParams, useService } from "@bitwarden/react-core";

import { reports, ReportType } from "../../app/dirt/reports/reports";
import { WebHeader } from "../web-header";

import { ReportEntry, ReportList, ReportSurfaceState, ReportVariant } from "./report-components";

type HomeState =
  { kind: "loading" } | { kind: "error" } | { kind: "ready"; reports: ReportEntry[] };

const toEntry = (
  type: ReportType,
  variant: ReportEntry["variant"],
  routePrefix: string,
): ReportEntry => ({ ...reports[type], variant, route: `${routePrefix}/${reports[type].route}` });

function ReportsHomeView({
  state,
  description,
  onPremiumUpgrade,
}: {
  state: HomeState;
  description: string;
  onPremiumUpgrade?: () => void;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <>
      <WebHeader title={t("reports")} />
      <Container>
        <p>{description}</p>
        {state.kind === "loading" ? (
          <ReportSurfaceState kind="loading" title={t("loading")} />
        ) : state.kind === "error" ? (
          <ReportSurfaceState kind="error" title={t("reportError")} />
        ) : (
          <ReportList
            reports={state.reports}
            premiumLabel={t("upgrade")}
            upgradeLabel={t("upgrade")}
            empty={<ReportSurfaceState kind="empty" title={t("noItemsInList")} />}
            onNavigate={(route) => void navigate(route)}
            onPremiumUpgrade={onPremiumUpgrade}
          />
        )}
      </Container>
    </>
  );
}

export function PersonalReportsHomePage() {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const billing = useService(BillingAccountProfileStateService);
  const config = useService(ConfigService);
  const premiumPrompt = useService(PremiumUpgradePromptService);
  const [state, setState] = useState<HomeState>({ kind: "loading" });

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const account = await firstValueFrom(accounts.activeAccount$);
        if (account == null) throw new Error("No active account");
        const [premium, passkeys] = await Promise.all([
          firstValueFrom(billing.hasPremiumFromAnySource$(account.id)),
          config.getFeatureFlag(FeatureFlag.PasskeyLoginReport),
        ]);
        const restricted = premium ? ReportVariant.Enabled : ReportVariant.RequiresPremium;
        const entries = [
          ReportType.ExposedPasswords,
          ReportType.ReusedPasswords,
          ReportType.WeakPasswords,
          ReportType.UnsecuredWebsites,
          ReportType.Inactive2fa,
        ].map((type) => toEntry(type, restricted, "/reports"));
        entries.push(toEntry(ReportType.DataBreach, ReportVariant.Enabled, "/reports"));
        if (passkeys) entries.push(toEntry(ReportType.PasskeyLogin, restricted, "/reports"));
        if (current) setState({ kind: "ready", reports: entries });
      } catch {
        if (current) setState({ kind: "error" });
      }
    })();
    return () => {
      current = false;
    };
  }, [accounts, billing, config]);

  return (
    <ReportsHomeView
      state={state}
      description={t("reportsDesc")}
      onPremiumUpgrade={() => void premiumPrompt.promptForPremium()}
    />
  );
}

export function OrganizationReportsHomePage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const config = useService(ConfigService);
  const [state, setState] = useState<HomeState>({ kind: "loading" });
  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1 = useObservable(vfo1$, false);
  const routePrefix = `/organizations/${organizationId}/reporting/reports`;
  const organization$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        switchMap((account) =>
          account == null ? Promise.resolve([]) : organizations.organizations$(account.id),
        ),
        map((values) => values.find((organization) => organization.id === organizationId)),
      ),
    [accounts, organizationId, organizations],
  );

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const [organization, passkeys] = await Promise.all([
          firstValueFrom(organization$),
          config.getFeatureFlag(FeatureFlag.PasskeyLoginReport),
        ]);
        if (organization == null) throw new Error("Organization not found");
        const restricted =
          organization.productTierType === ProductTierType.Free
            ? ReportVariant.RequiresUpgrade
            : ReportVariant.Enabled;
        const entries = [
          ReportType.ExposedPasswords,
          ReportType.ReusedPasswords,
          ReportType.WeakPasswords,
          ReportType.UnsecuredWebsites,
          ReportType.Inactive2fa,
        ].map((type) => toEntry(type, restricted, routePrefix));
        entries.push(
          toEntry(
            ReportType.MemberAccessReport,
            organization.productTierType === ProductTierType.Enterprise
              ? ReportVariant.Enabled
              : ReportVariant.RequiresEnterprise,
            routePrefix,
          ),
        );
        if (passkeys) entries.push(toEntry(ReportType.PasskeyLogin, restricted, routePrefix));
        if (current) setState({ kind: "ready", reports: entries });
      } catch {
        if (current) setState({ kind: "error" });
      }
    })();
    return () => {
      current = false;
    };
  }, [config, organization$, routePrefix]);

  return (
    <ReportsHomeView
      state={state}
      description={t(vfo1 ? "orgsReportsDescV2" : "orgsReportsDesc")}
    />
  );
}
