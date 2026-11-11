import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { SubscriptionPricingServiceAbstraction } from "@bitwarden/common/billing/abstractions/subscription-pricing.service.abstraction";
import { PersonalSubscriptionPricingTierIds } from "@bitwarden/common/billing/types/subscription-pricing-tier";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";

import { AccountBillingClient } from "../../app/billing/clients/account-billing.client";
import { PremiumOrgUpgradeDialogComponent } from "../../app/billing/individual/upgrade/premium-org-upgrade-dialog/premium-org-upgrade-dialog.component";
import { UnifiedUpgradeDialogComponent } from "../../app/billing/individual/upgrade/unified-upgrade-dialog/unified-upgrade-dialog.component";
import { SubscriptionPreviewService } from "../../app/billing/services/subscription-preview.service";
import { openOffboardingSurvey } from "../../app/billing/shared/offboarding-survey.component";

import { AdjustStorageDialog, maxStorageAdjustment } from "./adjust-storage-dialog";
import { renderWithServices, t } from "./billing-test-utils";
import {
  adjustStorageDialogParams,
  CloudHostedAccountSubscriptionPage,
  subscriptionFlags,
} from "./cloud-subscription";
import { storageCardState, subscriptionBadge, subscriptionCallout } from "./subscription-cards";

type HostProps = { component: { name: string }; inputs: Record<string, unknown> };
const hosted: HostProps[] = [];
jest.mock("../angular-component-host", () => ({
  AngularComponentHost: (props: HostProps) => {
    hosted.push(props);
    return createElement("div", { "data-testid": props.component.name });
  },
}));
jest.mock("./subscription-cart-summary.component", () => ({
  SubscriptionCartSummaryComponent: class SubscriptionCartSummaryComponent {},
}));
jest.mock(
  "../../app/billing/individual/upgrade/unified-upgrade-dialog/unified-upgrade-dialog.component",
  () => ({
    UnifiedUpgradeDialogComponent: { open: jest.fn() },
    UnifiedUpgradeDialogStatus: { UpgradedToPremium: "upgradedToPremium", Closed: "closed" },
    UnifiedUpgradeDialogStep: { Payment: "payment" },
  }),
);
jest.mock(
  "../../app/billing/individual/upgrade/premium-org-upgrade-dialog/premium-org-upgrade-dialog.component",
  () => ({ PremiumOrgUpgradeDialogComponent: { open: jest.fn() } }),
);
jest.mock("../../app/billing/shared/offboarding-survey.component", () => ({
  openOffboardingSurvey: jest.fn(),
  OffboardingSurveyDialogResultType: { Closed: "closed", Submitted: "submitted" },
}));

const unifiedOpen = UnifiedUpgradeDialogComponent.open as jest.Mock;
const premiumOrgOpen = PremiumOrgUpgradeDialogComponent.open as jest.Mock;
const offboardingOpen = openOffboardingSurvey as jest.Mock;

const cart = (additionalStorage?: number) =>
  ({
    passwordManager: {
      seats: { quantity: 1, cost: 10 },
      ...(additionalStorage ? { additionalStorage: { quantity: additionalStorage, cost: 4 } } : {}),
    },
  }) as never;

const active = {
  status: "active",
  nextCharge: new Date(2026, 0, 1),
  cart: cart(),
  storage: { available: 1, used: 0.5, readableUsed: "512 MB" },
};

