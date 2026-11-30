import { useEffect, useRef } from "react";
import { useLocation, useMatches } from "react-router";

import { useServiceLocator } from "@bitwarden/react-core";

import { recordVaultFilters, vaultFilterScopeOf } from "./vault-filter-memory";

type RouteDataHandle = { data?: Readonly<Record<string, unknown>> } | undefined;

function queryParamsOf(search: string): Record<string, string | string[]> {
  const params: Record<string, string | string[]> = {};
  new URLSearchParams(search).forEach((value, key) => {
    const existing = params[key];
    params[key] =
      existing == null ? value : Array.isArray(existing) ? [...existing, value] : [existing, value];
  });
  return params;
}

/**
 * Records the vault filters each navigation ends on, the React counterpart of
 * `VaultFilterMemoryService`'s `NavigationEnd` subscription. The scope comes from the shallowest
 * matched route that opts in through `data.vaultFilterScope`: a child route showing an item shares
 * its vault's scope. Mount it once, under the router.
 */
export function useVaultFilterMemoryRecorder(): void {
  const locator = useServiceLocator();
  const location = useLocation();
  const matches = useMatches();
  const recordedKey = useRef<string | null>(null);

  // Once per navigation (each has its own `location.key`), including query-only ones.
  useEffect(() => {
    if (recordedKey.current === location.key) {
      return;
    }
    recordedKey.current = location.key;
    for (const match of matches) {
      const data = (match.handle as RouteDataHandle)?.data ?? {};
      const scope = vaultFilterScopeOf(data, match.params);
      if (scope != null) {
        recordVaultFilters(locator, scope, queryParamsOf(location.search));
        return;
      }
    }
  }, [locator, location.key, location.search, matches]);
}
