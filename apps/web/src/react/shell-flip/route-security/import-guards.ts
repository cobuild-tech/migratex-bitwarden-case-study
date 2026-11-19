import { isImportPickerVendor } from "@bitwarden/importer-react";
import { ServiceLocator, WebGuard } from "@bitwarden/react-core";

import { buildPath } from "./route-request";

/**
 * Port of `canActivateImportType(redirectTo)`: an invalid `:importType` redirects before the lazy
 * chunk loads. The id's argument is the redirect (`canActivateImportType:/tools/import`).
 */
export function canActivateImportType(redirectTo: string): WebGuard {
  return ({ params }) => {
    const param = params.importType;
    if (param && isImportPickerVendor(param)) {
      return true;
    }
    return buildPath([redirectTo]);
  };
}

export function importGuardTable(
  _locator: ServiceLocator,
): Record<"canActivateImportType:/tools/import", WebGuard> {
  return { "canActivateImportType:/tools/import": canActivateImportType("/tools/import") };
}
