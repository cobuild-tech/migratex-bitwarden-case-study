import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { Collection } from "@bitwarden/common/admin-console/models/collections";
import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { StateProvider } from "@bitwarden/common/platform/state";
import { CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
// eslint-disable-next-line no-restricted-imports
import { EncString } from "@bitwarden/legacy-crypto";
import {
  VaultNavItemType,
  VaultNavItemViewModel,
  VaultNavService,
  VaultsNavViewModel,
} from "@bitwarden/vault";

import { guardContext, locatorOf } from "./route-security-test-helpers";
import {
  organizationVaultGuard,
  vaultFilterLegacyRedirectGuard,
  vaultFilterRestoreGuard,
  vaultScopeGuard,
} from "./vault-guards";

const userId = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d" as UserId;
const organizationId = "1b2c3d4e-5f60-4a1b-8c2d-3e4f5a6b7c8d" as OrganizationId;
const otherOrganizationId = "9a8b7c6d-5e4f-4a3b-8c2d-1e2f3a4b5c6d" as OrganizationId;
const folderId = "5e6f7a8b-9c1d-4e2f-8a3b-4c5d6e7f8a9b";

describe("vaultScopeGuard", () => {
  const personalVault: VaultNavItemViewModel = {
    id: userId,
    label: "My vault",
    color: "coral",
    icon: "bwi-user",
    type: VaultNavItemType.Personal,
    enabled: true,
  };
  const organizationVault: VaultNavItemViewModel = {
    id: organizationId,
    label: "Acme corporation",
    icon: "bwi-business",
    type: VaultNavItemType.Organization,
    enabled: true,
  };
  const dataOwnershipVault: VaultNavItemViewModel = {
    ...organizationVault,
    defaultUserCollectionId: folderId as CollectionId,
  };

  const collection = (id: string, orgId: OrganizationId = organizationId) =>
    new Collection({
      id: id as CollectionId,
      organizationId: orgId,
      name: new EncString("2.abc123|def456==|ghi789=="),
    });

  function setup(
    vaults: VaultNavItemViewModel[] = [personalVault, organizationVault],
    collections: Collection[] = [],
    organizationDataOwnership = false,
  ) {
    const vaultNavService = mock<VaultNavService>();
    const viewModel: VaultsNavViewModel = { vaults, organizationDataOwnership };
    vaultNavService.viewModel$.mockReturnValue(of(viewModel));
    const accountService = mock<AccountService>();
    accountService.activeAccount$ = of({ id: userId } as Account);
    const collectionService = mock<CollectionService>();
    collectionService.encryptedCollections$.mockReturnValue(of(collections));
    const guard = vaultScopeGuard(
      locatorOf([
        [VaultNavService, vaultNavService],
        [AccountService, accountService],
        [CollectionService, collectionService],
      ]),
    );
    return { guard, vaultNavService, collectionService };
  }

  const run = (
    guard: ReturnType<typeof setup>["guard"],
    vaultId?: string,
    collectionId?: string,
  ) => {
    const inData = collectionId === "my-items";
    return guard(
      guardContext("/vault", {
        params: {
          ...(vaultId == null ? {} : { vaultId }),
          ...(collectionId == null || inData ? {} : { collectionId }),
        },
        data: inData ? { collectionId } : {},
      }),
    );
  };

  it("allows the personal vault when the account has another vault", async () => {
    expect(await run(setup().guard, "my-vault")).toBe(true);
  });

  it("redirects the personal vault to All items when it is the only vault", async () => {
    expect(await run(setup([personalVault]).guard, "my-vault")).toBe("/vault");
  });

  it("allows the personal vault under organization data ownership", async () => {
    expect(await run(setup([dataOwnershipVault], [], true).guard, "my-vault")).toBe(true);
  });

  it("allows trash and the archive without resolving the nav", async () => {
    const { guard, vaultNavService } = setup();
    expect(await run(guard, "trash")).toBe(true);
    expect(await run(guard, "archive")).toBe(true);
    expect(vaultNavService.viewModel$).not.toHaveBeenCalled();
  });

  it("allows a member organization and redirects a stranger or a typo to All items", async () => {
    const { guard } = setup();
    expect(await run(guard, organizationId)).toBe(true);
    expect(await run(guard, otherOrganizationId)).toBe("/vault");
    expect(await run(guard, "typo")).toBe("/vault");
    expect(await run(guard, userId)).toBe("/vault");
  });

  describe("a shared folder drill-in", () => {
    it("allows a folder the user holds", async () => {
      const { guard } = setup(undefined, [collection(folderId)]);
      expect(await run(guard, organizationId, folderId)).toBe(true);
    });

    it("falls back to the organization vault for a folder the user cannot reach", async () => {
      const { guard } = setup(undefined, [collection("6f7a8b9c-1d2e-4f3a-8b4c-5d6e7f8a9b0c")]);
      expect(await run(guard, organizationId, folderId)).toBe(`/vault/${organizationId}`);
    });

    it("falls back to the organization vault for a folder another organization owns", async () => {
      const { guard } = setup(undefined, [collection(folderId, otherOrganizationId)]);
      expect(await run(guard, organizationId, folderId)).toBe(`/vault/${organizationId}`);
    });

    it("redirects to All items under an organization the user has left", async () => {
      const { guard } = setup([personalVault], [collection(folderId)]);
      expect(await run(guard, organizationId, folderId)).toBe("/vault");
    });

    it("redirects to All items for a vault that can hold none, and for a non-guid segment", async () => {
      const { guard } = setup(undefined, [collection(folderId)]);
      expect(await run(guard, "trash", folderId)).toBe("/vault");
      expect(await run(guard, organizationId, "not-a-guid")).toBe("/vault");
    });

    it("does not decrypt: it reads the encrypted collections only", async () => {
      const { guard, collectionService } = setup(undefined, [collection(folderId)]);
      await run(guard, organizationId, folderId);
      expect(collectionService.encryptedCollections$).toHaveBeenCalledWith(userId);
      expect(collectionService.decryptedCollections$).not.toHaveBeenCalled();
    });
  });

  describe("a vault drilled into My items", () => {
    it("allows it for an organization with such a collection", async () => {
      const { guard } = setup([personalVault, dataOwnershipVault], [], true);
      expect(await run(guard, organizationId, "my-items")).toBe(true);
    });

    it("redirects to All items for an organization that has none", async () => {
      expect(await run(setup().guard, organizationId, "my-items")).toBe("/vault");
    });
  });
});

describe("organizationVaultGuard", () => {
  it("admits organization vaults only", () => {
    const guard = organizationVaultGuard();
    expect(guard(guardContext("/vault", { params: { vaultId: organizationId } }))).toBe(true);
    expect(guard(guardContext("/vault", { params: { vaultId: "trash" } }))).toBe("/vault");
    expect(guard(guardContext("/vault", { params: { vaultId: "my-vault" } }))).toBe("/vault");
  });
});

describe("vaultFilterRestoreGuard", () => {
  function setup(remembered: Record<string, Record<string, string>> | undefined) {
    const accountService = mock<AccountService>();
    accountService.activeAccount$ = of({ id: userId } as Account);
    const stateProvider = mock<StateProvider>();
    const getUser = jest.fn().mockReturnValue({ state$: of(remembered) });
    stateProvider.getUser = getUser as never;
    const guard = vaultFilterRestoreGuard(
      locatorOf([
        [AccountService, accountService],
        [StateProvider, stateProvider],
      ]),
    );
    return { guard, getUser };
  }
  const scoped = (path: string, params: Record<string, string> = {}) =>
    guardContext(path, { params, data: { vaultFilterScope: true } });

  it("redirects a filter-less URL to the remembered filters, keeping deep link params", async () => {
    const { guard } = setup({ allItems: { "vault.type": "1" } });
    expect(await guard(scoped("/vault?cipherId=abc"))).toBe("/vault?cipherId=abc&vault.type=1");
  });

  it("reads the memory under the scope the route resolves to", async () => {
    const { guard } = setup({ [organizationId]: { "vault.favorites": "true" } });
    expect(await guard(scoped(`/vault/${organizationId}`, { vaultId: organizationId }))).toBe(
      `/vault/${organizationId}?vault.favorites=true`,
    );
  });

  it("passes through when the URL states its filters, even only a search", async () => {
    const { guard, getUser } = setup({ allItems: { "vault.type": "1" } });
    expect(await guard(scoped("/vault?vault.search=x"))).toBe(true);
    expect(getUser).not.toHaveBeenCalled();
  });

  it("passes through when nothing is remembered", async () => {
    expect(await setup(undefined).guard(scoped("/vault"))).toBe(true);
    expect(await setup({ allItems: {} }).guard(scoped("/vault"))).toBe(true);
  });

  it("passes through on a route that did not opt in", async () => {
    const { guard } = setup({ allItems: { "vault.type": "1" } });
    expect(await guard(guardContext("/vault"))).toBe(true);
  });
});

describe("vaultFilterLegacyRedirectGuard", () => {
  const run = (path: string, vfo1: boolean) => {
    const configService = mock<ConfigService>();
    configService.getFeatureFlag.mockResolvedValue(vfo1);
    return vaultFilterLegacyRedirectGuard(locatorOf([[ConfigService, configService]]))(
      guardContext(path),
    );
  };

  it("passes through with the flag off", async () => {
    expect(await run("/vault?type=login", false)).toBe(true);
    expect(await run("/vault?type=trash", false)).toBe(true);
  });

  it("passes through with no legacy params", async () => {
    expect(await run("/vault", true)).toBe(true);
    expect(await run("/vault?vault.type=1", true)).toBe(true);
  });

  it("maps ?type= to the namespaced filter", async () => {
    expect(await run("/vault?type=login", true)).toBe("/vault?vault.type=1");
    expect(await run("/vault?type=favorites", true)).toBe("/vault?vault.favorites=true");
  });

  it("passes through for unmapped types like ?type=all", async () => {
    expect(await run("/vault?type=all", true)).toBe(true);
  });

  it("redirects ?type=trash and ?type=archive to their own routes", async () => {
    expect(await run("/vault?type=trash", true)).toBe("/vault/trash");
    expect(await run("/vault?type=archive&cipherId=1", true)).toBe("/vault/archive?cipherId=1");
  });

  it("redirects a sole guid folder to /folders/:id and keeps other filters as chips", async () => {
    expect(await run(`/vault?folderId=${folderId}`, true)).toBe(`/folders/${folderId}`);
    expect(await run(`/vault?folderId=${folderId}&type=login`, true)).toBe(
      `/vault?vault.type=1&vault.folder=${folderId}`,
    );
  });

  it("maps the folder, shared folder and vault params", async () => {
    expect(await run("/vault?folderId=unassigned", true)).toBe("/vault?vault.folder=noFolder");
    expect(await run("/vault?sharedFolderId=c1&vaultId=unassigned", true)).toBe(
      "/vault?vault.sharedFolder=c1&vault.vault=myVault",
    );
    expect(await run("/vault?collectionId=c2", true)).toBe("/vault?vault.sharedFolder=c2");
    expect(await run("/vault?sharedFolderId=all&search=hi", true)).toBe("/vault?vault.search=hi");
  });

  it("keeps an untranslated type while converting other params", async () => {
    expect(await run("/vault?type=all&vaultId=o1", true)).toBe("/vault?type=all&vault.vault=o1");
  });

  it("reads the same feature flag as the Angular guard", async () => {
    const configService = mock<ConfigService>();
    configService.getFeatureFlag.mockResolvedValue(true);
    await vaultFilterLegacyRedirectGuard(locatorOf([[ConfigService, configService]]))(
      guardContext("/vault?type=login"),
    );
    expect(configService.getFeatureFlag).toHaveBeenCalledWith(FeatureFlag.VFO1Foundation);
  });
});
