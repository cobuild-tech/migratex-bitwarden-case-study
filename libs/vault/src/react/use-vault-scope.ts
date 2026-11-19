import { useCallback, useMemo } from "react";
import { EMPTY, Observable, switchMap } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  ServiceToken,
  useNavigate,
  useObservable,
  useParams,
  useRouteData,
  useService,
} from "@bitwarden/react-core";

import { VaultsNavViewModel } from "../models/vault-nav-view-model";
import { sharedFoldersCommands, VaultScope, vaultScopeCommands } from "../models/vault-scope";
import { VAULT_BASE_ROUTE } from "../routing/vault-base-route";
import { VaultNavService } from "../services/vault-nav.service";

import { vaultScopeState, VaultScopeState } from "./vault-scope-data";

/** `useService` takes class tokens; the Angular injector resolves the `InjectionToken` all the same. */
const VAULT_BASE_ROUTE_TOKEN = VAULT_BASE_ROUTE as unknown as ServiceToken<string>;

export type UseVaultScopeResult = VaultScopeState & {
  /** The side nav view model; `undefined` until the account's vaults load. */
  nav: VaultsNavViewModel | undefined;
  /** `vaultScopeCommands` on this client's vault base route. */
  commandsFor: (scope: VaultScope) => string[];
  /** Navigates to a scope's page. */
  navigateToScope: (scope: VaultScope) => Promise<boolean>;
  /** Navigates to an organization vault's shared folders list. */
  navigateToSharedFolders: (organizationId: OrganizationId) => Promise<boolean>;
};

/**
 * The vault scope of the current route, the React counterpart of `VaultNextComponent`'s scope
 * signals: route params (`:vaultId`, `:collectionId`), the "My items" sentinel from route data,
 * and the side nav that resolves them. Navigation goes through `vaultScopeCommands`, so URLs are
 * built in one place.
 *
 * Route data is read from the page's `ActivatedRoute` while the Angular router hosts React pages;
 * u31 swaps that for the React Router route handle. Without one (tests, dialogs) data is empty.
 */
export function useVaultScope(): UseVaultScopeResult {
  const params = useParams();
  const data = useRouteData();
  const accountService = useService(AccountService);
  const vaultNavService = useService(VaultNavService);
  const basePath = useService(VAULT_BASE_ROUTE_TOKEN);
  const navigate = useNavigate();

  const nav$: Observable<VaultsNavViewModel> = useMemo(
    () =>
      accountService.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => (userId == null ? EMPTY : vaultNavService.viewModel$(userId))),
      ),
    [accountService, vaultNavService],
  );
  const nav = useObservable<VaultsNavViewModel | undefined>(nav$, undefined);

  const state = useMemo(() => vaultScopeState({ params, data }, nav), [params, data, nav]);

  const commandsFor = useCallback(
    (scope: VaultScope) => vaultScopeCommands(scope, basePath),
    [basePath],
  );
  const navigateToScope = useCallback(
    (scope: VaultScope) => navigate(commandsFor(scope)),
    [navigate, commandsFor],
  );
  const navigateToSharedFolders = useCallback(
    (organizationId: OrganizationId) =>
      navigate([basePath, ...sharedFoldersCommands(organizationId).slice(1)]),
    [navigate, basePath],
  );

  return { ...state, nav, commandsFor, navigateToScope, navigateToSharedFolders };
}
