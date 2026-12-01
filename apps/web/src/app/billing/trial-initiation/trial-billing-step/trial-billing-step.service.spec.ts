import { mock, mockReset } from "jest-mock-extended";
import { firstValueFrom, of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationResponse } from "@bitwarden/common/admin-console/models/response/organization.response";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { OrganizationBillingServiceAbstraction } from "@bitwarden/common/billing/abstractions";
import { PlanType } from "@bitwarden/common/billing/enums";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { mockAccountInfoWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
import { PreviewInvoiceClient } from "@bitwarden/web-vault/app/billing/clients";
import { TestInjector } from "@bitwarden/web-vault/testing/test-injector";

import { TrialBillingStepService } from "./trial-billing-step.service";

describe("TrialBillingStepService", () => {
  const mockApiService = mock<ApiService>();
  const mockOrganizationBillingService = mock<OrganizationBillingServiceAbstraction>();
  const mockPreviewInvoiceClient = mock<PreviewInvoiceClient>();
  const mockAccountService = mock<AccountService>();
  const mockFamiliesPlan = {
    type: PlanType.FamiliesAnnually,
    productTier: 4,
    name: "Families",
    isAnnual: true,
    PasswordManager: {
      basePrice: 40,
      seatPrice: 0,
      baseSeats: 6,
    },
    SecretsManager: null,
  } as unknown as PlanResponse;

  const mockAccount = {
    id: "user-id" as UserId,
    ...mockAccountInfoWith({ email: "test@example.com" }),
  };

  let sut: TrialBillingStepService;

  beforeEach(() => {
    mockReset(mockApiService);
    mockReset(mockOrganizationBillingService);
    mockReset(mockPreviewInvoiceClient);
    mockReset(mockAccountService);

    mockApiService.getPlans.mockResolvedValue({ data: [mockFamiliesPlan] } as any);
    mockAccountService.activeAccount$ = of(mockAccount as any);

    const injector = new TestInjector([
      {
        provide: TrialBillingStepService,
        useFactory: (...args: ConstructorParameters<typeof TrialBillingStepService>) =>
          new TrialBillingStepService(...args),
        deps: [
          AccountService,
          ApiService,
          OrganizationBillingServiceAbstraction,
          PreviewInvoiceClient,
        ],
      },
      { provide: ApiService, useValue: mockApiService },
      {
        provide: OrganizationBillingServiceAbstraction,
        useValue: mockOrganizationBillingService,
      },
      { provide: PreviewInvoiceClient, useValue: mockPreviewInvoiceClient },
      { provide: AccountService, useValue: mockAccountService },
    ]);

    sut = injector.get(TrialBillingStepService);
  });

  describe("plans", () => {
    it("does not request the plans until prices are first read, then requests them once", async () => {
      expect(mockApiService.getPlans).not.toHaveBeenCalled();

      await firstValueFrom(sut.getPrices$("passwordManager", "families"));
      await firstValueFrom(sut.getPrices$("passwordManager", "families"));

      expect(mockApiService.getPlans).toHaveBeenCalledTimes(1);
    });
  });

  describe("getCosts", () => {
    const billingAddress = { country: "US", postalCode: "12345" } as any;
    const mockCosts = { tax: 2.5, total: 42.5 };

    it("passes coupons to previewTaxForOrganizationSubscriptionPurchase when provided", async () => {
      mockPreviewInvoiceClient.previewTaxForOrganizationSubscriptionPurchase.mockResolvedValue(
        mockCosts,
      );

      await sut.getCosts("passwordManager", "families", "annually", billingAddress, ["coupon-abc"]);

      expect(
        mockPreviewInvoiceClient.previewTaxForOrganizationSubscriptionPurchase,
      ).toHaveBeenCalledWith(expect.objectContaining({ tier: "families" }), expect.anything(), [
        "coupon-abc",
      ]);
    });

    it("omits coupons from previewTaxForOrganizationSubscriptionPurchase when undefined", async () => {
      mockPreviewInvoiceClient.previewTaxForOrganizationSubscriptionPurchase.mockResolvedValue(
        mockCosts,
      );

      await sut.getCosts("passwordManager", "families", "annually", billingAddress, undefined);

      expect(
        mockPreviewInvoiceClient.previewTaxForOrganizationSubscriptionPurchase,
      ).toHaveBeenCalledWith(
        expect.objectContaining({ tier: "families" }),
        expect.anything(),
        undefined,
      );
    });
  });

  describe("startTrial", () => {
    const billingAddress = { country: "US", postalCode: "12345" } as any;
    const paymentMethod = { token: "tok_test", type: "card" } as any;
    const mockTrial = {
      organization: { name: "Test Org", email: "test@example.com" },
      product: "passwordManager" as const,
      tier: "families" as const,
      length: 0,
    };
    const mockOrgResponse = { id: "org-123" } as OrganizationResponse;

    beforeEach(() => {
      mockOrganizationBillingService.purchaseSubscription.mockResolvedValue(mockOrgResponse);
    });

    it("includes coupons in SubscriptionInformation when provided", async () => {
      await sut.startTrial(mockTrial, "annually", billingAddress, paymentMethod, ["coupon-xyz"]);

      expect(mockOrganizationBillingService.purchaseSubscription).toHaveBeenCalledWith(
        expect.objectContaining({ coupons: ["coupon-xyz"] }),
        "user-id",
      );
    });

    it("omits coupons from SubscriptionInformation when not provided", async () => {
      await sut.startTrial(mockTrial, "annually", billingAddress, paymentMethod, undefined);

      const call = mockOrganizationBillingService.purchaseSubscription.mock.calls[0][0];
      expect(call).not.toHaveProperty("coupons");
    });
  });
});
