import { ClassProvider } from "@angular/core";
import { ActivatedRoute } from "@angular/router";

import {
  CipherFormConfigService,
  DefaultCipherFormConfigService,
  RoutedVaultFilterBridgeService,
  RoutedVaultFilterService,
} from "@bitwarden/vault";

import { AdminConsoleCipherFormConfigService } from "../../app/vault/org-vault/services/admin-console-cipher-form-config.service";

import { organizationReportProviders, personalReportProviders } from "./report-providers";

const classFor = (providers: unknown[], token: unknown) =>
  (providers as ClassProvider[]).find((p) => p.provide === token)?.useClass;

describe("report route providers", () => {
  it("personal reports get the default cipher form config, like ReportsModule", () => {
    expect(classFor(personalReportProviders, CipherFormConfigService)).toBe(
      DefaultCipherFormConfigService,
    );
    expect(personalReportProviders).toEqual(
      expect.arrayContaining([
        AdminConsoleCipherFormConfigService,
        RoutedVaultFilterService,
        RoutedVaultFilterBridgeService,
      ]),
    );
  });

  it("organization reports get the admin console cipher form config, like the Angular org reports", () => {
    expect(classFor(organizationReportProviders, CipherFormConfigService)).toBe(
      AdminConsoleCipherFormConfigService,
    );
    expect(classFor(organizationReportProviders, AdminConsoleCipherFormConfigService)).toBe(
      AdminConsoleCipherFormConfigService,
    );
    // Created in the page's node injector, so the filter reads the page's ActivatedRoute.
    expect(organizationReportProviders).toContainEqual({
      provide: RoutedVaultFilterService,
      useClass: RoutedVaultFilterService,
      deps: [ActivatedRoute],
    });
    expect(classFor(organizationReportProviders, RoutedVaultFilterBridgeService)).toBe(
      RoutedVaultFilterBridgeService,
    );
  });
});