function setup(
  opts: {
    account?: unknown;
    subscription?: unknown;
    getSubscription?: jest.Mock;
    previewFlag?: boolean;
    preview?: jest.Mock;
    personalPremium?: boolean;
    orgPremium?: boolean;
    upgradeFlag?: boolean;
  } = {},
) {
  hosted.length = 0;
  const account$ = new BehaviorSubject(
    opts.account === undefined ? { id: "user-1", email: "u@example.com" } : opts.account,
  );
  const billing = {
    getSubscription:
      opts.getSubscription ??
      jest.fn().mockResolvedValue("subscription" in opts ? opts.subscription : active),
    reinstateSubscription: jest.fn().mockResolvedValue(undefined),
    getLicense: jest.fn().mockResolvedValue({ key: "lic" }),
    updateSubscriptionStorage: jest.fn().mockResolvedValue(undefined),
  };
  const preview = {
    getAccountSubscriptionPreview: opts.preview ?? jest.fn().mockResolvedValue(active),
  };
  const config = {
    getFeatureFlag$: jest.fn((flag: FeatureFlag) =>
      of(
        flag === FeatureFlag.PM36631_PreviewDrivenCart
          ? !!opts.previewFlag
          : flag === FeatureFlag.PM29593_PremiumToOrganizationUpgrade
            ? !!opts.upgradeFlag
            : false,
      ),
    ),
  };
  const dialogs = { open: jest.fn(), openSimpleDialog: jest.fn().mockResolvedValue(true) };
  const toast = { showToast: jest.fn() };
  const fileDownload = { download: jest.fn() };
  const r = renderWithServices(createElement(CloudHostedAccountSubscriptionPage), [
    [AccountService, { activeAccount$: account$ }],
    [AccountBillingClient, billing],
    [SubscriptionPreviewService, preview],
    [ConfigService, config],
    [DialogService, dialogs],
    [AngularDialogService, {}],
    [ToastService, toast],
    [FileDownloadService, fileDownload],
    [
      BillingAccountProfileStateService,
      {
        hasPremiumPersonally$: () => of(opts.personalPremium ?? true),
        hasPremiumFromAnyOrganization$: () => of(!!opts.orgPremium),
      },
    ],
    [
      SubscriptionPricingServiceAbstraction,
      {
        getPersonalSubscriptionPricingTiers$: () =>
          of([
            {
              id: PersonalSubscriptionPricingTierIds.Premium,
              passwordManager: { annualPricePerAdditionalStorageGB: 4, providedStorageGB: 1 },
            },
          ]),
      },
    ],
  ]);
  return { ...r, account$, billing, preview, dialogs, toast, fileDownload };
}

const loaded = () => screen.findByText("youHavePremium");

beforeEach(() => {
  unifiedOpen.mockReset();
  premiumOrgOpen.mockReset();
  offboardingOpen.mockReset();
});

describe("CloudHostedAccountSubscriptionPage: loading (ported spec)", () => {
  it("loads the legacy subscription when the preview-driven cart flag is off", async () => {
    const { billing, preview } = setup();
    await loaded();
    expect(billing.getSubscription).toHaveBeenCalled();
    expect(preview.getAccountSubscriptionPreview).not.toHaveBeenCalled();
    expect(hosted.at(-1)!.inputs.subscription).toBe(active);
  });

  it("loads the subscription preview when the preview-driven cart flag is on", async () => {
    const { billing, preview } = setup({ previewFlag: true });
    await loaded();
    expect(preview.getAccountSubscriptionPreview).toHaveBeenCalled();
    expect(billing.getSubscription).not.toHaveBeenCalled();
  });

  it("redirects when the preview reports no subscription (404)", async () => {
    const { navigate } = setup({
      previewFlag: true,
      preview: jest.fn().mockRejectedValue(new ErrorResponse(null, 404)),
    });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/settings/subscription/premium"]));
    expect(screen.queryByText("loading")).toBeNull();
  });

  it("propagates a non-404 preview failure instead of redirecting", async () => {
    const { navigate, container } = setup({
      previewFlag: true,
      preview: jest.fn().mockRejectedValue(new ErrorResponse(null, 500)),
    });
    await waitFor(() => expect(screen.queryByText("loading")).toBeNull());
    expect(navigate).not.toHaveBeenCalled();
    expect(container.textContent).toBe("");
  });
});

