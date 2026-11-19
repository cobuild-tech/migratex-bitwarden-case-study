import { screen } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { DialogService } from "@bitwarden/components";
import { DialogService as ReactDialogService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { OrgSuspendedPage } from "./org-suspended.react";

jest.mock("@bitwarden/web-vault/react/web-header", () => ({
  WebHeader: ({ title, children }: { title?: string; children?: React.ReactNode }) => (
    <header>
      {title}
      {children}
    </header>
  ),
}));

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

describe("OrgSuspendedPage", () => {
  it("shows the organization, add menu, suspended copy, and deactivated graphic", async () => {
    const activeAccount$ = new BehaviorSubject({ id: "user-1" });
    renderWithServices(
      createElement(OrgSuspendedPage),
      [
        [DialogService, { open: jest.fn() }],
        [ReactDialogService, { open: jest.fn() }],
        [AccountService, { activeAccount$ }],
        [
          OrganizationService,
          {
            organizations$: () => of([{ id: "org-1", name: "Acme", enabled: false }]),
          },
        ],
      ],
      {},
      { organizationId: "org-1" },
    );

    expect(await screen.findByText("Acme")).toBeTruthy();
    expect(screen.getByRole("button", { name: "add" })).toBeTruthy();
    expect(screen.getByText("organizationIsDisabled")).toBeTruthy();
    expect(screen.getByText("secretsAccessSuspended")).toBeTruthy();
    expect(document.querySelector("bit-svg svg")).not.toBeNull();
  });
});
