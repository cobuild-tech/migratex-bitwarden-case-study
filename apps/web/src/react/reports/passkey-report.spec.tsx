import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement, ReactNode } from "react";
import { of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { PasskeyDirectoryApiService } from "@bitwarden/common/dirt/services/abstractions/passkey-directory-api.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherRepromptType } from "@bitwarden/common/vault/enums/cipher-reprompt-type";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { LogService } from "@bitwarden/logging";
import { CipherFormConfigService, PasswordRepromptService } from "@bitwarden/vault";
import { VaultItemDialogResult } from "@bitwarden/vault-react";

import { AdminConsoleCipherFormConfigService } from "../../app/vault/org-vault/services/admin-console-cipher-form-config.service";

import { OrganizationPasskeyReportPage, PasskeyReportPage } from "./passkey-report";
import { breadcrumbItems, renderReport } from "./report-test-utils";

const mockOpenItemDialog = jest.fn();
// The React item dialog is covered in libs/vault; reprompt reads the test's service map.
jest.mock("../vault/web-vault-item-dialog", () => ({
  useWebVaultDialogs: () => ({
    item: { open: (params: unknown) => mockOpenItemDialog(params) },
    reprompt: jest
      .requireActual("@bitwarden/react-core")
      .useService(jest.requireActual("@bitwarden/vault").PasswordRepromptService),
  }),
}));

jest.mock("../web-header", () => ({
  WebHeader: ({
    title,
    breadcrumbs,
    children,
  }: {
    title?: ReactNode;
    breadcrumbs?: ReactNode;
    children?: ReactNode;
  }) => createElement("bit-header", null, breadcrumbs, title, children),
}));
jest.mock("@bitwarden/vault/react/vault-icon", () => ({
  ...jest.requireActual("@bitwarden/vault/react/vault-icon"),
  VaultIcon: () => null,
}));

const userId = "user-id";

function createCipherView({
  id = "test-id",
  type = CipherType.Login,
  login = {},
  isDeleted = false,
  edit = true,
  viewPassword = true,
  collectionIds = [],
}: Record<string, unknown> = {}): CipherView {
  return {
    id,
    name: id,
    type,
    reprompt: CipherRepromptType.None,
    organizationId: null,
    collectionIds,
    login: { hasUris: true, hasFido2Credentials: false, uris: [], ...(login as object) },
    isDeleted,
    edit,
    viewPassword,
  } as unknown as CipherView;
}

function baseServices() {
  const cipherService = {
    getAll: jest.fn(async () => [] as { id: string }[]),
    getAllDecrypted: jest.fn(async () => [] as CipherView[]),
    getAllFromApiForOrganization: jest.fn(async () => [] as CipherView[]),
    get: jest.fn(),
    decrypt: jest.fn(),
  };
  const directory = { getPasskeyDirectory: jest.fn(async () => [] as unknown[]) };
  const sync = { fullSync: jest.fn(async () => undefined) };
  const log = { error: jest.fn(), warning: jest.fn(), info: jest.fn() };
  const organizations = { organizations$: jest.fn(() => of([] as Organization[])) };
  const adminFormConfig = { buildConfig: jest.fn(async () => ({})), getCipher: jest.fn() };
  const services = new Map<unknown, unknown>([
    [AccountService, { activeAccount$: of({ id: userId }) }],
    [CipherService, cipherService],
    [OrganizationService, organizations],
    [SyncService, sync],
    [PasskeyDirectoryApiService, directory],
    [PasswordRepromptService, { showPasswordPrompt: jest.fn(async () => true) }],
    [CipherFormConfigService, { buildConfig: jest.fn(async () => ({})) }],
    [AdminConsoleCipherFormConfigService, adminFormConfig],
    [LogService, log],
  ]);
  return { services, cipherService, directory, sync, log, organizations, adminFormConfig };
}

const editLinks = () =>
  Array.from(document.querySelectorAll("a[title^='editItemWithName']")).map((a) => a.textContent);

describe("PasskeyReportPage (ported from PasskeyReportComponent)", () => {
  afterEach(() => jest.restoreAllMocks());

  function setup(
    ciphers: CipherView[] = [],
    entries: unknown[] | Error = [],
    vfo1 = false,
  ): ReturnType<typeof baseServices> & ReturnType<typeof renderReport> {
    const ctx = baseServices();
    ctx.cipherService.getAllDecrypted.mockResolvedValue(ciphers);
    if (entries instanceof Error) ctx.directory.getPasskeyDirectory.mockRejectedValue(entries);
    else ctx.directory.getPasskeyDirectory.mockResolvedValue(entries);
    return { ...ctx, ...renderReport(<PasskeyReportPage />, ctx.services, { vfo1 }) };
  }
  const loaded = () => waitFor(() => expect(screen.queryByText("loading")).toBeNull());

  it("should initialize component", async () => {
    setup();
    expect(screen.getAllByText("passkeyLoginReport").length).toBeGreaterThan(0);
    await loaded();
  });

  it("should render a header breadcrumb that navigates back to the reports home page", async () => {
    const { container } = setup();
    await loaded();
    const crumbs = breadcrumbItems(container);
    expect(crumbs).toHaveLength(1);
    // Angular renders an <a> whose href the hash router resolves (`#/...` in the app).
    expect(crumbs[0].tagName).toBe("A");
    expect(crumbs[0].getAttribute("href")).toBe("#/reports");
  });

  it("should call fullSync on init", async () => {
    const { sync } = setup();
    await loaded();
    expect(sync.fullSync).toHaveBeenCalledWith(false);
  });

  describe("setCiphers", () => {
    it("should not set ciphers when passkey directory is empty", async () => {
      const { cipherService } = setup([createCipherView()], []);
      expect(await screen.findByText("noPasskeyLogin")).toBeTruthy();
      expect(cipherService.getAllDecrypted).not.toHaveBeenCalled();
    });

    it("should filter ciphers that match passkey directory entries", async () => {
      setup(
        [
          createCipherView({
            id: "cipher-1",
            login: { uris: [{ uri: "https://example.com/login" }] },
          }),
          createCipherView({
            id: "cipher-2",
            login: { uris: [{ uri: "https://nomatch.com/login" }] },
          }),
          createCipherView({
            id: "cipher-3",
            login: { uris: [{ uri: "https://test.com/login" }] },
          }),
        ],
        [
          { domainName: "example.com", instructions: "https://example.com/passkey-setup" },
          { domainName: "test.com", instructions: "" },
        ],
      );
      await screen.findByText("cipher-1");
      expect(editLinks()).toEqual(["cipher-1", "cipher-3"]);
    });

    it("should populate instructions for entries with instructions URLs", async () => {
      setup(
        [
          createCipherView({
            id: "cipher-1",
            login: { uris: [{ uri: "https://example.com/login" }] },
          }),
          createCipherView({
            id: "cipher-2",
            login: { uris: [{ uri: "https://test.com/login" }] },
          }),
        ],
        [
          { domainName: "example.com", instructions: "https://example.com/passkey-setup" },
          { domainName: "test.com", instructions: "" },
        ],
      );
      await screen.findByText("cipher-1");
      const instructions = screen.getAllByText("instructions");
      // Empty instructions render no button.
      expect(instructions).toHaveLength(1);
      expect(instructions[0].closest("a")?.getAttribute("href")).toBe(
        "https://example.com/passkey-setup",
      );
      expect(instructions[0].closest("tr")?.textContent).toContain("cipher-1");
    });

    it("should log error when loadPasskeyServices fails", async () => {
      const { log } = setup([], new Error("API failure"));
      await screen.findByText("reportError");
      expect(log.error).toHaveBeenCalled();
    });
  });

  describe("getPasskeyDocUrl (via setCiphers)", () => {
    const entries = [
      { domainName: "example.com", instructions: "https://example.com/passkey-doc" },
    ];
    const expectRows = async (cipher: CipherView, count: number) => {
      setup([cipher], entries);
      await loaded();
      if (count === 0) expect(screen.getByText("noPasskeyLogin")).toBeTruthy();
      expect(editLinks()).toHaveLength(count);
    };

    it("should exclude non-login ciphers", () =>
      expectRows(
        createCipherView({
          id: "cipher-1",
          type: CipherType.SecureNote,
          login: { uris: [{ uri: "https://example.com" }] },
        }),
        0,
      ));

    it("should exclude ciphers without URIs", () =>
      expectRows(createCipherView({ id: "cipher-1", login: { hasUris: false, uris: [] } }), 0));

    it("should exclude ciphers that already have fido2 credentials", () =>
      expectRows(
        createCipherView({
          id: "cipher-1",
          login: { hasFido2Credentials: true, uris: [{ uri: "https://example.com" }] },
        }),
        0,
      ));

    it("should exclude deleted ciphers", () =>
      expectRows(
        createCipherView({
          id: "cipher-1",
          isDeleted: true,
          login: { uris: [{ uri: "https://example.com" }] },
        }),
        0,
      ));

    it("should include ciphers without edit access", () =>
      expectRows(
        createCipherView({
          id: "cipher-1",
          edit: false,
          login: { uris: [{ uri: "https://example.com" }] },
        }),
        1,
      ));

    it("should exclude ciphers without viewPassword", () =>
      expectRows(
        createCipherView({
          id: "cipher-1",
          viewPassword: false,
          login: { uris: [{ uri: "https://example.com" }] },
        }),
        0,
      ));

    it("should match URIs with www prefix stripped", () =>
      expectRows(
        createCipherView({
          id: "cipher-1",
          login: { uris: [{ uri: "https://www.example.com/login" }] },
        }),
        1,
      ));

    it("should check all URIs and match if any matches", () =>
      expectRows(
        createCipherView({
          id: "cipher-1",
          login: {
            uris: [{ uri: "https://nomatch.com" }, { uri: "https://example.com/dashboard" }],
          },
        }),
        1,
      ));

    it("should skip URIs that are null or empty", () =>
      expectRows(
        createCipherView({
          id: "cipher-1",
          login: { uris: [{ uri: null }, { uri: "" }, { uri: "https://example.com" }] },
        }),
        1,
      ));
  });

  describe("canManageCipher", () => {
    it("should always return true", async () => {
      setup(
        [
          createCipherView({
            id: "any-cipher",
            collectionIds: ["col-1"],
            login: { uris: [{ uri: "https://example.com" }] },
          }),
        ],
        [{ domainName: "example.com", instructions: "" }],
      );
      await screen.findByText("any-cipher");
      expect(editLinks()).toEqual(["any-cipher"]);
    });
  });

  it("should render the current page breadcrumb when the VFO1 feature flag is enabled", async () => {
    const { container } = setup([], [], true);
    await loaded();
    const crumbs = breadcrumbItems(container);
    expect(crumbs).toHaveLength(2);
    expect(crumbs[1].textContent?.trim()).toBe("passkeyLoginReport");
  });

  describe("refresh", () => {
    it("decrypts the saved cipher through the cipher service", async () => {
      const savedCipherView = createCipherView({
        id: "cipher-id",
        login: { uris: [{ uri: "https://example.com" }] },
      });
      const savedCipher = { id: "cipher-id" };
      const { cipherService } = setup(
        [savedCipherView],
        [{ domainName: "example.com", instructions: "" }],
      );
      cipherService.get.mockResolvedValue(savedCipher);
      cipherService.decrypt.mockResolvedValue(savedCipherView);
      mockOpenItemDialog.mockReturnValue({
        closed: of(VaultItemDialogResult.Saved),
      });

      fireEvent.click(await screen.findByText("cipher-id"));

      await waitFor(() => expect(cipherService.decrypt).toHaveBeenCalledWith(savedCipher, userId));
    });
  });
});

describe("OrganizationPasskeyReportPage (ported from OrgPasskeyReportComponent)", () => {
  const orgId = "org-id";
  const mockOrganization = {
    id: orgId,
    name: "Test Org",
    allowAdminAccessToAllCollectionItems: false,
  } as Organization;
  const matching = (id: string, collectionIds: string[]) =>
    createCipherView({ id, collectionIds, login: { uris: [{ uri: "https://example.com" }] } });

  afterEach(() => jest.restoreAllMocks());

  function setup({
    organization = mockOrganization,
    manageable = [] as { id: string }[],
    ciphers = [] as CipherView[],
    vfo1 = false,
  } = {}) {
    const ctx = baseServices();
    ctx.organizations.organizations$.mockReturnValue(of([organization]));
    ctx.cipherService.getAll.mockResolvedValue(manageable);
    ctx.cipherService.getAllFromApiForOrganization.mockResolvedValue(ciphers);
    ctx.directory.getPasskeyDirectory.mockResolvedValue([
      { domainName: "example.com", instructions: "https://example.com/passkey" },
    ]);
    return {
      ...ctx,
      ...renderReport(<OrganizationPasskeyReportPage />, ctx.services, {
        vfo1,
        params: { organizationId: orgId },
      }),
    };
  }
  const isLink = (name: string) => screen.getByText(name).closest("a") != null;

  it("should initialize component", async () => {
    setup();
    expect(screen.getAllByText("passkeyLoginReport").length).toBeGreaterThan(0);
    expect(await screen.findByText("noPasskeyLogin")).toBeTruthy();
  });

  it("should render a header breadcrumb that navigates back to the reports home page", async () => {
    const { container } = setup();
    await screen.findByText("noPasskeyLogin");
    const crumbs = breadcrumbItems(container);
    expect(crumbs).toHaveLength(1);
    // Angular renders an <a> whose href the hash router resolves (`#/...` in the app).
    expect(crumbs[0].tagName).toBe("A");
    expect(crumbs[0].getAttribute("href")).toBe(`#/organizations/${orgId}/reporting/reports`);
  });

  describe("loading ciphers", () => {
    it("should fetch ciphers from API when passkey services are available", async () => {
      const { cipherService } = setup();
      await waitFor(() =>
        expect(cipherService.getAllFromApiForOrganization).toHaveBeenCalledWith(
          mockOrganization.id,
          true,
        ),
      );
    });
  });

  describe("canManageCipher", () => {
    it("should return true when cipher has no collection IDs", async () => {
      setup({ ciphers: [matching("cipher-1", [])] });
      await screen.findByText("cipher-1");
      expect(isLink("cipher-1")).toBe(true);
    });

    it("should return true when organization allows admin access to all collection items", async () => {
      setup({
        organization: {
          ...mockOrganization,
          allowAdminAccessToAllCollectionItems: true,
        } as Organization,
        ciphers: [matching("cipher-1", ["col-1"])],
      });
      await screen.findByText("cipher-1");
      expect(isLink("cipher-1")).toBe(true);
    });

    it("should return true when cipher is in manageable ciphers list", async () => {
      setup({ manageable: [{ id: "cipher-1" }], ciphers: [matching("cipher-1", ["col-1"])] });
      await screen.findByText("cipher-1");
      expect(isLink("cipher-1")).toBe(true);
    });

    it("should return false when cipher is not in manageable ciphers list", async () => {
      setup({ ciphers: [matching("cipher-1", ["col-1"])] });
      await screen.findByText("cipher-1");
      expect(isLink("cipher-1")).toBe(false);
    });
  });

  it("should render the current page breadcrumb when the VFO1 feature flag is enabled", async () => {
    const { container } = setup({ vfo1: true });
    await screen.findByText("noPasskeyLogin");
    const crumbs = breadcrumbItems(container);
    expect(crumbs).toHaveLength(2);
    expect(crumbs[1].textContent?.trim()).toBe("passkeyLoginReport");
  });

  describe("refresh", () => {
    it("decrypts the saved cipher through the cipher service", async () => {
      const savedCipherView = matching("cipher-id", []);
      const savedCipher = { id: "cipher-id" };
      const { cipherService, adminFormConfig } = setup({ ciphers: [savedCipherView] });
      adminFormConfig.getCipher.mockResolvedValue(undefined);
      cipherService.get.mockResolvedValue(savedCipher);
      cipherService.decrypt.mockResolvedValue(savedCipherView);
      mockOpenItemDialog.mockReturnValue({
        closed: of(VaultItemDialogResult.Saved),
      });

      fireEvent.click(await screen.findByText("cipher-id"));

      await waitFor(() => expect(cipherService.decrypt).toHaveBeenCalledWith(savedCipher, userId));
    });
  });
});
