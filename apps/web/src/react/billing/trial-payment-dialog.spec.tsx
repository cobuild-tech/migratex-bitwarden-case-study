import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { createElement, forwardRef, useImperativeHandle } from "react";
import { of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { OrganizationBillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/organizations/organization-billing-api.service.abstraction";
import { PlanInterval, PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { OrganizationSubscriptionResponse } from "@bitwarden/common/billing/models/response/organization-subscription.response";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { DialogScope, ToastService } from "@bitwarden/react-components";

import { PreviewInvoiceClient } from "../../app/billing/clients/preview-invoice.client";
import { SubscriberBillingClient } from "../../app/billing/clients/subscriber-billing.client";
import { PlanCardService } from "../../app/billing/services/plan-card.service";
import { PricingSummaryService } from "../../app/billing/services/pricing-summary.service";
import { PricingSummaryData } from "../../app/billing/shared/pricing-summary/pricing-summary.types";

import { renderWithServices } from "./billing-test-utils";
import {
  TRIAL_PAYMENT_METHOD_DIALOG_RESULT_TYPE,
  TrialPaymentDialog,
  TrialPaymentDialogData,
} from "./trial-payment-dialog";

const tokenize = jest.fn();
jest.mock("./enter-payment-method", () => ({
  emptyPaymentMethod: () => ({ type: "card", bankAccount: {}, billingAddress: {} }),
  EnterPaymentMethod: forwardRef(function EnterPaymentMethod(_props, ref) {
    useImperativeHandle(ref, () => ({ validate: () => true, tokenize }));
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
      value: { postalCode: string };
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

const plan = (type: PlanType, isAnnual: boolean) =>
  ({ type, isAnnual, productTier: ProductTierType.Enterprise }) as PlanResponse;
const annual = plan(PlanType.EnterpriseAnnually, true);
const monthly = plan(PlanType.EnterpriseMonthly, false);

function setup(savedAddress: { country: string; postalCode: string } | null = null) {
  tokenize.mockResolvedValue({ type: "card", token: "tok_1" });
  const organization = {
    id: "org-1",
    name: "Org",
    productTierType: ProductTierType.Enterprise,
    canAccessSecretsManager: false,
  };
  const subscription = {
    plan: annual,
    planType: PlanType.EnterpriseAnnually,
    subscription: {
      items: [],
      trialStartDate: "2026-01-01T00:00:00Z",
      trialEndDate: "2026-01-15T00:00:00Z",
    },
  } as unknown as OrganizationSubscriptionResponse;
  const planCards = mock<PlanCardService>();
  planCards.getCadenceCards.mockResolvedValue([
    {
      title: "Annually",
      costPerMember: 6,
      isDisabled: false,
      isAnnual: true,
      isSelected: true,
      productTier: ProductTierType.Enterprise,
    },
    {
      title: "Monthly",
      costPerMember: 7,
      isDisabled: false,
      isAnnual: false,
      isSelected: false,
      productTier: ProductTierType.Enterprise,
    },
  ]);
  const pricingSummary = mock<PricingSummaryService>();
  pricingSummary.getPricingSummaryData.mockImplementation(
    async (_plan, _sub, _org, interval, _sm, estimatedTax) =>
      ({
        selectedPlanInterval: interval === PlanInterval.Annually ? "year" : "month",
        total: 100,
        totalAppliedDiscount: 0,
        estimatedTax,
      }) as PricingSummaryData,
  );
  const billing = mock<SubscriberBillingClient>();
  billing.getBillingAddress.mockResolvedValue(
    savedAddress
      ? { ...savedAddress, line1: null, line2: null, city: null, state: null, taxId: null }
      : null,
  );
  billing.updatePaymentMethod.mockResolvedValue({ type: "success" } as never);
  billing.updateBillingAddress.mockResolvedValue({ type: "success" } as never);
  const previewInvoice = mock<PreviewInvoiceClient>();
  previewInvoice.previewTaxForOrganizationSubscriptionPlanChange.mockResolvedValue({
    tax: 4,
    total: 104,
  });
  const orgBillingApi = mock<OrganizationBillingApiServiceAbstraction>();
  const config = mock<ConfigService>();
  config.getFeatureFlag$.mockReturnValue(of(false) as never);
  const toast = mock<ToastService>();
  const ref = { isDrawer: false, close: jest.fn().mockResolvedValue(undefined) };
  const data: TrialPaymentDialogData = {
    organizationId: "org-1",
    subscription,
    productTierType: ProductTierType.Enterprise,
  };
  renderWithServices(
    createElement(
      DialogScope,
      { dialogRef: ref as never, data },
      createElement(TrialPaymentDialog),
    ),
    [
      [OrganizationService, { organizations$: () => of([organization]) }],
      [OrganizationApiServiceAbstraction, mock<OrganizationApiServiceAbstraction>()],
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [PlanCardService, planCards],
      [PricingSummaryService, pricingSummary],
      [ApiService, { getPlans: jest.fn().mockResolvedValue({ data: [annual, monthly] }) }],
      [OrganizationBillingApiServiceAbstraction, orgBillingApi],
      [SubscriberBillingClient, billing],
      [PreviewInvoiceClient, previewInvoice],
      [ConfigService, config],
      [ToastService, toast],
    ],
  );
  return { ref, billing, orgBillingApi, previewInvoice, pricingSummary, toast };
}

describe("TrialPaymentDialog", () => {
  it("shows the trial length, features and plan cards", async () => {
    setup();

    expect(
      await screen.findByText(
        "subscribeEnterpriseSubtitleSpecificTrialLength:planNameEnterprise:14",
      ),
    ).toBeTruthy();
    expect(await screen.findByText(/includeEnterprisePolicies/)).toBeTruthy();
    expect(await screen.findByText("Annually")).toBeTruthy();
    expect(screen.getByText("Monthly")).toBeTruthy();
  });

  it("closes with CLOSED on later", async () => {
    const { ref } = setup();
    fireEvent.click(await screen.findByText("later"));

    expect(ref.close).toHaveBeenCalledWith(TRIAL_PAYMENT_METHOD_DIALOG_RESULT_TYPE.CLOSED);
  });

  it("previews tax for the saved billing address", async () => {
    const { previewInvoice, pricingSummary } = setup({ country: "US", postalCode: "90210" });

    await waitFor(() =>
      expect(previewInvoice.previewTaxForOrganizationSubscriptionPlanChange).toHaveBeenCalledWith(
        "org-1",
        { tier: "enterprise", cadence: "annually" },
        expect.objectContaining({ country: "US", postalCode: "90210" }),
      ),
    );
    await waitFor(() =>
      expect(pricingSummary.getPricingSummaryData).toHaveBeenLastCalledWith(
        annual,
        expect.anything(),
        expect.anything(),
        PlanInterval.Annually,
        false,
        4,
      ),
    );
  });

  it("saves the payment method and changes the cadence when monthly is chosen", async () => {
    const { ref, billing, orgBillingApi, toast } = setup({ country: "US", postalCode: "90210" });
    await screen.findByText("Monthly");
    // Plans load after the first summary refresh.
    await waitFor(() => expect(screen.getByText(/total/)).toBeTruthy());
    await act(async () => {
      fireEvent.click(screen.getByText("Monthly"));
    });

    await act(async () => {
      fireEvent.click(screen.getByText("subscribe"));
    });

    await waitFor(() =>
      expect(ref.close).toHaveBeenCalledWith(TRIAL_PAYMENT_METHOD_DIALOG_RESULT_TYPE.SUBMITTED),
    );
    expect(billing.updatePaymentMethod).toHaveBeenCalledWith(
      { type: "organization", data: expect.objectContaining({ id: "org-1" }) },
      { type: "card", token: "tok_1" },
      null,
    );
    expect(billing.updateBillingAddress).toHaveBeenCalled();
    expect(orgBillingApi.changeSubscriptionFrequency).toHaveBeenCalledWith(
      "org-1",
      expect.objectContaining({ newPlanType: PlanType.EnterpriseMonthly }),
    );
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "updatedPaymentMethod" }),
    );
  });

  it("does not submit without a billing address", async () => {
    const { billing } = setup();
    await screen.findByText("Annually");
    await act(async () => {
      fireEvent.click(screen.getByText("subscribe"));
    });

    expect(billing.updatePaymentMethod).not.toHaveBeenCalled();
  });
});
