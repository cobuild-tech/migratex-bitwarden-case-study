import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { BehaviorSubject } from "rxjs";

import { ClientType } from "@bitwarden/common/enums";
import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SdkService } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { BankAccountView } from "@bitwarden/common/vault/models/view/bank-account.view";
import { CardView } from "@bitwarden/common/vault/models/view/card.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { DriversLicenseView } from "@bitwarden/common/vault/models/view/drivers-license.view";
import { IdentityView } from "@bitwarden/common/vault/models/view/identity.view";
import { PassportView } from "@bitwarden/common/vault/models/view/passport.view";
import { SshKeyView } from "@bitwarden/common/vault/models/view/ssh-key.view";
import { generate_ssh_key } from "@bitwarden/sdk-internal";

import type { CipherFormConfig } from "../cipher-form/abstractions/cipher-form-config.service";
import { SshImportPromptService } from "../services/ssh-import-prompt.service";

import { CipherFormContainer, CipherFormProvider } from "./cipher-form-store";
import {
  cardSectionHeading,
  initialIdentityValue,
  numericOnly,
  patchCard,
  showSshImport,
} from "./cipher-form-type-data";
import {
  BankAccountSection,
  CardDetailsSection,
  DriversLicenseSection,
  IdentitySection,
  PassportSection,
  renderBuiltInTypeSection,
  SshKeySection,
} from "./cipher-form-type-sections";
import { renderWithServices } from "./spec-kit";

jest.mock("@bitwarden/sdk-internal", () => ({
  ...jest.requireActual("@bitwarden/sdk-internal"),
  generate_ssh_key: jest.fn(),
}));

function makeContainer(
  options: {
    prefill?: Partial<CipherView> | null;
    config?: Partial<CipherFormConfig>;
    formDisabled?: boolean;
  } = {},
) {
  const patchCipher = jest.fn();
  const setInvalidCount = jest.fn();
  const container = {
    config: { mode: "add", ...options.config } as CipherFormConfig,
    originalCipherView: null,
    website: null,
    patchCipher,
    getInitialCipherView: () => (options.prefill ?? null) as CipherView | null,
    initializedWithCachedCipher: () => false,
    formDisabled: options.formDisabled ?? false,
    disableFormFields: jest.fn(),
    enableFormFields: jest.fn(),
    setInvalidCount,
    touchAllVersion: 0,
  } satisfies CipherFormContainer;
  /** Applies the last patch to a fresh cipher. */
  const lastPatched = () => {
    const fn = patchCipher.mock.lastCall?.[0] as (c: CipherView) => CipherView;
    const cipher = new CipherView();
    cipher.card = new CardView();
    return fn(cipher);
  };
  return { container, patchCipher, setInvalidCount, lastPatched };
}

function setup(
  element: JSX.Element,
  options: Parameters<typeof makeContainer>[0] & {
    clientType?: ClientType;
  } = {},
) {
  const ctx = makeContainer(options);
  const events = mock<EventCollectionService>();
  const sshImport = { importSshKeyFromClipboard: jest.fn() };
  const sdk = { client$: new BehaviorSubject<unknown>({}) };
  const utils = render(element);
  function render(el: JSX.Element) {
    return renderWithServices(
      <CipherFormProvider container={ctx.container}>{el}</CipherFormProvider>,
      [
        [EventCollectionService, events],
        [SshImportPromptService, sshImport],
        [SdkService, sdk],
        [
          PlatformUtilsService,
          {
            getClientType: () => options.clientType ?? ClientType.Web,
            copyToClipboard: jest.fn(),
            isDev: () => false,
          },
        ],
      ],
    );
  }
  return { ...ctx, events, sshImport, utils };
}

const input = (selector: string) => document.querySelector<HTMLInputElement>(selector)!;
const type = (el: HTMLInputElement, value: string) => fireEvent.change(el, { target: { value } });
const inputByLabel = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

// ---------------------------------------------------------------------------------------------

