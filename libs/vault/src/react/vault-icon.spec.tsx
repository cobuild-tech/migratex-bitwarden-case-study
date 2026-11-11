import { act, fireEvent } from "@testing-library/react";
import { BehaviorSubject } from "rxjs";

import { Account } from "@bitwarden/common/auth/abstractions/account.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import { cipherViewTestServices } from "./cipher-view-test-services";
import { renderWithServices } from "./spec-kit";
import { PremiumBadge, VaultIcon, vaultIconStyle } from "./vault-icon";

describe("VaultIcon (React port of IconComponent)", () => {
  it("sizes colored icons at 36px, else by `size`", () => {
    expect(vaultIconStyle(true, 20)).toEqual({ width: "36px", height: "36px" });
    expect(vaultIconStyle(false, 20)).toEqual({ width: "20px", height: "20px" });
    expect(vaultIconStyle(false)).toEqual({});
  });

  it("renders the type icon when favicons are off", async () => {
    const cipher = new CipherView();
    cipher.type = CipherType.SecureNote;
    renderWithServices(<VaultIcon cipher={cipher} />, cipherViewTestServices().services);
    await act(async () => {});
    const icon = document.querySelector('[data-testid="vault-icon"] i');
    expect(icon?.className).toContain("bwi-sticky-note");
    expect(document.querySelector('[data-testid="vault-icon"]')?.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });
});

describe("PremiumBadge (React port of PremiumBadgeComponent)", () => {
  it("is hidden for premium users", async () => {
    renderWithServices(<PremiumBadge />, cipherViewTestServices().services);
    await act(async () => {});
    expect(document.querySelector("button")).toBeNull();
  });

  it("shows without an account and prompts for premium with the org id", async () => {
    const env = cipherViewTestServices({
      activeAccount$: new BehaviorSubject<Account | null>(null),
    });
    renderWithServices(<PremiumBadge organizationId="org-1" />, env.services);
    await act(async () => {});
    fireEvent.click(document.querySelector("button")!);
    const prompt = env.services.find(([token]) => token === PremiumUpgradePromptService)![1] as {
      promptForPremium: jest.Mock;
    };
    expect(prompt.promptForPremium).toHaveBeenCalledWith("org-1");
  });

  it("shows for non-premium users", async () => {
    const env = cipherViewTestServices({ premium$: new BehaviorSubject(false) });
    renderWithServices(<PremiumBadge />, env.services);
    await act(async () => {});
    expect(document.querySelector("button")?.textContent).toContain("upgrade");
  });
});
