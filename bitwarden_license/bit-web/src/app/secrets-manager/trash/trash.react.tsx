import { useEffect, useMemo, useRef, useState } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { Callout, DialogService } from "@bitwarden/react-components";
import { useI18n, useParams, useService } from "@bitwarden/react-core";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import { SecretListView } from "../models/view/secret-list.view";
import { SecretService } from "../secrets/secret.service";
import { NewMenu } from "../shared/new-menu.react";
import { SecretsListComponent } from "../shared/secrets-list.component";
import { SecretsList } from "../shared/secrets-list.react";
import { useSmRefresh } from "../shared/use-sm-refresh.react";
import {
  SecretHardDeleteDialog,
  SecretHardDeleteDialogData,
} from "./dialog/secret-hard-delete.react";
import { SecretRestoreDialog, SecretRestoreDialogData } from "./dialog/secret-restore.react";

/** React route for `#/sm/:organizationId/trash`. */
export function TrashPage() {
  const { t } = useI18n();
  const { organizationId: organizationIdParam } = useParams();
  const organizationId = organizationIdParam as OrganizationId;
  const secretService = useService(SecretService);
  const platform = useService(PlatformUtilsService);
  const i18n = useService(I18nService);
  const dialogs = useService(DialogService);
  const sources = useMemo(() => [secretService.secret$], [secretService]);
  const refresh = useSmRefresh(sources);
  const [secrets, setSecrets] = useState<SecretListView[]>();
  const request = useRef(0);

  useEffect(() => {
    if (!organizationId) return;
    const sequence = ++request.current;
    void secretService.getTrashedSecrets(organizationId).then((rows) => {
      if (sequence === request.current) setSecrets(rows);
    });
    return () => {
      request.current++;
    };
  }, [organizationId, refresh, secretService]);

  useEffect(() => () => dialogs.closeAll(), [dialogs]);

  return (
    <>
      <WebHeader title={t("trash")}>
        <NewMenu />
      </WebHeader>
      <Callout type="warning" title={t("warning")}>
        {t("trashCleanupWarning")}
      </Callout>
      <SecretsList
        secrets={secrets}
        trash
        onEditSecret={() => undefined}
        onViewSecret={() => undefined}
        onCopySecretName={() => undefined}
        onCopySecretValue={() => undefined}
        onCopySecretUuid={(id) => SecretsListComponent.copySecretUuid(id, platform, i18n)}
        onDeleteSecrets={(items) =>
          dialogs.open<string[], SecretHardDeleteDialogData>(SecretHardDeleteDialog, {
            data: { organizationId, secretIds: items.map((item) => item.id) },
            centerPosition: true,
          })
        }
        onNewSecret={() => undefined}
        onRestoreSecrets={(secretIds) =>
          dialogs.open<string[], SecretRestoreDialogData>(SecretRestoreDialog, {
            data: { organizationId, secretIds },
            centerPosition: true,
          })
        }
        onViewVersionHistory={() => undefined}
      />
    </>
  );
}
