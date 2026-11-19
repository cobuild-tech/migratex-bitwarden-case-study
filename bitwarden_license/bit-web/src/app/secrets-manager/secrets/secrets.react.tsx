import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { DialogService, Search, ToastService } from "@bitwarden/react-components";
import { useI18n, useNavigate, useParams, useQueryParams, useService } from "@bitwarden/react-core";
import { openEntityEventsDialog } from "@bitwarden/web-vault/app/dirt/event-logs/components/entity-events/entity-events.component";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import { SecretListView } from "../models/view/secret-list.view";
import {
  OperationType as ProjectOperationType,
  ProjectOperation,
} from "../projects/dialog/project-dialog.component";
import { ProjectDialog } from "../projects/dialog/project-dialog.react";
import { NewMenu } from "../shared/new-menu.react";
import { SecretsListComponent } from "../shared/secrets-list.component";
import { SecretsList } from "../shared/secrets-list.react";
import { useSmRefresh } from "../shared/use-sm-refresh.react";
import { SecretDeleteDialog, SecretDeleteDialogData } from "./dialog/secret-delete.react";
import { OperationType, SecretOperation } from "./dialog/secret-dialog.component";
import { SecretDialog } from "./dialog/secret-dialog.react";
import { openSecretVersionHistory } from "./dialog/secret-version-dialog.react";
import { SecretViewDialog } from "./dialog/secret-view-dialog.react";
import { SecretViewDialogParams } from "./dialog/secret-view-dialog.component";
import { SecretService } from "./secret.service";

/** React route for `#/sm/:organizationId/secrets`. */
export function SecretsPage() {
  const { t } = useI18n();
  const { organizationId: organizationIdParam } = useParams();
  const organizationId = organizationIdParam as OrganizationId;
  const query = useQueryParams();
  const navigate = useNavigate();
  const secretService = useService(SecretService);
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
  const platform = useService(PlatformUtilsService);
  const i18n = useService(I18nService);
  const log = useService(LogService);
  const dialogs = useService(DialogService);
  const angularDialogs = useService(AngularDialogService);
  const toast = useService(ToastService);
  const sources = useMemo(() => [secretService.secret$], [secretService]);
  const refresh = useSmRefresh(sources);
  const [secrets, setSecrets] = useState<SecretListView[]>();
  const [search, setSearch] = useState(query.search ?? "");
  const [organizationEnabled, setOrganizationEnabled] = useState(false);
  const [userIsAdmin, setUserIsAdmin] = useState(false);
  const request = useRef(0);
  const handledViewEvents = useRef<string | undefined>(undefined);

  const openEventsById = useCallback(
    (name: string, id: string) =>
      openEntityEventsDialog(angularDialogs, {
        data: { name, organizationId, entityId: id, entity: "secret" },
      }),
    [angularDialogs, organizationId],
  );

  useEffect(() => {
    if (!organizationId) return;
    const sequence = ++request.current;
    void (async () => {
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const organization = await firstValueFrom(
        organizations.organizations$(userId).pipe(getOrganizationById(organizationId)),
      );
      const rows = await secretService.getSecrets(organizationId);
      if (sequence !== request.current) return;
      setOrganizationEnabled(organization?.enabled ?? false);
      setUserIsAdmin(organization?.isAdmin ?? false);
      setSecrets(rows);
    })();
    return () => {
      request.current++;
    };
  }, [accounts, organizationId, organizations, refresh, secretService]);

  useEffect(() => {
    const id = query.viewEvents;
    if (!id || !secrets || handledViewEvents.current === id) return;
    handledViewEvents.current = id;
    void (async () => {
      let target = secrets.find((secret) => secret.id === id);
      if (!target && userIsAdmin) {
        target = (await secretService.getTrashedSecrets(organizationId)).find(
          (secret) => secret.id === id,
        );
      }
      if (target) {
        openEventsById(target.name, target.id);
      } else if (userIsAdmin) {
        openEventsById(t("nameUnavailableSecretDeleted", id), id);
      } else {
        toast.showToast({ variant: "error", message: t("unknownSecret") });
      }
      await navigate([], { queryParams: { search } });
    })();
  }, [
    navigate,
    openEventsById,
    organizationId,
    query.viewEvents,
    search,
    secretService,
    secrets,
    t,
    toast,
    userIsAdmin,
  ]);

  useEffect(() => () => dialogs.closeAll(), [dialogs]);

  const openSecret = (operation: OperationType, secretId?: string) => {
    dialogs.closeAll();
    dialogs.open<void, SecretOperation>(SecretDialog, {
      data: { organizationId, operation, secretId, organizationEnabled },
    });
  };
  const openProject = () =>
    dialogs.open<void, ProjectOperation>(ProjectDialog, {
      data: {
        organizationId,
        operation: ProjectOperationType.Add,
        organizationEnabled,
      },
    });
  const openVersionHistory = async (secretId: string) => {
    await openSecretVersionHistory(
      { dialogs, secrets: secretService, i18n, log, toast },
      organizationId,
      secretId,
    );
  };

  return (
    <>
      <WebHeader title={t("secrets")}>
        <Search
          value={search}
          onChange={setSearch}
          placeholder={t("searchSecrets")}
          className="tw-w-80"
        />
        <NewMenu onNewProject={openProject} onNewSecret={() => openSecret(OperationType.Add)} />
      </WebHeader>
      <SecretsList
        secrets={secrets}
        search={search}
        onEditSecret={(id) => openSecret(OperationType.Edit, id)}
        onViewSecret={(secretId) =>
          dialogs.open<void, SecretViewDialogParams>(SecretViewDialog, {
            data: { organizationId, secretId },
          })
        }
        onViewVersionHistory={(id) => void openVersionHistory(id)}
        onDeleteSecrets={(items) =>
          dialogs.open<boolean, SecretDeleteDialogData>(SecretDeleteDialog, {
            data: { secrets: items },
            centerPosition: true,
          })
        }
        onNewSecret={() => openSecret(OperationType.Add)}
        onCopySecretName={(name) => SecretsListComponent.copySecretName(name, platform, i18n)}
        onCopySecretValue={(id) => {
          void SecretsListComponent.copySecretValue(id, platform, i18n, secretService, log);
        }}
        onCopySecretUuid={(id) => SecretsListComponent.copySecretUuid(id, platform, i18n)}
        onRestoreSecrets={() => undefined}
      />
    </>
  );
}
