import { computed, signal } from "@angular/core";
import { act, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AvatarService } from "@bitwarden/common/auth/abstractions/avatar.service";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { SearchService } from "@bitwarden/common/vault/abstractions/search.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { LoginUriView } from "@bitwarden/common/vault/models/view/login-uri.view";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";

import { VaultScopeType } from "../models/vault-scope";
import { VAULT_BASE_ROUTE } from "../routing/vault-base-route";
import { VaultBatchBarService, VaultSelectionSource } from "../services/vault-batch-bar.service";

import { cipherViewTestServices } from "./cipher-view-test-services";
import { buttonNamed, buttonsNamed, renderWithServices } from "./spec-kit";
import { VaultItemsTable, VaultItemsTableProps } from "./vault-items-table";
import { MAX_SELECTION_COUNT, MY_VAULT } from "./vault-items-table-data";

function cipherView(overrides: Partial<CipherView> = {}): CipherView {
  const cipher = new CipherView();
  cipher.id = "cipher-1";
  cipher.name = "Amazon";
  cipher.type = CipherType.Login;
  Object.assign(cipher, overrides);
  return cipher;
}

function withUri(cipher: CipherView, uri: string): CipherView {
  const loginUri = new LoginUriView();
  loginUri.uri = uri;
  cipher.login.uris = [loginUri];
  return cipher;
}

function batchBarDouble() {
  const source = signal<VaultSelectionSource<CipherViewLike> | undefined>(undefined);
  const selected = computed(() => source()?.selected() ?? []);
  return {
    source,
    selected,
    registerSelection: (next: VaultSelectionSource<CipherViewLike>) => {
      source.set(next);
      return () => {
        if (source() === next) {
          source.set(undefined);
        }
      };
    },
  };
}

function setup(
  props: Partial<VaultItemsTableProps<CipherView>> = {},
  options: { batchBar?: ReturnType<typeof batchBarDouble>; search?: SearchService } = {},
) {
  const { services } = cipherViewTestServices();
  const platformUtils = { copyToClipboard: jest.fn(), isDev: () => false, launchUri: jest.fn() };
  const cipherService = mock<CipherService>();
  const prompt = { promptForPremium: jest.fn() };
  const search =
    options.search ??
    ({
      isSearchable: jest.fn(async (term: string) => term.trim().length > 1),
      searchCiphers: jest.fn(async (_u, _o, term: string, ciphers: CipherView[]) =>
        ciphers.filter((c) => c.name.toLowerCase().includes(term.toLowerCase())),
      ),
    } as unknown as SearchService);
  const extra: Array<[unknown, unknown]> = [
    ...services,
    [PlatformUtilsService, platformUtils],
    [CipherService, cipherService],
    [PremiumUpgradePromptService, prompt],
    [AvatarService, { getUserAvatarColor$: () => of("#abcdef") }],
    [SearchService, search],
    [LogService, { error: jest.fn() }],
    [VAULT_BASE_ROUTE, "vault"],
  ];
  if (options.batchBar) {
    extra.push([VaultBatchBarService, options.batchBar]);
  }
  const element = (next: Partial<VaultItemsTableProps<CipherView>>) => (
    <VaultItemsTable<CipherView> ciphers={[]} {...props} {...next} />
  );
  const result = renderWithServices(element({}), extra);
  return {
    ...result,
    platformUtils,
    cipherService,
    prompt,
    search,
    rerenderWith: (next: Partial<VaultItemsTableProps<CipherView>>) =>
      result.rerender(element(next)),
  };
}

const rowNames = () =>
  Array.from(document.querySelectorAll('[role="table"] [role="row"]'))
    .slice(1)
    .map((row) => row.querySelector('[role="cell"]:nth-child(2) .tw-truncate')?.textContent ?? "");
const dataRows = () =>
  Array.from(document.querySelectorAll('[role="table"] [role="row"]')).slice(1) as HTMLElement[];
const rowCheckbox = (index: number) =>
  dataRows()[index].querySelector<HTMLInputElement>('input[type="checkbox"]');

