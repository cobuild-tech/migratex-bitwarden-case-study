import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { createElement, forwardRef, useImperativeHandle } from "react";
import { of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { OrganizationSubscriptionResponse } from "@bitwarden/common/billing/models/response/organization-subscription.response";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { KeyService } from "@bitwarden/key-management";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { DialogScope, ToastService } from "@bitwarden/react-components";

import { PreviewInvoiceClient, SubscriberBillingClient } from "../../app/billing/clients";
import { OrganizationWarningsService } from "../../app/billing/organizations/warnings/services";
import { BillingNotificationService } from "../../app/billing/services/billing-notification.service";
import { InvoicePreviewService } from "../../app/billing/services/invoice-preview.service";

import { renderWithServices } from "./billing-test-utils";
import { ChangePlanDialog, ChangePlanDialogData } from "./change-plan-dialog";

jest.mock("../angular-component-host", () => ({
  AngularComponentHost: () => createElement("div", { "data-testid": "cart-summary" }),
}));

const tokenized = { type: "card", token: "tok_1" };
jest.mock("./enter-payment-method", () => ({
  emptyPaymentMethod: () => ({}),
  EnterPaymentMethod: forwardRef(function EnterPaymentMethod(_props, ref) {
    useImperativeHandle(ref, () => ({ validate: () => true, tokenize: async () => tokenized }));
    return createElement("div", { "data-testid": "enter-payment-method" });
  }),
}));

jest.mock("./enter-billing-address", () => {
  const actual = jest.requireActual("./enter-billing-address");
  return {
    ...actual,
    EnterBillingAddress: ({
      value,
      onChange,
    }: {
      value: { country: string; postalCode: string };
      onChange: (value: unknown) => void;
    }) =>
      createElement("input", {
        "aria-label": "postal-code",
        value: value.postalCode,
        onChange: (event: { target: { value: string } }) =>
          onChange({ ...value, country: "US", postalCode: event.target.value }),
      }),
  };
});

function plan(
  type: PlanType,
  productTier: ProductTierType,
  isAnnual: boolean,
  upgradeSortOrder: number,
  seatPrice = 0,
): PlanResponse {
  return {
    type,
    productTier,
    isAnnual,
    upgradeSortOrder,
    displaySortOrder: upgradeSortOrder,
    disabled: false,
    trialPeriodDays: 0,
    nameLocalizationKey: `planName${ProductTierType[productTier]}`,
    PasswordManager: {
      basePrice: 0,
      seatPrice,
      baseSeats: 0,
      baseStorageGb: 1,
      hasAdditionalSeatsOption: seatPrice > 0,
      hasAdditionalStorageOption: false,
      hasPremiumAccessOption: false,
    },
  } as PlanResponse;
}

const teams = plan(PlanType.TeamsAnnually, ProductTierType.Teams, true, 3, 48);
const enterprise = plan(PlanType.EnterpriseAnnually, ProductTierType.Enterprise, true, 4, 72);
const enterpriseMonthly = plan(PlanType.EnterpriseMonthly, ProductTierType.Enterprise, false, 4, 7);
const plans = [teams, enterprise, enterpriseMonthly];

const savedAddress = {
  country: "US",
  postalCode: "90210",
  line1: null,
  line2: null,
  city: null,
  state: null,
  taxId: null,
};

function setup(
  options: {
    flags?: Partial<Record<FeatureFlag, boolean>>;
    status?: string;
    cancelled?: boolean;
    paymentMethod?: unknown;
  } = {},
) {
  const organization = {
    id: "org-1",
    productTierType: ProductTierType.Teams,
    useSecretsManager: false,
    seats: 10,
    hasPublicAndPrivateKeys: true,
  };
  const subscription = {
    plan: teams,
    seats: 10,
    smSeats: 0,
    maxStorageGb: 1,
    subscription: {
      status: options.status ?? "active",
      cancelled: options.cancelled ?? false,
      items: [],
    },
  } as unknown as OrganizationSubscriptionResponse;

  const organizationApi = mock<OrganizationApiServiceAbstraction>();
  organizationApi.getSubscription.mockResolvedValue(subscription);
  organizationApi.upgrade.mockResolvedValue(undefined as never);
  const billing = mock<SubscriberBillingClient>();
  billing.getPaymentMethod.mockResolvedValue(
    (options.paymentMethod === undefined
      ? { type: "card", brand: "visa", last4: "4242", expiration: "01/30" }
      : options.paymentMethod) as never,
  );
  billing.getBillingAddress.mockResolvedValue(savedAddress);
  const previewInvoice = mock<PreviewInvoiceClient>();
  previewInvoice.previewTaxForOrganizationSubscriptionPlanChange.mockResolvedValue({
    tax: 10,
    total: 1234,
  });
  const invoicePreview = mock<InvoicePreviewService>();
  const notifications = mock<BillingNotificationService>();
  const config = mock<ConfigService>();
  config.getFeatureFlag$.mockImplementation(
    (flag: FeatureFlag) => of(!!options.flags?.[flag]) as never,
  );
  const sync = mock<SyncService>();
  const messaging = mock<MessagingService>();
  const toast = mock<ToastService>();
  const warnings = mock<OrganizationWarningsService>();

  const ref = { isDrawer: false, close: jest.fn().mockResolvedValue(undefined) };
  const data: ChangePlanDialogData = {
    organizationId: "org-1",
    productTierType: ProductTierType.Teams,
  };
  const result = renderWithServices(
    createElement(DialogScope, { dialogRef: ref as never, data }, createElement(ChangePlanDialog)),
    [
      [ApiService, { getPlans: jest.fn().mockResolvedValue({ data: plans }) }],
      [OrganizationApiServiceAbstraction, organizationApi],
      [OrganizationService, { organizations$: () => of([organization]) }],
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [SubscriberBillingClient, billing],
      [PreviewInvoiceClient, previewInvoice],
      [InvoicePreviewService, invoicePreview],
      [BillingNotificationService, notifications],
      [OrganizationWarningsService, warnings],
      [ConfigService, config],
      [KeyService, mock<KeyService>()],
      [LegacyCompatKeyService, mock<LegacyCompatKeyService>()],
      [SyncService, sync],
      [MessagingService, messaging],
      [ToastService, toast],
    ],
  );
  return {
    ...result,
    ref,
    organizationApi,
    billing,
    previewInvoice,
    invoicePreview,
    notifications,
    toast,
    sync,
    messaging,
    warnings,
  };
}

const button = (name: string) => screen.getByText(name).closest("button")!;
const disabled = (name: string) => button(name).getAttribute("aria-disabled") === "true";

describe("ChangePlanDialog (legacy tax summary)", () => {
  it("titles the dialog with the legacy or VFO1 terminology", async () => {
    setup();
    expect(await screen.findByText("upgradeFreeOrganization:planNameTeams")).toBeTruthy();
  });

  it("uses the VFO1 title when the flag is on", async () => {
    setup({ flags: { [FeatureFlag.VFO1Foundation]: true } });
    expect(await screen.findByText("upgradeYourPlan")).toBeTruthy();
  });

  it("starts on Enterprise, marks the current plan and keeps it unselectable", async () => {
    const { previewInvoice } = setup();
    await screen.findByText("recommended");
    expect(screen.getByText("current")).toBeTruthy();
    await waitFor(() =>
      expect(
        previewInvoice.previewTaxForOrganizationSubscriptionPlanChange,
      ).toHaveBeenLastCalledWith(
        "org-1",
        { tier: "enterprise", cadence: "annually" },
        savedAddress,
      ),
    );
    // The Teams card is the current plan: clicking it does not change the selection.
    fireEvent.click(document.getElementById("0a_plan_card")!);
    expect(document.getElementById("0a_plan_card")!.getAttribute("aria-disabled")).toBe("true");
    expect(previewInvoice.previewTaxForOrganizationSubscriptionPlanChange).toHaveBeenCalledTimes(1);
  });

  it("shows the server total once the tax preview resolves", async () => {
    setup();
    expect(await screen.findByText("total: $1,234.00 USD")).toBeTruthy();
  });

  it("falls back to the client estimate when the tax preview fails", async () => {
    const { previewInvoice } = setup();
    previewInvoice.previewTaxForOrganizationSubscriptionPlanChange.mockRejectedValue(new Error());
    // 10 seats x $72 Enterprise seat price.
    expect(await screen.findByText("total: $720.00 USD")).toBeTruthy();
  });

  it("switches to the monthly Enterprise plan with the interval toggle", async () => {
    const { previewInvoice } = setup();
    await screen.findByText("recommended");
    fireEvent.click(screen.getByText("Monthly"));
    await waitFor(() =>
      expect(
        previewInvoice.previewTaxForOrganizationSubscriptionPlanChange,
      ).toHaveBeenLastCalledWith("org-1", { tier: "enterprise", cadence: "monthly" }, savedAddress),
    );
  });

  it("upgrades with the saved payment method, then syncs, navigates and closes", async () => {
    const r = setup();
    await screen.findByText("total: $1,234.00 USD");
    expect(screen.queryByTestId("enter-payment-method")).toBeNull();
    expect(screen.getByText(/Visa, \*4242, 01\/30/)).toBeTruthy();
    await act(async () => fireEvent.click(button("upgrade")));
    await waitFor(() => expect(r.ref.close).toHaveBeenCalledWith("submitted"));
    const [orgId, request] = r.organizationApi.upgrade.mock.calls[0];
    expect(orgId).toBe("org-1");
    expect(request.planType).toBe(PlanType.EnterpriseAnnually);
    expect(request.additionalSeats).toBe(10);
    expect(request.billingAddressCountry).toBeUndefined();
    expect(r.billing.updatePaymentMethod).not.toHaveBeenCalled();
    expect(r.toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "organizationUpgraded" }),
    );
    expect(r.sync.fullSync).toHaveBeenCalledWith(true);
    expect(r.navigate).toHaveBeenCalledWith("/organizations/org-1/billing/subscription");
    expect(r.messaging.send).toHaveBeenCalledWith("organizationCreated", {
      organizationId: "org-1",
    });
  });

  it("tokenizes a new payment method after choosing to change it", async () => {
    const r = setup();
    await screen.findByText("total: $1,234.00 USD");
    fireEvent.click(screen.getByText("changePaymentMethod"));
    fireEvent.change(screen.getByLabelText("postal-code"), { target: { value: "10001" } });
    await act(async () => fireEvent.click(button("upgrade")));
    await waitFor(() => expect(r.organizationApi.upgrade).toHaveBeenCalled());
    expect(r.billing.updateBillingAddress).toHaveBeenCalledWith(
      expect.objectContaining({ type: "organization" }),
      expect.objectContaining({ country: "US", postalCode: "10001" }),
    );
    expect(r.billing.updatePaymentMethod).toHaveBeenCalledWith(
      expect.objectContaining({ type: "organization" }),
      tokenized,
      null,
    );
    const request = r.organizationApi.upgrade.mock.calls[0][1];
    expect(request.billingAddressCountry).toBe("US");
    expect(request.billingAddressPostalCode).toBe("10001");
  });
});

