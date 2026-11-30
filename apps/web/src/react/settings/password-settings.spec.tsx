import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ReactElement } from "react";
import { BehaviorSubject, map, of } from "rxjs";

import { UserDecryptionOptionsServiceAbstraction } from "@bitwarden/auth/common";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { WebAuthnLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/webauthn/webauthn-login.service.abstraction";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { WebauthnLoginAdminService } from "../../app/auth/core";
import { WebauthnLoginCredentialPrfStatus } from "../../app/auth/core/enums/webauthn-login-credential-prf-status.enum";
import {
  CreateCredentialDialog,
  DeleteCredentialDialog,
  EnableEncryptionDialog,
  PasswordSettingsPage,
  WebauthnLoginSettings,
} from "./password-settings";

// The change-password form has its own spec; this page only hosts it.
jest.mock("../auth/change-password", () => ({
  ChangePasswordPage: () => <div>change-password-form</div>,
}));

jest.mock("../auth/user-verification-form-input", () => ({
  UserVerificationFormInput: ({
    onChange,
    onPasteSubmit,
  }: {
    onChange: (value: { type: number; secret: string }) => void;
    onPasteSubmit?: () => void;
  }) => (
    <>
      <label htmlFor="verification">verification</label>
      <input
        id="verification"
        onChange={(event) => onChange({ type: 0, secret: event.currentTarget.value })}
      />
      <button type="button" onClick={onPasteSubmit}>
        paste-submit
      </button>
    </>
  ),
}));

const t = (key: string, ...args: unknown[]) =>
  [key, ...args.filter((arg) => arg != null && arg !== "")].join(":");

function createTestContext({
  credentials = [] as { id: string; name: string; prfStatus: WebauthnLoginCredentialPrfStatus }[],
  requireSso = false,
  hasMasterPassword = true,
} = {}) {
  const credentials$ = new BehaviorSubject(credentials);
  const loading$ = new BehaviorSubject(false);
  const pending = {
    supportsPrf: false,
    createOptions: {},
    deviceResponse: {},
    prfResult: undefined,
  };
  const webauthn = {
    loading$,
    getCredentials$: jest.fn(() => credentials$.asObservable()),
    getCredential$: jest.fn((id: string) =>
      credentials$.pipe(map((items) => items.find((item) => item.id === id))),
    ),
    getCredentialAttestationOptions: jest.fn().mockResolvedValue({ token: "create" }),
    createCredential: jest.fn().mockResolvedValue(pending),
    createKeySet: jest.fn().mockResolvedValue({ key: true }),
    saveCredential: jest.fn().mockResolvedValue(undefined),
    deleteCredential: jest.fn().mockResolvedValue(undefined),
    getCredentialAssertOptions: jest.fn().mockResolvedValue({ token: "assert" }),
    enableCredentialEncryption: jest.fn().mockResolvedValue(undefined),
  };
  const dialogs = { open: jest.fn() };
  const toast = { showToast: jest.fn() };
  const log = { error: jest.fn() };
  const login = { assertCredential: jest.fn().mockResolvedValue({ prfKey: {} }) };
  const services = new Map<unknown, unknown>([
    [I18nService, { t }],
    [AccountService, { activeAccount$: of({ id: "user-1", email: "j@example.com" }) }],
    [PolicyService, { policyAppliesToUser$: jest.fn(() => of(requireSso)) }],
    [WebauthnLoginAdminService, webauthn],
    [WebAuthnLoginServiceAbstraction, login],
    [DialogService, dialogs],
    [ToastService, toast],
    [LogService, log],
    [
      UserDecryptionOptionsServiceAbstraction,
      { hasMasterPasswordById$: jest.fn(() => of(hasMasterPassword)) },
    ],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  const navigate = jest.fn().mockResolvedValue(true);
  return {
    locator,
    navigate,
    webauthn,
    dialogs,
    toast,
    log,
    login,
    credentials$,
    loading$,
    pending,
  };
}

function renderWithContext(ui: ReactElement, context = createTestContext()) {
  render(
    <ServicesProvider locator={context.locator}>
      <NavigationProvider
        navigation={{ navigate: context.navigate, params$: of({}), queryParams$: of({}) }}
      >
        {ui}
      </NavigationProvider>
    </ServicesProvider>,
  );
  return context;
}

function inDialog(ui: ReactElement, data?: unknown) {
  const close = jest.fn().mockResolvedValue({ closed: true });
  const disableCloseValues: boolean[] = [];
  const ref = {
    close,
    disableClose: false,
    isDrawer: false,
    ariaModal: true,
    setDisableClose(value: boolean) {
      this.disableClose = value;
      disableCloseValues.push(value);
    },
  };
  return {
    close,
    disableCloseValues,
    ui: (
      <DialogScope dialogRef={ref as never} data={data}>
        {ui}
      </DialogScope>
    ),
  };
}

function click(label: string) {
  const button = screen.getByText(label).closest("button");
  if (!button) throw new Error(`Button not found: ${label}`);
  fireEvent.click(button);
}

describe("WebauthnLoginSettings", () => {
  it("renders each PRF state and opens the matching dialogs", async () => {
    const context = createTestContext({
      credentials: [
        { id: "enabled", name: "Phone", prfStatus: WebauthnLoginCredentialPrfStatus.Enabled },
        { id: "supported", name: "Key", prfStatus: WebauthnLoginCredentialPrfStatus.Supported },
        { id: "unsupported", name: "Old", prfStatus: WebauthnLoginCredentialPrfStatus.Unsupported },
      ],
    });
    renderWithContext(<WebauthnLoginSettings />, context);
    expect(await screen.findByText("usedForEncryption")).toBeTruthy();
    expect(screen.getByText("encryptionNotSupported")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("enablePasskeyEncryption Key"));
    fireEvent.click(screen.getByLabelText("remove Phone"));
    click("newPasskey");
    expect(context.dialogs.open).toHaveBeenNthCalledWith(1, EnableEncryptionDialog, {
      data: { credentialId: "supported" },
    });
    expect(context.dialogs.open).toHaveBeenNthCalledWith(2, DeleteCredentialDialog, {
      data: { credentialId: "enabled" },
    });
    expect(context.dialogs.open).toHaveBeenNthCalledWith(3, CreateCredentialDialog);
  });

  it("hides creation under Require SSO and reports the five-key limit", async () => {
    const credentials = Array.from({ length: 5 }, (_, index) => ({
      id: String(index),
      name: `Key ${index}`,
      prfStatus: WebauthnLoginCredentialPrfStatus.Unsupported,
    }));
    renderWithContext(
      <WebauthnLoginSettings />,
      createTestContext({ credentials, requireSso: true }),
    );
    expect(await screen.findByText("off - ssoLoginIsRequired")).toBeTruthy();
    expect(screen.getByTestId("passkey-limit-reached")).toBeTruthy();
    expect(screen.queryByTestId("passkey-new-button")).toBeNull();
  });
});

describe("credential dialogs", () => {
  it("does not request creation options for an empty verification", async () => {
    const wrapper = inDialog(<CreateCredentialDialog />);
    const context = renderWithContext(wrapper.ui);
    click("continue");
    await waitFor(() =>
      expect(context.webauthn.getCredentialAttestationOptions).not.toHaveBeenCalled(),
    );
  });

  it("creates, names, and saves a passkey", async () => {
    const wrapper = inDialog(<CreateCredentialDialog />);
    const context = renderWithContext(wrapper.ui);
    fireEvent.change(screen.getByLabelText("verification"), { target: { value: "secret" } });
    click("continue");
    expect(await screen.findByText("passkeySuccessfullyCreated")).toBeTruthy();
    fireEvent.change(screen.getByTestId("create-passkey-name-input"), {
      target: { value: "My passkey" },
    });
    click("enable");
    await waitFor(() => expect(context.webauthn.saveCredential).toHaveBeenCalled());
    expect(context.webauthn.getCredentialAttestationOptions).toHaveBeenCalledWith({
      type: 0,
      secret: "secret",
    });
    expect(context.webauthn.saveCredential).toHaveBeenCalledWith(
      "My passkey",
      context.pending,
      undefined,
    );
    expect(context.toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "loginWithPasskeyEnabled",
    });
    expect(wrapper.close).toHaveBeenCalledWith(0);
    expect(wrapper.disableCloseValues).toEqual([true, false, true, false]);
  });

  it("shows retry after browser credential creation fails", async () => {
    const wrapper = inDialog(<CreateCredentialDialog />);
    const context = createTestContext();
    context.webauthn.createCredential
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(context.pending);
    renderWithContext(wrapper.ui, context);
    fireEvent.change(screen.getByLabelText("verification"), { target: { value: "secret" } });
    click("continue");
    expect(await screen.findByText("errorCreatingPasskey")).toBeTruthy();
    click("tryAgain");
    expect(await screen.findByText("passkeySuccessfullyCreated")).toBeTruthy();
    expect(context.webauthn.createCredential).toHaveBeenCalledTimes(2);
  });

  it("blocks resubmission while the key-set error is shown", async () => {
    const wrapper = inDialog(<CreateCredentialDialog />);
    const context = createTestContext();
    context.pending.supportsPrf = true;
    context.webauthn.createKeySet.mockResolvedValue(undefined);
    renderWithContext(wrapper.ui, context);
    fireEvent.change(screen.getByLabelText("verification"), { target: { value: "secret" } });
    click("continue");
    expect(await screen.findByText("passkeySuccessfullyCreated")).toBeTruthy();
    click("enable");
    await waitFor(() => expect(context.webauthn.createKeySet).toHaveBeenCalledTimes(1));
    click("enable");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(context.webauthn.createKeySet).toHaveBeenCalledTimes(1);
    expect(context.webauthn.saveCredential).not.toHaveBeenCalled();
  });

  it("deletes the selected credential and closes", async () => {
    const context = createTestContext({
      credentials: [
        { id: "key-1", name: "Phone", prfStatus: WebauthnLoginCredentialPrfStatus.Enabled },
      ],
    });
    const wrapper = inDialog(<DeleteCredentialDialog />, { credentialId: "key-1" });
    renderWithContext(wrapper.ui, context);
    fireEvent.change(await screen.findByLabelText("verification"), { target: { value: "secret" } });
    click("remove");
    await waitFor(() =>
      expect(context.webauthn.deleteCredential).toHaveBeenCalledWith("key-1", {
        type: 0,
        secret: "secret",
      }),
    );
    expect(context.toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "passkeyRemoved",
    });
    expect(wrapper.close).toHaveBeenCalled();
  });

  it("asserts a passkey and enables encryption", async () => {
    const context = createTestContext({
      credentials: [
        { id: "key-1", name: "Phone", prfStatus: WebauthnLoginCredentialPrfStatus.Supported },
      ],
    });
    const wrapper = inDialog(<EnableEncryptionDialog />, { credentialId: "key-1" });
    renderWithContext(wrapper.ui, context);
    fireEvent.change(await screen.findByLabelText("verification"), { target: { value: "secret" } });
    click("submit");
    await waitFor(() =>
      expect(context.login.assertCredential).toHaveBeenCalledWith({ token: "assert" }),
    );
    expect(context.webauthn.enableCredentialEncryption).toHaveBeenCalledWith(
      { prfKey: {} },
      "user-1",
    );
    expect(wrapper.close).toHaveBeenCalled();
  });
});

describe("PasswordSettingsPage", () => {
  it("redirects passwordless users to two-factor settings", async () => {
    const context = renderWithContext(
      <PasswordSettingsPage />,
      createTestContext({ hasMasterPassword: false }),
    );
    await waitFor(() =>
      expect(context.navigate).toHaveBeenCalledWith("/settings/security/two-factor"),
    );
  });
});
