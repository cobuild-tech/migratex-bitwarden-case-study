import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { createElement } from "react";

import { BillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/billing-api.service.abstraction";
import { PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { DialogScope, ToastService } from "@bitwarden/react-components";

import {
  AnnualUpgradeOfferResponseModel,
  OrganizationBillingClient,
} from "../../app/billing/clients/organization-billing.client";

import { renderWithServices } from "./billing-test-utils";
import {
  ANNUAL_OFFER_REASON_VALUE,
  isBusinessSurvey,
  OffboardingSurveyDialog,
  OffboardingSurveyDialogData,
  OffboardingSurveyDialogResultType,
  switchingReasonKey,
} from "./offboarding-survey-dialog";

const teamsOrg: OffboardingSurveyDialogData = {
  type: "Organization",
  id: "org-1",
  plan: PlanType.TeamsMonthly,
  productTier: ProductTierType.Teams,
};

const offer = () =>
  new AnnualUpgradeOfferResponseModel({ CurrentAnnualCost: 60, NewAnnualCost: 48, Savings: 12 });

function setup(
  data: OffboardingSurveyDialogData,
  options: {
    offer?: AnnualUpgradeOfferResponseModel | null;
    loadError?: unknown;
    flag?: boolean;
  } = {},
) {
  const billingApi = mock<BillingApiServiceAbstraction>();
  const orgBilling = mock<OrganizationBillingClient>();
  if (options.loadError !== undefined) {
    orgBilling.getAnnualUpgradeOffer.mockRejectedValue(options.loadError);
  } else {
    orgBilling.getAnnualUpgradeOffer.mockResolvedValue(options.offer ?? null);
  }
  const config = mock<ConfigService>();
  config.getFeatureFlag.mockImplementation(
    async (flag: FeatureFlag) =>
      (flag === FeatureFlag.PM38333_AnnualBillingSavings ? (options.flag ?? true) : false) as never,
  );
  const log = mock<LogService>();
  const toast = mock<ToastService>();
  const ref = { isDrawer: false, close: jest.fn().mockResolvedValue(undefined) };
  renderWithServices(
    createElement(
      DialogScope,
      { dialogRef: ref as never, data },
      createElement(OffboardingSurveyDialog),
    ),
    [
      [BillingApiServiceAbstraction, billingApi],
      [OrganizationBillingClient, orgBilling],
      [ConfigService, config],
      [LogService, log],
      [ToastService, toast],
    ],
  );
  return { billingApi, orgBilling, config, log, toast, ref };
}

// Radios render in `BUSINESS_REASONS` order.
const REASON_INDEX: Record<string, number> = {
  cancelSurveyNotEnoughValueLabelV2: 2,
  cancelSurveyNeedsChangedLabel: 4,
  other: 6,
};
const chooseRadio = (label: string) => {
  expect(screen.getByText(label)).toBeTruthy();
  fireEvent.click(document.querySelectorAll('input[type="radio"]')[REASON_INDEX[label]]);
};
const submitButton = () => screen.getByText("completeCancellation").closest("button")!;
const disabled = (button: HTMLElement) => button.getAttribute("aria-disabled") === "true";

describe("offboarding survey helpers", () => {
  it.each([
    [{ type: "User" } as const, false],
    [teamsOrg, true],
    [{ ...teamsOrg, productTier: ProductTierType.Enterprise }, true],
    [{ ...teamsOrg, productTier: ProductTierType.TeamsStarter }, true],
    [{ ...teamsOrg, productTier: ProductTierType.Free }, false],
    [{ ...teamsOrg, productTier: ProductTierType.Families }, false],
  ])("isBusinessSurvey(%o) is %s", (data, expected) => {
    expect(isBusinessSurvey(data as OffboardingSurveyDialogData)).toBe(expected);
  });

  it.each([
    [{ type: "User" } as const, "switchToFreePlan"],
    [{ ...teamsOrg, plan: PlanType.FamiliesAnnually }, "switchToFreeOrg"],
    [{ ...teamsOrg, plan: PlanType.FamiliesAnnually2019 }, "switchToFreeOrg"],
    [{ ...teamsOrg, plan: PlanType.FamiliesAnnually2025 }, "switchToFreeOrg"],
    [teamsOrg, "tooExpensive"],
  ])("switchingReasonKey(%o) is %s", (data, expected) => {
    expect(switchingReasonKey(data as OffboardingSurveyDialogData)).toBe(expected);
  });
});

describe("OffboardingSurveyDialog", () => {
  it("cancels a business organization with the chosen reason and joined feedback", async () => {
    const { billingApi, toast, ref } = setup(teamsOrg);
    expect(disabled(submitButton())).toBe(true);
    expect(screen.getByText("cancelSurveyMissingFeaturesHintV2")).toBeTruthy();

    chooseRadio("other");
    fireEvent.change(screen.getByPlaceholderText("cancelSurveyOtherPlaceholder"), {
      target: { value: "other text" },
    });
    fireEvent.change(screen.getByLabelText("additionalDetails"), {
      target: { value: "details" },
    });
    await act(async () => {
      fireEvent.click(submitButton());
    });

    await waitFor(() =>
      expect(billingApi.cancelOrganizationSubscription).toHaveBeenCalledWith("org-1", {
        reason: "other",
        feedback: "other text\ndetails",
      }),
    );
    expect(billingApi.cancelPremiumUserSubscription).not.toHaveBeenCalled();
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "canceledSubscription" }),
    );
    expect(ref.close).toHaveBeenCalledWith(OffboardingSurveyDialogResultType.Submitted);
  });

  it("cancels a premium user and omits empty feedback", async () => {
    const { billingApi, orgBilling } = setup({ type: "User" });
    expect(orgBilling.getAnnualUpgradeOffer).not.toHaveBeenCalled();
    expect(screen.getByText("selectCancellationReason")).toBeTruthy();
    expect(screen.queryByText("cancelSurveyMissingFeaturesLabel")).toBeNull();

    const combobox = document.querySelector('input[role="combobox"]') as HTMLElement;
    fireEvent.focus(combobox);
    fireEvent.change(combobox, { target: { value: "switch" } });
    fireEvent.click(await screen.findByText("switchToFreePlan"));
    await act(async () => {
      fireEvent.click(submitButton());
    });

    await waitFor(() =>
      expect(billingApi.cancelPremiumUserSubscription).toHaveBeenCalledWith({
        reason: "too_expensive",
        feedback: "",
      }),
    );
  });

  it("closes with Closed", () => {
    const { ref } = setup({ type: "User" });
    fireEvent.click(screen.getByText("close"));

    expect(ref.close).toHaveBeenCalledWith(OffboardingSurveyDialogResultType.Closed);
  });

  describe("annual upgrade offer", () => {
    it("loads the offer for a business organization and shows it only for the cost reason", async () => {
      const { orgBilling } = setup(teamsOrg, { offer: offer() });
      await waitFor(() => expect(orgBilling.getAnnualUpgradeOffer).toHaveBeenCalledWith("org-1"));

      chooseRadio("cancelSurveyNeedsChangedLabel");
      expect(screen.queryByTestId("annual-upgrade-offer")).toBeNull();

      chooseRadio("cancelSurveyNotEnoughValueLabelV2");
      expect(ANNUAL_OFFER_REASON_VALUE).toBe("too_complex");
      expect(await screen.findByTestId("annual-upgrade-offer")).toBeTruthy();
      expect(screen.getByText("switchToAnnualAndSave:$12")).toBeTruthy();
      expect(screen.getByText("$60")).toBeTruthy();
      expect(screen.getByText("$48")).toBeTruthy();
    });

    it("shows two decimals for fractional amounts", async () => {
      setup(teamsOrg, {
        offer: new AnnualUpgradeOfferResponseModel({
          CurrentAnnualCost: 60.5,
          NewAnnualCost: 48.25,
          Savings: 12.25,
        }),
      });
      chooseRadio("cancelSurveyNotEnoughValueLabelV2");

      expect(await screen.findByText("$60.50")).toBeTruthy();
      expect(screen.getByText("$48.25")).toBeTruthy();
    });

    it("makes no request when the flag is off", async () => {
      const { orgBilling, config } = setup(teamsOrg, { offer: offer(), flag: false });
      await waitFor(() =>
        expect(config.getFeatureFlag).toHaveBeenCalledWith(
          FeatureFlag.PM38333_AnnualBillingSavings,
        ),
      );

      expect(orgBilling.getAnnualUpgradeOffer).not.toHaveBeenCalled();
    });

    it("logs a failure to load the offer and keeps the survey usable", async () => {
      const error = new Error("offer load failed");
      const { log } = setup(teamsOrg, { loadError: error });

      await waitFor(() => expect(log.error).toHaveBeenCalledWith(error));
      chooseRadio("cancelSurveyNotEnoughValueLabelV2");
      expect(screen.queryByTestId("annual-upgrade-offer")).toBeNull();
      expect(disabled(submitButton())).toBe(false);
    });

    it("redeems the offer, closes with Submitted and does not cancel", async () => {
      const { orgBilling, billingApi, toast, ref } = setup(teamsOrg, { offer: offer() });
      chooseRadio("cancelSurveyNotEnoughValueLabelV2");
      await screen.findByTestId("annual-upgrade-offer");

      await act(async () => {
        fireEvent.click(screen.getByText("switchToAnnualBilling"));
      });

      await waitFor(() =>
        expect(ref.close).toHaveBeenCalledWith(OffboardingSurveyDialogResultType.Submitted),
      );
      expect(orgBilling.redeemAnnualUpgradeOffer).toHaveBeenCalledWith("org-1");
      expect(billingApi.cancelOrganizationSubscription).not.toHaveBeenCalled();
      expect(toast.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "success", message: "switchedToAnnualBilling" }),
      );
    });

    it("shows an inline error when the redeem fails and keeps the dialog open", async () => {
      const { orgBilling, ref } = setup(teamsOrg, { offer: offer() });
      orgBilling.redeemAnnualUpgradeOffer.mockRejectedValue(new Error("nope"));
      chooseRadio("cancelSurveyNotEnoughValueLabelV2");
      await screen.findByTestId("annual-upgrade-offer");

      await act(async () => {
        fireEvent.click(screen.getByText("switchToAnnualBilling"));
      });

      expect(await screen.findByText("unexpectedError")).toBeTruthy();
      expect(ref.close).not.toHaveBeenCalled();
    });

    it("does not cancel while a redeem is in flight", async () => {
      const { orgBilling, billingApi } = setup(teamsOrg, { offer: offer() });
      orgBilling.redeemAnnualUpgradeOffer.mockReturnValue(new Promise(() => {}));
      chooseRadio("cancelSurveyNotEnoughValueLabelV2");
      await screen.findByTestId("annual-upgrade-offer");

      await act(async () => {
        fireEvent.click(screen.getByText("switchToAnnualBilling"));
      });
      fireEvent.change(screen.getByLabelText("additionalDetails"), {
        target: { value: "edited" },
      });
      await act(async () => {
        fireEvent.click(submitButton());
      });

      expect(billingApi.cancelOrganizationSubscription).not.toHaveBeenCalled();
    });

    it("does not redeem while a cancellation is in flight", async () => {
      const { orgBilling, billingApi } = setup(teamsOrg, { offer: offer() });
      billingApi.cancelOrganizationSubscription.mockReturnValue(new Promise(() => {}));
      chooseRadio("cancelSurveyNotEnoughValueLabelV2");
      await screen.findByTestId("annual-upgrade-offer");

      await act(async () => {
        fireEvent.click(submitButton());
      });
      await act(async () => {
        fireEvent.click(screen.getByText("switchToAnnualBilling"));
      });

      expect(orgBilling.redeemAnnualUpgradeOffer).not.toHaveBeenCalled();
    });
  });
});
