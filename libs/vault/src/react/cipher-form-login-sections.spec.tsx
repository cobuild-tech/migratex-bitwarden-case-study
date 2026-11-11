import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { of, Subject } from "rxjs";

import { AuditService } from "@bitwarden/common/abstractions/audit.service";
import { AutofillSettingsServiceAbstraction } from "@bitwarden/common/autofill/services/autofill-settings.service";
import { DomainSettingsService } from "@bitwarden/common/autofill/services/domain-settings.service";
import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { ClientType, DeviceType } from "@bitwarden/common/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { UriMatchStrategy } from "@bitwarden/common/models/domain/domain-service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { Fido2CredentialView } from "@bitwarden/common/vault/models/view/fido2-credential.view";
import { LoginUriView } from "@bitwarden/common/vault/models/view/login-uri.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";
import { DialogService, ToastService } from "@bitwarden/react-components";

import type { CipherFormConfig } from "../cipher-form/abstractions/cipher-form-config.service";
import { CipherFormGenerationService } from "../cipher-form/abstractions/cipher-form-generation.service";
import { TotpCaptureService } from "../cipher-form/abstractions/totp-capture.service";

import {
  autofillOnPageLoadOptions,
  initialAutofillValue,
  initialLoginValue,
  patchAutofillOptions,
  patchLoginDetails,
  uriLabel,
  uriMatchHints,
  uriMatchOptions,
} from "./cipher-form-login-data";
import {
  AdvancedUriOptionDialog,
  AutofillOptionsSection,
  DeletePasskeyDialog,
  LoginDetailsSection,
  UriOption,
} from "./cipher-form-login-sections";
import { CipherFormContainer, CipherFormProvider } from "./cipher-form-store";
import { renderBuiltInTypeSection } from "./cipher-form-type-sections";
import { buttonNamed, buttonsNamed, renderWithServices } from "./spec-kit";

const t = (key: string, ...args: unknown[]) => {
  const values = args.filter((a) => a !== undefined);
  return values.length ? `${key}:${values.join(",")}` : key;
};

function loginCipher(login: Partial<LoginView> = {}, extra: Partial<CipherView> = {}) {
  const cipher = new CipherView();
  cipher.id = "c1";
  cipher.viewPassword = true;
  cipher.login = Object.assign(new LoginView(), login);
  return Object.assign(cipher, extra);
}

type Options = {
  prefill?: CipherView | null;
  original?: CipherView | null;
  config?: Partial<CipherFormConfig>;
  formDisabled?: boolean;
  cached?: boolean;
  website?: string | null;
  totpCapture?: TotpCaptureService | null;
  clientType?: ClientType;
  device?: DeviceType;
  autofillOnPageLoad?: boolean;
  autofillDefault?: boolean;
  defaultMatch?: number;
  flags?: Record<string, boolean>;
  dialogResult?: unknown;
};

function setup(element: JSX.Element, options: Options = {}) {
  const patchCipher = jest.fn();
  const container = {
    config: { mode: "add", ...options.config } as CipherFormConfig,
    originalCipherView: options.original ?? null,
    website: options.website ?? null,
    patchCipher,
    getInitialCipherView: () => options.prefill ?? null,
    initializedWithCachedCipher: () => options.cached ?? false,
    formDisabled: options.formDisabled ?? false,
    disableFormFields: jest.fn(),
    enableFormFields: jest.fn(),
    setInvalidCount: jest.fn(),
    touchAllVersion: 0,
  } satisfies CipherFormContainer;
  const lastPatched = (base?: CipherView) => {
    const fn = patchCipher.mock.lastCall?.[0] as (c: CipherView) => CipherView;
    return fn(base ?? loginCipher());
  };
  const generation = mock<CipherFormGenerationService>();
  const audit = mock<AuditService>();
  const toast = { showToast: jest.fn() };
  const events = mock<EventCollectionService>();
  const dialogClosed = new Subject<unknown>();
  const dialogs = {
    open: jest.fn(() => ({ closed: dialogClosed.asObservable() })),
    openSimpleDialog: jest.fn(),
  };
  const platform = {
    getClientType: () => options.clientType ?? ClientType.Web,
    getDevice: () => options.device ?? DeviceType.ChromeBrowser,
    launchUri: jest.fn(),
    copyToClipboard: jest.fn(),
    isDev: () => false,
  };
  const configService = {
    getFeatureFlag$: (flag: string) => of(options.flags?.[flag] ?? false),
  };
  const services: Array<[unknown, unknown]> = [
    [CipherFormGenerationService, generation],
    [AuditService, audit],
    [ToastService, toast],
    [EventCollectionService, events],
    [DialogService, dialogs],
    [PlatformUtilsService, platform],
    [ConfigService, configService],
    [
      DomainSettingsService,
      { resolvedDefaultUriMatchStrategy$: of(options.defaultMatch ?? UriMatchStrategy.Domain) },
    ],
    [
      AutofillSettingsServiceAbstraction,
      {
        autofillOnPageLoad$: of(options.autofillOnPageLoad ?? false),
        autofillOnPageLoadDefault$: of(options.autofillDefault ?? false),
      },
    ],
  ];
  if (options.totpCapture) {
    services.push([TotpCaptureService, options.totpCapture]);
  }
  const utils = renderWithServices(
    <CipherFormProvider container={container}>{element}</CipherFormProvider>,
    services,
  );
  return {
    container,
    patchCipher,
    lastPatched,
    generation,
    audit,
    toast,
    events,
    dialogs,
    dialogClosed,
    platform,
    utils,
  };
}

