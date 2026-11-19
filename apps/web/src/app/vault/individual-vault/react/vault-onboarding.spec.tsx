import { act, fireEvent, waitFor } from "@testing-library/react";
import { mock, MockProxy } from "jest-mock-extended";
import { BehaviorSubject } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { StateProvider } from "@bitwarden/common/platform/state";
import { mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
import { VaultMessages } from "@bitwarden/common/vault/enums/vault-messages.enum";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";

import { renderWithServices } from "../../../../react/billing/billing-test-utils";
import { VaultOnboardingService } from "../vault-onboarding/services/abstraction/vault-onboarding.service";
import { VaultOnboardingTasks } from "../vault-onboarding/services/vault-onboarding.service";

import { Onboarding, OnboardingTask } from "./onboarding";
import { VaultOnboarding } from "./vault-onboarding";
import {
  extensionUrlFor,
  hasPendingTasks,
  isNewAccount,
  onboardingInitiallyOpen,
} from "./vault-onboarding-data";

const userId = "user-1" as UserId;

describe("vault onboarding data", () => {
  const platform = (which?: string) => ({
    isChrome: () => which === "chrome",
    isFirefox: () => which === "firefox",
    isSafari: () => which === "safari",
    isOpera: () => which === "opera",
    isEdge: () => which === "edge",
  });

  it.each([
    [
      "chrome",
      "https://chromewebstore.google.com/detail/bitwarden-password-manager/nngceckbapebfimnlniiiahkandclblb",
    ],
    ["firefox", "https://addons.mozilla.org/en-US/firefox/addon/bitwarden-password-manager/"],
    ["safari", "https://apps.apple.com/us/app/bitwarden/id1352778147?mt=12"],
    ["opera", "https://addons.opera.com/extensions/details/bitwarden-free-password-manager/"],
    ["edge", "https://microsoftedge.microsoft.com/addons/detail/jbkfoedolllekgbhcbcoahefnbanhhlh"],
    [undefined, "https://bitwarden.com/download/#downloads-web-browser"],
  ])("extension URL for %s", (which, url) => {
    expect(extensionUrlFor(platform(which))).toBe(url);
  });

  it("pending tasks", () => {
    expect(hasPendingTasks(null)).toBe(false);
    expect(
      hasPendingTasks({ createAccount: true, importData: false, installExtension: true }),
    ).toBe(true);
    expect(hasPendingTasks({ createAccount: true, importData: true, installExtension: true })).toBe(
      false,
    );
  });

  it("new account after the release date", () => {
    expect(isNewAccount("2024-05-01T00:00:00Z")).toBe(true);
    expect(isNewAccount("2024-03-01T00:00:00Z")).toBe(false);
  });

  it.each([
    [[false, false, false], true],
    [[true, false, false], true],
    [[true, true, false], false],
    [[true, true, true], false],
  ])("checklist open for %j → %s", (completed, open) => {
    expect(onboardingInitiallyOpen(completed)).toBe(open);
  });
});

describe("Onboarding", () => {
  const renderChecklist = (completed: boolean[]) =>
    renderWithServices(
      <Onboarding title="Get started" completed={completed}>
        {completed.map((done, i) => (
          <OnboardingTask key={i} title={`Task ${i + 1}`} completed={done} />
        ))}
      </Onboarding>,
      [],
    );
  const expanded = () => document.querySelector("[aria-expanded]")!.getAttribute("aria-expanded");

  it.each([
    [[false, false, false], "true"],
    [[true, false, false], "true"],
    [[true, true, false], "false"],
    [[true, true, true], "false"],
  ])("default open state for %j", (completed, open) => {
    renderChecklist(completed);
    expect(expanded()).toBe(open);
  });

  it("shows the completion count and a Completed badge", () => {
    const { container } = renderChecklist([true, false, false]);
    expect(container.textContent).toContain("onboardingTasksComplete:1:3");
    expect(container.textContent).toContain("completed");
  });
});

describe("VaultOnboarding", () => {
  let tasks$: BehaviorSubject<VaultOnboardingTasks | null>;
  let service: MockProxy<VaultOnboardingService>;
  let api: { getProfile: jest.Mock };
  let platform: MockProxy<PlatformUtilsService>;
  let postMessage: jest.SpyInstance;

  beforeEach(() => {
    tasks$ = new BehaviorSubject<VaultOnboardingTasks | null>({
      createAccount: true,
      importData: false,
      installExtension: false,
    });
    service = mock<VaultOnboardingService>();
    service.vaultOnboardingState$.mockReturnValue(tasks$);
    service.setVaultOnboardingTasks.mockImplementation(async (_id, next) => tasks$.next(next));
    api = { getProfile: jest.fn().mockResolvedValue({ creationDate: "2025-01-01T00:00:00Z" }) };
    platform = mock<PlatformUtilsService>();
    postMessage = jest.spyOn(window, "postMessage").mockImplementation(jest.fn());
  });

  afterEach(() => postMessage.mockRestore());

  const renderOnboarding = (ciphers?: CipherViewLike[]) =>
    renderWithServices(<VaultOnboarding ciphers={ciphers} service={service} />, [
      [AccountService, mockAccountServiceWith(userId)],
      [ApiService, api],
      [PlatformUtilsService, platform],
      [StateProvider, mock<StateProvider>()],
    ]);

  const sendMessage = async (command: string) => {
    await act(async () => {
      window.dispatchEvent(new MessageEvent("message", { data: { command } }));
    });
  };

  it("shows the checklist for a new account with open tasks, and checks for the extension", async () => {
    const { container } = renderOnboarding();
    await waitFor(() => expect(container.textContent).toContain("getStartedWithYourVault"));
    expect(postMessage).toHaveBeenCalledWith({ command: VaultMessages.checkBwInstalled });
    expect(container.querySelector('a[href="#/tools/import"]')).not.toBeNull();
  });

  it("saves the initial tasks when none are stored", async () => {
    tasks$.next(null);
    renderOnboarding([{} as CipherViewLike]);
    await waitFor(() =>
      expect(service.setVaultOnboardingTasks).toHaveBeenCalledWith(userId, {
        createAccount: true,
        importData: true,
        installExtension: false,
      }),
    );
  });

  it("hides and completes every task for an account older than the release", async () => {
    api.getProfile.mockResolvedValue({ creationDate: "2023-01-01T00:00:00Z" });
    const { container } = renderOnboarding();
    await waitFor(() =>
      expect(service.setVaultOnboardingTasks).toHaveBeenCalledWith(userId, {
        createAccount: true,
        importData: true,
        installExtension: true,
      }),
    );
    expect(container.textContent).toBe("");
  });

  it("does not show or listen when every task is done", async () => {
    tasks$.next({ createAccount: true, importData: true, installExtension: true });
    const { container } = renderOnboarding();
    await act(async () => {});
    expect(container.textContent).toBe("");
    expect(api.getProfile).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("dismiss hides the checklist", async () => {
    const { container } = renderOnboarding();
    await waitFor(() => expect(container.textContent).toContain("dismissThisChecklist"));
    const dismiss = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "dismissThisChecklist",
    )!;
    await act(async () => fireEvent.click(dismiss));
    expect(service.setVaultOnboardingTasks).toHaveBeenLastCalledWith(userId, {
      createAccount: true,
      importData: true,
      installExtension: true,
    });
    expect(container.textContent).toBe("");
  });

  it("marks the extension installed on HasBwInstalled", async () => {
    const { container } = renderOnboarding();
    await waitFor(() => expect(container.textContent).toContain("getStartedWithYourVault"));
    await sendMessage(VaultMessages.HasBwInstalled);
    expect(service.setVaultOnboardingTasks).toHaveBeenLastCalledWith(userId, {
      createAccount: true,
      importData: false,
      installExtension: true,
    });
  });

  it("hides when the extension is detected and the other tasks are done", async () => {
    tasks$.next({ createAccount: true, importData: true, installExtension: false });
    const { container } = renderOnboarding();
    await waitFor(() => expect(container.textContent).toContain("getStartedWithYourVault"));
    await sendMessage(VaultMessages.HasBwInstalled);
    expect(container.textContent).toBe("");
  });

  it("ignores other messages", async () => {
    const { container } = renderOnboarding();
    await waitFor(() => expect(container.textContent).toContain("getStartedWithYourVault"));
    service.setVaultOnboardingTasks.mockClear();
    await sendMessage("somethingElse");
    expect(service.setVaultOnboardingTasks).not.toHaveBeenCalled();
  });

  it("syncs importData from the ciphers", async () => {
    renderOnboarding([{} as CipherViewLike]);
    await waitFor(() =>
      expect(service.setVaultOnboardingTasks).toHaveBeenCalledWith(userId, {
        createAccount: true,
        importData: true,
        installExtension: false,
      }),
    );
  });

  it("opens the store page for the browser", async () => {
    platform.isFirefox.mockReturnValue(true);
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    const { container } = renderOnboarding();
    await waitFor(() => expect(container.textContent).toContain("onboardingInstallExtensionCta"));
    const cta = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("onboardingInstallExtensionCta"),
    )!;
    fireEvent.click(cta);
    expect(open).toHaveBeenCalledWith(
      "https://addons.mozilla.org/en-US/firefox/addon/bitwarden-password-manager/",
      "_blank",
    );
    open.mockRestore();
  });
});
