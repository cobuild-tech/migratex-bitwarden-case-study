import { useMemo } from "react";
import { switchMap } from "rxjs";

import { DeactivatedOrg } from "@bitwarden/assets/svg";
import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { DialogService, StatusLockup, Svg } from "@bitwarden/react-components";
import { useI18n, useObservable, useParams, useService } from "@bitwarden/react-core";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import {
  OperationType as ProjectOperationType,
  ProjectOperation,
} from "../projects/dialog/project-dialog.component";
import { ProjectDialog } from "../projects/dialog/project-dialog.react";
import { NewMenu } from "./new-menu.react";

/** React route for `#/sm/:organizationId/organization-suspended`. */
export function OrgSuspendedPage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
  const dialogs = useService(DialogService);
  const organization$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) =>
          organizations.organizations$(userId).pipe(getOrganizationById(organizationId)),
        ),
      ),
    [accounts, organizationId, organizations],
  );
  const organization = useObservable(organization$, undefined);

  return (
    <>
      <WebHeader title={organization?.name}>
        <NewMenu
          onNewProject={() =>
            dialogs.open<void, ProjectOperation>(ProjectDialog, {
              data: {
                organizationId: organization?.id,
                operation: ProjectOperationType.Add,
                organizationEnabled: organization?.enabled,
              },
            })
          }
        />
      </WebHeader>
      <StatusLockup
        graphic={<Svg content={DeactivatedOrg} />}
        title={t("organizationIsDisabled")}
        description={t("secretsAccessSuspended")}
      />
    </>
  );
}
