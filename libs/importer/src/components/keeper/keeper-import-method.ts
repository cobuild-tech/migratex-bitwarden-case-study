import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ClientType } from "@bitwarden/common/enums";

export type KeeperImportMethod = "direct" | "csv" | "json";

export function defaultKeeperImportMethod(
  platformUtilsService: PlatformUtilsService,
): KeeperImportMethod {
  const client = platformUtilsService.getClientType();
  return client === ClientType.Desktop || client === ClientType.Browser ? "direct" : "csv";
}
