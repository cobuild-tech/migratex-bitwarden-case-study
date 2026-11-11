import { act, fireEvent, screen } from "@testing-library/react";

import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { EventType } from "@bitwarden/common/dirt/event-logs";
import { CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherType, FieldType } from "@bitwarden/common/vault/enums";
import { BankAccountView } from "@bitwarden/common/vault/models/view/bank-account.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { DriversLicenseView } from "@bitwarden/common/vault/models/view/drivers-license.view";
import { Fido2CredentialView } from "@bitwarden/common/vault/models/view/fido2-credential.view";
import { FieldView } from "@bitwarden/common/vault/models/view/field.view";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { IdentityView } from "@bitwarden/common/vault/models/view/identity.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";
import { PassportView } from "@bitwarden/common/vault/models/view/passport.view";
import { ViewPasswordHistoryService } from "@bitwarden/common/vault/abstractions/view-password-history.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";

import { identitySections, linkedFieldOptions } from "./cipher-view-data";
import {
  BankAccountViewSection,
  CardDetailsView,
  CustomFieldsView,
  DriversLicenseViewSection,
  formatDocumentDate,
  IdentitySectionsView,
  ItemDetails,
  itemDetailAriaLabel,
  ItemHistoryView,
  LoginCredentialsView,
  PassportViewSection,
} from "./cipher-view-sections";
import { cipherViewTestServices } from "./cipher-view-test-services";
import { renderWithServices } from "./spec-kit";

const settle = () => act(async () => {});
const t = (key: string, ...args: string[]) => (args.length ? `${key}:${args.join(",")}` : key);

function toggleIn(field: Element) {
  const toggle = field.querySelector("button[bitpasswordinputtoggle]") as HTMLButtonElement;
  fireEvent.click(toggle);
}

