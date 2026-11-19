import { fireEvent, screen } from "@testing-library/react";
import { of } from "rxjs";

import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DialogService } from "@bitwarden/react-components";

import {
  LeaveConfirmationDialogResult,
  TransferItemsDialogResult,
} from "../components/vault-items-transfer";

import { buttonNamed, renderWithServices } from "./spec-kit";
import {
  LeaveConfirmationDialog,
  openLeaveConfirmationDialog,
  openTransferItemsDialog,
  TRANSFER_OWNERSHIP_HELP_URL,
  TransferItemsDialog,
} from "./vault-items-transfer-dialogs";

describe("vault items transfer dialogs", () => {
  const launchUri = jest.fn();
  const services: Array<[unknown, unknown]> = [
    [PlatformUtilsService, { launchUri, isDev: () => false }],
  ];
  const data = { organizationName: "Acme" };

  beforeEach(() => jest.clearAllMocks());

  describe("TransferItemsDialog", () => {
    it("names the organization in the title and description", () => {
      renderWithServices(<TransferItemsDialog />, services, { dialogData: data });
      expect(document.querySelector("h1")!.textContent).toBe(
        "transferItemsToOrganizationTitle:Acme",
      );
      expect(document.body.textContent).toContain("transferItemsToOrganizationDescription:Acme");
      expect(document.querySelector(".bwi-exclamation-triangle")).toBeNull();
    });

    it("closes with Accepted", () => {
      const { close } = renderWithServices(<TransferItemsDialog />, services, {
        dialogData: data,
      });
      fireEvent.click(buttonNamed("acceptTransfer"));
      expect(close).toHaveBeenCalledWith(TransferItemsDialogResult.Accepted);
    });

    it("closes with Declined", () => {
      const { close } = renderWithServices(<TransferItemsDialog />, services, {
        dialogData: data,
      });
      fireEvent.click(buttonNamed("declineAndLeave"));
      expect(close).toHaveBeenCalledWith(TransferItemsDialogResult.Declined);
    });

    it("opens the help article without navigating", () => {
      renderWithServices(<TransferItemsDialog />, services, { dialogData: data });
      const link = screen.getByLabelText("openTransferItemsHelpArticle");
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });
      link.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(launchUri).toHaveBeenCalledWith(TRANSFER_OWNERSHIP_HELP_URL);
    });
  });

  describe("LeaveConfirmationDialog", () => {
    it("closes with Confirmed from the organization-named button", () => {
      const { close } = renderWithServices(<LeaveConfirmationDialog />, services, {
        dialogData: data,
      });
      fireEvent.click(buttonNamed("leaveConfirmationDialogConfirmButton:Acme"));
      expect(close).toHaveBeenCalledWith(LeaveConfirmationDialogResult.Confirmed);
    });

    it("closes with Back", () => {
      const { close } = renderWithServices(<LeaveConfirmationDialog />, services, {
        dialogData: data,
      });
      fireEvent.click(buttonNamed("goBack"));
      expect(close).toHaveBeenCalledWith(LeaveConfirmationDialogResult.Back);
    });

    it("shows the warning icon and opens the help article", () => {
      renderWithServices(<LeaveConfirmationDialog />, services, { dialogData: data });
      expect(document.querySelector(".bwi-exclamation-triangle")).not.toBeNull();
      fireEvent.click(screen.getByText("howToManageMyVault"));
      expect(launchUri).toHaveBeenCalledWith(TRANSFER_OWNERSHIP_HELP_URL);
    });
  });

  describe("openers", () => {
    it.each([
      ["transfer", openTransferItemsDialog, TransferItemsDialogResult.Accepted],
      ["leave", openLeaveConfirmationDialog, LeaveConfirmationDialogResult.Back],
    ] as const)(
      "open %s centered and not closable, resolving its result",
      async (_, open, result) => {
        const dialogService = { open: jest.fn(() => ({ closed: of(result) })) };
        await expect(open(dialogService as unknown as DialogService, data)).resolves.toBe(result);
        expect(dialogService.open).toHaveBeenCalledWith(expect.any(Function), {
          data,
          centerPosition: true,
          disableClose: true,
        });
      },
    );
  });
});
