import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { SubscriptionPricingServiceAbstraction } from "@bitwarden/common/billing/abstractions/subscription-pricing.service.abstraction";
import { PersonalSubscriptionPricingTierIds } from "@bitwarden/common/billing/types/subscription-pricing-tier";
import { SyncService } from "@bitwarden/common/platform/sync";
import { DialogService as AngularDialogService } from "@bitwarden/components";

import { AccountBillingClient } from "../../app/billing/clients/account-billing.client";
import {
  UnifiedUpgradeDialogComponent,
  UnifiedUpgradeDialogStatus,
} from "../../app/billing/individual/upgrade/unified-upgrade-dialog/unified-upgrade-dialog.component";

import { renderWithServices } from "./billing-test-utils";
import { cardData, CloudHostedPremiumPage } from "./cloud-premium";

jest.mock(
  "../../app/billing/individual/upgrade/unified-upgrade-dialog/unified-upgrade-dialog.component",
  () => ({
    UnifiedUpgradeDialogComponent: { open: jest.fn() },
    UnifiedUpgradeDialogStatus: {
      UpgradedToPremium: "upgradedToPremium",
      UpgradedToFamilies: "upgradedToFamilies",
      Closed: "closed",
    },
    UnifiedUpgradeDialogStep: { Payment: "payment" },
  }),
);

const openDialog = UnifiedUpgradeDialogComponent.open as jest.Mock;
const account = { id: "user-1", email: "u@example.com" };

const tiers = [
  {
    id: PersonalSubscriptionPricingTierIds.Premium,
    passwordManager: {
      type: "standalone",
      annualPrice: 10,
      features: [{ value: "Authenticator" }],
    },
  },
  {
    id: PersonalSubscriptionPricingTierIds.Families,
    passwordManager: { type: "packaged", annualPrice: 40, features: [{ value: "Six users" }] },
  },
];

function setup(
  opts: {
    subscription?: unknown;
    subscriptionError?: boolean;
    orgPremium?: boolean;
    personalPremium?: boolean;
    queryParams?: Record<string, string>;
    account?: unknown;
  } = {},
) {
  const closed = new Subject<unknown>();
  openDialog.mockReturnValue({ closed });
  const api = { refreshIdentityToken: jest.fn().mockResolvedValue(undefined) };
  const sync = { fullSync: jest.fn().mockResolvedValue(true) };
  const billing = {
    getSubscription: opts.subscriptionError
      ? jest.fn().mockRejectedValue(new Error("x"))
      : jest.fn().mockResolvedValue(opts.subscription ?? null),
  };
  const r = renderWithServices(
    createElement(CloudHostedPremiumPage),
    [
      [AccountBillingClient, billing],
      [
        AccountService,
        {
          activeAccount$: new BehaviorSubject(opts.account === undefined ? account : opts.account),
        },
      ],
      [ApiService, api],
      [AngularDialogService, {}],
      [SyncService, sync],
      [
        BillingAccountProfileStateService,
        {
          hasPremiumFromAnyOrganization$: () => of(!!opts.orgPremium),
          hasPremiumPersonally$: () => of(!!opts.personalPremium),
        },
      ],
      [
        SubscriptionPricingServiceAbstraction,
        { getPersonalSubscriptionPricingTiers$: () => of(tiers) },
      ],
    ],
    opts.queryParams,
  );
  return { ...r, closed, api, sync, billing };
}

beforeEach(() => openDialog.mockReset());

describe("cardData", () => {
  it("divides the annual price by 12 with toFixed(2) and checks the tier type", () => {
    expect(
      cardData(tiers as never, PersonalSubscriptionPricingTierIds.Premium, "standalone"),
    ).toEqual({
      price: 0.83,
      features: ["Authenticator"],
    });
    expect(
      cardData(tiers as never, PersonalSubscriptionPricingTierIds.Premium, "packaged").price,
    ).toBe(0);
    expect(cardData([], "missing", "standalone")).toEqual({ price: 0, features: [] });
  });
});

