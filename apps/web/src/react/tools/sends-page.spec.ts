import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, ReactNode } from "react";
import { of } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { SendApiService } from "@bitwarden/common/tools/send/services/send-api.service.abstraction";
import { SendDecryptionService } from "@bitwarden/common/tools/send/services/send-decryption.service";
import { SendService } from "@bitwarden/common/tools/send/services/send.service.abstraction";
import { SendFilterType } from "@bitwarden/common/tools/send/types/send-filter-type";
import { SendType } from "@bitwarden/common/tools/send/types/send-type";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";
import {
  DefaultSendFormConfigService,
  SendFormService,
  SendItemsService,
  SendListFiltersService,
  SendPolicyService,
} from "@bitwarden/send-ui";

import { SendsPage } from "./tools-pages";

// Stub the header and the React premium badge; neither is under test here.
jest.mock("../web-header", () => ({
  WebHeader: ({ title, children }: { title?: ReactNode; children?: ReactNode }) =>
    createElement("bit-header", null, title, children),
}));
jest.mock("@bitwarden/vault/react/vault-icon", () => ({
  ...jest.requireActual("@bitwarden/vault/react/vault-icon"),
  PremiumBadge: (): null => null,
}));

const sendWithPassword = {
  id: "send-1",
  name: "Locked Send",
  accessId: "access-1",
  urlB64Key: "key-1",
  password: "hash",
  type: SendType.Text,
  deletionDate: null as Date | null,
};
const plainSend = { ...sendWithPassword, id: "send-2", name: "Open Send", password: null as string | null };

function renderSends({
  disabled = false,
  premium = false,
  allowedTypes = [SendType.Text, SendType.File],
  confirm = true,
  type,
  deleteError,
  removeError,
}: {
  disabled?: boolean;
  premium?: boolean;
  allowedTypes?: SendType[];
  confirm?: boolean;
  type?: string;
  deleteError?: Error;
  removeError?: Error;
} = {}) {
  const platform = { copyToClipboard: jest.fn() };
  const toast = { showToast: jest.fn() };
  const angularDialogs = {
    openSimpleDialog: jest.fn().mockResolvedValue(confirm),
    closeAll: jest.fn(),
    openDrawer: jest.fn(),
  };
  const api = {
    delete: jest.fn(() => (deleteError ? Promise.reject(deleteError) : Promise.resolve())),
    removePassword: jest.fn(() => (removeError ? Promise.reject(removeError) : Promise.resolve())),
  };
  const validation = { showError: jest.fn() };
  const config = { buildConfig: jest.fn(() => new Promise(() => undefined)) };
  const log = { error: jest.fn() };
  const filters = { filterForm: { patchValue: jest.fn() } };
  const environment = {
    getEnvironment$: jest.fn(() => of({ getSendUrl: () => "https://send.example/#/" })),
  };
  const i18n = {
    t: (key: string, ...values: string[]) =>
      values.some(Boolean) ? `${key}:${values.filter(Boolean).join(":")}` : key,
  };
  const services = new Map<unknown, unknown>([
    [
      SendItemsService,
      {
        filteredAndSortedSends$: of([sendWithPassword, plainSend]),
        loading$: of(false),
        latestSearchText$: of(""),
        applyFilter: jest.fn(),
      },
    ],
    [SendPolicyService, { disableSend$: of(disabled), allowedSendTypes$: of(allowedTypes) }],
    [BillingAccountProfileStateService, { hasPremiumFromAnySource$: jest.fn(() => of(premium)) }],
    [AccountService, { activeAccount$: of({ id: "user-1" }) }],
    [AuthService, { activeAccountStatus$: of(AuthenticationStatus.Unlocked) }],
    [EnvironmentService, environment],
    [ConfigService, { getFeatureFlag$: () => of(false) }],
    [PlatformUtilsService, platform],
    [SendApiService, api],
    [ValidationService, validation],
    [LogService, log],
    [I18nService, i18n],
    [ToastService, toast],
    [DefaultSendFormConfigService, config],
    [SendFormService, { sendFormHasEdits: jest.fn(() => false), promptForUnsavedEdits: jest.fn() }],
    [SendListFiltersService, filters],
    [DialogService, angularDialogs],
    [SendService, {}],
    [SendDecryptionService, {}],
  ]);
  const locator: ServiceLocator = {
    get: <T>(token: abstract new (...args: never[]) => T) => {
      if (services.has(token)) {
        return services.get(token) as T;
      }
      throw new Error(`Missing test service: ${String(token)}`);
    },
    getOptional: <T>() => null as T | null,
  };
  render(
    createElement(
      ServicesProvider,
      { locator },
      createElement(
        NavigationProvider,
        {
          navigation: {
            navigate: jest.fn().mockResolvedValue(true),
            params$: of({}),
            queryParams$: of(type ? { type } : {}),
          },
        },
        createElement(SendsPage),
      ),
    ),
  );
  return { platform, toast, angularDialogs, api, validation, log, filters, environment, config };
}