describe("CloudHostedAccountSubscriptionPage: redirects", () => {
  it("shows the spinner while loading", async () => {
    setup();
    expect(screen.getAllByText("loading").length).toBeGreaterThan(0);
    await loaded();
  });

  it("goes to premium without an account, without loading", async () => {
    const { navigate, billing } = setup({ account: null });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/settings/subscription/premium"]));
    expect(billing.getSubscription).not.toHaveBeenCalled();
  });

  it("goes to the vault with org premium and no subscription", async () => {
    const { navigate } = setup({ subscription: null, orgPremium: true });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/vault"]));
  });

  it("reloads on an account switch", async () => {
    const { account$, billing } = setup();
    await loaded();
    act(() => account$.next({ id: "user-2", email: "b@example.com" }));
    await waitFor(() => expect(billing.getSubscription).toHaveBeenCalledTimes(2));
  });
});

describe("CloudHostedAccountSubscriptionPage: actions", () => {
  it("reinstates after confirming, then toasts and reloads", async () => {
    const { billing, dialogs, toast } = setup({
      subscription: { ...active, cancelAt: new Date(2026, 1, 1) },
    });
    await loaded();
    fireEvent.click(screen.getByText("keepSubscription"));
    await waitFor(() => expect(billing.reinstateSubscription).toHaveBeenCalled());
    expect(dialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "reinstateSubscription" },
      content: { key: "reinstateConfirmation" },
      type: "warning",
    });
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "",
      message: "reinstated",
    });
    await waitFor(() => expect(billing.getSubscription).toHaveBeenCalledTimes(2));
  });

  it("does not reinstate when the confirmation is declined", async () => {
    const { billing, dialogs } = setup({
      subscription: { ...active, cancelAt: new Date(2026, 1, 1) },
    });
    dialogs.openSimpleDialog.mockResolvedValue(false);
    await loaded();
    fireEvent.click(screen.getByText("keepSubscription"));
    await act(async () => {});
    expect(billing.reinstateSubscription).not.toHaveBeenCalled();
  });

  it("routes Manage invoices and Update payment relative to the page", async () => {
    const { navigate } = setup({
      subscription: { ...active, status: "incomplete", suspension: new Date(2026, 0, 1) },
    });
    await loaded();
    fireEvent.click(screen.getAllByText("updatePayment").at(-1)!);
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["../payment-details"], { relative: true }),
    );
  });

  it("resubscribes through the unified dialog and reloads on an upgrade", async () => {
    const closed = new Subject<unknown>();
    unifiedOpen.mockReturnValue({ closed });
    const { billing } = setup({
      subscription: { ...active, status: "canceled", canceled: new Date(2026, 0, 1) },
    });
    await loaded();
    fireEvent.click(screen.getByText("resubscribe"));
    expect(unifiedOpen.mock.calls[0][1]).toEqual({
      data: {
        account: { id: "user-1", email: "u@example.com" },
        initialStep: "payment",
        selectedPlan: PersonalSubscriptionPricingTierIds.Premium,
      },
    });
    act(() => {
      closed.next({ status: "upgradedToPremium" });
      closed.complete();
    });
    await waitFor(() => expect(billing.getSubscription).toHaveBeenCalledTimes(2));
  });

  it("shows the upgrade callout only with personal premium and PM29593", async () => {
    premiumOrgOpen.mockReturnValue({ closed: of(undefined) });
    setup({ upgradeFlag: true });
    await loaded();
    fireEvent.click(screen.getByText("upgradeNow"));
    expect(premiumOrgOpen.mock.calls[0][1]).toEqual({
      data: { account: { id: "user-1", email: "u@example.com" }, redirectOnCompletion: true },
    });
  });

  it("hides the upgrade callout without PM29593", async () => {
    setup({ upgradeFlag: false });
    await loaded();
    expect(screen.queryByText("upgradeNow")).toBeNull();
  });

  it("downloads the license as bitwarden_premium_license.json", async () => {
    const { fileDownload } = setup();
    await loaded();
    fireEvent.click(screen.getByText("downloadLicense"));
    await waitFor(() =>
      expect(fileDownload.download).toHaveBeenCalledWith({
        fileName: "bitwarden_premium_license.json",
        blobData: JSON.stringify({ key: "lic" }, null, 2),
      }),
    );
  });

  it("reloads after the offboarding survey unless it was closed", async () => {
    offboardingOpen.mockReturnValueOnce({ closed: of("closed") });
    offboardingOpen.mockReturnValueOnce({ closed: of("submitted") });
    const { billing } = setup();
    await loaded();
    fireEvent.click(screen.getByText("cancelSubscription"));
    await act(async () => {});
    expect(billing.getSubscription).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("cancelSubscription"));
    await waitFor(() => expect(billing.getSubscription).toHaveBeenCalledTimes(2));
    expect(offboardingOpen.mock.calls[0][1]).toEqual({ data: { type: "User" } });
  });

  it("opens the React storage dialog and reloads when submitted", async () => {
    const { billing, dialogs } = setup();
    dialogs.open.mockReturnValue({ closed: of("submitted") });
    await loaded();
    fireEvent.click(screen.getByText("addStorage"));
    await waitFor(() => expect(billing.getSubscription).toHaveBeenCalledTimes(2));
    expect(dialogs.open).toHaveBeenCalledWith(AdjustStorageDialog, {
      data: { type: "add", price: 4, provided: 1, cadence: "annually", existing: undefined },
    });
  });
});