describe("CardDetailsSection", () => {
  it("patches changes to the cipher form container", () => {
    const { lastPatched } = setup(<CardDetailsSection />);

    type(input("#cardholderName"), "Ron Burgundy");
    type(input("#cardNumber"), "4242 4242 4242 4242");

    const card = new CardView();
    card.cardholderName = "Ron Burgundy";
    card.number = "4242 4242 4242 4242";
    card.brand = "Visa";
    card.expMonth = "";
    card.code = "";
    card.expYear = "";
    expect(lastPatched().card).toEqual(card);
  });

  it("converts the year integer to a string", () => {
    const { lastPatched } = setup(<CardDetailsSection />);

    type(input("#cardExpYear"), "2022");

    expect(lastPatched().card.expYear).toBe("2022");
    expect(
      patchCard(Object.assign(new CipherView(), { card: new CardView() }), {
        cardholderName: "",
        number: "",
        brand: "",
        expMonth: "",
        expYear: 2022,
        code: "",
      }).card.expYear,
    ).toBe("2022");
  });

  it("disables every field when disabled is true", () => {
    setup(<CardDetailsSection disabled />);

    for (const id of ["#cardholderName", "#cardNumber", "#cardExpYear", "#cardCode"]) {
      expect(input(id).disabled).toBe(true);
    }
  });

  it("disables every field when the form is disabled", () => {
    setup(<CardDetailsSection />, { formDisabled: true });

    expect(input("#cardholderName").disabled).toBe(true);
  });

  it("initializes from the initial cipher view and patches it on init", () => {
    const card = Object.assign(new CardView(), {
      cardholderName: "Ron Burgundy",
      number: "4242 4242 4242 4242",
      code: "619",
      brand: "Maestro",
      expMonth: "5",
      expYear: "2028",
    });
    const { lastPatched } = setup(<CardDetailsSection />, { prefill: { card } });

    expect(input("#cardholderName").value).toBe("Ron Burgundy");
    expect(input("#cardNumber").value).toBe("4242 4242 4242 4242");
    expect(input("#cardCode").value).toBe("619");
    expect(input("#cardExpYear").value).toBe("2028");
    // The stored brand wins over the brand detected from the number.
    expect(lastPatched().card).toEqual(card);
  });

  it("sets the brand from number changes", () => {
    const { lastPatched } = setup(<CardDetailsSection />);

    type(input("#cardNumber"), "4111 1111 1111 1111");

    expect(lastPatched().card.brand).toBe("Visa");
  });

  it("shows the brand heading unless the brand is Other", () => {
    setup(<CardDetailsSection />, {
      prefill: { card: Object.assign(new CardView(), { brand: "Visa" }) },
    });
    expect(document.querySelector("h2")?.textContent).toBe("cardBrandDetails:Visa");

    const t = (key: string, ...args: unknown[]) => (args.length ? `${key}:${args}` : key);
    expect(cardSectionHeading("Other", t)).toBe("cardDetails");
    expect(cardSectionHeading(null, t)).toBe("cardDetails");
  });

  it("prefers initialValues when editing an existing cipher", () => {
    const existing = Object.assign(new CardView(), { cardholderName: "Old Name", brand: "Visa" });
    const { lastPatched } = setup(<CardDetailsSection />, {
      prefill: { card: existing },
      config: { initialValues: { cardholderName: "New Name", brand: "Amex" } },
    });

    expect(input("#cardholderName").value).toBe("New Name");
    expect(lastPatched().card.brand).toBe("Amex");
  });

  it("new card: detects the brand from the initial number", () => {
    const { lastPatched } = setup(<CardDetailsSection />, {
      config: { initialValues: { number: "4111111111111111" } },
    });

    expect(lastPatched().card.brand).toBe("Visa");
  });

  it.each([
    ["edit", true],
    ["partial-edit", true],
    ["add", false],
    ["clone", false],
  ] as const)("logs card number reveal in %s mode: %s", async (mode, logged) => {
    const { events } = setup(<CardDetailsSection />, {
      config: {
        mode,
        originalCipher: { id: "cipher-id", organizationId: "org-id" } as never,
      },
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId("visibility-for-card-number"));
    });

    if (logged) {
      expect(events.collect).toHaveBeenCalledWith(
        EventType.Cipher_ClientToggledCardNumberVisible,
        "cipher-id",
        false,
        "org-id",
      );
    } else {
      expect(events.collect).not.toHaveBeenCalled();
    }
  });

  it("logs code reveal only when showing, not hiding", async () => {
    const { events } = setup(<CardDetailsSection />, {
      config: { mode: "edit", originalCipher: { id: "c", organizationId: "o" } as never },
    });
    const toggle = screen.getByTestId("visibility-for-card-code");

    await act(async () => {
      fireEvent.click(toggle);
    });
    await act(async () => {
      fireEvent.click(toggle);
    });

    expect(events.collect).toHaveBeenCalledTimes(1);
    expect(events.collect).toHaveBeenCalledWith(
      EventType.Cipher_ClientToggledCardCodeVisible,
      "c",
      false,
      "o",
    );
  });
});

