import { Provider, StaticProvider } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";

import { safeProvider } from "@bitwarden/ui-common";
import {
  CipherFormConfigService,
  DefaultCipherFormConfigService,
  RoutedVaultFilterBridgeService,
  RoutedVaultFilterService,
  VaultFilterServiceAbstraction,
} from "@bitwarden/vault";

import { AdminConsoleCipherFormConfigService } from "../../app/vault/org-vault/services/admin-console-cipher-form-config.service";

/**
 * Route providers for the personal React report pages. Mirrors `ReportsModule`, whose
 * providers the Angular report components inherit.
 */
export const personalReportProviders: Provider[] = [
  safeProvider({
    provide: CipherFormConfigService,
    useClass: DefaultCipherFormConfigService,
    useAngularDecorators: true,
  }),
  safeProvider(RoutedVaultFilterService),
  safeProvider(AdminConsoleCipherFormConfigService),
  safeProvider(RoutedVaultFilterBridgeService),
];

/**
 * Component-level providers for the organization React report pages (`reactComponentProviders`).
 * Mirrors the `providers` on each Angular organization report. They must sit in the page's
 * node injector: `RoutedVaultFilterService` reads `organizationId` from the page's
 * `ActivatedRoute`, and `AdminConsoleCipherFormConfigService` waits for it before opening an item.
 */
export const organizationReportProviders: StaticProvider[] = [
  {
    provide: AdminConsoleCipherFormConfigService,
    useClass: AdminConsoleCipherFormConfigService,
    deps: [],
  },
  { provide: CipherFormConfigService, useClass: AdminConsoleCipherFormConfigService, deps: [] },
  { provide: RoutedVaultFilterService, useClass: RoutedVaultFilterService, deps: [ActivatedRoute] },
  {
    provide: RoutedVaultFilterBridgeService,
    useClass: RoutedVaultFilterBridgeService,
    deps: [Router, RoutedVaultFilterService, VaultFilterServiceAbstraction],
  },
];