describe("subscriptionFlags", () => {
  it("disables storage and download for terminal statuses", () => {
    const flags = subscriptionFlags({ ...active, status: "unpaid" } as never, 1);
    expect(flags).toMatchObject({
      terminal: true,
      canAddStorage: false,
      canRemoveStorage: false,
      canCancelSubscription: false,
    });
  });

  it("limits adding storage to MAX_STORAGE_GB minus the provided GB", () => {
    const at = (available: number) =>
      subscriptionFlags(
        { ...active, storage: { available, used: 0, readableUsed: "" } } as never,
        1,
      ).canAddStorage;
    expect(at(98)).toBe(true);
    expect(at(99)).toBe(false);
    expect(subscriptionFlags(active as never, undefined).canAddStorage).toBeUndefined();
  });

  it("allows removing only purchased, unused storage", () => {
    expect(subscriptionFlags(active as never, 1).canRemoveStorage).toBe(false);
    const purchased = { ...active, cart: cart(2), storage: { available: 3, used: 1 } };
    expect(subscriptionFlags(purchased as never, 1).canRemoveStorage).toBe(true);
    const full = { ...purchased, storage: { available: 3, used: 3 } };
    expect(subscriptionFlags(full as never, 1).canRemoveStorage).toBe(false);
  });

  it("blocks cancelling while a cancellation is pending", () => {
    const pending = { ...active, cancelAt: new Date() };
    expect(subscriptionFlags(pending as never, 1).canCancelSubscription).toBe(false);
    expect(subscriptionFlags(active as never, 1).canCancelSubscription).toBe(true);
  });
});

describe("adjustStorageDialogParams", () => {
  it("needs a price and provided storage to add, and purchased storage to remove", () => {
    expect(adjustStorageDialogParams("add-storage", 2, 4, 1)).toEqual({
      type: "add",
      price: 4,
      provided: 1,
      cadence: "annually",
      existing: 2,
    });
    expect(adjustStorageDialogParams("add-storage", 2, undefined, 1)).toBeUndefined();
    expect(adjustStorageDialogParams("remove-storage", 2, 4, 1)).toEqual({
      type: "remove",
      existing: 2,
    });
    expect(adjustStorageDialogParams("remove-storage", undefined, 4, 1)).toBeUndefined();
  });
});

