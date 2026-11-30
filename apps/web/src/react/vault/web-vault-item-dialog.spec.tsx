import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { of, Subject } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PasswordGenerationServiceAbstraction } from "@bitwarden/generator-legacy";
import { DialogRef, DialogScope } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import {
  createWebCipherFormGenerationService,
  WebVaultGeneratorDialog,
} from "./web-vault-item-dialog";

function renderDialog(data: unknown) {
  const close = jest.fn().mockResolvedValue({ closed: true });
  const services = new Map<unknown, unknown>([
    [I18nService, { t: (key: string) => key }],
    [
      PasswordGenerationServiceAbstraction,
      {
        getOptions: jest.fn().mockResolvedValue([{}, {}]),
        generatePassword: jest.fn().mockResolvedValue("generated"),
      },
    ],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) as T) ?? null,
  };
  render(
    <ServicesProvider locator={locator}>
      <NavigationProvider
        navigation={{ navigate: jest.fn(), params$: of({}), queryParams$: of({}) }}
      >
        <DialogScope dialogRef={{ close } as unknown as DialogRef} data={data}>
          <WebVaultGeneratorDialog />
        </DialogScope>
      </NavigationProvider>
    </ServicesProvider>,
  );
  return { close };
}

const selectButton = () =>
  document.querySelector<HTMLButtonElement>("[data-testid=select-button]")!;
const isDisabled = (b: HTMLButtonElement) =>
  b.disabled || b.getAttribute("aria-disabled") === "true";

describe("WebVaultGeneratorDialog", () => {
  it("generates and selects a password without an Angular host", async () => {
    const { close } = renderDialog({ type: "password" });
    expect(isDisabled(selectButton())).toBe(true);
    fireEvent.click(screen.getByText("generatePassword"));
    await waitFor(() => expect(isDisabled(selectButton())).toBe(false));
    expect(selectButton().textContent).toBe("useThisPassword");
    fireEvent.click(selectButton());
    expect(close).toHaveBeenCalledWith({ action: "selected", generatedValue: "generated" });
  });

  it("renders the username generator", () => {
    renderDialog({ type: "username", uri: "https://x.test" });
    expect(screen.getByText("usernameGenerator")).toBeTruthy();
    expect(screen.getByText("generateUsername")).toBeTruthy();
  });
});

describe("createWebCipherFormGenerationService", () => {
  const setup = () => {
    const closed = new Subject<unknown>();
    const dialogs = { open: jest.fn(() => ({ closed })) };
    return { closed, dialogs, service: createWebCipherFormGenerationService(dialogs as never) };
  };

  it("opens the password dialog and returns the selected value", async () => {
    const { closed, dialogs, service } = setup();
    const result = service.generatePassword();
    expect(dialogs.open).toHaveBeenCalledWith(WebVaultGeneratorDialog, {
      data: { type: "password" },
    });
    closed.next({ action: "selected", generatedValue: "pw" });
    await expect(result).resolves.toBe("pw");
  });

  it("opens the username dialog with the uri", async () => {
    const { closed, dialogs, service } = setup();
    const result = service.generateUsername("https://x.test");
    expect(dialogs.open).toHaveBeenCalledWith(WebVaultGeneratorDialog, {
      data: { type: "username", uri: "https://x.test" },
    });
    closed.next({ action: "selected", generatedValue: "user" });
    await expect(result).resolves.toBe("user");
  });

  it("returns null when cancelled or closed without a result", async () => {
    const { closed, service } = setup();
    const cancelled = service.generatePassword();
    closed.next({ action: "canceled" });
    await expect(cancelled).resolves.toBeNull();

    const second = setup();
    const dismissed = second.service.generatePassword();
    second.closed.complete();
    await expect(dismissed).resolves.toBeNull();
  });
});
