import { act, renderHook, waitFor } from "@testing-library/react";
import { ReactNode } from "react";
import { of } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { CipherRepromptType } from "@bitwarden/common/vault/enums/cipher-reprompt-type";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { LogService } from "@bitwarden/logging";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";
import { CipherFormConfigService, PasswordRepromptService } from "@bitwarden/vault";
import { VaultItemDialogResult } from "@bitwarden/vault-react";

import { useCipherReport } from "./use-cipher-report";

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

function reportCipher(id: string, organizationId: string | null = null): CipherView {
  return {
    id,
    organizationId,
    name: id,
    reprompt: CipherRepromptType.None,
    type: 1,
  } as unknown as CipherView;
}

describe("useCipherReport", () => {
  afterEach(() => jest.restoreAllMocks());

  it("syncs, filters with counts, opens the Angular item dialog, and updates the saved row in place", async () => {
    const ciphers = [
      reportCipher("personal"),
      reportCipher("org-1", "organization-1"),
      reportCipher("org-2", "organization-2"),
    ];
    const getAllDecrypted = jest.fn(async () => ciphers);
    const renamed = reportCipher("org-1", "organization-1");
    renamed.name = "renamed";
    const get = jest.fn(async () => ({ id: "org-1" }));
    const decrypt = jest.fn(async () => renamed);
    const fullSync = jest.fn(async () => undefined);
    const buildConfig = jest.fn(async () => ({ marker: "config" }));
    const showPasswordPrompt = jest.fn(async () => true);
    const analyzer = jest.fn(async (values: CipherView[]) => values);
    const services = new Map<unknown, unknown>([
      [AccountService, { activeAccount$: of({ id: "user" as UserId }) }],
      [CipherService, { getAllDecrypted, get, decrypt }],
      [
        OrganizationService,
        {
          organizations$: () =>
            of([
              { id: "organization-1", name: "One" },
              { id: "organization-2", name: "Two" },
            ]),
        },
      ],
      [SyncService, { fullSync }],
      [PasswordRepromptService, { showPasswordPrompt }],
      [CipherFormConfigService, { buildConfig }],
      [LogService, { error: jest.fn() }],
    ]);
    const locator: ServiceLocator = {
      get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
      getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
        (services.get(token) as T | undefined) ?? null,
    };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ServicesProvider locator={locator}>{children}</ServicesProvider>
    );
    const view = renderHook(() => useCipherReport({ analyze: analyzer }), { wrapper });

    await waitFor(() => expect(view.result.current.status).toBe("ready"));
    expect(fullSync).toHaveBeenCalledWith(false);
    expect(view.result.current.filters).toEqual([0, 1, "organization-1", "organization-2"]);
    expect(view.result.current.showFilter).toBe(true);
    expect(view.result.current.getFilterCount("organization-1")).toBe(1);

    act(() => view.result.current.setSelectedFilter("organization-1"));
    expect(view.result.current.rows.map((cipher) => cipher.id)).toEqual(["org-1"]);

    mockOpenItemDialog.mockReturnValue({
      closed: of(VaultItemDialogResult.Saved),
    });
    await act(async () => view.result.current.selectCipher(ciphers[1]));
    expect(buildConfig).toHaveBeenCalledWith("edit", "org-1", 1);
    // Angular refresh(): only the edited cipher is re-fetched and re-analyzed; no reload.
    expect(getAllDecrypted).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("org-1", "user");
    expect(analyzer).toHaveBeenLastCalledWith([renamed]);
    expect(fullSync).toHaveBeenCalledTimes(1);
    expect(view.result.current.status).toBe("ready");
    expect(view.result.current.selectedFilter).toBe("organization-1");
    expect(view.result.current.rows.map((cipher) => cipher.name)).toEqual(["renamed"]);

    mockOpenItemDialog.mockReturnValue({
      closed: of(VaultItemDialogResult.Deleted),
    });
    await act(async () => view.result.current.selectCipher(view.result.current.rows[0]));
    expect(view.result.current.allRows.map((cipher) => cipher.id)).toEqual(["personal", "org-2"]);
    // The selected filter is kept even when it has no rows left, like Angular.
    expect(view.result.current.selectedFilter).toBe("organization-1");
    expect(view.result.current.hasLoaded).toBe(true);
  });

  it("honors password reprompt cancellation", async () => {
    const protectedCipher = reportCipher("protected");
    protectedCipher.reprompt = CipherRepromptType.Password;
    const buildConfig = jest.fn();
    const services = new Map<unknown, unknown>([
      [AccountService, { activeAccount$: of({ id: "user" as UserId }) }],
      [CipherService, { getAllDecrypted: async () => [protectedCipher] }],
      [OrganizationService, { organizations$: () => of([]) }],
      [SyncService, { fullSync: async () => undefined }],
      [PasswordRepromptService, { showPasswordPrompt: async () => false }],
      [CipherFormConfigService, { buildConfig }],
      [LogService, { error: jest.fn() }],
    ]);
    const locator: ServiceLocator = {
      get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
      getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
        (services.get(token) as T | undefined) ?? null,
    };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ServicesProvider locator={locator}>{children}</ServicesProvider>
    );
    const analyze = async (values: CipherView[]) => values;
    const view = renderHook(() => useCipherReport({ analyze }), { wrapper });
    await waitFor(() => expect(view.result.current.status).toBe("ready"));
    await act(async () => view.result.current.selectCipher(protectedCipher));
    expect(buildConfig).not.toHaveBeenCalled();
  });
});

