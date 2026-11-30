import { firstValueFrom } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { Unassigned } from "@bitwarden/common/admin-console/models/collections";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import { isGuid } from "@bitwarden/guid";
import { ServiceLocator, WebGuard, WebGuardContext } from "@bitwarden/react-core";
import { All } from "@bitwarden/vault/models/routed-vault-filter.model";
import {
  defaultUserCollectionId,
  folderCommands,
  isPersonalOnly,
  MY_ITEMS_ROUTE,
  parseVaultScope,
  VaultScope,
  vaultScopeCommands,
  VaultScopeType,
} from "@bitwarden/vault/models/vault-scope";
import { MY_VAULT, NO_FOLDER } from "@bitwarden/vault/utils/vault-filter-predicates";
import { VAULT_FILTER_KEYS } from "@bitwarden/vault/components/vault-items-table/vault-items-table-filter-keys";
import { VAULT_FILTER_NAMESPACE } from "@bitwarden/vault/react/vault-items-table-data";
import { VaultNavItemType } from "@bitwarden/vault/models/vault-nav-view-model";
import { VaultNavService } from "@bitwarden/vault/services/vault-nav.service";

import {
  buildPath,
  QueryParams,
  requestQueryParams,
  requestSearch,
  routerPathname,
} from "./route-request";
import { rememberedParams, vaultFilterScopeOf } from "./vault-filter-memory";

/** The web client mounts the vault here (`VAULT_BASE_ROUTE`'s default). */
const VAULT_BASE = "/vault";

/** `scopedCollectionSegment`: a `:collectionId` param, else the route's `collectionId` data. */
function collectionSegment(context: WebGuardContext): string | null {
  return (
    context.params.collectionId ?? (context.data["collectionId"] as string | undefined) ?? null
  );
}

/** Port of `vaultScopeGuard`: unknown or unreachable `:vaultId` segments fall back to the vault root. */
export function vaultScopeGuard(locator: ServiceLocator): WebGuard {
  return async (context) => {
    const vaultNavService = locator.get(VaultNavService);
    const accountService = locator.get(AccountService);
    const collectionService = locator.get(CollectionService);

    const allItems = () => buildPath([VAULT_BASE]);
    const organizationVault = (organizationId: OrganizationId) =>
      buildPath(
        vaultScopeCommands({ type: VaultScopeType.Organization, organizationId }, VAULT_BASE),
      );

    const scope = parseVaultScope(context.params.vaultId ?? null, collectionSegment(context));
    if (scope == null) {
      return allItems();
    }

    if (scope.type !== VaultScopeType.MyVault && scope.type !== VaultScopeType.Organization) {
      return true;
    }

    const userId = await firstValueFrom(accountService.activeAccount$.pipe(getUserId));
    const nav = await firstValueFrom(vaultNavService.viewModel$(userId));

    if (scope.type === VaultScopeType.MyVault) {
      return isPersonalOnly(nav) ? allItems() : true;
    }

    const isMember = nav.vaults.some(
      ({ id, type }) => type !== VaultNavItemType.Personal && id === scope.organizationId,
    );

    if (!isMember) {
      return allItems();
    }

    const { organizationId, collectionId } = scope;

    if (collectionId == null) {
      return true;
    }

    // "My items" names a destination only for an organization that has such a collection.
    if (collectionId === MY_ITEMS_ROUTE) {
      return defaultUserCollectionId(organizationId, nav) == null ? allItems() : true;
    }

    // A shared folder is reachable only if the user holds it. Encrypted collections avoid waiting
    // on decryption during a critical path.
    const collections = await firstValueFrom(collectionService.encryptedCollections$(userId));

    const reachable = (collections ?? []).some(
      (collection) =>
        collection.id === collectionId && collection.organizationId === organizationId,
    );

    return reachable ? true : organizationVault(organizationId);
  };
}

/** Port of `organizationVaultGuard`: shared-folder pages exist only for organization vaults. */
export function organizationVaultGuard(): WebGuard {
  return ({ params }) => {
    const scope = parseVaultScope(params.vaultId ?? null);
    return scope?.type === VaultScopeType.Organization || buildPath([VAULT_BASE]);
  };
}

/** `vaultScopeOf(state)`: the filter-memory scope, or null when the route did not opt in. */
function filterMemoryScope(context: WebGuardContext): VaultScope | null {
  return vaultFilterScopeOf(context.data, context.params);
}

/** `hasFilterParams`: a URL that states any `vault.*` filter, even only a search term. */
function hasFilterParams(params: QueryParams): boolean {
  return Object.keys(params).some((key) => key.startsWith(`${VAULT_FILTER_NAMESPACE}.`));
}

/**
 * Port of `vaultFilterRestoreGuard`: a filter-less vault URL is redirected to the same path
 * carrying the filters last used. Register it after `vaultFilterLegacyRedirectGuard`. The
 * redirect keeps the request's path (Angular's snapshot-relative tree resolved to the same place
 * on these leaf routes).
 */
export function vaultFilterRestoreGuard(locator: ServiceLocator): WebGuard {
  return async (context) => {
    const scope = filterMemoryScope(context);
    if (scope == null) {
      return true;
    }

    const queryParams = requestQueryParams(context.request);
    // The URL states its own filters, including none when they were just cleared.
    if (hasFilterParams(queryParams)) {
      return true;
    }

    const remembered = await rememberedParams(locator, scope);
    if (Object.keys(remembered).length === 0) {
      return true;
    }

    // Merged over the incoming params so a deep link's own keys survive.
    return buildPath([routerPathname(context.request)], {
      queryParams: { ...queryParams, ...(remembered as QueryParams) },
    });
  };
}

