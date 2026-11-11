import { act, fireEvent, render, screen } from "@testing-library/react";
import { of, Subject } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { AlgorithmInfo } from "@bitwarden/generator-core";
import { DialogRef, DialogScope } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import {
  createWebCipherFormGenerationService,
  WebVaultGeneratorDialog,
} from "./web-vault-item-dialog";

type HostProps = {
  inputs: Record<string, unknown>;
  outputs: Record<string, (value: never) => void>;
};
let host: HostProps | null = null;

jest.mock("../angular-component-host", () => ({
  AngularComponentHost: (props: HostProps) => {
    host = props;
    return <div data-testid="generator" />;
  },
}));

function renderDialog(data: unknown) {
  const close = jest.fn().mockResolvedValue({ closed: true });
  const services = new Map<unknown, unknown>([[I18nService, { t: (key: string) => key }]]);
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
  beforeEach(() => {
    host = null;
  });

  it("passes type, uri and disableMargin to the hosted generator", () => {
    renderDialog({ type: "username", uri: "https://x.test" });
    expect(host?.inputs).toEqual({ type: "username", uri: "https://x.test", disableMargin: true });
    expect(screen.getByText("usernameGenerator")).toBeTruthy();
  });

  it("preserves an omitted URI for the hosted generator", () => {
    renderDialog({ type: "password" });
    expect(host?.inputs).toEqual({ type: "password", uri: undefined, disableMargin: true });
  });

  it("enables the button when value and algorithm are selected", () => {
    renderDialog({ type: "password" });
    expect(screen.getByText("passwordGenerator")).toBeTruthy();
    expect(isDisabled(selectButton())).toBe(true);
    act(() => {
      host!.outputs.algorithmSelected({ useGeneratedValue: "Use this password" } as never);
      host!.outputs.valueGenerated("value" as never);
    });
    expect(isDisabled(selectButton())).toBe(false);
    expect(selectButton().textContent).toBe("Use this password");
  });

  it("disables the button if no value has been generated", () => {
    renderDialog({ type: "password" });
    act(() => host!.outputs.algorithmSelected({ useGeneratedValue: "Use" } as never));
    expect(isDisabled(selectButton())).toBe(true);
  });

  it("disables the button if no algorithm is selected", () => {
    renderDialog({ type: "password" });
    act(() => host!.outputs.valueGenerated("value" as never));
    expect(isDisabled(selectButton())).toBe(true);
  });

  it("defaults the label to useThisEmail when no algorithm is reported", () => {
    renderDialog({ type: "username" });
    act(() => host!.outputs.algorithmSelected(undefined as unknown as never));
    expect(selectButton().textContent).toBe("useThisEmail");
  });

  it("clears the generated value when the algorithm changes", () => {
    renderDialog({ type: "password" });
    act(() => {
      host!.outputs.valueGenerated("value" as never);
      host!.outputs.algorithmSelected({ useGeneratedValue: "Use" } as AlgorithmInfo as never);
    });
    expect(isDisabled(selectButton())).toBe(true);
  });

  it("closes with the selected value", () => {
    const { close } = renderDialog({ type: "password" });
    act(() => {
      host!.outputs.algorithmSelected({ useGeneratedValue: "Use" } as never);
      host!.outputs.valueGenerated("generated" as never);
    });
    fireEvent.click(selectButton());
    expect(close).toHaveBeenCalledWith({ action: "selected", generatedValue: "generated" });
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