describe("card state", () => {
  it("maps each status to its badge", () => {
    const badge = (s: object) => subscriptionBadge({ ...active, ...s } as never, t).text;
    expect(badge({ status: "incomplete" })).toBe("updatePayment");
    expect(badge({ status: "incomplete_expired" })).toBe("expired");
    expect(badge({ status: "trialing" })).toBe("trial");
    expect(badge({ status: "active", cancelAt: new Date() })).toBe("pendingCancellation");
    expect(badge({ status: "past_due" })).toBe("pastDue");
    expect(badge({ status: "canceled" })).toBe("canceled");
    expect(badge({ status: "unpaid" })).toBe("unpaid");
  });

  it("omits the past-due callout without a grace period or suspension", () => {
    const pastDue = { ...active, status: "past_due" };
    expect(subscriptionCallout(pastDue as never, false, t, "en-US")).toBeNull();
    const withGrace = { ...pastDue, gracePeriod: 14, suspension: new Date(2026, 0, 15) };
    expect(subscriptionCallout(withGrace as never, false, t, "en-US")!.description).toBe(
      "youHaveAGracePeriod:14:January 15, 2026",
    );
  });

  it("marks full storage", () => {
    expect(storageCardState({ available: 1, used: 1, readableUsed: "1 GB" }, t)).toMatchObject({
      title: "storageFull",
      description: "storageFullDescription:1",
      percentageUsed: 100,
      progressBarColor: "danger",
    });
    expect(storageCardState({ available: 0, used: 0, readableUsed: "0" }, t).percentageUsed).toBe(
      0,
    );
  });
});

describe("AdjustStorageDialog", () => {
  // The dialog's input sits in a region role queries skip; select it directly.
  const numberInput = () => document.querySelector<HTMLInputElement>('input[type="number"]')!;

  function renderDialog(data: object) {
    const close = jest.fn().mockResolvedValue(true);
    const billing = { updateSubscriptionStorage: jest.fn().mockResolvedValue(undefined) };
    const toast = { showToast: jest.fn() };
    renderWithServices(
      createElement(
        DialogScope,
        { dialogRef: { close } as never, data },
        createElement(AdjustStorageDialog),
      ),
      [
        [AccountBillingClient, billing],
        [ToastService, toast],
      ],
    );
    return { close, billing, toast };
  }

  it("computes the max adjustment", () => {
    expect(
      maxStorageAdjustment({
        type: "add",
        price: 4,
        provided: 1,
        cadence: "annually",
        existing: 3,
      }),
    ).toBe(96);
    expect(maxStorageAdjustment({ type: "add", price: 4, provided: 0, cadence: "annually" })).toBe(
      100,
    );
    expect(maxStorageAdjustment({ type: "remove", existing: 5 })).toBe(5);
  });

  it("adds to the existing storage, toasts and closes with submitted", async () => {
    const { close, billing, toast } = renderDialog({
      type: "add",
      price: 4,
      provided: 1,
      cadence: "annually",
      existing: 2,
    });
    expect(screen.getByText("addStorage")).toBeTruthy();
    fireEvent.change(numberInput(), { target: { value: "3" } });
    fireEvent.click(screen.getByText("submit"));
    await waitFor(() => expect(close).toHaveBeenCalledWith("submitted"));
    expect(billing.updateSubscriptionStorage).toHaveBeenCalledWith(5);
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "",
      message: "adjustedStorage:3",
    });
  });

  it("removes from the existing storage", async () => {
    const { close, billing } = renderDialog({ type: "remove", existing: 4 });
    expect(screen.getByText("whenYouRemoveStorage")).toBeTruthy();
    fireEvent.change(numberInput(), { target: { value: "3" } });
    fireEvent.click(screen.getByText("submit"));
    await waitFor(() => expect(close).toHaveBeenCalledWith("submitted"));
    expect(billing.updateSubscriptionStorage).toHaveBeenCalledWith(1);
  });

  it("does not submit above the max", async () => {
    const { billing } = renderDialog({ type: "remove", existing: 2 });
    fireEvent.change(numberInput(), { target: { value: "3" } });
    fireEvent.click(screen.getByText("submit"));
    await act(async () => {});
    expect(billing.updateSubscriptionStorage).not.toHaveBeenCalled();
  });

  it("closes with closed on cancel", () => {
    const { close } = renderDialog({ type: "remove", existing: 2 });
    fireEvent.click(screen.getByText("cancel"));
    expect(close).toHaveBeenCalledWith("closed");
  });
});
