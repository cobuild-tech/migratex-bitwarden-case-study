import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ReactElement } from "react";
import { of } from "rxjs";

import { UserDecryptionOptionsServiceAbstraction } from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { DeviceTrustServiceAbstraction } from "@bitwarden/common/key-management/device-trust/abstractions/device-trust.service.abstraction";
import { KeyConnectorService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SdkService } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { KdfConfigService } from "@bitwarden/key-management";
import { KeyRotationDialogService } from "@bitwarden/key-management-ui";
import { Argon2KdfConfig, PBKDF2KdfConfig } from "@bitwarden/legacy-crypto";
import { LogService } from "@bitwarden/logging";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { UserKeyRotationService } from "../../app/key-management/key-rotation/user-key-rotation.service";

import {
  ApiKeyDialog,
  ChangeKdf,
  ChangeKdfConfirmationDialog,
  KeyRotationDialog,
  SecurityKeysPage,
} from "./security-keys";

const t = (key: string, ...args: unknown[]) =>
  [key, ...args.filter((arg) => arg != null)].join(":");

function createServices({
  hasMasterPassword = true,
  usesKeyConnector = false,
  managingOrganization = null as object | null,
  hasTde = false,
  useSdkRotation = true,
  kdfCompliant = () => true,
  kdfConfig = new PBKDF2KdfConfig(600_000),
  activeAccount = { id: "user-1", email: "j@example.com" } as object | null,
} = {}) {
  const dialogs = {
    open: jest.fn(() => ({ closed: of(undefined) })),
    openSimpleDialog: jest.fn().mockResolvedValue(false),
  };
  const api = {
    postUserApiKey: jest.fn().mockResolvedValue({ apiKey: "secret" }),
    postUserRotateApiKey: jest.fn().mockResolvedValue({ apiKey: "rotated" }),
  };
  const rotation = {
    hasLegacyCipherAttachments: jest.fn().mockResolvedValue(false),
    rotateKeys: jest.fn().mockResolvedValue(true),
    rotateKeysForKeyConnector: jest.fn().mockResolvedValue(true),
    rotateKeysForTDE: jest.fn().mockResolvedValue(true),
  };
  const userVerification = {
    getAvailableVerificationOptions: jest.fn().mockResolvedValue({
      client: { masterPassword: false, pin: false, biometrics: false },
      server: { masterPassword: true, otp: false },
    }),
    requestOTP: jest.fn(),
    buildRequest: jest.fn().mockResolvedValue({ masterPasswordHash: "hash" }),
  };
  const changeKdf = jest.fn().mockResolvedValue(undefined);
  const toast = { showToast: jest.fn() };
  const platform = { launchUri: jest.fn() };
  const validation = { showError: jest.fn() };
  const log = { error: jest.fn() };
  const services = new Map<unknown, unknown>([
    [I18nService, { t }],
    [AccountService, { activeAccount$: of(activeAccount) }],
    [ApiService, api],
    [DialogService, dialogs],
    [ToastService, toast],
    [UserVerificationService, userVerification],
    [
      UserDecryptionOptionsServiceAbstraction,
      { hasMasterPasswordById$: jest.fn(() => of(hasMasterPassword)) },
    ],
    [
      KeyConnectorService,
      {
        getUsesKeyConnector: jest.fn().mockResolvedValue(usesKeyConnector),
        getManagingOrganization: jest.fn().mockResolvedValue(managingOrganization),
      },
    ],
    [DeviceTrustServiceAbstraction, { supportsDeviceTrustByUserId$: jest.fn(() => of(hasTde)) }],
    [UserKeyRotationService, { shouldUseSdkKeyRotation$: jest.fn(() => of(useSdkRotation)) }],
    [KeyRotationDialogService, rotation],
    [PlatformUtilsService, platform],
    [ValidationService, validation],
    [LogService, log],
    [KdfConfigService, { getKdfConfig: jest.fn().mockResolvedValue(kdfConfig) }],
    [
      SdkService,
      {
        client$: of({ crypto_cipher_suite: () => ({ is_kdf_compliant: kdfCompliant }) }),
        userClient$: jest.fn(() =>
          of({
            take: () => ({
              value: { user_crypto_management: () => ({ change_kdf: changeKdf }) },
              [Symbol.dispose]: jest.fn(),
            }),
          }),
        ),
      },
    ],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  return {
    locator,
    dialogs,
    api,
    rotation,
    userVerification,
    changeKdf,
    toast,
    platform,
    validation,
    log,
  };
}

function renderWithServices(ui: ReactElement, result = createServices()) {
  render(<ServicesProvider locator={result.locator}>{ui}</ServicesProvider>);
  return result;
}

function dialog(ui: ReactElement, data?: unknown) {
  const close = jest.fn().mockResolvedValue({ closed: true });
  const disableCloseValues: boolean[] = [];
  const ref = {
    close,
    disableClose: false,
    setDisableClose(value: boolean) {
      disableCloseValues.push(value);
      this.disableClose = value;
    },
    isDrawer: false,
    ariaModal: true,
  };
  return {
    close,
    ref,
    disableCloseValues,
    ui: (
      <DialogScope dialogRef={ref as never} data={data}>
        {ui}
      </DialogScope>
    ),
  };
}

function button(label: string): HTMLButtonElement {
  const element = screen.getByText(label).closest("button");
  if (!element) throw new Error(`Button not found: ${label}`);
  return element;
}

describe("SecurityKeysPage", () => {
  it("shows KDF and key rotation when the component-service rules allow them", async () => {
    renderWithServices(<SecurityKeysPage />);
    expect(await screen.findByText("encKeySettings")).toBeTruthy();
    expect(screen.getByText("rotateAccountEncryptionKey")).toBeTruthy();
    expect(screen.getByText("apiKey")).toBeTruthy();
  });

  it("hides KDF and key rotation when the rules reject them", async () => {
    renderWithServices(
      <SecurityKeysPage />,
      createServices({ hasMasterPassword: false, useSdkRotation: false }),
    );
    await waitFor(() => expect(screen.getByText("apiKey")).toBeTruthy());
    expect(screen.queryByText("encKeySettings")).toBeNull();
    expect(screen.queryByText("rotateAccountEncryptionKey")).toBeNull();
  });

  it.each([
    [
      "managed Key Connector",
      { hasMasterPassword: false, usesKeyConnector: true, managingOrganization: {} },
    ],
    ["TDE", { hasMasterPassword: false, hasTde: true }],
  ])("shows rotation for %s users", async (_name, options) => {
    renderWithServices(<SecurityKeysPage />, createServices(options));
    expect(await screen.findByText("rotateAccountEncryptionKey")).toBeTruthy();
    expect(screen.queryByText("encKeySettings")).toBeNull();
  });

  it("hides rotation for Key Connector without a managing organization", async () => {
    renderWithServices(
      <SecurityKeysPage />,
      createServices({ hasMasterPassword: false, usesKeyConnector: true }),
    );
    await screen.findByText("apiKey");
    expect(screen.queryByText("rotateAccountEncryptionKey")).toBeNull();
  });

  it("hides rotation when SDK rotation is disabled", async () => {
    renderWithServices(<SecurityKeysPage />, createServices({ useSdkRotation: false }));
    await screen.findByText("encKeySettings");
    expect(screen.queryByText("rotateAccountEncryptionKey")).toBeNull();
  });

  it("opens view and rotate API-key dialogs with the original operations", async () => {
    const result = renderWithServices(<SecurityKeysPage />);
    await screen.findByText("viewApiKey");
    fireEvent.click(button("viewApiKey"));
    fireEvent.click(button("rotateApiKey"));
    await waitFor(() => expect(result.dialogs.open).toHaveBeenCalledTimes(2));
    const viewData = result.dialogs.open.mock.calls[0][1].data;
    const rotateData = result.dialogs.open.mock.calls[1][1].data;
    await viewData.postKey("user-1", {});
    await rotateData.postKey("user-1", {});
    expect(result.api.postUserApiKey).toHaveBeenCalled();
    expect(result.api.postUserRotateApiKey).toHaveBeenCalled();
    expect(rotateData.apiKeyDescription).toBe("apiKeyRotateDesc");
  });
});

describe("ApiKeyDialog", () => {
  it("verifies the user and reveals OAuth credentials", async () => {
    const postKey = jest.fn().mockResolvedValue({ apiKey: "top-secret" });
    const data = {
      keyType: "user",
      entityId: "user-1",
      postKey,
      scope: "api",
      grantType: "client_credentials",
      apiKeyTitle: "apiKey",
      apiKeyWarning: "warning",
      apiKeyDescription: "description",
    };
    const wrapper = dialog(<ApiKeyDialog />, data);
    const result = renderWithServices(wrapper.ui);
    const input = await screen.findByLabelText(/masterPass/);
    fireEvent.change(input, { target: { value: "password" } });
    fireEvent.click(button("viewApiKey"));
    expect(await screen.findByText("top-secret")).toBeTruthy();
    expect(result.userVerification.buildRequest).toHaveBeenCalled();
    expect(postKey).toHaveBeenCalledWith("user-1", { masterPasswordHash: "hash" });
  });

  it("keeps the Angular quirk where an empty verification still reaches the API", async () => {
    const postKey = jest.fn();
    const wrapper = dialog(<ApiKeyDialog />, {
      keyType: "user",
      entityId: "user-1",
      postKey,
      scope: "api",
      grantType: "client_credentials",
      apiKeyTitle: "apiKey",
      apiKeyWarning: "warning",
      apiKeyDescription: "description",
    });
    renderWithServices(wrapper.ui);
    await screen.findByLabelText(/masterPass/);
    fireEvent.click(button("viewApiKey"));
    await waitFor(() => expect(postKey).toHaveBeenCalled());
  });

  it("uses the rotate action and reveals its response", async () => {
    const wrapper = dialog(<ApiKeyDialog />, {
      keyType: "user",
      isRotation: true,
      entityId: "user-1",
      postKey: jest.fn().mockResolvedValue({ apiKey: "rotated-secret" }),
      scope: "api",
      grantType: "client_credentials",
      apiKeyTitle: "apiKey",
      apiKeyWarning: "warning",
      apiKeyDescription: "description",
    });
    renderWithServices(wrapper.ui);
    fireEvent.change(await screen.findByLabelText(/masterPass/), {
      target: { value: "password" },
    });
    fireEvent.click(button("rotateApiKey"));
    expect(await screen.findByText("rotated-secret")).toBeTruthy();
  });
});

describe("ChangeKdf", () => {
  it("loads the stored PBKDF2 configuration and both compliant algorithms", async () => {
    renderWithServices(<ChangeKdf />);
    expect(await screen.findByDisplayValue("600000")).toBeTruthy();
    fireEvent.keyDown(document.querySelector('input[role="combobox"]')!, { key: "Enter" });
    expect(await screen.findByText("Argon2id")).toBeTruthy();
  });

  it("does not offer Argon2id when the SDK cipher suite rejects it", async () => {
    renderWithServices(
      <ChangeKdf />,
      createServices({ kdfCompliant: (kdf: object) => "pBKDF2" in kdf }),
    );
    await screen.findByDisplayValue("600000");
    fireEvent.keyDown(document.querySelector('input[role="combobox"]')!, { key: "Enter" });
    expect(screen.queryByText("Argon2id")).toBeNull();
  });

  it("loads an Argon2 configuration and its three controls", async () => {
    renderWithServices(<ChangeKdf />, createServices({ kdfConfig: new Argon2KdfConfig(3, 64, 4) }));
    expect(await screen.findByDisplayValue("3")).toBeTruthy();
    expect(screen.getByDisplayValue("64")).toBeTruthy();
    expect(screen.getByDisplayValue("4")).toBeTruthy();
  });

  it("rejects an out-of-range iteration count instead of opening confirmation", async () => {
    const result = renderWithServices(<ChangeKdf />);
    const input = await screen.findByDisplayValue("600000");
    fireEvent.change(input, { target: { value: "1" } });
    fireEvent.click(button("updateEncryptionSettings"));
    await act(async () => undefined);
    expect(result.dialogs.open).not.toHaveBeenCalled();
  });

  it("switches to Argon2 defaults and submits that configuration", async () => {
    const result = renderWithServices(<ChangeKdf />);
    await screen.findByDisplayValue("600000");
    fireEvent.keyDown(document.querySelector('input[role="combobox"]')!, { key: "Enter" });
    fireEvent.click((await screen.findByText("Argon2id")).closest('[role="option"]')!);
    expect(await screen.findByDisplayValue("32")).toBeTruthy();
    expect(screen.getByDisplayValue("6")).toBeTruthy();
    expect(screen.getByDisplayValue("4")).toBeTruthy();
    fireEvent.click(button("updateEncryptionSettings"));
    await waitFor(() => expect(result.dialogs.open).toHaveBeenCalled());
    expect(result.dialogs.open.mock.calls[0][1].data.kdfConfig).toMatchObject({
      iterations: 6,
      memory: 32,
      parallelism: 4,
    });
  });

  it("switches from Argon2 back to PBKDF2 defaults", async () => {
    renderWithServices(<ChangeKdf />, createServices({ kdfConfig: new Argon2KdfConfig(3, 64, 4) }));
    await screen.findByDisplayValue("64");
    fireEvent.keyDown(document.querySelector('input[role="combobox"]')!, { key: "Enter" });
    fireEvent.click((await screen.findByText("PBKDF2 SHA-256")).closest('[role="option"]')!);
    expect(await screen.findByDisplayValue("600000")).toBeTruthy();
    expect(screen.queryByDisplayValue("64")).toBeNull();
  });

  it.each([
    ["memory", "32"],
    ["iterations", "6"],
    ["parallelism", "4"],
  ])("rejects invalid Argon2 %s", async (_field, currentValue) => {
    const result = renderWithServices(
      <ChangeKdf />,
      createServices({ kdfConfig: new Argon2KdfConfig(6, 32, 4) }),
    );
    const input = await screen.findByDisplayValue(currentValue);
    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.click(button("updateEncryptionSettings"));
    await act(async () => undefined);
    expect(result.dialogs.open).not.toHaveBeenCalled();
  });
});

describe("ChangeKdfConfirmationDialog", () => {
  it("does not update an empty form", async () => {
    const wrapper = dialog(<ChangeKdfConfirmationDialog />, {
      kdfConfig: new PBKDF2KdfConfig(600_001),
    });
    const result = renderWithServices(wrapper.ui);
    fireEvent.click(button("updateSettings"));
    await act(async () => undefined);
    expect(result.changeKdf).not.toHaveBeenCalled();
    expect(wrapper.close).not.toHaveBeenCalled();
  });

  it("updates the SDK KDF, shows success, and closes", async () => {
    const config = new PBKDF2KdfConfig(600_001);
    const wrapper = dialog(<ChangeKdfConfirmationDialog />, { kdfConfig: config });
    const result = renderWithServices(wrapper.ui);
    fireEvent.change(await screen.findByLabelText(/^masterPass/), {
      target: { value: "password" },
    });
    fireEvent.click(button("updateSettings"));
    await waitFor(() =>
      expect(result.changeKdf).toHaveBeenCalledWith("password", config.toSdkConfig()),
    );
    expect(result.toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "encKeySettingsChanged",
    });
    expect(wrapper.close).toHaveBeenCalled();
  });
});

describe("KeyRotationDialog", () => {
  it("requires and forwards the master password, then closes on success", async () => {
    const wrapper = dialog(<KeyRotationDialog />);
    const result = renderWithServices(wrapper.ui);
    const input = await screen.findByLabelText(/^masterPass/);
    fireEvent.click(button("rotateKey"));
    expect(result.rotation.rotateKeys).not.toHaveBeenCalled();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    fireEvent.change(input, { target: { value: "password" } });
    fireEvent.click(button("rotateKey"));
    await waitFor(() =>
      expect(result.rotation.rotateKeys).toHaveBeenCalledWith("password", "user-1"),
    );
    expect(wrapper.close).toHaveBeenCalled();
    expect(wrapper.ref.disableClose).toBe(false);
    expect(wrapper.disableCloseValues).toEqual([true, false]);
  });

  it("rotates a Key Connector user without a password", async () => {
    const wrapper = dialog(<KeyRotationDialog />);
    const result = renderWithServices(
      wrapper.ui,
      createServices({
        hasMasterPassword: false,
        usesKeyConnector: true,
        managingOrganization: {},
      }),
    );
    await waitFor(() => expect(screen.queryByLabelText(/^masterPass/)).toBeNull());
    fireEvent.click(button("rotateKey"));
    await waitFor(() =>
      expect(result.rotation.rotateKeysForKeyConnector).toHaveBeenCalledWith("user-1"),
    );
  });

  it("rotates a TDE user without a password", async () => {
    const wrapper = dialog(<KeyRotationDialog />);
    const result = renderWithServices(
      wrapper.ui,
      createServices({ hasMasterPassword: false, hasTde: true }),
    );
    await waitFor(() => expect(screen.queryByLabelText(/^masterPass/)).toBeNull());
    fireEvent.click(button("rotateKey"));
    await waitFor(() => expect(result.rotation.rotateKeysForTDE).toHaveBeenCalledWith("user-1"));
  });

  it("stays loading and performs no action when no supported encryption type resolves", async () => {
    const wrapper = dialog(<KeyRotationDialog />);
    const result = renderWithServices(
      wrapper.ui,
      createServices({ hasMasterPassword: false, useSdkRotation: true }),
    );
    await waitFor(() => expect(screen.queryByLabelText(/^masterPass/)).toBeNull());
    fireEvent.click(button("rotateKey"));
    await act(async () => undefined);
    expect(result.rotation.hasLegacyCipherAttachments).not.toHaveBeenCalled();
  });

  it("keeps the dialog open when rotation returns false", async () => {
    const wrapper = dialog(<KeyRotationDialog />);
    const result = createServices();
    result.rotation.rotateKeys.mockResolvedValue(false);
    renderWithServices(wrapper.ui, result);
    fireEvent.change(await screen.findByLabelText(/^masterPass/), {
      target: { value: "password" },
    });
    fireEvent.click(button("rotateKey"));
    await waitFor(() => expect(result.rotation.rotateKeys).toHaveBeenCalled());
    expect(wrapper.close).not.toHaveBeenCalled();
  });

  it("closes and warns instead of rotating when legacy attachments exist", async () => {
    const wrapper = dialog(<KeyRotationDialog />);
    const result = createServices();
    result.rotation.hasLegacyCipherAttachments.mockResolvedValue(true);
    renderWithServices(wrapper.ui, result);
    fireEvent.change(await screen.findByLabelText(/^masterPass/), {
      target: { value: "password" },
    });
    fireEvent.click(button("rotateKey"));
    await waitFor(() => expect(result.dialogs.openSimpleDialog).toHaveBeenCalled());
    expect(result.rotation.rotateKeys).not.toHaveBeenCalled();
    expect(wrapper.close).toHaveBeenCalled();
  });

  it("opens attachment help when Learn more is accepted", async () => {
    const wrapper = dialog(<KeyRotationDialog />);
    const result = createServices();
    result.rotation.hasLegacyCipherAttachments.mockResolvedValue(true);
    result.dialogs.openSimpleDialog.mockResolvedValue(true);
    renderWithServices(wrapper.ui, result);
    fireEvent.change(await screen.findByLabelText(/^masterPass/), {
      target: { value: "password" },
    });
    fireEvent.click(button("rotateKey"));
    await waitFor(() =>
      expect(result.platform.launchUri).toHaveBeenCalledWith(
        "https://bitwarden.com/help/attachments/#fixing-old-attachments",
      ),
    );
  });

  it("logs and presents rotation errors while keeping the dialog open", async () => {
    const wrapper = dialog(<KeyRotationDialog />);
    const result = createServices();
    const error = new Error("rotation failed");
    result.rotation.rotateKeys.mockRejectedValue(error);
    renderWithServices(wrapper.ui, result);
    fireEvent.change(await screen.findByLabelText(/^masterPass/), {
      target: { value: "password" },
    });
    fireEvent.click(button("rotateKey"));
    await waitFor(() => expect(result.log.error).toHaveBeenCalledWith(error));
    expect(result.validation.showError).toHaveBeenCalledWith(error);
    expect(wrapper.close).not.toHaveBeenCalled();
    expect(wrapper.ref.disableClose).toBe(false);
  });

  it.each([
    [
      "Key Connector",
      { hasMasterPassword: false, usesKeyConnector: true, managingOrganization: {} },
      "rotateKeysForKeyConnector",
    ],
    ["TDE", { hasMasterPassword: false, hasTde: true }, "rotateKeysForTDE"],
  ] as const)("handles %s rotation errors", async (_name, options, method) => {
    const wrapper = dialog(<KeyRotationDialog />);
    const result = createServices(options);
    const error = new Error("rotation failed");
    result.rotation[method].mockRejectedValue(error);
    renderWithServices(wrapper.ui, result);
    await waitFor(() => expect(screen.queryByLabelText(/^masterPass/)).toBeNull());
    fireEvent.click(button("rotateKey"));
    await waitFor(() => expect(result.log.error).toHaveBeenCalledWith(error));
    expect(result.validation.showError).toHaveBeenCalledWith(error);
    expect(wrapper.close).not.toHaveBeenCalled();
  });
});
