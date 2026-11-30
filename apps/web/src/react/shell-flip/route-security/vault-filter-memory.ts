import { firstValueFrom } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getOptionalUserId } from "@bitwarden/common/auth/services/account.service";
import {
  StateProvider,
  UserKeyDefinition,
  VAULT_FILTER_DISK,
} from "@bitwarden/common/platform/state";
import { UserId } from "@bitwarden/common/types/guid";
import { ServiceLocator } from "@bitwarden/react-core";
import { parseVaultScope, scopeKey, VaultScope } from "@bitwarden/vault/models/vault-scope";
import { VAULT_FILTER_KEYS } from "@bitwarden/vault/components/vault-items-table/vault-items-table-filter-keys";
import { VAULT_FILTER_NAMESPACE } from "@bitwarden/vault/react/vault-items-table-data";

/**
 * React port of `VaultFilterMemoryService` (libs/vault/src/routing/vault-filter-memory.service.ts).
 * That service records on Angular's `NavigationEnd`, which never fires once React Router owns the
 * URL, and its module imports Angular's `Router` and the vault table component. So this file
 * mirrors its stored key, its allowlist and its write chain: the restore guard reads here, and the
 * shell's recorder (`useVaultFilterMemoryRecorder`) writes here.
 */

/** The same definition as `VAULT_FILTER_MEMORY` in the Angular service, so both share one value. */
const VAULT_FILTER_MEMORY = UserKeyDefinition.record<Record<string, unknown>>(
  VAULT_FILTER_DISK,
  "vaultFilterMemory",
  { deserializer: (obj) => obj, clearOn: ["logout"] },
);

/** Mirrors `REMEMBERED_KEYS`: search and pagination are deliberately left out. */
const REMEMBERED_KEYS: ReadonlySet<string> = new Set(
  [
    VAULT_FILTER_KEYS.type,
    VAULT_FILTER_KEYS.favorites,
    VAULT_FILTER_KEYS.vault,
    VAULT_FILTER_KEYS.sharedFolder,
    VAULT_FILTER_KEYS.folder,
    "sort",
    "direction",
  ].map((key) => `${VAULT_FILTER_NAMESPACE}.${key}`),
);

type QueryParams = Record<string, string | string[]>;

/**
 * One write chain per service graph (there is one per app). Reads await it, so a scope switch sees
 * the filters the scope it just left was recorded with, as in the Angular service.
 */
const pendingWrites = new WeakMap<ServiceLocator, Promise<unknown>>();

function activeUserId(locator: ServiceLocator): Promise<UserId | null> {
  return firstValueFrom(locator.get(AccountService).activeAccount$.pipe(getOptionalUserId));
}

/**
 * The filter-memory scope of a route that opted in through `data.vaultFilterScope`, or null.
 *
 * @param data the route's merged data.
 * @param params the route's params (`vaultId`, `collectionId`).
 */
export function vaultFilterScopeOf(
  data: Readonly<Record<string, unknown>>,
  params: Readonly<Record<string, string | undefined>>,
): VaultScope | null {
  if (data["vaultFilterScope"] !== true) {
    return null;
  }
  const collection = params.collectionId ?? (data["collectionId"] as string | undefined) ?? null;
  return parseVaultScope(params.vaultId ?? null, collection);
}

/** The subset of a vault URL's query params worth keeping. */
export function rememberableParams(params: QueryParams): QueryParams {
  return Object.fromEntries(Object.entries(params).filter(([key]) => REMEMBERED_KEYS.has(key)));
}

/** The remembered filter params for a scope, or `{}` if it hasn't been visited. */
export async function rememberedParams(
  locator: ServiceLocator,
  scope: VaultScope,
): Promise<Record<string, unknown>> {
  await pendingWrites.get(locator);
  const userId = await activeUserId(locator);
  if (userId == null) {
    return {};
  }
  const remembered = await firstValueFrom(
    locator.get(StateProvider).getUser(userId, VAULT_FILTER_MEMORY).state$,
  );
  return remembered?.[scopeKey(scope)] ?? {};
}

/**
 * Records the filters a navigation ended on for its scope.
 *
 * @param queryParams the URL's query params; only the rememberable ones are kept.
 */
export function recordVaultFilters(
  locator: ServiceLocator,
  scope: VaultScope,
  queryParams: QueryParams,
): void {
  const params = rememberableParams(queryParams);
  // The account active as the navigation ends, not whoever is active when the write lands.
  const recordedFor = activeUserId(locator);
  const previous = pendingWrites.get(locator) ?? Promise.resolve();
  pendingWrites.set(
    locator,
    previous
      .then(async () => {
        const userId = await recordedFor;
        if (userId == null) {
          return;
        }
        await locator
          .get(StateProvider)
          .getUser(userId, VAULT_FILTER_MEMORY)
          .update((prev) => ({ ...prev, [scopeKey(scope)]: params }));
      })
      // A failed write must not poison the chain for every read and write after it.
      .catch((): void => undefined),
  );
}
