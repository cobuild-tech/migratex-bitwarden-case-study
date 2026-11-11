import { act, fireEvent, screen } from "@testing-library/react";
import { BehaviorSubject } from "rxjs";

import { SYSTEM_THEME_OBSERVABLE } from "@bitwarden/angular/services/injection-tokens";
import { Unassigned } from "@bitwarden/common/admin-console/models/collections";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { ThemeStateService } from "@bitwarden/common/platform/theming/theme-state.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { PasswordHistoryView as PasswordHistoryModel } from "@bitwarden/common/vault/models/view/password-history.view";
import { ToastService } from "@bitwarden/react-components";

import {
  DarkImage,
  ellipsis,
  fitFilename,
  OrganizationNameBadge,
  OrgIcon,
  orgIconClasses,
  PasswordHistoryView,
  TruncatedFilename,
} from "./leaves";
import { buttonsNamed, renderWithServices } from "./spec-kit";

describe("PasswordHistoryView (React port)", () => {
  const cipher = { id: "122-333-444", type: CipherType.Login } as CipherView;

  it("renders the empty text when there is no history", () => {
    const { container } = renderWithServices(<PasswordHistoryView cipher={cipher} />);
    expect(container.textContent).toBe("noPasswordsInList");
  });

  it("renders all passwords", () => {
    const withHistory = {
      ...cipher,
      passwordHistory: [
        { password: "bad-password-1", lastUsedDate: new Date("09/13/2004") },
        { password: "bad-password-2", lastUsedDate: new Date("02/01/2004") },
      ] as PasswordHistoryModel[],
    } as CipherView;
    const { container } = renderWithServices(<PasswordHistoryView cipher={withHistory} />, [
      [ToastService, { showToast: jest.fn() }],
    ]);
    const text = container.textContent ?? "";
    expect(text).toContain("bad-password-1");
    expect(text).toContain("bad-password-2");
    expect(container.querySelectorAll("bit-color-password")).toHaveLength(2);
    expect(buttonsNamed("copyPassword")).toHaveLength(2);
  });
});

describe("OrgIcon (React port of OrgIconDirective)", () => {
  it.each([
    [ProductTierType.Free, "default", "bwi bwi-family"],
    [ProductTierType.Families, "small", "bwi bwi-sm bwi-family"],
    [ProductTierType.Enterprise, "large", "bwi bwi-lg bwi-business"],
    [ProductTierType.Teams, "default", "bwi bwi-business"],
  ] as const)("tier %s size %s → %s", (tier, size, classes) => {
    expect(orgIconClasses(tier, size)).toBe(classes);
  });

  it("is aria-hidden", () => {
    const { container } = renderWithServices(
      <OrgIcon tierType={ProductTierType.Teams} title="Owner" />,
    );
    expect(container.querySelector("i")?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector("i")?.title).toBe("Owner");
  });
});

describe("DarkImage (React port of DarkImageSourceDirective)", () => {
  it.each([
    ["light", "light", "light.png"],
    ["dark", "light", "dark.png"],
    ["system", "dark", "dark.png"],
    ["system", "light", "light.png"],
  ])("selected %s, system %s → %s", async (selected, system, expected) => {
    renderWithServices(<DarkImage alt="img" src="light.png" darkSrc="dark.png" />, [
      [ThemeStateService, { selectedTheme$: new BehaviorSubject(selected) }],
      [SYSTEM_THEME_OBSERVABLE, new BehaviorSubject(system)],
    ]);
    await act(async () => {});
    expect(screen.getByAltText("img").getAttribute("src")).toBe(expected);
  });
});

describe("OrganizationNameBadge (React port)", () => {
  it("shows 'me' without an organization name and links to Unassigned", () => {
    const { navigate } = renderWithServices(<OrganizationNameBadge />);
    const chip = screen.getByRole("button", { hidden: true });
    expect(chip.textContent).toBe("me");
    fireEvent.click(chip);
    expect(navigate).toHaveBeenCalledWith([], {
      relative: true,
      queryParams: { organizationId: Unassigned },
      queryParamsHandling: "merge",
    });
  });

  it("shortens long names like `ellipsis: 13`", () => {
    renderWithServices(
      <OrganizationNameBadge organizationId="org-1" organizationName="A very long organization" />,
    );
    expect(screen.getByRole("button", { hidden: true }).textContent).toBe("A very lon...");
    expect(ellipsis("short", 13)).toBe("short");
  });

  it("does not navigate when disabled", () => {
    const { navigate } = renderWithServices(
      <OrganizationNameBadge organizationName="Org" disabled />,
    );
    fireEvent.click(screen.getByRole("button", { hidden: true }));
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("TruncatedFilename (React port)", () => {
  it("renders the full name when no width is measurable", () => {
    const { container } = renderWithServices(<TruncatedFilename filename="report.pdf" />);
    const label = container.querySelector("[aria-label]");
    expect(label?.getAttribute("aria-label")).toBe("report.pdf");
    expect(fitFilename("report.pdf", null)).toBe("report.pdf");
  });
});
