import { useI18n } from "@bitwarden/react-core";
import { MyFolders } from "@bitwarden/vault-react";
import { VaultOrganizationUserNotifications } from "@bitwarden/vault/react/my-folders";

import { WebHeader } from "../../../../react/web-header";

/**
 * `#/folders` (web `MyFoldersComponent`): the shared My folders page under the web header. Its own
 * file: `oss-routing` imports it eagerly, and the barrel would drag the lazy vault page components
 * into the main bundle.
 */
export function MyFoldersPage() {
  const { t } = useI18n();
  return (
    <>
      <VaultOrganizationUserNotifications />
      <MyFolders header={<WebHeader title={t("myFolders")} />} />
    </>
  );
}