describe("VaultItemsTable", () => {
  beforeEach(() => {
    window.location.hash = "";
  });

  it("renders a row per cipher, ordered by name", () => {
    setup({
      ciphers: [cipherView({ id: "b", name: "Bravo" }), cipherView({ id: "a", name: "Alpha" })],
    });
    expect(rowNames()).toEqual(["Alpha", "Bravo"]);
  });

  describe("clicking a row cell", () => {
    const ciphers = [cipherView({ id: "a", name: "Alpha", folderId: "f1" })];
    const folders = [Object.assign(new FolderView(), { id: "f1", name: "Work" })];

    it("runs itemAction from any data cell, once for the name button", () => {
      const itemAction = jest.fn();
      setup({ ciphers, folders, itemAction });
      const cells = dataRows()[0].querySelectorAll<HTMLElement>('[role="cell"]');
      fireEvent.click(cells[1]);
      expect(itemAction).toHaveBeenCalledTimes(1);
      itemAction.mockClear();
      fireEvent.click(buttonNamed("Alpha"));
      expect(itemAction).toHaveBeenCalledTimes(1);
    });

    it("ignores modifier clicks", () => {
      const itemAction = jest.fn();
      setup({ ciphers, itemAction });
      fireEvent.click(dataRows()[0].querySelectorAll('[role="cell"]')[1], { metaKey: true });
      expect(itemAction).not.toHaveBeenCalled();
    });

    it("renders the name as plain text without an itemAction", () => {
      setup({ ciphers });
      expect(buttonsNamed("Alpha")).toHaveLength(0);
      expect(rowNames()).toEqual(["Alpha"]);
    });

    it("narrows My folders to an activated membership chip without running the item action", async () => {
      const itemAction = jest.fn();
      setup({
        ciphers: [...ciphers, cipherView({ id: "b", name: "Bravo" })],
        folders,
        itemAction,
      });
      await waitFor(() => expect(buttonsNamed("Work").length).toBeGreaterThan(0));
      fireEvent.click(buttonsNamed("Work")[0]);
      expect(itemAction).not.toHaveBeenCalled();
      expect(rowNames()).toEqual(["Alpha"]);
    });
  });

  it("renders toolbar content passed by the host", () => {
    setup({ toolbar: <button type="button">Add</button> });
    expect(buttonNamed("Add")).toBeTruthy();
  });

  describe("search", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const type = async (value: string) => {
      const input = document.querySelector<HTMLInputElement>('input[type="search"]')!;
      fireEvent.change(input, { target: { value } });
      await act(async () => {
        jest.advanceTimersByTime(200);
        await Promise.resolve();
        await Promise.resolve();
      });
    };

    const ciphers = [
      cipherView({ id: "a", name: "Amazon" }),
      cipherView({ id: "b", name: "Bank", favorite: true }),
    ];

    it("narrows rows through SearchService", async () => {
      setup({ ciphers });
      await type("ama");
      expect(rowNames()).toEqual(["Amazon"]);
    });

    it("leaves every row visible below the searchable length", async () => {
      setup({ ciphers });
      await type("a");
      expect(rowNames()).toEqual(["Amazon", "Bank"]);
    });

    it("keeps rows matched when re-decryption replaces every cipher object", async () => {
      const result = setup({ ciphers });
      await type("ama");
      result.rerenderWith({ ciphers: ciphers.map((c) => cipherView({ id: c.id, name: c.name })) });
      expect(rowNames()).toEqual(["Amazon"]);
    });

    it("survives a failed search and keeps searching afterwards", async () => {
      const searchCiphers = jest
        .fn()
        .mockRejectedValueOnce(new Error("boom"))
        .mockImplementation(async (_u, _o, _t, rows: CipherView[]) => rows.slice(1));
      setup(
        { ciphers },
        {
          search: {
            isSearchable: async () => true,
            searchCiphers,
          } as unknown as SearchService,
        },
      );
      await type("xx");
      expect(rowNames()).toEqual(["Amazon", "Bank"]);
      await type("yy");
      expect(rowNames()).toEqual(["Bank"]);
    });
  });

  describe("disabled filter chips", () => {
    it("disables Favorites with a tooltip when no cipher is a favorite", () => {
      setup({ ciphers: [cipherView()] });
      const chip = document.querySelector('[data-filter-key="favorites"] button')!;
      expect(chip.getAttribute("aria-disabled")).toBe("true");
    });

    it("enables Favorites when a cipher is a favorite, and filters on toggle", () => {
      setup({
        ciphers: [
          cipherView({ id: "a", name: "A" }),
          cipherView({ id: "b", name: "B", favorite: true }),
        ],
      });
      const chip = document.querySelector<HTMLButtonElement>(
        '[data-filter-key="favorites"] button',
      )!;
      expect(chip.getAttribute("aria-disabled")).toBeNull();
      fireEvent.click(chip);
      expect(rowNames()).toEqual(["B"]);
    });
  });

  describe("My vault outside the scope", () => {
    it("sends a My vault pick to All items and clears it from the chip", async () => {
      window.location.hash = `#/vault?vault.vault=${MY_VAULT}`;
      const result = setup({
        ciphers: [cipherView({ organizationId: "o" as never })],
        organizations: [
          Object.assign(new Organization(), {
            id: "o",
            name: "Org",
            enabled: true,
            productTierType: ProductTierType.Enterprise,
          }),
        ],
        scope: { type: VaultScopeType.Organization, organizationId: "o" } as never,
        scopedOrganizationId: "o" as never,
        orgRequiresDataOwnership: true,
        myVaultItemCount: 2,
      });
      await waitFor(() =>
        expect(result.navigate).toHaveBeenCalledWith(expect.anything(), {
          queryParams: { "vault.vault": MY_VAULT },
        }),
      );
    });
  });

  describe("batch bar selection source", () => {
    const ciphers = [cipherView({ id: "a", name: "A" }), cipherView({ id: "b", name: "B" })];

    it("registers a source and wraps selected ciphers as VaultItems", async () => {
      const batchBar = batchBarDouble();
      setup({ ciphers }, { batchBar });
      expect(batchBar.source()).toBeDefined();
      await userEvent.click(rowCheckbox(0)!);
      expect(batchBar.selected().map((item) => item.cipher?.id)).toEqual(["a"]);
      await userEvent.click(rowCheckbox(1)!);
      expect(batchBar.selected()).toHaveLength(2);
      await userEvent.click(rowCheckbox(0)!);
      expect(batchBar.selected().map((item) => item.cipher?.id)).toEqual(["b"]);
    });

    it("never offers a checkbox for a cipher that failed to decrypt", async () => {
      const broken = cipherView({ id: "x", name: "X" });
      broken.decryptionFailure = true;
      setup({ ciphers: [broken] }, { batchBar: batchBarDouble() });
      expect(rowCheckbox(0)).toBeNull();
    });

    it("clears the table's checkboxes when the batch bar clears the source", async () => {
      const batchBar = batchBarDouble();
      setup({ ciphers }, { batchBar });
      await userEvent.click(rowCheckbox(0)!);
      act(() => batchBar.source()!.clear());
      expect(rowCheckbox(0)!.checked).toBe(false);
      expect(batchBar.selected()).toHaveLength(0);
    });

    it("re-points the selection at new row objects and drops vanished rows", async () => {
      const batchBar = batchBarDouble();
      const result = setup({ ciphers }, { batchBar });
      await userEvent.click(rowCheckbox(0)!);
      await userEvent.click(rowCheckbox(1)!);
      const fresh = [cipherView({ id: "a", name: "A" })];
      result.rerenderWith({ ciphers: fresh });
      expect(batchBar.selected().map((item) => item.cipher)).toEqual([fresh[0]]);
      expect(rowCheckbox(0)!.checked).toBe(true);
    });

    it("excludes a selected item from the batch bar when a filter hides it", async () => {
      const batchBar = batchBarDouble();
      setup(
        {
          ciphers: [
            cipherView({ id: "a", name: "A" }),
            cipherView({ id: "b", name: "B", favorite: true }),
          ],
        },
        { batchBar },
      );
      await userEvent.click(rowCheckbox(0)!);
      await userEvent.click(document.querySelector('[data-filter-key="favorites"] button')!);
      expect(batchBar.selected()).toHaveLength(0);
    });

    it("caps the selection at MAX_SELECTION_COUNT", async () => {
      const batchBar = batchBarDouble();
      const many = Array.from({ length: MAX_SELECTION_COUNT + 5 }, (_, i) =>
        cipherView({ id: `c${i}`, name: `n${String(i).padStart(4, "0")}` }),
      );
      setup({ ciphers: many }, { batchBar });
      const header = document.querySelector<HTMLInputElement>(
        '[role="columnheader"] input[type="checkbox"]',
      )!;
      await userEvent.click(header);
      expect(batchBar.selected()).toHaveLength(MAX_SELECTION_COUNT);
    });

    it("holds a bottom margin only while something is selected", async () => {
      const { container } = setup({ ciphers }, { batchBar: batchBarDouble() });
      const host = container.firstElementChild as HTMLElement;
      expect(host.style.marginBottom).toBe("0px");
      await userEvent.click(rowCheckbox(0)!);
      expect(host.style.marginBottom).toBe("53px");
    });

    it("deregisters its source when unmounted", async () => {
      const batchBar = batchBarDouble();
      const result = setup({ ciphers }, { batchBar });
      result.unmount();
      expect(batchBar.source()).toBeUndefined();
    });
  });

  describe("row actions", () => {
    const run = jest.fn();
    beforeEach(() => run.mockReset());

    it("runs the action with the row's own item", () => {
      const ciphers = [cipherView({ id: "a", name: "A" }), cipherView({ id: "b", name: "B" })];
      setup({
        ciphers,
        rowActions: [{ id: "edit", label: "Edit", icon: "bwi-pencil-square", run }],
      });
      fireEvent.click(buttonNamed("optionsForItem:B"));
      fireEvent.click(buttonNamed("Edit"));
      expect(run).toHaveBeenCalledWith(ciphers[1]);
    });

    it("hides an action whose show predicate rejects the row, and the trigger when none remain", () => {
      setup({
        ciphers: [cipherView({ id: "a", name: "A" })],
        rowActions: [
          { id: "edit", label: "Edit", icon: "bwi-pencil-square", run, show: () => false },
        ],
      });
      expect(buttonsNamed("optionsForItem:A")).toHaveLength(0);
    });

    it("prompts for premium instead of running a gated action", () => {
      const result = setup({
        ciphers: [cipherView({ id: "a", name: "A" })],
        rowActions: [
          { id: "archive", label: "Archive", icon: "bwi-archive", run, premiumGated: () => true },
        ],
      });
      fireEvent.click(buttonNamed("optionsForItem:A"));
      fireEvent.click(document.getElementById("vault-items-table_menu-item_archive-a")!);
      expect(run).not.toHaveBeenCalled();
      expect(result.prompt.promptForPremium).toHaveBeenCalled();
    });

    it("opens the row's menu on right-click, letting shift+ctrl through", () => {
      setup({
        ciphers: [cipherView({ id: "a", name: "A" })],
        rowActions: [{ id: "edit", label: "Edit", icon: "bwi-pencil-square", run }],
      });
      const blocked = fireEvent.contextMenu(dataRows()[0], { shiftKey: true, ctrlKey: true });
      expect(blocked).toBe(true);
      expect(buttonsNamed("Edit")).toHaveLength(0);
      const allowed = fireEvent.contextMenu(dataRows()[0]);
      expect(allowed).toBe(false);
      expect(buttonsNamed("Edit")).toHaveLength(1);
    });

    it("offers Launch only for a launchable uri, and records the launch before opening", async () => {
      const result = setup({
        ciphers: [withUri(cipherView({ id: "a", name: "A" }), "https://a.com")],
      });
      fireEvent.click(buttonNamed("launchWebsite"));
      await waitFor(() =>
        expect(result.platformUtils.launchUri).toHaveBeenCalledWith("https://a.com"),
      );
      expect(result.cipherService.updateLastLaunchedDate).toHaveBeenCalledWith("a", "user-id");
    });

    it("omits Launch when the cipher has no uri", () => {
      setup({ ciphers: [cipherView()] });
      expect(buttonsNamed("launchWebsite")).toHaveLength(0);
    });

    it("offers neither Launch nor Copy for a cipher that failed to decrypt, but keeps the menu", () => {
      const broken = withUri(cipherView({ id: "a", name: "A" }), "https://a.com");
      broken.decryptionFailure = true;
      setup({
        ciphers: [broken],
        rowActions: [{ id: "edit", label: "Edit", icon: "bwi-pencil-square", run }],
      });
      expect(buttonsNamed("launchWebsite")).toHaveLength(0);
      expect(buttonsNamed("optionsForItem:A")).toHaveLength(1);
    });
  });

  it("passes the empty-state context to renderEmpty", () => {
    const renderEmpty = jest.fn(() => <p>empty</p>);
    setup({ ciphers: [], renderEmpty });
    expect(document.body.textContent).toContain("empty");
    expect(renderEmpty).toHaveBeenCalledWith(
      expect.objectContaining({ hasItems: false, filterValues: {} }),
    );
  });
});