/**
 * Ported from cipher-report.component.spec.ts. Angular calls `refresh()` directly; React reaches
 * it through `selectCipher` closing the vault item dialog with Saved/Deleted. The report's
 * `determinedUpdatedCipherReportStatus` override is the hook's `updateCipher` option.
 */
describe("CipherReportComponent refresh (useCipherReport)", () => {
  afterEach(() => jest.restoreAllMocks());

  const mockCipher = {
    id: "122-333-444",
    type: 1,
    name: "original",
    reprompt: CipherRepromptType.None,
    login: { username: "test-username", password: "test-password", totp: "123" },
  } as unknown as CipherView;
  const encrypted = { id: "122-333-444", encrypted: true };

  function setup(initial: CipherView[], updateCipher: jest.Mock, decrypted?: CipherView) {
    const get = jest.fn(async () => encrypted);
    const decrypt = jest.fn(async () => decrypted ?? initial[0]);
    const services = new Map<unknown, unknown>([
      [AccountService, { activeAccount$: of({ id: "user1" as UserId }) }],
      [CipherService, { getAllDecrypted: async () => initial, get, decrypt }],
      [OrganizationService, { organizations$: () => of([]) }],
      [SyncService, { fullSync: async () => undefined }],
      [PasswordRepromptService, { showPasswordPrompt: async () => true }],
      [CipherFormConfigService, { buildConfig: async () => ({}) }],
      [LogService, { error: jest.fn(), warning: jest.fn() }],
    ]);
    const locator: ServiceLocator = {
      get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
      getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
        (services.get(token) as T | undefined) ?? null,
    };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ServicesProvider locator={locator}>{children}</ServicesProvider>
    );
    const analyze = async (values: CipherView[]) => values;
    const view = renderHook(() => useCipherReport({ analyze, updateCipher }), { wrapper });
    return { view, decrypt };
  }
  const closeWith = (result: VaultItemDialogResult) =>
    mockOpenItemDialog.mockReturnValue({
      closed: of(result),
    });

  it("should remove the cipher from the report if it was deleted", async () => {
    const toDelete = { ...mockCipher, id: "cipher1" } as CipherView;
    const other = { ...mockCipher, id: "cipher2" } as CipherView;
    const updateCipher = jest.fn(async () => null);
    const { view } = setup([toDelete, other], updateCipher);
    await waitFor(() => expect(view.result.current.status).toBe("ready"));
    closeWith(VaultItemDialogResult.Deleted);
    await act(async () => view.result.current.selectCipher(toDelete));
    expect(view.result.current.allRows.map((c) => c.id)).toEqual(["cipher2"]);
    // Angular passes Deleted to its (mocked) status check; React removes the row without one.
    expect(updateCipher).not.toHaveBeenCalled();
  });

  it("should update the cipher in the report if it was saved", async () => {
    const updatedCipherView = { ...mockCipher, name: "Updated" } as CipherView;
    const updateCipher = jest.fn(async () => updatedCipherView);
    const { view } = setup([mockCipher], updateCipher, updatedCipherView);
    await waitFor(() => expect(view.result.current.status).toBe("ready"));
    closeWith(VaultItemDialogResult.Saved);
    await act(async () => view.result.current.selectCipher(mockCipher));
    expect(view.result.current.allRows).toEqual([updatedCipherView]);
    expect(updateCipher).toHaveBeenCalledWith(updatedCipherView, [mockCipher]);
  });

  it("should remove the cipher from the report if it no longer meets the criteria after saving", async () => {
    const updatedCipherView = { ...mockCipher, name: "Updated" } as CipherView;
    const updateCipher = jest.fn(async () => null);
    const { view } = setup([mockCipher], updateCipher, updatedCipherView);
    await waitFor(() => expect(view.result.current.status).toBe("ready"));
    closeWith(VaultItemDialogResult.Saved);
    await act(async () => view.result.current.selectCipher(mockCipher));
    expect(view.result.current.allRows).toEqual([]);
    expect(updateCipher).toHaveBeenCalledWith(updatedCipherView, [mockCipher]);
  });

  it("should decrypt the updated cipher through the cipher service", async () => {
    const updatedCipherView = { ...mockCipher, name: "Updated" } as CipherView;
    const { view, decrypt } = setup(
      [mockCipher],
      jest.fn(async () => null),
      updatedCipherView,
    );
    await waitFor(() => expect(view.result.current.status).toBe("ready"));
    closeWith(VaultItemDialogResult.Saved);
    await act(async () => view.result.current.selectCipher(mockCipher));
    expect(decrypt).toHaveBeenCalledWith(encrypted, "user1");
  });
});
