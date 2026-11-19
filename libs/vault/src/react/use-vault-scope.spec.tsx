import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { BehaviorSubject, of } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { VaultNavItemType, VaultsNavViewModel } from "../models/vault-nav-view-model";
import { VaultScopeType } from "../models/vault-scope";
import { MY_ITEMS_ROUTE_DATA } from "../routing/scoped-collection";
import { VAULT_BASE_ROUTE } from "../routing/vault-base-route";
import { VaultNavService } from "../services/vault-nav.service";

import { useVaultScope } from "./use-vault-scope";

const ORG = "11111111-1111-4111-8111-111111111111" as OrganizationId;
const MY_ITEMS_ID = "33333333-3333-4333-8333-333333333333" as CollectionId;

const navModel = {
  vaults: [
    { id: "user", label: "", icon: "bwi-vault", enabled: true, type: VaultNavItemType.Personal },
    {
      id: ORG,
      label: "Org",
      icon: "bwi-business",
      enabled: true,
      type: VaultNavItemType.Organization,
      defaultUserCollectionId: MY_ITEMS_ID,
    },
  ],
  organizationDataOwnership: false,
} as VaultsNavViewModel;

function setup({
  params = {},
  data,
  basePath = "/vault",
}: { params?: Record<string, string>; data?: Record<string, unknown> } & {
  basePath?: string;
} = {}) {
  const params$ = new BehaviorSubject<Record<string, string>>(params);
  const nav$ = new BehaviorSubject<VaultsNavViewModel | undefined>(undefined);
  const viewModel$ = jest.fn(() => nav$.pipe());
  const navigate = jest.fn().mockResolvedValue(true);
  const services = new Map<unknown, unknown>([
    [AccountService, { activeAccount$: of({ id: "user" }) }],
    [VaultNavService, { viewModel$: (userId: string) => viewModel$(userId) }],
    [VAULT_BASE_ROUTE, basePath],
  ]);
  const locator: ServiceLocator = {
    get: (token: unknown) => {
      if (!services.has(token)) {
        throw new Error("Missing service");
      }
      return services.get(token);
    },
    getOptional: (token: unknown) => services.get(token) ?? null,
  } as ServiceLocator;
  const wrapper = ({ children }: { children?: ReactNode }) => (
    <ServicesProvider locator={locator}>
      <NavigationProvider
        navigation={{ navigate, params$, queryParams$: of({}), routeData$: of(data ?? {}) }}
      >
        {children}
      </NavigationProvider>
    </ServicesProvider>
  );
  const hook = renderHook(() => useVaultScope(), { wrapper });
  // Nav emits after first render, as the real service does.
  const loadNav = () => act(() => nav$.next(navModel));
  return { hook, params$, loadNav, navigate, viewModel$ };
}

describe("useVaultScope", () => {
  it("reads the unscoped vault as All items, with no nav yet", () => {
    const { hook } = setup();
    expect(hook.result.current.scope).toEqual({ type: VaultScopeType.AllItems });
    expect(hook.result.current.nav).toBeUndefined();
  });

  it("reads the nav for the active user", () => {
    const { hook, loadNav, viewModel$ } = setup();
    loadNav();
    expect(viewModel$).toHaveBeenCalledWith("user");
    expect(hook.result.current.nav).toBe(navModel);
  });

  it("follows route param changes", () => {
    const { hook, params$ } = setup();
    act(() => params$.next({ vaultId: ORG }));
    expect(hook.result.current.scope).toEqual({
      type: VaultScopeType.Organization,
      organizationId: ORG,
    });
  });

  it("reads My items from route data and resolves it once the nav loads", () => {
    const { hook, loadNav } = setup({ params: { vaultId: ORG }, data: MY_ITEMS_ROUTE_DATA });
    expect(hook.result.current.collectionSegment).toBe("my-items");
    loadNav();
    expect(hook.result.current.scope).toEqual({
      type: VaultScopeType.Organization,
      organizationId: ORG,
      collectionId: MY_ITEMS_ID,
    });
  });

  it("builds and navigates scope URLs on the client's base route", async () => {
    const { hook, navigate } = setup({ basePath: "/tabs/vault" });

    expect(hook.result.current.commandsFor({ type: VaultScopeType.Trash })).toEqual([
      "/tabs/vault",
      "trash",
    ]);
    await hook.result.current.navigateToScope({
      type: VaultScopeType.Organization,
      organizationId: ORG,
      collectionId: "my-items",
    });
    expect(navigate).toHaveBeenLastCalledWith(["/tabs/vault", ORG, "my-items"]);

    await hook.result.current.navigateToSharedFolders(ORG);
    expect(navigate).toHaveBeenLastCalledWith(["/tabs/vault", ORG, "shared-folders"]);
  });
});
