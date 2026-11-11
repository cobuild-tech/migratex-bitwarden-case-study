import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ReactElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import { ReportBreach } from "@bitwarden/assets/svg";
import { AuditService } from "@bitwarden/common/abstractions/audit.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { BreachAccountResponse } from "@bitwarden/common/dirt/models/response/breach-account.response";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import {
  Navigation,
  NavigationProvider,
  ServiceLocator,
  ServicesProvider,
} from "@bitwarden/react-core";
import { LogService } from "@bitwarden/logging";

import { BreachReportPage, SanitizedBreachDescription } from "./breach-report";
import { ReportCard, ReportVariant } from "./report-components";
import { OrganizationReportsHomePage, PersonalReportsHomePage } from "./reports-home";

const navigate = jest.fn().mockResolvedValue(true);
const defaultNavigation: Navigation = {
  navigate,
  params$: of({}),
  queryParams$: of({}),
};
const i18n = {
  t: (key: string, p1?: string | number, p2?: string | number) =>
    [key, p1, p2].filter((value) => value !== undefined).join(":"),
  translationLocale: "en-US",
};

function renderWithServices(
  element: ReactElement,
  services: Map<unknown, unknown>,
  navigation = defaultNavigation,
) {
  services.set(I18nService, i18n);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => {
      const service = services.get(token);
      if (service == null) throw new Error(`Missing service: ${token.name}`);
      return service as T;
    },
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) as T | undefined) ?? null,
  };
  return render(
    <ServicesProvider locator={locator}>
      <NavigationProvider navigation={navigation}>{element}</NavigationProvider>
    </ServicesProvider>,
  );
}

function config(passkeys = false, vfo1 = true) {
  return {
    getFeatureFlag: jest.fn(async (flag: FeatureFlag) =>
      flag === FeatureFlag.PasskeyLoginReport ? passkeys : false,
    ),
    getFeatureFlag$: jest.fn((flag: FeatureFlag) =>
      of(flag === FeatureFlag.VFO1Foundation ? vfo1 : passkeys),
    ),
  };
}

describe("Unit 15 report surfaces", () => {
  beforeEach(() => navigate.mockClear());

  it.each([
    [ReportVariant.Enabled, false, null],
    [ReportVariant.RequiresPremium, true, "Premium"],
    [ReportVariant.RequiresUpgrade, true, "Upgrade"],
    [ReportVariant.RequiresEnterprise, true, null],
  ] as const)("renders the %s card variant", (variant, restricted, badge) => {
    const onNavigate = jest.fn();
    const view = render(
      <ReportCard
        title="Breach report"
        description="Description"
        route="/reports/breach-report"
        icon={ReportBreach}
        variant={variant}
        premiumLabel="Premium"
        upgradeLabel="Upgrade"
        onNavigate={onNavigate}
      />,
    );
    expect(view.container.querySelectorAll(".tw-grayscale").length > 0).toBe(restricted);
    if (badge) expect(screen.getByText(badge)).toBeTruthy();
    fireEvent.click(screen.getByText("Breach report").closest("a")!);
    expect(onNavigate).toHaveBeenCalledWith("/reports/breach-report");
  });

  it("builds the personal list from premium and passkey state", async () => {
    const promptForPremium = jest.fn();
    const services = new Map<unknown, unknown>([
      [AccountService, { activeAccount$: of({ id: "user", email: "user@example.com" }) }],
      [BillingAccountProfileStateService, { hasPremiumFromAnySource$: () => of(false) }],
      [ConfigService, config(true)],
      [PremiumUpgradePromptService, { promptForPremium }],
    ]);
    renderWithServices(<PersonalReportsHomePage />, services);

    expect(screen.getByLabelText("loading")).toBeTruthy();
    expect(await screen.findByText("dataBreachReport")).toBeTruthy();
    expect(screen.getByText("passkeyLoginReport")).toBeTruthy();
    expect(screen.getAllByText("upgrade").length).toBe(6);
    fireEvent.click(screen.getAllByText("upgrade")[0].closest("button")!);
    expect(promptForPremium).toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("dataBreachReport").closest("a")!);
    expect(navigate).toHaveBeenCalledWith("/reports/breach-report");
  });

  it("uses organization tier variants and keeps Member Access on its Angular URL", async () => {
    const services = new Map<unknown, unknown>([
      [AccountService, { activeAccount$: of({ id: "user" }) }],
      [
        OrganizationService,
        {
          organizations$: () => of([{ id: "org", productTierType: ProductTierType.Teams }]),
        },
      ],
      [ConfigService, config(false)],
    ]);
    renderWithServices(<OrganizationReportsHomePage />, services, {
      ...defaultNavigation,
      params$: of({ organizationId: "org" }),
    });

    const memberAccess = await screen.findByText("memberAccessReport");
    expect(memberAccess.closest("a")?.getAttribute("href")).toBe(
      "/organizations/org/reporting/reports/member-access-report",
    );
    expect(memberAccess.closest("bit-base-card")?.querySelector(".tw-grayscale")).toBeTruthy();
  });
});

