import { act, fireEvent } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { BehaviorSubject } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";

import { Vfo1TourCalloutService } from "../services/vfo1-tour-callout.service";

import { buttonNamed, renderWithServices } from "./spec-kit";
import { VaultTourCallout } from "./vault-tour-callout";

const userId = "user-1" as UserId;

function setup(initial: boolean) {
  const show$ = new BehaviorSubject(initial);
  const service = mock<Vfo1TourCalloutService>();
  service.show$.mockReturnValue(show$);
  service.startTour.mockResolvedValue();
  service.dismiss.mockResolvedValue();
  const result = renderWithServices(<VaultTourCallout />, [
    [AccountService, mockAccountServiceWith(userId)],
    [Vfo1TourCalloutService, service],
  ]);
  return { ...result, service, show$ };
}

describe("VaultTourCallout", () => {
  it("renders nothing while the service says hidden", () => {
    const { container, service } = setup(false);
    expect(container.textContent).toBe("");
    expect(service.show$).toHaveBeenCalledWith(userId);
  });

  it("shows the callout and follows show$", () => {
    const { container, show$ } = setup(true);
    expect(container.textContent).toContain("whatsNew");
    expect(container.textContent).toContain("tourTheNewVaultDescription");
    act(() => show$.next(false));
    expect(container.textContent).toBe("");
  });

  it("starts the tour", () => {
    const { service } = setup(true);
    fireEvent.click(buttonNamed("exploreTheNewVault"));
    expect(service.startTour).toHaveBeenCalledTimes(1);
  });

  it("dismisses for the active user", async () => {
    const { service } = setup(true);
    await act(async () => {
      fireEvent.click(buttonNamed("close"));
    });
    expect(service.dismiss).toHaveBeenCalledWith(userId);
  });
});