describe("ItemDetails (React port of ItemDetailsV2Component)", () => {
  const cipher = {
    id: "cipher1",
    collectionIds: ["col1", "col2"],
    organizationId: "org1",
    folderId: "folder1",
    name: "cipher name",
  } as CipherView;
  const organization = { id: "org1", name: "Organization 1" } as Organization;
  const collection = { id: "col1", name: "Collection 1" } as CollectionView;
  const collection2 = { id: "col2", name: "Collection 2" } as CollectionView;
  const folder = { id: "folder1", name: "Folder 1" } as FolderView;

  function setup(props: Partial<Parameters<typeof ItemDetails>[0]> = {}, vfo1 = false) {
    const env = cipherViewTestServices();
    env.vfo1$.next(vfo1);
    return renderWithServices(
      <ItemDetails
        cipher={cipher}
        organization={organization}
        collections={[collection, collection2]}
        folder={folder}
        smallScreen={false}
        {...props}
      />,
      env.services,
    );
  }
  const list = () => Array.from(document.querySelectorAll('[data-testid="item-details-list"]'));

  it("displays all available fields", async () => {
    setup();
    await settle();
    expect(document.querySelector('[data-testid="item-name"]')?.textContent?.trim()).toBe(
      cipher.name,
    );
    const items = list();
    expect(items).toHaveLength(4);
    expect(items[0].textContent).toContain(organization.name);
    expect(items[1].textContent).toContain(collection.name);
    expect(items[2].textContent).toContain(collection2.name);
    expect(items[3].textContent).toContain(folder.name);
    expect(items[0].querySelector("i")?.title).toBe("owner");
    expect(document.querySelector('[data-testid="item-name"]')?.parentElement?.className).toContain(
      "tw-mb-2",
    );
  });

  describe("getAriaLabel", () => {
    it("labels organizations", () => {
      const org = Object.assign(new Organization(), { name: "Organization 1" });
      expect(itemDetailAriaLabel(org, false, t)).toBe("ownerAriaLabel:Organization 1");
    });
    it("labels collections", () => {
      const col = new CollectionView({
        id: "col1" as CollectionId,
        organizationId: "org1" as OrganizationId,
        name: "Collection 1",
      });
      expect(itemDetailAriaLabel(col, false, t)).toBe("collectionAriaLabel:Collection 1");
    });
    it("labels folders", () => {
      const f = Object.assign(new FolderView(), { name: "Folder 1" });
      expect(itemDetailAriaLabel(f, false, t)).toBe("folderAriaLabel:Folder 1");
    });
  });

  it("does not render the owner when `hideOwner` is true", async () => {
    setup({ hideOwner: true });
    await settle();
    expect(list().map((el) => el.textContent)).not.toContainEqual(
      expect.stringContaining(organization.name),
    );
  });

  it("collapses to two items on a small screen and toggles show more/less", async () => {
    setup({ smallScreen: true });
    await settle();
    expect(list()).toHaveLength(2);
    fireEvent.click(
      Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "showMore")!,
    );
    expect(list()).toHaveLength(4);
    expect(
      Array.from(document.querySelectorAll("button")).some((b) => b.textContent === "showLess"),
    ).toBe(true);
    expect(screen.getByText("showLess").getAttribute("bittypography")).toBe("body2");
  });

  it("shows noneFolder when there are no details", async () => {
    setup({
      cipher: {
        ...cipher,
        organizationId: undefined,
        collectionIds: [],
        folderId: undefined,
      } as unknown as CipherView,
    });
    await settle();
    expect(document.querySelector('[aria-label="noneFolder"]')).not.toBeNull();
    expect(
      document.querySelector('[data-testid="item-name"]')?.parentElement?.className,
    ).not.toContain("tw-mb-2");
  });

  describe("when VFO1Foundation flag is enabled", () => {
    it("uses the 'vault' key for the org aria-label", async () => {
      const org = Object.assign(new Organization(), { id: "org1", name: "Organization 1" });
      setup({ organization: org }, true);
      await settle();
      expect(list()[0].getAttribute("aria-label")).toBe("vaultAriaLabel:Organization 1");
    });

    it("shows the personal vault chip when the cipher has no organizationId", async () => {
      setup(
        { cipher: { ...cipher, organizationId: null, collectionIds: [] } as unknown as CipherView },
        true,
      );
      await settle();
      const chip = list().find((el) => el.getAttribute("aria-label") === "myVault");
      expect(chip?.textContent).toContain("myVault");
    });

    it("does not show the personal vault chip for an org cipher", async () => {
      setup({}, true);
      await settle();
      expect(list().find((el) => el.getAttribute("aria-label") === "myVault")).toBeUndefined();
    });
  });
});