describe("Unit 15 personal breach report", () => {
  const account$ = new BehaviorSubject({ id: "user", email: "User@Example.com" });
  const breachedAccounts = [
    new BreachAccountResponse({
      AddedDate: "2021-01-02",
      BreachDate: "2021-01-01",
      DataClasses: ["Passwords"],
      Description:
        '<strong>Incident</strong><script>alert(1)</script><a href="javascript:bad">bad</a>',
      Domain: "example.com",
      IsActive: true,
      IsVerified: true,
      LogoPath: "logo.png",
      ModifiedDate: "2021-01-03",
      Name: "example",
      PwnCount: 1234,
      Title: "Example breach",
    }),
  ];

  function setup(results: BreachAccountResponse[] | Error = breachedAccounts) {
    const audit = {
      breachedAccounts: jest.fn(async () => {
        if (results instanceof Error) throw results;
        return results;
      }),
    };
    const log = { info: jest.fn(), warning: jest.fn(), error: jest.fn() };
    const services = new Map<unknown, unknown>([
      [AuditService, audit],
      [AccountService, { activeAccount$: account$ }],
      [ConfigService, config(false, true)],
      [LogService, log],
    ]);
    renderWithServices(<BreachReportPage />, services);
    return { audit, log };
  }

  it("prefills, validates, normalizes, renders results, and logs the audit lifecycle", async () => {
    const { audit, log } = setup();
    const input = await screen.findByDisplayValue("User@Example.com");
    fireEvent.change(input, { target: { value: "not-an-email" } });
    fireEvent.click(screen.getByText("checkBreaches").closest("button")!);
    await waitFor(() => expect(log.warning).toHaveBeenCalled());
    expect(audit.breachedAccounts).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "Valid@Example.com" } });
    fireEvent.click(screen.getByText("checkBreaches").closest("button")!);
    expect(await screen.findByText("Example breach")).toBeTruthy();
    expect(audit.breachedAccounts).toHaveBeenCalledWith("valid@example.com");
    expect(screen.getByText("1,234")).toBeTruthy();
    expect(screen.getByText("Passwords")).toBeTruthy();
    expect(log.info).toHaveBeenCalledWith("[BreachReport] breach check complete count=1");
  });

  it("shows the failure state and VFO1 breadcrumb", async () => {
    setup(new Error("network"));
    await screen.findByDisplayValue("User@Example.com");
    expect(
      screen.getByText("dataBreachReport").closest("[aria-current]")?.getAttribute("aria-current"),
    ).toBe("page");
    fireEvent.click(screen.getByText("checkBreaches").closest("button")!);
    expect(await screen.findByText("reportError...")).toBeTruthy();
  });

  it("renders only allowlisted description markup and safe links", () => {
    const view = render(
      <SanitizedBreachDescription
        html={
          '<strong>safe</strong><script>bad()</script><a href="javascript:bad">link</a><a href="https://example.com">site</a>'
        }
      />,
    );
    expect(view.container.querySelector("script")).toBeNull();
    expect(screen.getByText("link").closest("a")).toBeNull();
    expect(screen.getByText("site").closest("a")?.getAttribute("href")).toBe("https://example.com");
  });
});
