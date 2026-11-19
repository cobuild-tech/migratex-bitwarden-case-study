import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions";
import { PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { ProviderPlanResponse } from "@bitwarden/common/billing/models/response/provider-subscription-response";
import { UserId } from "@bitwarden/common/types/guid";
import { DialogRef, DialogScope, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { WebProviderService } from "../services/web-provider.service";

import {
  AddExistingOrganizationDialog,
  ClientDialogResult,
  CreateClientDialog,
  ManageClientNameDialog,
  ManageClientSubscriptionDialog,
  openAddExistingOrganizationDialog,
  openCreateClientDialog,
  openManageClientNameDialog,
  openManageClientSubscriptionDialog,
  providerPlanCards,
  seatSummary,
} from "./client-dialogs.react";
import { replace } from "./manage-clients.react";

function plan(overrides: Partial<PlanResponse> = {}): PlanResponse {
  return {
    type: PlanType.TeamsAnnually,
    name: "TeamsAnnually",
    productTier: ProductTierType.Teams,
    isAnnual: true,
    PasswordManager: { providerPortalSeatPrice: 48 },
    ...overrides,
  } as PlanResponse;
}

function providerPlan(overrides: Partial<ProviderPlanResponse> = {}): ProviderPlanResponse {
  return {
    type: PlanType.TeamsAnnually,
    planName: "TeamsAnnually",
    assignedSeats: 7,
    seatMinimum: 10,
    purchasedSeats: 0,
    ...overrides,
  } as ProviderPlanResponse;
}

describe("unit 27 package d provider clients", () => {
  beforeAll(() => {
    jest.spyOn(window, "getComputedStyle").mockImplementation(
      () =>
        ({
          display: "block",
          visibility: "visible",
          getPropertyValue: () => "",
        }) as unknown as CSSStyleDeclaration,
    );
  });

  it("builds supported provider plan cards with the same annual discount math", () => {
    expect(providerPlanCards([providerPlan()], [plan()], 25, (key) => key)).toEqual([
      expect.objectContaining({
        name: "planNameTeams",
        type: PlanType.TeamsAnnually,
        monthlyCost: 3,
      }),
    ]);

    expect(
      providerPlanCards(
        [providerPlan()],
        [plan({ productTier: ProductTierType.Families })],
        null,
        (key) => key,
      ),
    ).toEqual([]);
  });

  it("matches the Angular provider seat summaries for included and purchased seats", () => {
    expect(seatSummary(2, 4, providerPlan())).toEqual({
      openSeats: 3,
      unassignedSeats: 1,
      additionalSeatsPurchased: -1,
      purchasedSeatsRemoved: -2,
    });

    expect(seatSummary(5, 3, providerPlan({ purchasedSeats: 4 }))).toEqual({
      openSeats: 3,
      unassignedSeats: 5,
      additionalSeatsPurchased: -2,
      purchasedSeatsRemoved: 2,
    });
  });

  it("keeps the replace-pipe behavior used by billing plan labels", () => {
    expect(replace("Teams (Monthly)", " (Monthly)", "")).toBe("Teams");
    expect(replace(undefined, " (Monthly)", "")).toBe("");
  });

  it("opens each React dialog with its complete data object", () => {
    const open = jest.fn(() => ({ closed: null }));
    const dialogs = { open } as never;
    const webProvider = {} as never;
    const create = { providerId: "p1", plans: [plan()], webProvider };
    const provider = { id: "p1" } as never;
    const organization = { id: "po1", organizationName: "Acme" } as never;

    openCreateClientDialog(dialogs, create);
    expect(open).toHaveBeenLastCalledWith(CreateClientDialog, { data: create });

    openAddExistingOrganizationDialog(dialogs, { provider, webProvider });
    expect(open).toHaveBeenLastCalledWith(AddExistingOrganizationDialog, {
      data: { provider, webProvider },
    });

    openManageClientNameDialog(dialogs, {
      providerId: "p1",
      organization: { id: "po1", name: "Acme", seats: 4 },
    });
    expect(open).toHaveBeenLastCalledWith(ManageClientNameDialog, {
      data: {
        providerId: "p1",
        organization: { id: "po1", name: "Acme", seats: 4 },
      },
    });

    openManageClientSubscriptionDialog(dialogs, { provider, organization });
    expect(open).toHaveBeenLastCalledWith(ManageClientSubscriptionDialog, {
      data: { provider, organization },
    });
  });

  it("creates a client through WebProviderService with the active user", async () => {
    const createClientOrganization = jest.fn().mockResolvedValue(undefined);
    // WebProviderService is module-scoped; the page passes its instance in the dialog data.
    const data = {
      providerId: "p1",
      plans: [plan()],
      webProvider: { createClientOrganization } as unknown as WebProviderService,
    };
    const close = jest.fn().mockResolvedValue(undefined);
    const showToast = jest.fn();
    const ref = {
      close,
      data,
      isDrawer: false,
      ariaModal: true,
      disableClose: false,
    } as unknown as DialogRef<ClientDialogResult, typeof data>;

    renderWithServices(
      createElement(DialogScope, { dialogRef: ref, data }, createElement(CreateClientDialog)),
      [
        [
          BillingApiServiceAbstraction,
          {
            getProviderSubscription: jest.fn().mockResolvedValue({
              plans: [providerPlan()],
              discountPercentage: 25,
            }),
          },
        ],
        [AccountService, { activeAccount$: of({ id: "user-1" as UserId }) }],
        [ToastService, { showToast }],
      ],
    );

    await screen.findByText("planNameTeams");
    const [organizationName, ownerEmail] = screen.getAllByRole("textbox");
    fireEvent.change(organizationName, {
      target: { value: "Acme" },
    });
    fireEvent.change(ownerEmail, {
      target: { value: "owner@example.com" },
    });
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "addOrganization" }));

    await waitFor(() =>
      expect(createClientOrganization).toHaveBeenCalledWith(
        "p1",
        "Acme",
        "owner@example.com",
        PlanType.TeamsAnnually,
        4,
        "user-1",
      ),
    );
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "createdNewClient" }),
    );
    expect(close).toHaveBeenCalledWith("submitted");
  });
});