const field = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`)!;
const type = (el: HTMLInputElement, value: string) => fireEvent.change(el, { target: { value } });
const testId = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const uriInputs = () => Array.from(document.querySelectorAll<HTMLInputElement>("[data-uri-input]"));

// ---------------------------------------------------------------------------------------------

describe("login data", () => {
  it("initializes from an existing login with initialValues taking precedence", () => {
    const prefill = loginCipher({ username: "u", password: "p", totp: "t" });
    expect(
      initialLoginValue(
        { mode: "edit", initialValues: { username: "iu", password: "ip" } } as CipherFormConfig,
        prefill,
      ).value,
    ).toEqual({ username: "iu", password: "ip", totp: "t" });
    expect(initialLoginValue({ mode: "edit" } as CipherFormConfig, prefill).value).toEqual({
      username: "u",
      password: "p",
      totp: "t",
    });
  });

  it("drops passkeys when cloning", () => {
    const fido = [new Fido2CredentialView()];
    const prefill = loginCipher({ fido2Credentials: fido });
    expect(initialLoginValue({ mode: "edit" } as CipherFormConfig, prefill).fido2Credentials).toBe(
      fido,
    );
    expect(
      initialLoginValue({ mode: "clone" } as CipherFormConfig, prefill).fido2Credentials,
    ).toBeUndefined();
  });

  it("uses `||` for a new cipher's initial values", () => {
    expect(
      initialLoginValue({ mode: "add", initialValues: { username: "" } } as CipherFormConfig, null)
        .value,
    ).toEqual({ username: "", password: "", totp: "" });
  });

  it("trims the TOTP when patching", () => {
    const cipher = patchLoginDetails(loginCipher(), {
      username: "a",
      password: "b",
      totp: "  k  ",
    });
    expect(cipher.login.totp).toBe("k");
  });

  it("builds autofill values from an existing login and initial loginUri", () => {
    const uri = Object.assign(new LoginUriView(), { uri: "https://a.com", match: 1 });
    const prefill = loginCipher({ uris: [uri], autofillOnPageLoad: true });
    const config = { initialValues: { loginUri: "https://b.com" } } as CipherFormConfig;
    expect(initialAutofillValue(config, prefill, false)).toEqual({
      uris: [
        { uri: "https://a.com", matchDetection: 1 },
        { uri: "https://b.com", matchDetection: null },
      ],
      autofillOnPageLoad: true,
    });
    // Cached: no initial URI.
    expect(initialAutofillValue(config, prefill, true).uris).toHaveLength(1);
    // Duplicate: not added again.
    const dup = { initialValues: { loginUri: "https://a.com" } } as CipherFormConfig;
    expect(initialAutofillValue(dup, prefill, false).uris).toHaveLength(1);
  });

  it("patches URIs with `?? null` match only on reorder", () => {
    const value = { uris: [{ uri: "x", matchDetection: undefined }], autofillOnPageLoad: true };
    const raw = patchAutofillOptions(loginCipher(), value);
    expect(raw.login.uris[0].match).toBeUndefined();
    expect(raw.login.autofillOnPageLoad).toBe(true);
    const reordered = patchAutofillOptions(loginCipher({ autofillOnPageLoad: false }), value, true);
    expect(reordered.login.uris[0].match).toBeNull();
    expect(reordered.login.autofillOnPageLoad).toBe(false);
  });

  it("labels the default autofill option with the default value", () => {
    expect(autofillOnPageLoadOptions(t)[0].label).toBe("default");
    expect(autofillOnPageLoadOptions(t, true)[0].label).toBe("defaultLabelWithValue:yes");
  });

  it("labels the default match option unless the default is null", () => {
    expect(uriMatchOptions(t, null)[0].label).toBe("default");
    expect(uriMatchOptions(t, UriMatchStrategy.Domain)[0].label).toBe(
      "defaultLabelWithValue:baseDomain",
    );
    expect(uriMatchOptions(t, UriMatchStrategy.Exact)[0].label).toBe("defaultLabelWithValue:exact");
  });

  it.each([
    ["https://a.com", 0, false, "websiteUri"],
    ["https://a.com", 1, false, "websiteUriCount:2"],
    ["desktopapp://x", 0, false, "websiteUri"],
    ["desktopapp://x", 2, false, "websiteUriCount:3"],
    ["desktopapp://x", 0, true, "appUri"],
    ["desktopapp://x", 1, true, "appUriCount:2"],
  ])("uriLabel(%s, %i, %s) is %s", (uri, index, app, expected) => {
    expect(uriLabel(t, uri, index, app)).toBe(expected);
  });

  it("adds the advanced warning to the match hints", () => {
    expect(uriMatchHints(null)).toEqual(["uriMatchDefaultStrategyHint"]);
    expect(uriMatchHints(UriMatchStrategy.StartsWith)).toEqual([
      "uriMatchDefaultStrategyHint",
      "startsWithAdvancedOptionWarning",
    ]);
  });
});

// ---------------------------------------------------------------------------------------------

describe("LoginDetailsSection", () => {
  const editOriginal = loginCipher(
    { username: "orig-user", password: "orig-pass", totp: "orig-totp" },
    { organizationId: "org1" as never },
  );
  const editConfig = { mode: "edit", originalCipher: { id: "c1", organizationId: "org1" } } as
    Partial<CipherFormConfig> | undefined;

  it("patches changes to the cipher form container", () => {
    const { lastPatched } = setup(<LoginDetailsSection />);
    type(field("loginUsername"), "new-user");
    type(field("loginPassword"), "new-pass");
    type(field("loginTotp"), " totp ");
    const login = lastPatched().login;
    expect(login.username).toBe("new-user");
    expect(login.password).toBe("new-pass");
    expect(login.totp).toBe("totp");
  });

  it("patches on init and renders the autofill options", () => {
    const { patchCipher } = setup(<LoginDetailsSection />);
    expect(patchCipher).toHaveBeenCalled();
    expect(screen.getByText("autofillOptions")).toBeTruthy();
  });

  it("disables the form in partial-edit mode", () => {
    setup(<LoginDetailsSection />, {
      prefill: editOriginal,
      original: editOriginal,
      config: { mode: "partial-edit" },
    });
    expect(field("loginUsername").disabled).toBe(true);
    expect(field("loginPassword").disabled).toBe(true);
    expect(field("loginTotp").disabled).toBe(true);
  });

  it("initializes with original cipher view values", () => {
    setup(<LoginDetailsSection />, {
      prefill: editOriginal,
      original: editOriginal,
      config: editConfig,
    });
    expect(field("loginUsername").value).toBe("orig-user");
    expect(field("loginPassword").value).toBe("orig-pass");
    expect(field("loginTotp").value).toBe("orig-totp");
  });

  it("initializes with initialValues that override original values", () => {
    setup(<LoginDetailsSection />, {
      prefill: editOriginal,
      original: editOriginal,
      config: { ...editConfig, initialValues: { username: "iu", password: "ip" } },
    });
    expect(field("loginUsername").value).toBe("iu");
    expect(field("loginPassword").value).toBe("ip");
  });

  describe("viewHiddenFields", () => {
    const hidden = loginCipher(
      { username: "u", password: "secret", totp: "seed" },
      { viewPassword: false },
    );

    it("disables password and TOTP and keeps their values when passwords are hidden", () => {
      const { lastPatched } = setup(<LoginDetailsSection />, {
        prefill: hidden,
        original: hidden,
        config: editConfig,
      });
      expect(field("loginUsername").disabled).toBe(false);
      expect(field("loginPassword").disabled).toBe(true);
      expect(field("loginTotp").disabled).toBe(true);
      expect(lastPatched().login.password).toBe("secret");
      expect(testId("toggle-password-visibility")).toBeNull();
      expect(testId("toggle-totp-visibility")).toBeNull();
    });

    it("shows the toggles for a new cipher", () => {
      setup(<LoginDetailsSection />);
      expect(testId("toggle-password-visibility")).not.toBeNull();
      expect(testId("toggle-totp-visibility")).not.toBeNull();
    });
  });

  describe("username", () => {
    it("shows the generate button only when editable", () => {
      setup(<LoginDetailsSection />);
      expect(testId("generate-username-button")).not.toBeNull();
    });

    it("hides the generate button when the form is disabled", () => {
      setup(<LoginDetailsSection />, { formDisabled: true });
      expect(testId("generate-username-button")).toBeNull();
    });

    it("generates a username with the website", async () => {
      const { generation } = setup(<LoginDetailsSection />, { website: "https://a.com" });
      generation.generateUsername.mockResolvedValue("generated");
      fireEvent.click(testId("generate-username-button")!);
      await waitFor(() => expect(field("loginUsername").value).toBe("generated"));
      expect(generation.generateUsername).toHaveBeenCalledWith("https://a.com");
    });

    it("keeps the username when generation returns null", async () => {
      const { generation } = setup(<LoginDetailsSection />);
      type(field("loginUsername"), "keep");
      generation.generateUsername.mockResolvedValue(null);
      fireEvent.click(testId("generate-username-button")!);
      await waitFor(() => expect(generation.generateUsername).toHaveBeenCalled());
      expect(field("loginUsername").value).toBe("keep");
    });
  });

  describe("password", () => {
    it("logs the password-visible event in edit mode", async () => {
      const { events } = setup(<LoginDetailsSection />, {
        prefill: editOriginal,
        original: editOriginal,
        config: editConfig,
      });
      fireEvent.click(testId("toggle-password-visibility")!);
      await waitFor(() =>
        expect(events.collect).toHaveBeenCalledWith(
          EventType.Cipher_ClientToggledPasswordVisible,
          "c1",
          false,
          "org1",
        ),
      );
    });

    it("does not log in add mode", async () => {
      const { events } = setup(<LoginDetailsSection />);
      fireEvent.click(testId("toggle-password-visibility")!);
      await act(async () => {});
      expect(events.collect).not.toHaveBeenCalled();
    });

    it("logs the TOTP-visible event in edit mode", async () => {
      const { events } = setup(<LoginDetailsSection />, {
        prefill: editOriginal,
        original: editOriginal,
        config: editConfig,
      });
      fireEvent.click(testId("toggle-totp-visibility")!);
      await waitFor(() =>
        expect(events.collect).toHaveBeenCalledWith(
          EventType.Cipher_ClientToggledTOTPSeedVisible,
          "c1",
          false,
          "org1",
        ),
      );
    });

    it("generates a password and shows the generated hint", async () => {
      const { generation } = setup(<LoginDetailsSection />);
      expect(screen.getAllByText(/useGeneratorHelpTextPartOne/).length).toBeGreaterThan(0);
      generation.generatePassword.mockResolvedValue("gen-pass");
      fireEvent.click(testId("generate-password-button")!);
      await waitFor(() => expect(field("loginPassword").value).toBe("gen-pass"));
      expect(screen.getByText("securePasswordGenerated")).toBeTruthy();
    });

    it("keeps the password when generation returns null", async () => {
      const { generation } = setup(<LoginDetailsSection />);
      type(field("loginPassword"), "keep");
      generation.generatePassword.mockResolvedValue(null);
      fireEvent.click(testId("generate-password-button")!);
      await waitFor(() => expect(generation.generatePassword).toHaveBeenCalled());
      expect(field("loginPassword").value).toBe("keep");
    });

    it("hides generate and check when not editable", () => {
      setup(<LoginDetailsSection />, {
        prefill: editOriginal,
        original: editOriginal,
        config: { mode: "partial-edit" },
      });
      expect(testId("generate-password-button")).toBeNull();
      expect(testId("check-password-button")).toBeNull();
    });

    it("shows the check button only with a password", () => {
      setup(<LoginDetailsSection />);
      expect(testId("check-password-button")).toBeNull();
      type(field("loginPassword"), "x");
      expect(testId("check-password-button")).not.toBeNull();
    });

    it("warns when the password was exposed", async () => {
      const { audit, toast } = setup(<LoginDetailsSection />);
      audit.passwordLeaked.mockResolvedValue(3);
      type(field("loginPassword"), "x");
      fireEvent.click(testId("check-password-button")!);
      await waitFor(() =>
        expect(toast.showToast).toHaveBeenCalledWith({
          variant: "warning",
          title: null,
          message: "passwordExposed:3",
        }),
      );
      expect(audit.passwordLeaked).toHaveBeenCalledWith("x");
    });

    it("confirms a safe password", async () => {
      const { audit, toast } = setup(<LoginDetailsSection />);
      audit.passwordLeaked.mockResolvedValue(0);
      type(field("loginPassword"), "x");
      fireEvent.click(testId("check-password-button")!);
      await waitFor(() =>
        expect(toast.showToast).toHaveBeenCalledWith({
          variant: "success",
          title: null,
          message: "passwordSafe",
        }),
      );
    });
  });

  describe("totp capture", () => {
    const capture = (can: boolean) =>
      ({
        canCaptureTotp: jest.fn(() => can),
        captureTotpSecret: jest.fn(),
      }) as unknown as jest.Mocked<TotpCaptureService>;

    it("shows the capture button only when the service allows it", () => {
      setup(<LoginDetailsSection />, { totpCapture: capture(false) });
      expect(testId("capture-totp-button")).toBeNull();
    });

    it("hides the capture button without a service", () => {
      setup(<LoginDetailsSection />);
      expect(testId("capture-totp-button")).toBeNull();
    });

    it("hides the capture button when TOTP is disabled", () => {
      setup(<LoginDetailsSection />, { totpCapture: capture(true), formDisabled: true });
      expect(testId("capture-totp-button")).toBeNull();
    });

    it("patches the captured TOTP and shows a toast", async () => {
      const service = capture(true);
      service.captureTotpSecret.mockResolvedValue("captured");
      const { toast } = setup(<LoginDetailsSection />, { totpCapture: service });
      fireEvent.click(testId("capture-totp-button")!);
      await waitFor(() => expect(field("loginTotp").value).toBe("captured"));
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        title: null,
        message: "totpCaptureSuccess",
      });
    });

    it("shows an error toast when capture throws", async () => {
      const service = capture(true);
      service.captureTotpSecret.mockRejectedValue(new Error("x"));
      const { toast } = setup(<LoginDetailsSection />, { totpCapture: service });
      fireEvent.click(testId("capture-totp-button")!);
      await waitFor(() =>
        expect(toast.showToast).toHaveBeenCalledWith({
          variant: "error",
          title: "errorOccurred",
          message: "totpCaptureError",
        }),
      );
    });
  });

  describe("passkeys", () => {
    const withPasskey = (viewPassword = true) => {
      const fido = Object.assign(new Fido2CredentialView(), {
        creationDate: new Date("2024-01-02T03:04:00"),
      });
      return loginCipher({ fido2Credentials: [fido] }, { viewPassword });
    };

    it("renders the passkey field with its creation date", () => {
      const cipher = withPasskey();
      setup(<LoginDetailsSection />, { prefill: cipher, original: cipher, config: editConfig });
      expect((testId("passkey-field") as HTMLInputElement).value).toMatch(/^dateCreated 1\/2\/24/);
      expect(testId("remove-passkey-button")).not.toBeNull();
    });

    it("hides the remove button when not editable", () => {
      const cipher = withPasskey();
      setup(<LoginDetailsSection />, {
        prefill: cipher,
        original: cipher,
        config: { mode: "partial-edit" },
      });
      expect(testId("remove-passkey-button")).toBeNull();
    });

    it("hides the remove button when passwords are hidden", () => {
      const cipher = withPasskey(false);
      setup(<LoginDetailsSection />, { prefill: cipher, original: cipher, config: editConfig });
      expect(testId("remove-passkey-button")).toBeNull();
    });

    it("hides the passkey field without a passkey", () => {
      setup(<LoginDetailsSection />);
      expect(testId("passkey-field")).toBeNull();
    });

    it("removes the passkey when confirmed", async () => {
      const cipher = withPasskey();
      const { dialogs, dialogClosed, lastPatched } = setup(<LoginDetailsSection />, {
        prefill: cipher,
        original: cipher,
        config: editConfig,
      });
      fireEvent.click(testId("remove-passkey-button")!);
      await waitFor(() => expect(dialogs.open).toHaveBeenCalledWith(DeletePasskeyDialog));
      await act(async () => {
        dialogClosed.next("delete");
        dialogClosed.complete();
      });
      expect(testId("passkey-field")).toBeNull();
      expect(lastPatched(withPasskey()).login.fido2Credentials).toBeNull();
    });

    it("keeps the passkey when cancelled", async () => {
      const cipher = withPasskey();
      const { dialogClosed } = setup(<LoginDetailsSection />, {
        prefill: cipher,
        original: cipher,
        config: editConfig,
      });
      fireEvent.click(testId("remove-passkey-button")!);
      await act(async () => {
        dialogClosed.next("cancel");
        dialogClosed.complete();
      });
      expect(testId("passkey-field")).not.toBeNull();
    });
  });

  it("is the built-in Login section of the form", () => {
    expect(renderBuiltInTypeSection(1, "add", null)).toEqual(<LoginDetailsSection />);
  });
});

describe("DeletePasskeyDialog", () => {
  it("closes with delete or cancel", () => {
    const { close } = renderWithServices(<DeletePasskeyDialog />);
    fireEvent.click(buttonNamed("delete"));
    expect(close).toHaveBeenCalledWith("delete");
    fireEvent.click(buttonNamed("cancel"));
    expect(close).toHaveBeenCalledWith("cancel");
  });
});

// ---------------------------------------------------------------------------------------------

describe("AutofillOptionsSection", () => {
  const existing = () =>
    loginCipher({
      uris: [
        Object.assign(new LoginUriView(), { uri: "https://a.com", match: UriMatchStrategy.Exact }),
        Object.assign(new LoginUriView(), { uri: "https://b.com", match: null }),
      ],
      autofillOnPageLoad: true,
    });

  it("patches changes to the cipher form container", () => {
    const { lastPatched } = setup(<AutofillOptionsSection />);
    type(uriInputs()[0], "https://new.com");
    const login = lastPatched().login;
    expect(login.uris.map((u) => u.uri)).toEqual(["https://new.com"]);
    expect(login.uris[0]).toBeInstanceOf(LoginUriView);
    expect(login.autofillOnPageLoad).toBeNull();
  });

  it("disables everything in partial-edit mode", () => {
    const cipher = existing();
    setup(<AutofillOptionsSection />, { prefill: cipher, config: { mode: "partial-edit" } });
    expect(uriInputs().every((i) => i.disabled)).toBe(true);
    expect(buttonsNamed("addWebsite")).toHaveLength(0);
    expect(testId("remove-uri-button")).toBeNull();
    expect(testId("reorder-toggle-button")).toBeNull();
  });

  it("disables adding URIs when the form is disabled", () => {
    setup(<AutofillOptionsSection />, { formDisabled: true });
    expect(buttonsNamed("addWebsite")).toHaveLength(0);
  });

  it("initializes with the original login values", () => {
    const { lastPatched } = setup(<AutofillOptionsSection />, { prefill: existing() });
    expect(uriInputs().map((i) => i.value)).toEqual(["https://a.com", "https://b.com"]);
    const login = lastPatched().login;
    expect(login.autofillOnPageLoad).toBe(true);
    expect(login.uris[0].match).toBe(UriMatchStrategy.Exact);
  });

  it("initializes with initialValues when creating a new cipher", () => {
    setup(<AutofillOptionsSection />, {
      config: { initialValues: { loginUri: "https://init.com" } },
    });
    expect(uriInputs().map((i) => i.value)).toEqual(["https://init.com"]);
  });

  it("adds initialValues when editing without duplicating", () => {
    setup(<AutofillOptionsSection />, {
      prefill: existing(),
      config: { mode: "edit", initialValues: { loginUri: "https://c.com" } },
    });
    expect(uriInputs()).toHaveLength(3);
  });

  it("starts a new cipher with one empty URI", () => {
    setup(<AutofillOptionsSection />);
    expect(uriInputs().map((i) => i.value)).toEqual([""]);
  });

  it("labels the default autofill-on-page-load option and hides the field when off", () => {
    setup(<AutofillOptionsSection />, { autofillOnPageLoad: true, autofillDefault: true });
    expect(screen.getByText("autoFillOnPageLoad")).toBeTruthy();
    expect(screen.getByText("defaultLabelWithValue:yes")).toBeTruthy();
  });

  it("hides the autofill-on-page-load field when the setting is off", () => {
    setup(<AutofillOptionsSection />, { autofillOnPageLoad: false });
    expect(screen.queryByText("autoFillOnPageLoad")).toBeNull();
  });

  it("adds a URI, announces it and focuses it", async () => {
    setup(<AutofillOptionsSection />);
    fireEvent.click(buttonNamed("addWebsite"));
    expect(uriInputs()).toHaveLength(2);
    await waitFor(() => expect(document.activeElement).toBe(uriInputs()[1]));
    expect(screen.getByText("websiteAdded")).toBeTruthy();
  });

  it("removes a URI", () => {
    const { lastPatched } = setup(<AutofillOptionsSection />, { prefill: existing() });
    fireEvent.click(buttonsNamed("deleteWebsite")[0]);
    expect(uriInputs().map((i) => i.value)).toEqual(["https://b.com"]);
    expect(lastPatched().login.uris.map((u) => u.uri)).toEqual(["https://b.com"]);
  });

  describe("add app dropdown", () => {
    it("is a plain 'Add website' button off Windows desktop", () => {
      setup(<AutofillOptionsSection />, {
        flags: { [FeatureFlag.WindowsDesktopAutotypeGA]: true },
      });
      expect(buttonsNamed("addWebsite")).toHaveLength(1);
      expect(buttonsNamed("addWebsiteOrApp")).toHaveLength(0);
    });

    it("is a plain button on Windows desktop without the GA flag", () => {
      setup(<AutofillOptionsSection />, { device: DeviceType.WindowsDesktop });
      expect(buttonsNamed("addWebsite")).toHaveLength(1);
    });

    it("offers Website and App on Windows desktop with the GA flag", async () => {
      setup(<AutofillOptionsSection />, {
        device: DeviceType.WindowsDesktop,
        flags: { [FeatureFlag.WindowsDesktopAutotypeGA]: true },
      });
      fireEvent.click(buttonNamed("addWebsiteOrApp"));
      await waitFor(() => expect(buttonNamed("app")).toBeTruthy());
      fireEvent.click(buttonNamed("app"));
      expect(uriInputs().map((i) => i.value)).toEqual(["", "desktopapp://"]);
      expect(screen.getByText("appUriCount:2")).toBeTruthy();
    });
  });

  describe("reorder", () => {
    it("reorders on drop with null match", () => {
      const { lastPatched } = setup(<AutofillOptionsSection />, { prefill: existing() });
      const rows = document.querySelectorAll<HTMLDivElement>("[draggable='true']");
      fireEvent.dragStart(rows[1]);
      fireEvent.drop(rows[0]);
      expect(uriInputs().map((i) => i.value)).toEqual(["https://b.com", "https://a.com"]);
      expect(lastPatched().login.uris.map((u) => u.match)).toEqual([null, UriMatchStrategy.Exact]);
    });

    it("keeps the match-detection panel with its URI when reordered", () => {
      setup(<AutofillOptionsSection />, { prefill: existing() });
      fireEvent.click(
        document.querySelectorAll('[data-testid="toggle-match-detection-button"]')[0],
      );
      const rows = document.querySelectorAll<HTMLDivElement>("[draggable='true']");
      fireEvent.dragStart(rows[0]);
      fireEvent.drop(rows[1]);
      const options = document.querySelectorAll<HTMLElement>("[data-uri-option]");
      expect(options[0].querySelector('[data-testid="match-detection-select"]')).toBeNull();
      expect(options[1].querySelector('[data-testid="match-detection-select"]')).not.toBeNull();
      expect(options[1].querySelector<HTMLInputElement>("[data-uri-input]")?.value).toBe(
        "https://a.com",
      );
    });

    it("moves up with ArrowUp and announces it", async () => {
      setup(<AutofillOptionsSection />, { prefill: existing() });
      const buttons = document.querySelectorAll('[data-testid="reorder-toggle-button"]');
      fireEvent.keyDown(buttons[1], { key: "ArrowUp" });
      await waitFor(() =>
        expect(uriInputs().map((i) => i.value)).toEqual(["https://b.com", "https://a.com"]),
      );
      expect(screen.getByText("reorderFieldUp:websiteUri,1,2")).toBeTruthy();
    });

    it("moves down with ArrowDown and announces it", async () => {
      setup(<AutofillOptionsSection />, { prefill: existing() });
      const buttons = document.querySelectorAll('[data-testid="reorder-toggle-button"]');
      fireEvent.keyDown(buttons[0], { key: "ArrowDown" });
      await waitFor(() =>
        expect(uriInputs().map((i) => i.value)).toEqual(["https://b.com", "https://a.com"]),
      );
      expect(screen.getByText("reorderFieldDown:websiteUri,2,2")).toBeTruthy();
    });
  });

  it("shows the default match on the browser only", () => {
    setup(<AutofillOptionsSection />, {
      clientType: ClientType.Browser,
      defaultMatch: UriMatchStrategy.Host,
    });
    fireEvent.click(testId("toggle-match-detection-button")!);
    expect(screen.getAllByText("defaultLabelWithValue:host").length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------------------------

describe("UriOption", () => {
  function renderOption(props: Partial<Parameters<typeof UriOption>[0]> = {}) {
    const onChange = jest.fn();
    const onRemove = jest.fn();
    const dialogs = { open: jest.fn() };
    renderWithServices(
      <UriOption
        value={{ uri: "https://a.com", matchDetection: null }}
        onChange={onChange}
        index={0}
        canReorder
        canRemove
        onRemove={onRemove}
        {...props}
      />,
      [[DialogService, dialogs]],
    );
    return { onChange, onRemove, dialogs };
  }

  it("emits changes of the URI", () => {
    const { onChange } = renderOption();
    type(uriInputs()[0], "https://b.com");
    expect(onChange).toHaveBeenCalledWith({ uri: "https://b.com", matchDetection: null });
  });

  it("disables the input", () => {
    renderOption({ disabled: true });
    expect(uriInputs()[0].disabled).toBe(true);
  });

  it("hides the match detection select by default and toggles it", () => {
    renderOption();
    expect(screen.queryByText("matchDetection")).toBeNull();
    const toggle = testId("toggle-match-detection-button")!;
    expect(toggle.getAttribute("aria-label")).toBe("showMatchDetectionNoPlaceholder");
    fireEvent.click(toggle);
    expect(screen.getByText("matchDetection")).toBeTruthy();
    expect(testId("toggle-match-detection-button")!.getAttribute("aria-label")).toBe(
      "hideMatchDetectionNoPlaceholder",
    );
  });

  it("shows and hides the remove button and emits remove", () => {
    const { onRemove } = renderOption();
    fireEvent.click(testId("remove-uri-button")!);
    expect(onRemove).toHaveBeenCalled();
  });

  it("hides the remove and reorder buttons when not allowed", () => {
    renderOption({ canRemove: false, canReorder: false });
    expect(testId("remove-uri-button")).toBeNull();
    expect(testId("reorder-toggle-button")).toBeNull();
  });

  it("shows the advanced warning hint", () => {
    renderOption({ value: { uri: "x", matchDetection: UriMatchStrategy.RegularExpression } });
    fireEvent.click(testId("toggle-match-detection-button")!);
    expect(screen.getByText("regExAdvancedOptionWarning", { exact: false })).toBeTruthy();
  });
});

describe("advanced match strategy dialog", () => {
  it("opens on an advanced choice and applies or reverts it", async () => {
    const onChange = jest.fn();
    const dialogs = { open: jest.fn() };
    renderWithServices(
      <UriOption
        value={{ uri: "x", matchDetection: UriMatchStrategy.Domain }}
        onChange={onChange}
        index={0}
        canReorder={false}
        canRemove={false}
      />,
      [[DialogService, dialogs]],
    );
    fireEvent.click(testId("toggle-match-detection-button")!);
    fireEvent.keyDown(document.querySelector('[role="combobox"]')!, { key: "ArrowDown" });
    const option = await screen.findByText("startsWith");
    fireEvent.click(option.closest('[role="option"]') ?? option);
    await waitFor(() => expect(dialogs.open).toHaveBeenCalled());
    expect(onChange).toHaveBeenLastCalledWith({
      uri: "x",
      matchDetection: UriMatchStrategy.StartsWith,
    });
    const [, config] = dialogs.open.mock.calls[0];
    expect(config.disableClose).toBe(true);
    expect(config.data.contentKey).toBe("startsWithAdvancedOptionWarning");
    config.data.onCancel();
    expect(onChange).toHaveBeenLastCalledWith({
      uri: "x",
      matchDetection: UriMatchStrategy.Domain,
    });
    config.data.onContinue();
    expect(onChange).toHaveBeenLastCalledWith({
      uri: "x",
      matchDetection: UriMatchStrategy.StartsWith,
    });
  });

  it("the dialog launches the help link and closes with continue/cancel", () => {
    const onContinue = jest.fn();
    const onCancel = jest.fn();
    const launchUri = jest.fn();
    const { close } = renderWithServices(
      <AdvancedUriOptionDialog />,
      [[PlatformUtilsService, { launchUri }]],
      { dialogData: { contentKey: "regExAdvancedOptionWarning", onContinue, onCancel } },
    );
    expect(screen.getByText("regExAdvancedOptionWarning")).toBeTruthy();
    fireEvent.click(buttonNamed("uriMatchWarningDialogLink"));
    expect(launchUri).toHaveBeenCalledWith("https://bitwarden.com/help/uri-match-detection/");
    fireEvent.click(buttonNamed("continue"));
    expect(onContinue).toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(true);
    fireEvent.click(buttonNamed("cancel"));
    expect(onCancel).toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(false);
  });
});