describe("LoginCredentialsView (React port)", () => {
  function makeCipher() {
    const cipher = {
      id: "cipher-id",
      name: "Mock Cipher",
      type: CipherType.Login,
      login: new LoginView(),
    } as CipherView;
    cipher.login.password = "cipher-password";
    cipher.login.username = "cipher-username";
    cipher.login.fido2Credentials = [
      { creationDate: new Date("2024-02-02T18:00:00") } as Fido2CredentialView,
    ];
    return cipher;
  }

  async function setup(cipher: CipherView) {
    const env = cipherViewTestServices();
    const utils = renderWithServices(
      <LoginCredentialsView
        cipher={cipher}
        activeUserId={"test-user-id" as UserId}
        showChangePasswordLink={false}
      />,
      env.services,
    );
    await settle();
    return { ...utils, env };
  }
  const fields = () => Array.from(document.querySelectorAll("bit-form-field"));

  it("displays the username and copies it", async () => {
    const copyToClipboard = jest.fn();
    const env = cipherViewTestServices();
    renderWithServices(
      <LoginCredentialsView
        cipher={makeCipher()}
        activeUserId={"u" as UserId}
        showChangePasswordLink={false}
      />,
      [...env.services, [PlatformUtilsService, { copyToClipboard }]],
    );
    await settle();
    const field = fields()[0];
    expect((field.querySelector("input") as HTMLInputElement).value).toBe("cipher-username");
    fireEvent.click(field.querySelector('[data-testid="copy-username"]')!);
    expect(copyToClipboard).toHaveBeenCalledWith("cipher-username");
  });

  it("displays a masked password by default", async () => {
    const cipher = makeCipher();
    await setup(cipher);
    expect((fields()[1].querySelector("input") as HTMLInputElement).value).toBe(
      cipher.login.maskedPassword,
    );
  });

  it("displays the password, the color password and records the event when revealed", async () => {
    const cipher = makeCipher();
    cipher.viewPassword = true;
    const { env } = await setup(cipher);
    toggleIn(fields()[1]);
    await settle();
    expect((fields()[1].querySelector("input") as HTMLInputElement).value).toBe("cipher-password");
    expect(fields()[1].querySelector("bit-color-password")?.textContent).toContain("c");
    expect(env.collect).toHaveBeenCalledWith(
      EventType.Cipher_ClientToggledPasswordVisible,
      "cipher-id",
      false,
      undefined,
    );
  });

  it("does not allow view or copy when `viewPassword` is false", async () => {
    const cipher = makeCipher();
    cipher.viewPassword = false;
    await setup(cipher);
    expect(fields()[1].querySelector("button[bitpasswordinputtoggle]")).toBeNull();
    expect(fields()[1].querySelector('[data-testid="copy-password"]')).toBeNull();
  });

  it("allows copy of the password and logs the copy event", async () => {
    const cipher = makeCipher();
    cipher.viewPassword = true;
    const { env } = await setup(cipher);
    fireEvent.click(fields()[1].querySelector('[data-testid="copy-password"]')!);
    expect(env.collect).toHaveBeenCalledWith(
      EventType.Cipher_ClientCopiedPassword,
      "cipher-id",
      false,
      undefined,
    );
  });

  it("displays the passkey creation date", async () => {
    await setup(makeCipher());
    expect((fields()[2].querySelector("input") as HTMLInputElement).value).toMatch(
      /^dateCreated 2\/2\/24, 6:00\s?PM$/,
    );
  });

  it("shows the at-risk hint and change link", async () => {
    const env = cipherViewTestServices();
    const onChange = jest.fn();
    renderWithServices(
      <LoginCredentialsView
        cipher={makeCipher()}
        activeUserId={"u" as UserId}
        showChangePasswordLink
        changePasswordLink="https://example.com/pw"
        onChangePassword={onChange}
      />,
      env.services,
    );
    await settle();
    expect(document.body.textContent).toContain("atRiskPassword");
    fireEvent.click(document.querySelector('a[href="https://example.com/pw"]')!);
    expect(onChange).toHaveBeenCalled();
  });
});

describe("CardDetailsView (React port)", () => {
  it("uses the brand title and collects reveal/copy events", async () => {
    const env = cipherViewTestServices();
    const cipher = new CipherView();
    cipher.id = "c1";
    cipher.type = CipherType.Card;
    cipher.card.brand = "Visa";
    cipher.card.number = "4111111111111111";
    cipher.card.code = "123";
    renderWithServices(<CardDetailsView cipher={cipher} />, env.services);
    await settle();
    expect(document.querySelector("h2")?.textContent).toBe("cardBrandDetails:Visa");
    expect(
      (document.querySelector('[data-testid="cardholder-number"]') as HTMLInputElement).value,
    ).toBe("4111 1111 1111 1111");
    toggleIn(document.querySelectorAll("bit-form-field")[0]);
    expect(env.collect).toHaveBeenCalledWith(
      EventType.Cipher_ClientToggledCardNumberVisible,
      "c1",
      false,
      undefined,
    );
    fireEvent.click(document.querySelector('[data-testid="copy-code"]')!);
    expect(env.collect).toHaveBeenCalledWith(
      EventType.Cipher_ClientCopiedCardCode,
      "c1",
      false,
      undefined,
    );
  });
});