function closeMenus() {
  for (const menu of Array.from(document.querySelectorAll("[role=menu]"))) {
    fireEvent.keyDown(menu, { key: "Escape" });
  }
}

function menuItem(label: string) {
  const item = Array.from(document.querySelectorAll<HTMLElement>("[role=menuitem]")).find(
    (element) => element.textContent?.trim() === label,
  );
  return item ?? null;
}

/** Opens the row's options menu (`bwi-ellipsis-v`) and returns the item with this label. */
function rowButton(sendName: string, label: string) {
  closeMenus();
  const row = screen.getByText(sendName).closest("tr") as HTMLElement;
  fireEvent.click(row.querySelector('button[aria-label="options"]') as HTMLElement);
  return menuItem(label);
}

function createButton() {
  return Array.from(document.querySelectorAll<HTMLButtonElement>("bit-header button")).find(
    (element) => element.textContent?.trim() === "create",
  );
}

describe("unit 13 React Sends list", () => {
  it("copies the environment Send link for the row and toasts", async () => {
    const h = renderSends();

    await screen.findByText("Locked Send");
    fireEvent.click(rowButton("Locked Send", "copySendLink")!);

    await waitFor(() =>
      expect(h.platform.copyToClipboard).toHaveBeenCalledWith(
        "https://send.example/#/access-1/key-1",
      ),
    );
    expect(h.environment.getEnvironment$).toHaveBeenCalledWith("user-1");
    expect(h.toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "valueCopied:sendLink",
    });
  });

  it("deletes after the same warning confirmation Angular shows", async () => {
    const h = renderSends();

    await screen.findByText("Open Send");
    fireEvent.click(rowButton("Open Send", "delete")!);

    await waitFor(() => expect(h.api.delete).toHaveBeenCalledWith("send-2"));
    expect(h.angularDialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "deleteSend" },
      content: { key: "deleteSendConfirmation" },
      type: "warning",
    });
    expect(h.toast.showToast).toHaveBeenCalledWith({ variant: "success", message: "deletedSend" });
  });

  it("does not delete when the confirmation is cancelled", async () => {
    const h = renderSends({ confirm: false });

    await screen.findByText("Open Send");
    fireEvent.click(rowButton("Open Send", "delete")!);

    await waitFor(() => expect(h.angularDialogs.openSimpleDialog).toHaveBeenCalled());
    expect(h.api.delete).not.toHaveBeenCalled();
    expect(h.toast.showToast).not.toHaveBeenCalled();
  });

  it("reports delete failures through validation and log services", async () => {
    const failure = new Error("nope");
    const h = renderSends({ deleteError: failure });

    await screen.findByText("Open Send");
    fireEvent.click(rowButton("Open Send", "delete")!);

    await waitFor(() => expect(h.validation.showError).toHaveBeenCalledWith(failure));
    expect(h.log.error).toHaveBeenCalledWith(failure);
    expect(h.toast.showToast).not.toHaveBeenCalled();
  });

  it("only offers remove password on Sends that have one", async () => {
    renderSends();

    await screen.findByText("Locked Send");
    expect(rowButton("Locked Send", "removePassword")).not.toBeNull();
    expect(rowButton("Open Send", "removePassword")).toBeNull();
  });

  it("removes a password after confirmation", async () => {
    const h = renderSends();

    await screen.findByText("Locked Send");
    fireEvent.click(rowButton("Locked Send", "removePassword")!);

    await waitFor(() => expect(h.api.removePassword).toHaveBeenCalledWith("send-1"));
    expect(h.angularDialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "removePassword" },
      content: { key: "removePasswordConfirmation" },
      type: "warning",
    });
    expect(h.toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "removedPassword",
    });
  });

  it("keeps the password when remove is cancelled", async () => {
    const h = renderSends({ confirm: false });

    await screen.findByText("Locked Send");
    fireEvent.click(rowButton("Locked Send", "removePassword")!);

    await waitFor(() => expect(h.angularDialogs.openSimpleDialog).toHaveBeenCalled());
    expect(h.api.removePassword).not.toHaveBeenCalled();
  });

  it("reports remove-password failures through validation and log services", async () => {
    const failure = new Error("nope");
    const h = renderSends({ removeError: failure });

    await screen.findByText("Locked Send");
    fireEvent.click(rowButton("Locked Send", "removePassword")!);

    await waitFor(() => expect(h.validation.showError).toHaveBeenCalledWith(failure));
    expect(h.log.error).toHaveBeenCalledWith(failure);
  });

  it("hides creation and remove password when the Send policy disables Sends, but keeps copy/delete", async () => {
    renderSends({ disabled: true, premium: true });

    expect(await screen.findByText("sendDisabledWarning")).toBeTruthy();
    expect(createButton()).toBeUndefined();
    expect(rowButton("Locked Send", "removePassword")).toBeNull();
    expect(rowButton("Locked Send", "copySendLink")).not.toBeNull();
    expect(rowButton("Locked Send", "delete")).not.toBeNull();
  });

  it("drops File Sends and the File filter without premium", async () => {
    renderSends({ premium: false });

    await screen.findByText("Locked Send");
    // Only Text is allowed, so the filter toggle group is hidden entirely.
    expect(screen.queryByText("sendTypeFile")).toBeNull();
    expect(screen.queryByText("allSends")).toBeNull();
  });

  it("offers File Sends and the File filter with premium", async () => {
    renderSends({ premium: true });

    await screen.findByText("Locked Send");
    expect(screen.getByText("sendTypeFile")).toBeTruthy();
    expect(screen.getByText("allSends")).toBeTruthy();
  });

  it("offers Text and File in the create menu, but File does nothing without premium", async () => {
    const h = renderSends({ premium: false });

    await screen.findByText("Locked Send");
    fireEvent.click(createButton()!);
    expect(menuItem("sendTypeText")).not.toBeNull();
    fireEvent.click(menuItem("sendTypeFile")!);
    expect(h.config.buildConfig).not.toHaveBeenCalled();
  });

  it("creates a single allowed type straight from the button", async () => {
    const h = renderSends({ premium: true, allowedTypes: [SendType.Text] });

    await screen.findByText("Locked Send");
    fireEvent.click(createButton()!);
    expect(menuItem("sendTypeText")).toBeNull();
    await waitFor(() =>
      expect(h.config.buildConfig).toHaveBeenCalledWith("add", undefined, SendType.Text),
    );
  });

  it("ignores a ?type=file filter without premium and falls back to all", async () => {
    const h = renderSends({ premium: false, type: SendFilterType.File });

    await screen.findByText("Locked Send");
    expect(h.filters.filterForm.patchValue).toHaveBeenLastCalledWith({ sendType: null });
  });

  it("applies a ?type=file filter with premium", async () => {
    const h = renderSends({ premium: true, type: SendFilterType.File });

    await screen.findByText("Locked Send");
    await waitFor(() =>
      expect(h.filters.filterForm.patchValue).toHaveBeenLastCalledWith({
        sendType: SendType.File,
      }),
    );
  });

  it("applies a ?type=text filter regardless of premium", async () => {
    const h = renderSends({ premium: false, type: SendFilterType.Text });

    await screen.findByText("Locked Send");
    expect(h.filters.filterForm.patchValue).toHaveBeenLastCalledWith({ sendType: SendType.Text });
  });
});