describe("CloudHostedPremiumPage", () => {
  it("renders both cards with monthly prices and the business link", async () => {
    setup();
    expect(screen.getByText("upgradeToPremium")).toBeTruthy();
    expect(screen.getByText("startFreeFamiliesTrial")).toBeTruthy();
    expect(screen.getByText("Six users")).toBeTruthy();
    expect(screen.getByText("viewbusinessplans").closest("a")!.getAttribute("href")).toBe(
      "https://bitwarden.com/pricing/business/",
    );
    await act(async () => {});
  });

  it("redirects to user-subscription when a subscription exists", async () => {
    const { navigate } = setup({ subscription: { id: "s" }, orgPremium: true });
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["../user-subscription"], { relative: true }),
    );
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it("redirects to the vault with org premium and no subscription", async () => {
    const { navigate } = setup({ orgPremium: true });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/vault"]));
  });

  it("treats a failed subscription lookup as none", async () => {
    const { navigate } = setup({ subscriptionError: true });
    await act(async () => {});
    expect(navigate).not.toHaveBeenCalled();
  });

  it("auto-opens the Premium dialog for callToAction=upgradeToPremium", async () => {
    setup({ queryParams: { callToAction: "upgradeToPremium" } });
    await waitFor(() => expect(openDialog).toHaveBeenCalledTimes(1));
    expect(openDialog.mock.calls[0][1].data).toMatchObject({
      account,
      initialStep: "payment",
      selectedPlan: PersonalSubscriptionPricingTierIds.Premium,
      redirectOnCompletion: true,
    });
  });

  it("does not auto-open with any premium or without the call to action", async () => {
    setup({ queryParams: { callToAction: "upgradeToPremium" }, personalPremium: true });
    await act(async () => {});
    expect(openDialog).not.toHaveBeenCalled();
  });

  it("opens Families from its button and finalizes after an upgrade", async () => {
    const { closed, api, sync } = setup();
    fireEvent.click(screen.getByText("startFreeFamiliesTrial"));
    await waitFor(() => expect(openDialog).toHaveBeenCalled());
    expect(openDialog.mock.calls[0][1].data.selectedPlan).toBe(
      PersonalSubscriptionPricingTierIds.Families,
    );
    await act(async () => closed.next({ status: UnifiedUpgradeDialogStatus.UpgradedToFamilies }));
    await waitFor(() => expect(sync.fullSync).toHaveBeenCalledWith(true));
    expect(api.refreshIdentityToken).toHaveBeenCalled();
  });

  it("does not finalize when the dialog closes without upgrading, or after unmount", async () => {
    const { closed, api, unmount } = setup();
    fireEvent.click(screen.getByText("upgradeToPremium"));
    await waitFor(() => expect(openDialog).toHaveBeenCalled());
    await act(async () => closed.next({ status: "closed" }));
    unmount();
    closed.next({ status: UnifiedUpgradeDialogStatus.UpgradedToPremium });
    await Promise.resolve();
    expect(api.refreshIdentityToken).not.toHaveBeenCalled();
  });

  it("does nothing on click without an active account", async () => {
    setup({ account: null });
    fireEvent.click(screen.getByText("upgradeToPremium"));
    await act(async () => {});
    expect(openDialog).not.toHaveBeenCalled();
  });
});

describe("CloudHostedPremiumPage under StrictMode", () => {
  it("auto-opens the dialog once despite the dev remount", async () => {
    const { StrictMode } = jest.requireActual("react");
    openDialog.mockReset();
    openDialog.mockReturnValue({ closed: new Subject() });
    renderWithServices(
      createElement(StrictMode, null, createElement(CloudHostedPremiumPage)),
      [
        [AccountBillingClient, { getSubscription: jest.fn().mockResolvedValue(null) }],
        [AccountService, { activeAccount$: new BehaviorSubject(account) }],
        [ApiService, {}],
        [AngularDialogService, {}],
        [SyncService, {}],
        [
          BillingAccountProfileStateService,
          {
            hasPremiumFromAnyOrganization$: () => of(false),
            hasPremiumPersonally$: () => of(false),
          },
        ],
        [
          SubscriptionPricingServiceAbstraction,
          { getPersonalSubscriptionPricingTiers$: () => of(tiers) },
        ],
      ],
      { callToAction: "upgradeToPremium" },
    );
    await waitFor(() => expect(openDialog).toHaveBeenCalled());
    await act(async () => {});
    expect(openDialog).toHaveBeenCalledTimes(1);
  });
});