describe("IdentitySectionsView (React port of ViewIdentitySectionsComponent)", () => {
  const headers = () => Array.from(document.querySelectorAll("h2")).map((h) => h.textContent);
  const inputs = () =>
    Array.from(document.querySelectorAll("[bitinput]")) as Array<
      HTMLInputElement | HTMLTextAreaElement
    >;
  const render = (identity: Partial<IdentityView>) =>
    renderWithServices(
      <IdentitySectionsView cipher={{ identity } as CipherView} />,
      cipherViewTestServices().services,
    );

  it("shows no section for an empty identity", () => {
    render(new IdentityView());
    expect(headers()).toEqual([]);
  });

  it("shows and populates personal details", () => {
    render({ fullName: "Mr Ron Burgundy", company: "Channel 4 News", username: "ron.burgundy" });
    expect(headers()).toEqual(["personalDetails"]);
    expect(inputs().map((i) => i.value)).toEqual([
      "Mr Ron Burgundy",
      "ron.burgundy",
      "Channel 4 News",
    ]);
  });

  it("shows and populates identification details", () => {
    render({ ssn: "123-45-6789", passportNumber: "998-765-4321", licenseNumber: "404-HTTP" });
    expect(headers()).toEqual(["identification"]);
    expect(inputs().map((i) => i.value)).toEqual(["123-45-6789", "998-765-4321", "404-HTTP"]);
  });

  it("shows and populates contact details", () => {
    render({
      email: "jack@gnn.com",
      phone: "608-867-5309",
      address1: "2920 Zoo Dr",
      address2: "Exhibit 200",
      address3: "Tree 7",
      fullAddressPart2: "San Diego, CA 92101",
      country: "USA",
    });
    expect(headers()).toEqual(["contactInfo"]);
    expect(inputs().map((i) => i.value)).toEqual([
      "jack@gnn.com",
      "608-867-5309",
      "2920 Zoo Dr\nExhibit 200\nTree 7\nSan Diego, CA 92101\nUSA",
    ]);
  });

  it("sizes the address textarea to its rows", () => {
    expect(
      identitySections({
        identity: {
          address1: "a",
          address2: "b",
          address3: "c",
          fullAddressPart2: "d",
          country: "e",
        },
      } as CipherView).addressRows,
    ).toBe(5);
    const { unmount } = render({ address1: "2920 Zoo Dr", country: "USA" });
    expect((document.querySelector("textarea") as HTMLTextAreaElement).rows).toBe(2);
    unmount();
  });
});

describe("PassportViewSection (React port)", () => {
  function setup(passport: PassportView, id?: string, organizationId?: string) {
    const env = cipherViewTestServices();
    const cipher = new CipherView();
    cipher.type = CipherType.Passport;
    cipher.id = id as string;
    cipher.organizationId = organizationId;
    cipher.passport = passport;
    renderWithServices(<PassportViewSection cipher={cipher} />, env.services);
    return env;
  }

  it("displays passport fields when values are present", () => {
    const p = new PassportView();
    Object.assign(p, {
      surname: "Doe",
      givenName: "John",
      passportNumber: "123456",
      nationality: "USA",
    });
    setup(p);
    expect(document.querySelectorAll("bit-form-field").length).toBeGreaterThan(0);
  });

  it("does not display empty fields", () => {
    setup(new PassportView());
    expect(document.querySelectorAll("input[readonly]")).toHaveLength(0);
  });

  it("renders copy buttons for passport number, given name and surname", () => {
    const p = new PassportView();
    Object.assign(p, { passportNumber: "P123456", givenName: "Jane", surname: "Doe" });
    setup(p, "test-id");
    expect(document.querySelector('[appcopyfield="passportNumber"]')).toBeTruthy();
    expect(document.querySelector('[appcopyfield="givenName"]')).toBeTruthy();
    expect(document.querySelector('[appcopyfield="surname"]')).toBeTruthy();
  });

  it("collects an event only when the national id becomes visible", async () => {
    const p = new PassportView();
    p.nationalIdentificationNumber = "NID-001";
    const env = setup(p, "test-id", "org-id");
    const field = document.querySelector("bit-form-field")!;
    toggleIn(field);
    await settle();
    expect(env.collect).toHaveBeenCalledWith(
      EventType.Cipher_ClientToggledNationalIdentificationNumberVisible,
      "test-id",
      false,
      "org-id",
    );
    env.collect.mockClear();
    toggleIn(field);
    await settle();
    expect(env.collect).not.toHaveBeenCalled();
  });

  it("formats dates", () => {
    expect(formatDocumentDate("2024-01-15", true, "en-US")).toBe("January 15, 2024");
    expect(formatDocumentDate("2024-03", true, "en-US")).toBe("March 2024");
    expect(formatDocumentDate("2024", true, "en-US")).toBe("2024");
  });
});

