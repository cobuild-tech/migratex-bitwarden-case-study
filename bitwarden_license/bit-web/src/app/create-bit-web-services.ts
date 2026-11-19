import { ContainerProviderInput } from "@bitwarden/react-core";
import {
  CreateWebServicesOptions,
  createWebServices,
} from "@bitwarden/web-vault/react/shell-flip/create-web-services";

import { bitSafeProviders } from "./bit-providers";

/** The OSS container with the commercial layer on top, as `bit-cli` layers on the OSS CLI. */
export function createBitWebServices(options: Omit<CreateWebServicesOptions, "layers"> = {}) {
  return createWebServices({
    ...options,
    layers: [bitSafeProviders as unknown as ContainerProviderInput[]],
  });
}
