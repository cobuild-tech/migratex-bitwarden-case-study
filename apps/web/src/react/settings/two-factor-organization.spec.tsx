import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of, Subject } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { TwoFactorProviderType } from "@bitwarden/common/auth/enums/two-factor-provider-type";
import { TwoFactorProviders, TwoFactorService } from "@bitwarden/common/auth/two-factor";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { renderWithServices, t } from "../billing/billing-test-utils";

import {
  OrganizationTwoFactorSetupPage,
  TwoFactorDuoDialog,
  TwoFactorVerifyDialog,
} from "./two-factor";

jest.mock("../angular-component-host", () => ({ AngularComponentHost: () => null }));
jest.mock("../web-header", () => ({
  WebHeader: ({ title, breadcrumbs }: { title: string; breadcrumbs?: unknown }) =>
    createElement("header", {}, createElement("h1", {}, title), breadcrumbs as never),
}));

const ORG_DUO = TwoFactorProviderType.OrganizationDuo;

/** The enabled check icon (`bit-icon` with `ariaLabel`). */
const enabledIcon = () => document.querySelector('[aria-label="enabled"]');

function setupPage({
  productTierType = ProductTierType.Teams,
  vfo1 = false,
  enabled = false,
  organizations$ = of([{ id: "org-1", productTierType }]) as unknown,
} = {}) {
  const twoFactor = {
    getTwoFactorOrganizationProviders: jest
      .fn()
      .mockResolvedValue({ data: [{ type: ORG_DUO, enabled }] }),
    getEnabledTwoFactorProviders: jest.fn(),
  };
  const verifyClosed = new Subject<unknown>();
  const dialogs = {
    open: jest.fn((component: unknown) =>
      component === TwoFactorVerifyDialog ? { closed: verifyClosed } : { closed: of(undefined) },
    ),
    openSimpleDialog: jest.fn(),
  };
  const result = renderWithServices(
    createElement(OrganizationTwoFactorSetupPage),
    [
      [TwoFactorService, twoFactor],
      [DialogService, dialogs],
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [OrganizationService, { organizations$: () => organizations$ }],
      [BillingAccountProfileStateService, { hasPremiumFromAnySource$: () => of(false) }],
      [ConfigService, { getFeatureFlag$: () => of(vfo1) }],
    ],
    {},
    { organizationId: "org-1" },
  );
  return { ...result, twoFactor, dialogs, verifyClosed };
}

describe("OrganizationTwoFactorSetupPage", () => {
  beforeEach(() => {
    for (const [type, details] of Object.entries(TwoFactorProviders)) {
      if (!details) continue;
      details.name = `provider-${type}`;
      details.description = `description-${type}`;
    }
  });

  it("lists only the organization Duo provider with its organization status", async () => {
    const { twoFactor } = setupPage({ enabled: true });
    await waitFor(() => expect(enabledIcon()).not.toBeNull());
    expect(twoFactor.getTwoFactorOrganizationProviders).toHaveBeenCalledWith("org-1");
    expect(twoFactor.getEnabledTwoFactorProviders).not.toHaveBeenCalled();
    expect(screen.getAllByText(/^provider-/).map((node) => node.textContent)).toEqual([
      `provider-${ORG_DUO}`,
    ]);
    // No recovery code, personal description or policy warning on the organization page.
    expect(screen.queryByText("viewRecoveryCode")).toBeNull();
    expect(screen.queryByText("twoStepLoginDesc")).toBeNull();
    expect(screen.queryByText("twoStepLoginPolicyUserWarning")).toBeNull();
    // The organization page has only the header title, no page-level h1.
    expect([...document.querySelectorAll("h1")].map((h) => h.textContent)).toEqual([
      "twoStepLogin",
    ]);
  });

  it("waits for the organization before loading providers", async () => {
    const organizations$ = new Subject<unknown[]>();
    const { twoFactor } = setupPage({ organizations$ });
    expect(screen.getByLabelText("loading")).toBeTruthy();
    expect(twoFactor.getTwoFactorOrganizationProviders).not.toHaveBeenCalled();
    organizations$.next([{ id: "org-1", productTierType: ProductTierType.Teams }]);
    await waitFor(() =>
      expect(twoFactor.getTwoFactorOrganizationProviders).toHaveBeenCalledWith("org-1"),
    );
  });

  it("shows the Teams description for a non-Enterprise organization", async () => {
    setupPage();
    await waitFor(() => expect(screen.queryByLabelText("loading")).toBeNull());
    expect(screen.getByText(/twoStepLoginTeamsDesc/)).toBeTruthy();
    expect(screen.queryByText(/twoStepLoginEnterpriseDescStart/)).toBeNull();
  });

  it("shows the Enterprise description with a link to the organization policies", async () => {
    const { navigate } = setupPage({ productTierType: ProductTierType.Enterprise });
    await waitFor(() => expect(screen.queryByLabelText("loading")).toBeNull());
    expect(screen.getByText(/twoStepLoginEnterpriseDescStart/)).toBeTruthy();
    expect(screen.getByText(/twoStepLoginOrganizationSsoDesc/)).toBeTruthy();
    const link = screen.getByText("twoStepLoginPolicy.").closest("a")!;
    expect(link.getAttribute("href")).toBe("#/organizations/org-1/settings/policies");
    fireEvent.click(link);
    expect(navigate).toHaveBeenCalledWith(["/organizations", "org-1", "settings", "policies"]);
  });

  it("shows settings breadcrumbs only with VFO1", async () => {
    setupPage({ vfo1: true });
    const crumb = (await screen.findByText("settings")).closest("a");
    // Angular's `bit-breadcrumb [route]` renders an `<a href>`, not a button.
    expect(crumb?.getAttribute("href")).toBe("#/organizations/org-1/settings");
  });

  it("hides breadcrumbs without VFO1", async () => {
    setupPage();
    await waitFor(() => expect(screen.queryByLabelText("loading")).toBeNull());
    expect(screen.queryByText("settings")).toBeNull();
  });

  it("verifies with the organization id, opens the organization Duo dialog and applies its status", async () => {
    const { dialogs, verifyClosed } = setupPage();
    await waitFor(() => expect(screen.queryByLabelText("loading")).toBeNull());
    fireEvent.click(screen.getByText("manage"));
    expect(dialogs.open).toHaveBeenCalledWith(TwoFactorVerifyDialog, {
      data: { type: ORG_DUO, organizationId: "org-1" },
    });
    const verified = {
      response: { userVerificationToken: "uv" },
      secret: "s",
      verificationType: 0,
    };
    verifyClosed.next(verified);
    verifyClosed.complete();
    await waitFor(() => expect(dialogs.open).toHaveBeenCalledTimes(2));
    const [component, config] = dialogs.open.mock.calls[1] as unknown as [
      unknown,
      { data: Record<string, unknown> & { onUpdated: (enabled: boolean) => void } },
    ];
    expect(component).toBe(TwoFactorDuoDialog);
    expect(config.data).toMatchObject({ ...verified, organizationId: "org-1" });
    expect(enabledIcon()).toBeNull();
    act(() => config.data.onUpdated(true));
    expect(enabledIcon()).not.toBeNull();
  });

  it("does nothing when verification is cancelled", async () => {
    const { dialogs, verifyClosed } = setupPage();
    await waitFor(() => expect(screen.queryByLabelText("loading")).toBeNull());
    fireEvent.click(screen.getByText("manage"));
    verifyClosed.next(undefined);
    verifyClosed.complete();
    await Promise.resolve();
    expect(dialogs.open).toHaveBeenCalledTimes(1);
  });
});