describe("DriversLicenseViewSection (React port)", () => {
  describe("formatDate", () => {
    it.each([
      [undefined, ""],
      ["", ""],
      ["2024-01-15", "January 15, 2024"],
      ["2024", "2024"],
      ["1990-12-31", "December 31, 1990"],
    ])("%s → %s", (input, expected) => {
      expect(formatDocumentDate(input, false, "en-US")).toBe(expected);
    });
  });

  it("reveals the license number and collects the event only when visible", async () => {
    const env = cipherViewTestServices();
    const cipher = new CipherView();
    cipher.id = "cipher-id";
    cipher.organizationId = null as unknown as undefined;
    cipher.driversLicense = Object.assign(new DriversLicenseView(), { licenseNumber: "DL123456" });
    renderWithServices(<DriversLicenseViewSection cipher={cipher} />, env.services);
    const field = document.querySelector("bit-form-field")!;
    toggleIn(field);
    await settle();
    expect((field.querySelector("input") as HTMLInputElement).type).toBe("text");
    expect(env.collect).toHaveBeenCalledWith(
      EventType.Cipher_ClientToggledLicenseNumberVisible,
      "cipher-id",
      false,
      null,
    );
    env.collect.mockClear();
    toggleIn(field);
    await settle();
    expect((field.querySelector("input") as HTMLInputElement).type).toBe("password");
    expect(env.collect).not.toHaveBeenCalled();
  });
});

describe("BankAccountViewSection (React port)", () => {
  function setup() {
    const env = cipherViewTestServices();
    const cipher = new CipherView();
    cipher.type = CipherType.BankAccount;
    cipher.id = "test-id";
    cipher.organizationId = "org-id";
    cipher.bankAccount = Object.assign(new BankAccountView(), {
      nameOnAccount: "Jane Doe",
      accountNumber: "123",
      branchNumber: "001",
      iban: "GB29NWBK60161331926819",
      swiftCode: "BOFAUS3N",
    });
    renderWithServices(<BankAccountViewSection cipher={cipher} />, env.services);
    return env;
  }
  const fieldWith = (testId: string) =>
    document.querySelector(`[data-testid="${testId}"]`)!.closest("bit-form-field")!;

  it("renders copy buttons for nameOnAccount, branchNumber and swiftCode", () => {
    setup();
    for (const action of ["nameOnAccount", "branchNumber", "swiftCode"]) {
      expect(document.querySelector(`[appcopyfield="${action}"]`)).toBeTruthy();
    }
  });

  it.each([
    ["swift-code", EventType.Cipher_ClientToggledSwiftCodeVisible],
    ["iban", EventType.Cipher_ClientToggledIbanVisible],
  ])("%s: collects an event only when the value becomes visible", async (testId, event) => {
    const env = setup();
    toggleIn(fieldWith(testId));
    await settle();
    expect(env.collect).toHaveBeenCalledWith(event, "test-id", false, "org-id");
    env.collect.mockClear();
    toggleIn(fieldWith(testId));
    await settle();
    expect(env.collect).not.toHaveBeenCalled();
  });
});

