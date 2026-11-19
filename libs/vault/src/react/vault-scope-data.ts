import { VaultsNavViewModel } from "../models/vault-nav-view-model";
import {
  ALL_ITEMS_SCOPE,
  MY_ITEMS_ROUTE,
  parseVaultScope,
  resolveVaultScope,
  scopeKey,
  VaultScope,
} from "../models/vault-scope";

/** Route params and data as plain records, the shape React pages read them in. */
export type VaultScopeRouteInput = {
  params: Readonly<Record<string, string | undefined>>;
  data?: Readonly<Record<string, unknown>>;
};

/**
 * Everything `VaultNextComponent` derives from its route: the raw segments, the scope as the URL
 * names it, and the scope once the side nav has resolved it.
 */
export type VaultScopeState = {
  /** The `:vaultId` segment, or `null` on the unscoped vault. */
  vaultId: string | null;
  /** The collection segment: `:collectionId`, or the "My items" sentinel from route data. */
  collectionSegment: string | null;
  /** The scope as the URL names it, before the nav resolves it. Keys the filter memory. */
  parsedScope: VaultScope;
  /** The scope after {@link resolveVaultScope}. What the page shows. */
  scope: VaultScope;
  /** {@link scopeKey} of {@link parsedScope}: the vault table's filter state key. */
  filterScopeKey: string;
  /** Whether the URL has drilled into a shared folder (not "My items"). */
  collectionSelected: boolean;
};

/**
 * The collection segment a route names. Same rule as `scopedCollectionSegment` (which takes an
 * Angular `ParamMap`): a `:collectionId` param wins, else the `collectionId` in route data
 * (`MY_ITEMS_ROUTE_DATA`).
 */
export function collectionSegmentOf({ params, data }: VaultScopeRouteInput): string | null {
  return params["collectionId"] ?? (data?.["collectionId"] as string | undefined) ?? null;
}

/**
 * The scope state for a route, the React counterpart of `VaultNextComponent`'s `vaultScope`,
 * `parsedVaultScope`, `filterScopeKey` and `collectionSelected` signals. An unresolvable scope
 * falls back to All items, as the component does (`vaultScopeGuard` has already redirected).
 */
export function vaultScopeState(
  route: VaultScopeRouteInput,
  nav: VaultsNavViewModel | undefined,
): VaultScopeState {
  const vaultId = route.params["vaultId"] ?? null;
  const collectionSegment = collectionSegmentOf(route);
  const parsedScope = parseVaultScope(vaultId, collectionSegment) ?? ALL_ITEMS_SCOPE;
  const scope = resolveVaultScope(vaultId, collectionSegment, nav) ?? ALL_ITEMS_SCOPE;
  return {
    vaultId,
    collectionSegment,
    parsedScope,
    scope,
    filterScopeKey: scopeKey(parsedScope),
    collectionSelected: collectionSegment != null && collectionSegment !== MY_ITEMS_ROUTE,
  };
}