function renderDuoDialog(
  duo: { enabled: boolean; clientId: string; clientSecret: string; host: string },
  twoFactor: Record<string, jest.Mock>,
  organizationId?: string,
) {
  const dialogs = { open: jest.fn(), openSimpleDialog: jest.fn().mockResolvedValue(true) };
  const toast = { showToast: jest.fn() };
  const close = jest.fn().mockResolvedValue({ closed: true });
  const onUpdated = jest.fn();
  const services = new Map<unknown, unknown>([
    [I18nService, { t }],
    [TwoFactorService, twoFactor],
    [DialogService, dialogs],
    [ToastService, toast],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  const ref = { close, disableClose: false, isDrawer: false, ariaModal: true };
  render(
    <ServicesProvider locator={locator}>
      <DialogScope
        dialogRef={ref as never}
        data={{
          response: { userVerificationToken: "uv", duo },
          secret: "secret",
          verificationType: 0,
          onUpdated,
          ...(organizationId ? { organizationId } : {}),
        }}
      >
        <TwoFactorDuoDialog />
      </DialogScope>
    </ServicesProvider>,
  );
  return { close, onUpdated, toast };
}

describe("TwoFactorDuoDialog for an organization", () => {
  const filled = { clientId: "id", clientSecret: "secret", host: "api.duo.test" };

  it("enables organization Duo through the organization endpoint", async () => {
    const putOrg = jest.fn().mockResolvedValue({ duo: { ...filled, enabled: true } });
    const putPersonal = jest.fn();
    const { close, onUpdated } = renderDuoDialog(
      { ...filled, enabled: false },
      { putTwoFactorOrganizationDuo: putOrg, putTwoFactorDuo: putPersonal },
      "org-1",
    );
    fireEvent.click(screen.getByText("enable"));
    await waitFor(() => expect(putOrg).toHaveBeenCalled());
    expect(putOrg.mock.calls[0][0]).toBe("org-1");
    expect(putOrg.mock.calls[0][1]).toMatchObject({ ...filled, userVerificationToken: "uv" });
    expect(putPersonal).not.toHaveBeenCalled();
    await waitFor(() => expect(close).toHaveBeenCalledWith(true));
    expect(onUpdated).toHaveBeenCalledWith(true);
  });

  it("disables organization Duo through the organization endpoint after confirmation", async () => {
    const removeOrg = jest.fn().mockResolvedValue(undefined);
    const removePersonal = jest.fn();
    const { close, onUpdated, toast } = renderDuoDialog(
      { ...filled, enabled: true },
      { deleteTwoFactorOrganizationDuo: removeOrg, deleteTwoFactorDuo: removePersonal },
      "org-1",
    );
    fireEvent.click(screen.getByText("disable"));
    await waitFor(() => expect(removeOrg).toHaveBeenCalled());
    expect(removeOrg.mock.calls[0][0]).toBe("org-1");
    expect(removeOrg.mock.calls[0][1]).toMatchObject({ userVerificationToken: "uv" });
    expect(removePersonal).not.toHaveBeenCalled();
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "twoStepDisabled" }),
    );
    await waitFor(() => expect(close).toHaveBeenCalledWith(false));
    expect(onUpdated).toHaveBeenCalledWith(false);
  });

  it("still uses the personal endpoint without an organization id", async () => {
    const putOrg = jest.fn();
    const putPersonal = jest.fn().mockResolvedValue({ duo: { ...filled, enabled: true } });
    renderDuoDialog(
      { ...filled, enabled: false },
      { putTwoFactorOrganizationDuo: putOrg, putTwoFactorDuo: putPersonal },
    );
    fireEvent.click(screen.getByText("enable"));
    await waitFor(() => expect(putPersonal).toHaveBeenCalled());
    expect(putOrg).not.toHaveBeenCalled();
  });
});