describe("CustomFieldsView (React port of CustomFieldV2Component)", () => {
  it("uses the linked field options for the cipher type", () => {
    expect(linkedFieldOptions(CipherType.Login)).toEqual(LoginView.prototype.linkedFieldOptions);
    expect(linkedFieldOptions(CipherType.Identity)).toEqual(
      IdentityView.prototype.linkedFieldOptions,
    );
    expect(linkedFieldOptions(CipherType.SecureNote)).toBeUndefined();
  });

  it("renders each field type, reveals hidden fields and logs events", async () => {
    const env = cipherViewTestServices();
    const cipher = new CipherView();
    cipher.id = "c1";
    cipher.type = CipherType.Login;
    cipher.viewPassword = true;
    const field = (type: FieldType, name: string, value: string) =>
      Object.assign(new FieldView(), { type, name, value });
    cipher.fields = [
      field(FieldType.Text, "text", "hello"),
      field(FieldType.Hidden, "secret", "s3cr3t"),
      field(FieldType.Boolean, "flag", "true"),
      field(FieldType.Text, "empty", ""),
    ];
    renderWithServices(<CustomFieldsView cipher={cipher} />, env.services);
    await settle();
    expect(document.querySelectorAll('[data-testid="custom-field"]')).toHaveLength(4);
    expect((document.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(
      true,
    );
    expect(document.querySelector('[aria-label="empty, noValueEntered"]')).not.toBeNull();

    const hidden = document.querySelectorAll('[data-testid="custom-field"]')[1];
    expect(hidden.querySelector("textarea")).toBeNull();
    toggleIn(hidden);
    await settle();
    expect((hidden.querySelector("textarea") as HTMLTextAreaElement).value).toBe("s3cr3t");
    expect(env.collect).toHaveBeenCalledWith(
      EventType.Cipher_ClientToggledHiddenFieldVisible,
      "c1",
      false,
      undefined,
    );
    fireEvent.click(hidden.querySelector('[data-testid="toggle-hidden-field-value-count"]')!);
    expect(hidden.querySelectorAll("bit-color-password").length).toBeGreaterThan(0);
  });

  it("autosizes custom-field textareas after the dialog layout settles", async () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "scrollHeight",
    );
    Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", {
      configurable: true,
      get: () => 84,
    });
    try {
      const cipher = new CipherView();
      cipher.type = CipherType.Login;
      cipher.fields = [
        Object.assign(new FieldView(), { type: FieldType.Text, name: "text", value: "hello" }),
      ];
      renderWithServices(<CustomFieldsView cipher={cipher} />, cipherViewTestServices().services);
      await settle();
      expect(document.querySelector("textarea")?.style.height).toBe("84px");
    } finally {
      if (descriptor) {
        Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", descriptor);
      } else {
        delete (HTMLTextAreaElement.prototype as unknown as { scrollHeight?: number }).scrollHeight;
      }
    }
  });
});

describe("ItemHistoryView (React port)", () => {
  it("opens password history through the service", async () => {
    const env = cipherViewTestServices();
    const cipher = new CipherView();
    cipher.type = CipherType.Login;
    cipher.login = new LoginView();
    cipher.passwordHistory = [{ password: "x", lastUsedDate: new Date() }] as never;
    const { services } = env;
    renderWithServices(<ItemHistoryView cipher={cipher} />, services);
    await settle();
    fireEvent.click(
      Array.from(document.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("passwordHistory"),
      )!,
    );
    const historyService = services.find(([token]) => token === ViewPasswordHistoryService)![1] as {
      viewPasswordHistory: jest.Mock;
    };
    expect(historyService.viewPasswordHistory).toHaveBeenCalledWith(cipher);
  });
});
