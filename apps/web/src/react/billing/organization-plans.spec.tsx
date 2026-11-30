import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { createElement, forwardRef, ReactNode, useImperativeHandle } from "react";
import { BehaviorSubject, of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { OrganizationCreateRequest } from "@bitwarden/common/admin-console/models/request/organization-create.request";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { InitiationPath, PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { ToastService } from "@bitwarden/react-components";

import { PreviewInvoiceClient, SubscriberBillingClient } from "../../app/billing/clients";
import { PremiumOrgUpgradeService } from "../../app/billing/individual/upgrade/premium-org-upgrade-payment/services/premium-org-upgrade.service";
import { InvoicePreviewService } from "../../app/billing/services/invoice-preview.service";
import { SubscriptionDiscountService } from "../../app/billing/services/subscription-discount.service";

import { renderWithServices } from "./billing-test-utils";
import { CreateOrganizationPage } from "./create-organization";
import { OrganizationPlans, OrganizationPlansProps } from "./organization-plans";

const hosted: { component: { name: string }; outputs?: Record<string, (v: never) => void> }[] = [];
jest.mock("./self-hosting-license-uploader", () => ({
  OrganizationSelfHostingLicenseUploader: (props: {
    onLicenseFileUploaded: (id: string) => void;
  }) => {
    hosted.push({
      component: { name: "OrganizationSelfHostingLicenseUploaderComponent" },
      outputs: { onLicenseFileUploaded: props.onLicenseFileUploaded as (v: never) => void },
    });
    return createElement("div", {
      "data-testid": "host-OrganizationSelfHostingLicenseUploaderComponent",
    });
  },
}));
jest.mock("../web-header", () => ({
  WebHeader: ({ title, children }: { title?: ReactNode; children?: ReactNode }) =>
    createElement("bit-header", null, title, children),
}));

let tokenized: { type: string; token: string } | null = { type: "card", token: "tok_1" };
jest.mock("./enter-payment-method", () => ({
  emptyPaymentMethod: () => ({}),
  EnterPaymentMethod: forwardRef(function EnterPaymentMethod(
    props: { showBankAccount?: boolean },
    ref,
  ) {
    useImperativeHandle(ref, () => ({ validate: () => true, tokenize: async () => tokenized }));
    return createElement("div", {
      "data-testid": "enter-payment-method",
      "data-bank": String(props.showBankAccount),
    });
  }),
}));

jest.mock("./enter-billing-address", () => {
  const actual = jest.requireActual("./enter-billing-address");
  return {
    ...actual,
    EnterBillingAddress: ({
      value,
      onChange,
      scenario,
    }: {
      value: { postalCode: string };
      onChange: (value: unknown) => void;
      scenario: { supportsTaxId: boolean };
    }) =>
      createElement("input", {
        "aria-label": "postal-code",
        "data-tax-id": String(scenario.supportsTaxId),
        value: value.postalCode,
        onChange: (event: { target: { value: string } }) =>
          onChange({ ...value, country: "US", postalCode: event.target.value }),
      }),
  };
});

function plan(
  type: PlanType,
  productTier: ProductTierType,
  pm: Partial<PlanResponse["PasswordManager"]> = {},
  extra: Partial<PlanResponse> = {},
): PlanResponse {
  return {
    type,
    productTier,
    name: `Plan ${type}`,
    isAnnual: true,
    displaySortOrder: productTier,
    canBeUsedByBusiness: productTier !== ProductTierType.Families,
    disabled: false,
    trialPeriodDays: 0,
    nameLocalizationKey: `planName${ProductTierType[productTier]}`,
    descriptionLocalizationKey: `planDesc${ProductTierType[productTier]}`,
    ...extra,
    PasswordManager: {
      basePrice: 0,
      seatPrice: 0,
      baseSeats: 0,
      baseStorageGb: 1,
      additionalStoragePricePerGb: 4,
      hasAdditionalSeatsOption: false,
      hasAdditionalStorageOption: false,
      hasPremiumAccessOption: false,
      ...pm,
    },
  } as PlanResponse;
}

const free = plan(PlanType.Free, ProductTierType.Free, { maxSeats: 2 });
const families = plan(
  PlanType.FamiliesAnnually,
  ProductTierType.Families,
  { basePrice: 40, baseSeats: 6, hasAdditionalStorageOption: true },
  { trialPeriodDays: 7 },
);
const teams = plan(
  PlanType.TeamsAnnually,
  ProductTierType.Teams,
  { seatPrice: 48, hasAdditionalSeatsOption: true, hasAdditionalStorageOption: true },
  { trialPeriodDays: 7 },
);
const plans = [free, families, teams];

const encryption = {
  key: "enc-key",
  collectionCt: "collection",
  orgKeys: ["public", { encryptedString: "private" }],
  orgKey: {},
  activeUserId: "user-1",
};

function setup(
  options: {
    props?: OrganizationPlansProps;
    flags?: Partial<Record<FeatureFlag, boolean>>;
    selfHosted?: boolean;
    premium?: boolean;
    singleOrg?: boolean;
    query?: Record<string, string>;
    page?: boolean;
  } = {},
) {
  hosted.length = 0;
  tokenized = { type: "card", token: "tok_1" };
  const config = mock<ConfigService>();
  const flags$ = new BehaviorSubject(options.flags ?? {});
  config.getFeatureFlag$.mockImplementation(
    (flag: FeatureFlag) => new BehaviorSubject(!!flags$.value[flag]).asObservable() as never,
  );
  const organizationApi = mock<OrganizationApiServiceAbstraction>();
  organizationApi.create.mockResolvedValue({ id: "org-new" } as never);
  const policies = mock<PolicyService>();
  policies.policyAppliesToUser$.mockReturnValue(of(!!options.singleOrg));
  const platform = mock<PlatformUtilsService>();
  platform.isSelfHost.mockReturnValue(!!options.selfHosted);
  const profile = mock<BillingAccountProfileStateService>();
  profile.hasPremiumPersonally$.mockReturnValue(of(!!options.premium));
  const discounts = mock<SubscriptionDiscountService>();
  discounts.getEligibleDiscountsForTier$.mockReturnValue(of([]));
  const invoicePreview = mock<InvoicePreviewService>();
  const previewInvoice = mock<PreviewInvoiceClient>();
  previewInvoice.previewTaxForOrganizationSubscriptionPurchase.mockResolvedValue({
    tax: 5,
    total: 100,
  });
  const billing = mock<SubscriberBillingClient>();
  const premiumUpgrade = mock<PremiumOrgUpgradeService>();
  premiumUpgrade.generateOrganizationEncryptionData.mockResolvedValue(encryption as never);
  premiumUpgrade.isBankAccountNotSupportedError.mockReturnValue(false);
  premiumUpgrade.upgradeToOrganization.mockResolvedValue("org-upgraded");
  const api = mock<ApiService>();
  api.getPlans.mockResolvedValue({ data: plans } as never);
  const sync = mock<SyncService>();
  const messaging = mock<MessagingService>();
  const toast = mock<ToastService>();
  const onSuccess = jest.fn();

  const ui = options.page
    ? createElement(CreateOrganizationPage)
    : createElement(OrganizationPlans, { onSuccess, ...options.props });
  const result = renderWithServices(
    ui,
    [
      [ApiService, api],
      [AccountService, { activeAccount$: of({ id: "user-1", email: "owner@example.com" }) }],
      [ConfigService, config],
      [PolicyService, policies],
      [PlatformUtilsService, platform],
      [BillingAccountProfileStateService, profile],
      [SubscriptionDiscountService, discounts],
      [InvoicePreviewService, invoicePreview],
      [PreviewInvoiceClient, previewInvoice],
      [SubscriberBillingClient, billing],
      [PremiumOrgUpgradeService, premiumUpgrade],
      [OrganizationApiServiceAbstraction, organizationApi],
      [SyncService, sync],
      [MessagingService, messaging],
      [ToastService, toast],
      [LogService, mock<LogService>()],
    ],
    options.query ?? {},
  );
  return {
    ...result,
    api,
    organizationApi,
    invoicePreview,
    previewInvoice,
    billing,
    premiumUpgrade,
    discounts,
    sync,
    messaging,
    toast,
    onSuccess,
  };
}

const submitButton = () => screen.getByText("submit").closest("button")!;
const submitDisabled = () => submitButton().getAttribute("aria-disabled") === "true";
const input = (label: string) => screen.getByLabelText(label, { exact: false }) as HTMLInputElement;
const fill = (label: string, value: string) =>
  fireEvent.change(input(label), { target: { value } });
const chooseTier = (key: string) =>
  fireEvent.click(screen.getByText(key).closest("bit-radio-button")!.querySelector("input")!);
const createRequest = (create: jest.Mock) =>
  create.mock.calls[0][0] as OrganizationCreateRequest & Record<string, unknown>;

async function ready() {
  await screen.findByText("planNameFree");
}

describe("OrganizationPlans", () => {
  afterEach(() => jest.useRealTimers());

  it("loads plans and prefills the billing email from the active account", async () => {
    const { api } = setup();
    await ready();
    expect(api.getPlans).toHaveBeenCalled();
    expect(input("billingEmail").value).toBe("owner@example.com");
    expect(screen.getByText("planNameFamilies")).toBeTruthy();
    expect(screen.getByText("planNameTeams")).toBeTruthy();
  });

  it("blocks submission until the organization name is filled", async () => {
    const { organizationApi } = setup();
    await ready();
    expect(submitDisabled()).toBe(true);
    fill("organizationName", "Acme");
    expect(submitDisabled()).toBe(false);
    expect(organizationApi.create).not.toHaveBeenCalled();
  });

  it("creates a Free organization without payment details and navigates to it", async () => {
    const { organizationApi, sync, toast, messaging, onSuccess, navigate } = setup();
    await ready();
    fill("organizationName", "Acme");
    expect(screen.queryByTestId("enter-payment-method")).toBeNull();
    await act(async () => fireEvent.click(submitButton()));

    await waitFor(() => expect(organizationApi.create).toHaveBeenCalled());
    const request = createRequest(organizationApi.create);
    expect(request.name).toBe("Acme");
    expect(request.billingEmail).toBe("owner@example.com");
    expect(request.planType).toBe(PlanType.Free);
    expect(request.initiationPath).toBe(InitiationPath.NewOrganizationCreationInProduct);
    expect(request.paymentToken).toBeFalsy();
    expect(request.key).toBe("enc-key");
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", title: "organizationCreated" }),
    );
    expect(sync.fullSync).toHaveBeenCalledWith(true);
    expect(navigate).toHaveBeenCalledWith("/organizations/org-new");
    expect(onSuccess).toHaveBeenCalledWith({ organizationId: "org-new" });
    expect(messaging.send).toHaveBeenCalledWith("organizationCreated", {
      organizationId: "org-new",
    });
  });

  it("tokenizes payment and sends plan, seats, and billing address for a paid plan", async () => {
    const { organizationApi } = setup({
      props: {
        initialPlan: PlanType.TeamsAnnually,
        initialProductTier: ProductTierType.Teams,
        trialLength: 14,
        initiationPath: InitiationPath.PasswordManagerTrialFromMarketingWebsite,
      },
    });
    await ready();
    fill("organizationName", "Acme");
    fill("postal-code", "12345");
    expect(screen.getByLabelText("postal-code").getAttribute("data-tax-id")).toBe("true");
    await act(async () => fireEvent.click(submitButton()));

    await waitFor(() => expect(organizationApi.create).toHaveBeenCalled());
    const request = createRequest(organizationApi.create);
    expect(request.planType).toBe(PlanType.TeamsAnnually);
    expect(request.paymentToken).toBe("tok_1");
    expect(request.additionalSeats).toBe(1);
    expect(request.billingAddressCountry).toBe("US");
    expect(request.billingAddressPostalCode).toBe("12345");
    expect(request.trialLength).toBe(14);
    expect(request.initiationPath).toBe(InitiationPath.PasswordManagerTrialFromMarketingWebsite);
  });

  it("does not submit a paid plan without a billing address", async () => {
    const { organizationApi } = setup({
      props: {
        initialPlan: PlanType.FamiliesAnnually,
        initialProductTier: ProductTierType.Families,
      },
    });
    await ready();
    fill("organizationName", "Acme");
    await act(async () => fireEvent.click(submitButton()));
    expect(organizationApi.create).not.toHaveBeenCalled();
  });

  it("stops quietly when tokenization fails", async () => {
    const { organizationApi, toast } = setup({
      props: {
        initialPlan: PlanType.FamiliesAnnually,
        initialProductTier: ProductTierType.Families,
      },
    });
    await ready();
    tokenized = null;
    fill("organizationName", "Acme");
    fill("postal-code", "12345");
    await act(async () => fireEvent.click(submitButton()));
    expect(organizationApi.create).not.toHaveBeenCalled();
    expect(toast.showToast).not.toHaveBeenCalled();
  });

  it("shows a localized toast when the server cannot infer the tax ID type", async () => {
    const { organizationApi, toast } = setup();
    await ready();
    organizationApi.create.mockRejectedValue(
      new ErrorResponse({ message: "billingTaxIdTypeInferenceError" }, 400),
    );
    fill("organizationName", "Acme");
    await act(async () => fireEvent.click(submitButton()));
    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "billingTaxIdTypeInferenceError",
      }),
    );
  });

  it("refreshes discounts and warns when a coupon expired during purchase", async () => {
    const { organizationApi, discounts, toast } = setup();
    await ready();
    organizationApi.create.mockRejectedValue(new Error("expired"));
    discounts.isDiscountExpiredError.mockReturnValue(true);
    fill("organizationName", "Acme");
    await act(async () => fireEvent.click(submitButton()));
    await waitFor(() => expect(discounts.refresh).toHaveBeenCalled());
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "warning",
      message: "discountExpiredOnPurchase",
    });
  });

  it("blocks creation when the single organization policy applies", async () => {
    const { organizationApi } = setup({ singleOrg: true });
    await ready();
    expect(screen.getByText("singleOrgBlockCreateMessage")).toBeTruthy();
    fill("organizationName", "Acme");
    await act(async () => fireEvent.click(submitButton()));
    expect(organizationApi.create).not.toHaveBeenCalled();
  });

  it("refreshes the sales tax after the debounce with a complete address", async () => {
    jest.useFakeTimers();
    const { previewInvoice } = setup({
      props: { initialPlan: PlanType.TeamsAnnually, initialProductTier: ProductTierType.Teams },
    });
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
    await ready();
    expect(previewInvoice.previewTaxForOrganizationSubscriptionPurchase).not.toHaveBeenCalled();
    fill("postal-code", "12345");
    await act(async () => {
      await jest.advanceTimersByTimeAsync(999);
    });
    expect(previewInvoice.previewTaxForOrganizationSubscriptionPurchase).not.toHaveBeenCalled();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1);
    });
    expect(previewInvoice.previewTaxForOrganizationSubscriptionPurchase).toHaveBeenCalledWith(
      expect.objectContaining({ tier: "teams", cadence: "annually" }),
      expect.objectContaining({ country: "US", postalCode: "12345" }),
      [],
    );
  });

  describe("preview-driven cart (PM36631)", () => {
    const flags = { [FeatureFlag.PM36631_PreviewDrivenCart]: true };

    it("previews the checkout cart instead of the legacy tax endpoint", async () => {
      jest.useFakeTimers();
      const { invoicePreview, previewInvoice } = setup({
        flags,
        props: { initialPlan: PlanType.TeamsAnnually, initialProductTier: ProductTierType.Teams },
      });
      invoicePreview.previewOrganizationCheckoutCart.mockResolvedValue({
        passwordManager: { seats: { translationKey: "x", cost: 4, quantity: 1 } },
        cadence: "annually",
        estimatedTax: 0,
      });
      await act(async () => {
        await jest.runOnlyPendingTimersAsync();
      });
      fill("postal-code", "12345");
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1000);
      });
      expect(invoicePreview.previewOrganizationCheckoutCart).toHaveBeenCalledWith({
        purchase: expect.objectContaining({ tier: "teams" }),
        billingAddress: expect.objectContaining({ postalCode: "12345" }),
      });
      expect(previewInvoice.previewTaxForOrganizationSubscriptionPurchase).not.toHaveBeenCalled();
    });

    it("shows the failure callout, toasts, and disables submit when the preview fails", async () => {
      jest.useFakeTimers();
      const { invoicePreview, toast } = setup({
        flags,
        props: { initialPlan: PlanType.TeamsAnnually, initialProductTier: ProductTierType.Teams },
      });
      invoicePreview.previewOrganizationCheckoutCart.mockRejectedValue(new Error("boom"));
      await act(async () => {
        await jest.runOnlyPendingTimersAsync();
      });
      fill("organizationName", "Acme");
      fill("postal-code", "12345");
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1000);
      });
      expect(screen.getByTestId("invoice-preview-error")).toBeTruthy();
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "invoicePreviewErrorMessage",
      });
      expect(submitDisabled()).toBe(true);
    });
  });

  describe("premium to organization upgrade (PM29593)", () => {
    const flags = { [FeatureFlag.PM29593_PremiumToOrganizationUpgrade]: true };

    it("upgrades through the premium upgrade service and hides bank accounts", async () => {
      const { premiumUpgrade, billing, organizationApi, navigate } = setup({
        flags,
        premium: true,
        props: { initialPlan: PlanType.TeamsAnnually, initialProductTier: ProductTierType.Teams },
      });
      await ready();
      expect(screen.getByTestId("enter-payment-method").getAttribute("data-bank")).toBe("false");
      expect(screen.queryByText("addons")).toBeNull();
      fill("organizationName", "Acme");
      fill("postal-code", "12345");
      await act(async () => fireEvent.click(submitButton()));

      await waitFor(() => expect(premiumUpgrade.upgradeToOrganization).toHaveBeenCalled());
      expect(billing.updatePaymentMethod).toHaveBeenCalledWith(
        { type: "account", data: expect.objectContaining({ id: "user-1" }) },
        tokenized,
        { country: "US", postalCode: "12345" },
      );
      expect(organizationApi.create).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith("/organizations/org-upgraded");
    });

    it("still creates a Free organization normally", async () => {
      const { premiumUpgrade, organizationApi } = setup({ flags, premium: true });
      await ready();
      fill("organizationName", "Acme");
      await act(async () => fireEvent.click(submitButton()));
      await waitFor(() => expect(organizationApi.create).toHaveBeenCalled());
      expect(premiumUpgrade.upgradeToOrganization).not.toHaveBeenCalled();
    });
  });

  it("switches plans and resets add-ons when another tier is chosen", async () => {
    setup();
    await ready();
    expect(screen.queryByText("addons")).toBeNull();
    chooseTier("planNameTeams");
    expect(screen.getByText("addons")).toBeTruthy();
    expect(input("userSeats").value).toBe("1");
  });

  it("does not navigate after creation when accepting a sponsorship", async () => {
    const { organizationApi, navigate, onSuccess } = setup({
      props: {
        acceptingSponsorship: true,
        initialPlan: PlanType.FamiliesAnnually,
        initialProductTier: ProductTierType.Families,
      },
    });
    await screen.findByText("planNameFamilies");
    expect(screen.queryByText("planNameTeams")).toBeNull();
    expect(screen.getByText("paymentSponsored")).toBeTruthy();
    fill("organizationName", "Acme");
    fill("postal-code", "12345");
    await act(async () => fireEvent.click(submitButton()));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith({ organizationId: "org-new" }));
    expect(createRequest(organizationApi.create).planType).toBe(PlanType.FamiliesAnnually);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("renders the license uploader instead of plans when self-hosted", async () => {
    const { api, navigate, toast, onSuccess } = setup({ selfHosted: true });
    await waitFor(() =>
      expect(
        screen.getByTestId("host-OrganizationSelfHostingLicenseUploaderComponent"),
      ).toBeTruthy(),
    );
    expect(api.getPlans).not.toHaveBeenCalled();
    const uploader = hosted.find(
      (h) => h.component.name === "OrganizationSelfHostingLicenseUploaderComponent",
    )!;
    act(() => uploader.outputs!.onLicenseFileUploaded("org-licensed" as never));
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "organizationCreated" }),
    );
    expect(navigate).toHaveBeenCalledWith("/organizations/org-licensed");
    expect(onSuccess).toHaveBeenCalledWith({ organizationId: "org-licensed" });
  });
});

describe("CreateOrganizationPage", () => {
  it("selects the plan and enables Secrets Manager from the marketing query params", async () => {
    setup({ page: true, query: { plan: "teams", product: "1", trialLength: "30" } });
    await screen.findByText("planNameTeams");
    expect(screen.getByText("newOrganization")).toBeTruthy();
    expect(
      screen.getByText("planNameTeams").closest("bit-radio-button")!.querySelector("input")!
        .checked,
    ).toBe(true);
    expect(screen.getByText("paymentChargedWithTrialSpecificLength:30")).toBeTruthy();
  });
});