describe("ChangePlanDialog (preview-driven cart)", () => {
  const flags = { [FeatureFlag.PM36631_PreviewDrivenCart]: true };

  it("disables submit until the preview loads, then shows the cart", async () => {
    let resolve!: (cart: never) => void;
    const r = setup({ flags });
    r.invoicePreview.previewPlanChangeCart.mockReturnValue(
      new Promise((done) => (resolve = done)) as never,
    );
    await screen.findByText("recommended");
    await waitFor(() => expect(r.invoicePreview.previewPlanChangeCart).toHaveBeenCalledTimes(1));
    expect(r.invoicePreview.previewPlanChangeCart).toHaveBeenCalledWith("org-1", {
      tier: "enterprise",
      cadence: "annually",
      billingAddress: { country: "US", postalCode: "90210", taxId: null },
    });
    expect(disabled("upgrade")).toBe(true);
    await act(async () => resolve({} as never));
    expect(await screen.findByTestId("cart-summary")).toBeTruthy();
    expect(disabled("upgrade")).toBe(false);
    expect(r.previewInvoice.previewTaxForOrganizationSubscriptionPlanChange).not.toHaveBeenCalled();
  });

  it("does not refetch for an identical request", async () => {
    const r = setup({ flags });
    r.invoicePreview.previewPlanChangeCart.mockResolvedValue({} as never);
    await screen.findByTestId("cart-summary");
    // Re-selecting the already selected Enterprise card rebuilds an equal request.
    fireEvent.click(document.getElementById("1a_plan_card")!);
    await act(async () => {});
    expect(r.invoicePreview.previewPlanChangeCart).toHaveBeenCalledTimes(1);
  });

  it("toasts and shows the address error for a 400 preview response", async () => {
    const r = setup({ flags });
    r.invoicePreview.previewPlanChangeCart.mockRejectedValue(
      new ErrorResponse({ message: "bad address" }, 400),
    );
    expect(await screen.findByText("billingPreviewInvalidAddressError")).toBeTruthy();
    expect(r.notifications.showError).toHaveBeenCalledWith("billingPreviewInvalidAddressError");
    expect(disabled("upgrade")).toBe(true);
  });
});

describe("ChangePlanDialog (restart)", () => {
  it("restarts a canceled subscription with a new payment method", async () => {
    const r = setup({ status: "canceled", cancelled: true });
    expect(await screen.findByText("restartSubscription")).toBeTruthy();
    expect(r.billing.getPaymentMethod).not.toHaveBeenCalled();
    expect(screen.getByTestId("enter-payment-method")).toBeTruthy();
    expect(screen.queryByText("recommended")).toBeNull();
    fireEvent.change(screen.getByLabelText("postal-code"), { target: { value: "10001" } });
    await act(async () => fireEvent.click(button("restart")));
    await waitFor(() => expect(r.billing.restartSubscription).toHaveBeenCalled());
    expect(r.billing.restartSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ type: "organization" }),
      tokenized,
      expect.objectContaining({ postalCode: "10001" }),
    );
    expect(r.warnings.refreshInactiveSubscriptionWarning).toHaveBeenCalled();
    expect(r.organizationApi.upgrade).not.toHaveBeenCalled();
    expect(r.toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ message: "restartOrganizationSubscription" }),
    );
  });
});