// ---------------------------------------------------------------------------------------------

describe("IdentitySection (new spec)", () => {
  it("new identity: takes every initial value and patches on init", () => {
    const { lastPatched } = setup(<IdentitySection />, {
      config: { initialValues: { firstName: "Jane", username: "jdoe", email: "j@x.io" } },
    });

    expect(inputByLabel("firstName").value).toBe("Jane");
    expect(inputByLabel("username").value).toBe("jdoe");
    const identity = lastPatched().identity;
    expect(identity).toBeInstanceOf(IdentityView);
    expect(identity.firstName).toBe("Jane");
    expect(identity.email).toBe("j@x.io");
    expect(identity.lastName).toBe("");
    expect(identity.title).toBeNull();
  });

  it("existing identity: populates every field; only initialValues.username survives", () => {
    const identity = Object.assign(new IdentityView(), {
      title: "dr",
      firstName: "John",
      username: "old",
      ssn: "123-45-6789",
      city: "Springfield",
    });
    const { lastPatched } = setup(<IdentitySection />, {
      prefill: { identity },
      config: { initialValues: { firstName: "Ignored", username: "new" } },
    });

    expect(inputByLabel("firstName").value).toBe("John");
    expect(inputByLabel("username").value).toBe("new");
    expect(inputByLabel("cityTown").value).toBe("Springfield");
    const patched = lastPatched().identity;
    expect(patched.title).toBe("dr");
    expect(patched.ssn).toBe("123-45-6789");
    expect(patched.username).toBe("new");
  });

  it("existing identity without initialValues keeps its own username", () => {
    const value = initialIdentityValue(
      Object.assign(new CipherView(), {
        identity: Object.assign(new IdentityView(), { username: "own" }),
      }),
      undefined,
    );
    expect(value.username).toBe("own");
  });

  it("patches field changes into a new IdentityView", () => {
    const { lastPatched } = setup(<IdentitySection />);

    type(inputByLabel("company"), "Acme");
    type(inputByLabel("zipPostalCodeLabel"), "12345");

    const identity = lastPatched().identity;
    expect(identity.company).toBe("Acme");
    expect(identity.postalCode).toBe("12345");
  });

  it("masks SSN and passport number with visibility toggles", () => {
    setup(<IdentitySection />);

    expect(inputByLabel("ssn").type).toBe("password");
    expect(inputByLabel("passportNumber").type).toBe("password");
    fireEvent.click(screen.getByTestId("visibility-for-ssn"));
    expect(inputByLabel("ssn").type).toBe("text");
    expect(screen.getByTestId("visibility-for-passport-number")).toBeTruthy();
    expect(inputByLabel("licenseNumber").type).not.toBe("password");
  });

  it("renders the four sections", () => {
    setup(<IdentitySection />);

    expect(Array.from(document.querySelectorAll("h2")).map((h) => h.textContent)).toEqual([
      "personalDetails",
      "identification",
      "contactInfo",
      "address",
    ]);
  });

  it("disables every field when disabled is true", () => {
    setup(<IdentitySection disabled />);

    expect(inputByLabel("firstName").disabled).toBe(true);
    expect(inputByLabel("country").disabled).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------

describe("PassportSection", () => {
  it("does not patch on init and starts empty without passport data", () => {
    const { patchCipher } = setup(<PassportSection />);

    expect(patchCipher).not.toHaveBeenCalled();
    expect(screen.getByTestId<HTMLInputElement>("surname").value).toBe("");
    expect(screen.getByTestId<HTMLInputElement>("passport-number").value).toBe("");
  });

  it("sets initial values when passport data is available", () => {
    const passport = Object.assign(new PassportView(), {
      surname: "Doe",
      givenName: "John",
      passportNumber: "123456",
    });
    const { lastPatched } = setup(<PassportSection />, { prefill: { passport } });

    expect(screen.getByTestId<HTMLInputElement>("surname").value).toBe("Doe");
    expect(screen.getByTestId<HTMLInputElement>("given-name").value).toBe("John");
    expect(screen.getByTestId<HTMLInputElement>("passport-number").value).toBe("123456");
    expect(lastPatched().passport.surname).toBe("Doe");
  });

  it("falls back to originalCipherView", () => {
    const original = Object.assign(new CipherView(), {
      passport: Object.assign(new PassportView(), { surname: "Orig" }),
    });
    setup(<PassportSection originalCipherView={original} />);

    expect(screen.getByTestId<HTMLInputElement>("surname").value).toBe("Orig");
  });

  it("disables the form when disabled is true", () => {
    setup(<PassportSection disabled />);

    expect(screen.getByTestId<HTMLInputElement>("surname").disabled).toBe(true);
  });

  it("follows the form-level disabled state", () => {
    setup(<PassportSection />, { formDisabled: true });

    expect(screen.getByTestId<HTMLInputElement>("sex").disabled).toBe(true);
  });

  it("patches the cipher when values change", () => {
    const { lastPatched } = setup(<PassportSection />);

    type(screen.getByTestId("surname"), "Smith");
    type(screen.getByTestId("passport-number"), "P123456");

    const passport = lastPatched().passport;
    expect(passport).toBeInstanceOf(PassportView);
    expect(passport.surname).toBe("Smith");
    expect(passport.passportNumber).toBe("P123456");
    expect(passport.dateOfBirth).toBeNull();
  });

  it("reports an incomplete date as invalid fields", async () => {
    const { setInvalidCount } = setup(<PassportSection />);
    const [birthDay] = screen.getAllByLabelText("birthDay") as HTMLInputElement[];

    type(birthDay, "15");

    await waitFor(() =>
      expect(setInvalidCount).toHaveBeenLastCalledWith("passportDetails", 2, true),
    );
  });
});

// ---------------------------------------------------------------------------------------------

describe("DriversLicenseSection", () => {
  it("patches form changes to the cipher form container", () => {
    const { lastPatched } = setup(<DriversLicenseSection />);

    type(input("#licenseNumber"), "D1234567");
    type(input("#firstName"), "Jane");
    type(input("#lastName"), "Doe");

    const dl = lastPatched().driversLicense;
    expect(dl).toBeInstanceOf(DriversLicenseView);
    expect(dl.licenseNumber).toBe("D1234567");
    expect(dl.firstName).toBe("Jane");
    expect(dl.lastName).toBe("Doe");
  });

  it("populates the form from the existing cipher on init", () => {
    const driversLicense = Object.assign(new DriversLicenseView(), {
      licenseNumber: "X9876543",
      firstName: "John",
      issuingState: "CA",
    });
    setup(<DriversLicenseSection />, { prefill: { driversLicense } });

    expect(input("#licenseNumber").value).toBe("X9876543");
    expect(input("#firstName").value).toBe("John");
    expect(input("#issuingState").value).toBe("CA");
  });

  describe("date form integration", () => {
    it("stores a YYYY-MM-DD date string from DateFieldGroup", () => {
      const { lastPatched } = setup(<DriversLicenseSection />, {
        prefill: {
          driversLicense: Object.assign(new DriversLicenseView(), { dateOfBirth: "2025-04-01" }),
        },
      });
      const [birthDay] = screen.getAllByLabelText("birthDay") as HTMLInputElement[];

      type(birthDay, "15");

      expect(lastPatched().driversLicense.dateOfBirth).toBe("2025-04-15");
    });

    it("stores null when the date is empty", () => {
      const { lastPatched } = setup(<DriversLicenseSection />);

      type(input("#firstName"), "trigger");

      expect(lastPatched().driversLicense.dateOfBirth).toBeNull();
    });

    it("prefills date controls from the existing cipher", () => {
      const driversLicense = Object.assign(new DriversLicenseView(), {
        dateOfBirth: "2025-04-15",
        issueDate: "2020-01-01",
        expirationDate: "2030-12-31",
      });
      const { lastPatched } = setup(<DriversLicenseSection />, { prefill: { driversLicense } });

      expect((screen.getByLabelText("birthDay") as HTMLInputElement).value).toBe("15");
      expect((screen.getByLabelText("issueYear") as HTMLInputElement).value).toBe("2020");
      expect((screen.getByLabelText("expirationDay") as HTMLInputElement).value).toBe("31");
      const dl = lastPatched().driversLicense;
      expect(dl.dateOfBirth).toBe("2025-04-15");
      expect(dl.issueDate).toBe("2020-01-01");
      expect(dl.expirationDate).toBe("2030-12-31");
    });
  });
});

// ---------------------------------------------------------------------------------------------

describe("BankAccountSection", () => {
  it("patches changes to the cipher form container", () => {
    const { lastPatched } = setup(<BankAccountSection />);

    type(screen.getByTestId("bank-name"), "First National");

    const bank = lastPatched().bankAccount;
    expect(bank).toBeInstanceOf(BankAccountView);
    expect(bank?.bankName).toBe("First National");
  });

  it("initializes from the initial cipher view", () => {
    const bankAccount = Object.assign(new BankAccountView(), {
      bankName: "First National",
      pin: "1234",
    });
    const { lastPatched } = setup(<BankAccountSection />, { prefill: { bankAccount } });

    expect(screen.getByTestId<HTMLInputElement>("bank-name").value).toBe("First National");
    expect(screen.getByTestId<HTMLInputElement>("pin").value).toBe("1234");
    expect(lastPatched().bankAccount?.iban).toBe("");
  });

  it("does not patch on init without bank account data", () => {
    const { patchCipher } = setup(<BankAccountSection />);

    expect(patchCipher).not.toHaveBeenCalled();
  });

  describe("PIN numeric filter", () => {
    it.each([
      ["abc123$!", "123"],
      ["1234", "1234"],
      ["", ""],
      ["abcd$!", ""],
    ])("%p becomes %p", (raw, expected) => {
      setup(<BankAccountSection />);
      const pin = screen.getByTestId<HTMLInputElement>("pin");

      type(pin, "9");
      type(pin, raw);

      expect(pin.value).toBe(expected);
      expect(numericOnly(raw)).toBe(expected);
    });
  });

  it("masks secret fields with toggles and the numeric PIN keyboard", () => {
    setup(<BankAccountSection />);

    for (const id of ["account-number", "pin", "swift-code", "iban"]) {
      expect(screen.getByTestId<HTMLInputElement>(id).type).toBe("password");
    }
    expect(screen.getByTestId("pin").getAttribute("inputmode")).toBe("numeric");
    expect(screen.getByTestId("toggle-account-number-visibility")).toBeTruthy();
    expect(screen.getByTestId("toggle-pin-visibility")).toBeTruthy();
  });

  it("follows disabled and the form-level disabled state", () => {
    setup(<BankAccountSection />, { formDisabled: true });

    expect(screen.getByTestId<HTMLInputElement>("bank-name").disabled).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------

describe("SshKeySection", () => {
  const generate = generate_ssh_key as unknown as jest.Mock;
  beforeEach(() => generate.mockReset());

  it("uses the initial cipher sshKey and does not generate", async () => {
    const sshKey = Object.assign(new SshKeyView(), {
      privateKey: "p1",
      publicKey: "p2",
      keyFingerprint: "p3",
    });
    const { lastPatched } = setup(<SshKeySection />, { prefill: { sshKey } });

    expect(generate).not.toHaveBeenCalled();
    expect(input("#privateKey").value).toBe("p1");
    expect(input("#publicKey").value).toBe("p2");
    expect(input("#keyFingerprint").value).toBe("p3");
    const patched = lastPatched().sshKey;
    expect(patched).toBeInstanceOf(SshKeyView);
    expect(patched.privateKey).toBe("p1");
  });

  it("falls back to originalCipherView sshKey when there is no prefill", () => {
    const original = Object.assign(new CipherView(), {
      edit: true,
      sshKey: { privateKey: "o1", publicKey: "o2", keyFingerprint: "o3" },
    });
    setup(<SshKeySection originalCipherView={original} />);

    expect(generate).not.toHaveBeenCalled();
    expect(input("#privateKey").value).toBe("o1");
    expect(input("#keyFingerprint").value).toBe("o3");
  });

  it("generates an Ed25519 key when none exists and populates the form", async () => {
    generate.mockReturnValue({ privateKey: "genPriv", publicKey: "genPub", fingerprint: "genFp" });
    const { lastPatched } = setup(<SshKeySection />);

    await waitFor(() => expect(input("#privateKey").value).toBe("genPriv"));
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith("Ed25519");
    expect(input("#publicKey").value).toBe("genPub");
    expect(input("#keyFingerprint").value).toBe("genFp");
    expect(lastPatched().sshKey.keyFingerprint).toBe("genFp");
  });

  it("shows import when not Web and the original cipher is editable", () => {
    const original = Object.assign(new CipherView(), { edit: true });
    expect(showSshImport(ClientType.Desktop, original)).toBe(true);
    expect(showSshImport(ClientType.Desktop, null)).toBe(true);
    expect(
      showSshImport(ClientType.Desktop, Object.assign(new CipherView(), { edit: false })),
    ).toBe(false);
  });

  it("hides import on Web", () => {
    expect(showSshImport(ClientType.Web, null)).toBe(false);
    setup(<SshKeySection />, {
      prefill: { sshKey: { privateKey: "a", publicKey: "b", keyFingerprint: "c" } as SshKeyView },
    });
    expect(screen.queryByTestId("import-privateKey")).toBeNull();
  });

  it("renders the import button only when import is shown", () => {
    setup(<SshKeySection />, {
      clientType: ClientType.Desktop,
      prefill: { sshKey: { privateKey: "a", publicKey: "b", keyFingerprint: "c" } as SshKeyView },
    });

    expect(screen.getByTestId("import-privateKey")).toBeTruthy();
  });

  it("import sets form values when a key is returned", async () => {
    const { sshImport, lastPatched } = setup(<SshKeySection />, {
      clientType: ClientType.Desktop,
      prefill: { sshKey: { privateKey: "a", publicKey: "b", keyFingerprint: "c" } as SshKeyView },
    });
    sshImport.importSshKeyFromClipboard.mockResolvedValue({
      privateKey: "cPriv",
      publicKey: "cPub",
      keyFingerprint: "cFp",
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId("import-privateKey"));
    });

    expect(input("#privateKey").value).toBe("cPriv");
    expect(input("#publicKey").value).toBe("cPub");
    expect(lastPatched().sshKey.keyFingerprint).toBe("cFp");
  });

  it("import does nothing when null is returned", async () => {
    const { sshImport } = setup(<SshKeySection />, {
      clientType: ClientType.Desktop,
      prefill: { sshKey: { privateKey: "a", publicKey: "b", keyFingerprint: "c" } as SshKeyView },
    });
    sshImport.importSshKeyFromClipboard.mockResolvedValue(null);

    await act(async () => {
      fireEvent.click(screen.getByTestId("import-privateKey"));
    });

    expect(input("#privateKey").value).toBe("a");
    expect(input("#publicKey").value).toBe("b");
    expect(input("#keyFingerprint").value).toBe("c");
  });

  it("fields are read-only", () => {
    setup(<SshKeySection />, {
      prefill: { sshKey: { privateKey: "a", publicKey: "b", keyFingerprint: "c" } as SshKeyView },
    });

    expect(input("#privateKey").readOnly).toBe(true);
    expect(input("#publicKey").readOnly).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------

describe("renderBuiltInTypeSection", () => {
  it.each([
    [CipherType.Identity, IdentitySection],
    [CipherType.Card, CardDetailsSection],
    [CipherType.SshKey, SshKeySection],
    [CipherType.BankAccount, BankAccountSection],
    [CipherType.DriversLicense, DriversLicenseSection],
    [CipherType.Passport, PassportSection],
  ])("type %p renders its section", (cipherType, component) => {
    const node = renderBuiltInTypeSection(cipherType, "add", null) as JSX.Element;
    expect(node.type).toBe(component);
  });

  it("passes disabled for partial-edit (not for SSH key)", () => {
    expect(
      (renderBuiltInTypeSection(CipherType.Card, "partial-edit", null) as JSX.Element).props
        .disabled,
    ).toBe(true);
    expect(
      (renderBuiltInTypeSection(CipherType.Card, "edit", null) as JSX.Element).props.disabled,
    ).toBe(false);
    expect(
      (renderBuiltInTypeSection(CipherType.SshKey, "partial-edit", null) as JSX.Element).props
        .disabled,
    ).toBeUndefined();
  });

  it("renders nothing for Secure Note (Login is covered in the login sections spec)", () => {
    expect(renderBuiltInTypeSection(CipherType.SecureNote, "add", null)).toBeNull();
  });
});
