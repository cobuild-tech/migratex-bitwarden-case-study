import { useMemo } from "react";
import { switchMap } from "rxjs";

import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import {
  Button,
  DialogService,
  Icon,
  Menu,
  MenuItem,
  MenuTrigger,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useParams, useService } from "@bitwarden/react-core";

import { ProjectOperation } from "../projects/dialog/project-dialog.types";
import { ProjectDialog } from "../projects/dialog/project-dialog.react";
import { OperationType, SecretOperation } from "../secrets/dialog/secret-dialog.types";
import { SecretDialog } from "../secrets/dialog/secret-dialog.react";
import { ServiceAccountOperation } from "../service-accounts/dialog/service-account-dialog.types";
import { ServiceAccountDialog } from "../service-accounts/dialog/service-account-dialog.react";

/** The shared Secrets Manager Add menu; owner callbacks select React dialogs after each cutover. */
export function NewMenu({
  onNewProject,
  onNewSecret,
  onNewServiceAccount,
}: {
  onNewProject?: () => void;
  onNewSecret?: () => void;
  onNewServiceAccount?: () => void;
} = {}) {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const dialogs = useService(DialogService);
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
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

  const dialogData = {
    organizationId: organization?.id,
    operation: OperationType.Add,
    organizationEnabled: organization?.enabled,
  };

  return (
    <MenuTrigger
      menu={
        <Menu>
          <MenuItem
            type="button"
            start={<Icon name="bwi-collection" />}
            onClick={() => {
              if (onNewProject) {
                onNewProject();
              } else {
                dialogs.open<unknown, ProjectOperation>(ProjectDialog, {
                  data: dialogData,
                });
              }
            }}
          >
            {t("project")}
          </MenuItem>
          <MenuItem
            type="button"
            start={<Icon name="bwi-key" />}
            onClick={() => {
              if (onNewSecret) {
                onNewSecret();
              } else {
                dialogs.open<unknown, SecretOperation>(SecretDialog, {
                  data: dialogData,
                });
              }
            }}
          >
            {t("secret")}
          </MenuItem>
          <MenuItem
            type="button"
            start={<Icon name="bwi-wrench" />}
            onClick={() => {
              if (onNewServiceAccount) {
                onNewServiceAccount();
              } else {
                dialogs.open<unknown, ServiceAccountOperation>(ServiceAccountDialog, {
                  data: dialogData,
                });
              }
            }}
          >
            {t("machineAccount")}
          </MenuItem>
        </Menu>
      }
    >
      <Button type="button" buttonType="primary" startIcon="bwi-plus">
        {t("add")}
      </Button>
    </MenuTrigger>
  );
}
