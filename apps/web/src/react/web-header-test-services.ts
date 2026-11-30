import { of } from "rxjs";

import { LogoutService } from "@bitwarden/auth/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { VaultTimeoutSettingsService } from "@bitwarden/common/key-management/vault-timeout";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { LockService } from "@bitwarden/unlock";

import { ProductSwitcherService } from "../app/layouts/product-switcher/shared/product-switcher.service";

/**
 * Test-only defaults for the services the page header chrome (`WebHeader`: product switcher and
 * account menu) resolves. With no products and no active account both render nothing, so page specs
 * only provide what the page itself uses. A spec's own entry for a token wins over these.
 */
export function webHeaderTestServices(): [unknown, unknown][] {
  return [
    [ProductSwitcherService, { products$: of({ bento: [], other: [] }) }],
    [AccountService, { activeAccount$: of(null) }],
    [VaultTimeoutSettingsService, { availableVaultTimeoutActions$: () => of([]) }],
    [PlatformUtilsService, { isSelfHost: () => false }],
    [LockService, {}],
    [LogoutService, {}],
  ];
}

/** Adds each {@link webHeaderTestServices} entry the map does not already have. */
export function withWebHeaderTestServices<M extends Map<unknown, unknown>>(services: M): M {
  for (const [token, value] of webHeaderTestServices()) {
    if (!services.has(token)) services.set(token, value);
  }
  return services;
}