/** Legacy `?type=` strings to their numeric `CipherType`. */
const LEGACY_TYPE_MAP: Record<string, CipherType> = {
  login: CipherType.Login,
  card: CipherType.Card,
  identity: CipherType.Identity,
  note: CipherType.SecureNote,
  sshKey: CipherType.SshKey,
  driversLicense: CipherType.DriversLicense,
  bankAccount: CipherType.BankAccount,
  passport: CipherType.Passport,
};

/** Legacy `?type=` values that are side-nav scopes now, with the route each redirects to. */
const LEGACY_SCOPE_MAP: Record<string, VaultScope> = {
  trash: { type: VaultScopeType.Trash },
  archive: { type: VaultScopeType.Archive },
};

const LEGACY_KEYS: ReadonlySet<string> = new Set([
  "type",
  "folderId",
  "sharedFolderId",
  "collectionId",
  "vaultId",
  "organizationId",
  "search",
]);

type LegacyParams = {
  type: string | null;
  folderId: string | null;
  sharedFolderId: string | null;
  organizationId: string | null;
  search: string | null;
};

function extractLegacyParams(params: URLSearchParams): LegacyParams {
  return {
    type: params.get("type"),
    folderId: params.get("folderId"),
    sharedFolderId: params.get("sharedFolderId") ?? params.get("collectionId"),
    organizationId: params.get("vaultId") ?? params.get("organizationId"),
    search: params.get("search"),
  };
}

function buildRedirectPatch(legacy: LegacyParams): Record<string, string> {
  const ns = VAULT_FILTER_NAMESPACE;
  const keys = VAULT_FILTER_KEYS;
  const patch: Record<string, string> = {};

  if (legacy.type === "favorites") {
    patch[`${ns}.${keys.favorites}`] = "true";
  } else if (legacy.type != null && LEGACY_TYPE_MAP[legacy.type] != null) {
    patch[`${ns}.${keys.type}`] = String(LEGACY_TYPE_MAP[legacy.type]);
  }

  if (legacy.folderId != null) {
    patch[`${ns}.${keys.folder}`] = legacy.folderId === Unassigned ? NO_FOLDER : legacy.folderId;
  }
  // `all` means "no shared-folder filter" in the new table: omit rather than map it.
  if (legacy.sharedFolderId != null && legacy.sharedFolderId !== All) {
    patch[`${ns}.${keys.sharedFolder}`] = legacy.sharedFolderId;
  }
  if (legacy.organizationId != null) {
    patch[`${ns}.${keys.vault}`] =
      legacy.organizationId === Unassigned ? MY_VAULT : legacy.organizationId;
  }
  if (legacy.search != null) {
    patch[`${ns}.${keys.search}`] = legacy.search;
  }

  return patch;
}

/** The folder id the URL names as its only filter, else undefined. */
function soleFolderId(legacy: LegacyParams, params: URLSearchParams): string | undefined {
  const { folderId, ...others } = legacy;
  const filteredByOthers =
    Object.values(others).some((value) => value != null) ||
    [...params.keys()].some((key) => key.startsWith(`${VAULT_FILTER_NAMESPACE}.`));

  return folderId != null && isGuid(folderId) && !filteredByOthers ? folderId : undefined;
}

/**
 * Port of `vaultFilterLegacyRedirectGuard`: with VFO1 on, legacy `?type=`/`?folderId=`/... params
 * become `vault.*` filters, scope values (`trash`, `archive`) become their own routes and a sole
 * guid folder becomes `/folders/:id`. Other params (`cipherId`, `action`) ride along.
 */
export function vaultFilterLegacyRedirectGuard(locator: ServiceLocator): WebGuard {
  return async ({ request }) => {
    const configService = locator.get(ConfigService);

    const params = requestSearch(request);
    const legacy = extractLegacyParams(params);
    if (!Object.values(legacy).some((v) => v != null)) {
      return true;
    }

    const patch = buildRedirectPatch(legacy);
    const scope = legacy.type == null ? undefined : LEGACY_SCOPE_MAP[legacy.type];

    // A folder id alone names a folder route rather than a filter chip.
    const folderId = soleFolderId(legacy, params);
    if (folderId != null) {
      delete patch[`${VAULT_FILTER_NAMESPACE}.${VAULT_FILTER_KEYS.folder}`];
    }

    // Nothing mapped (e.g. ?type=all).
    if (Object.keys(patch).length === 0 && scope == null && folderId == null) {
      return true;
    }

    if (!(await configService.getFeatureFlag(FeatureFlag.VFO1Foundation))) {
      return true;
    }

    // An untranslated `type` (`all`, or from a newer client) stays so the legacy filter still applies.
    const typeTranslated =
      patch[`${VAULT_FILTER_NAMESPACE}.${VAULT_FILTER_KEYS.type}`] != null ||
      patch[`${VAULT_FILTER_NAMESPACE}.${VAULT_FILTER_KEYS.favorites}`] != null;
    const keysToStrip = new Set(LEGACY_KEYS);
    if (legacy.type != null && !typeTranslated && scope == null) {
      keysToStrip.delete("type");
    }

    const queryParams: QueryParams = {};
    for (const key of new Set(params.keys())) {
      if (!keysToStrip.has(key)) {
        const values = params.getAll(key);
        queryParams[key] = values.length > 1 ? values : values[0];
      }
    }
    Object.assign(queryParams, patch);

    if (scope != null) {
      return buildPath(vaultScopeCommands(scope, VAULT_BASE), { queryParams });
    }

    if (folderId != null) {
      return buildPath(folderCommands(folderId), { queryParams });
    }

    // The same route with the rewritten params.
    return buildPath([routerPathname(request)], { queryParams });
  };
}
