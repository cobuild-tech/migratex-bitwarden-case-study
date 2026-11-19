import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { NoResults } from "@bitwarden/assets/svg";
import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import {
  Button,
  Checkbox,
  DialogService,
  Icon,
  IconButton,
  Link,
  Menu,
  MenuItem,
  MenuTrigger,
  Search,
  SortableHeader,
  Spinner,
  StatusLockup,
  Svg,
  Table,
  TableCell,
  TableDataSource,
  TableHeaderCell,
  TableRow,
  ToastService,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useParams, useQueryParams, useService } from "@bitwarden/react-core";
import { openEntityEventsDialog } from "@bitwarden/web-vault/app/dirt/event-logs/components/entity-events/entity-events.component";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import {
  ServiceAccountSecretsDetailsView,
  ServiceAccountView,
} from "../models/view/service-account.view";
import { formatMediumDate } from "../shared/medium-date";
import { NewMenu } from "../shared/new-menu.react";
import { useSmRefresh } from "../shared/use-sm-refresh.react";
import { useViewEventsAllowed } from "../shared/use-view-events-allowed.react";
import {
  ServiceAccountDeleteDialog,
  ServiceAccountDeleteDialogData,
} from "./dialog/service-account-delete-dialog.react";
import { OperationType, ServiceAccountOperation } from "./dialog/service-account-dialog.component";
import { ServiceAccountDialog } from "./dialog/service-account-dialog.react";
import { ServiceAccountService } from "./service-account.service";

type ListProps = {
  accounts?: ServiceAccountSecretsDetailsView[];
  search: string;
  onAdd: () => void;
  onEdit: (id: string) => void;
  onDelete: (accounts: ServiceAccountView[]) => void;
};

export function ServiceAccountsList({ accounts, search, onAdd, onEdit, onDelete }: ListProps) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const angularDialogs = useService(AngularDialogService);
  const viewEventsAllowed = useViewEventsAllowed();
  const toast = useService(ToastService);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const source = useMemo(() => {
    const value = new TableDataSource<ServiceAccountSecretsDetailsView>();
    value.sort = { column: "name", direction: "asc" };
    return value;
  }, []);
  useEffect(() => {
    source.setData(accounts ?? []);
    setSelected(new Set());
  }, [accounts, source]);
  useEffect(() => {
    source.filter = search;
    setSelected(new Set());
  }, [search, source]);
  const allSelected = selected.size > 0 && selected.size === source.filteredData.length;
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const bulkDelete = () =>
    selected.size
      ? onDelete((accounts ?? []).filter((a) => selected.has(a.id)))
      : toast.showToast({
          variant: "error",
          title: t("errorOccurred"),
          message: t("nothingSelected"),
        });
  const openEvents = (account: ServiceAccountView) =>
    openEntityEventsDialog(angularDialogs, {
      data: {
        name: account.name,
        organizationId: account.organizationId,
        entityId: account.id,
        entity: "service-account",
      },
    });
  if (!accounts)
    return (
      <div className="tw-items-center tw-justify-center tw-pt-64 tw-text-center">
        <Spinner />
      </div>
    );
  if (!accounts.length)
    return (
      <StatusLockup
        graphic={<Svg content={NoResults} />}
        title={t("machineAccountsNoItemsTitle")}
        description={t("machineAccountsNoItemsMessage")}
        button={
          <Button type="button" buttonType="secondary" onClick={onAdd}>
            {t("addMachineAccount")}
          </Button>
        }
      />
    );
  return (
    <Table
      dataSource={source}
      header={
        <tr>
          <TableHeaderCell className="tw-w-0">
            <Checkbox
              checked={allSelected}
              indeterminate={selected.size > 0 && !allSelected}
              aria-label={t("selectAll")}
              onChange={() =>
                setSelected(allSelected ? new Set() : new Set(source.filteredData.map((a) => a.id)))
              }
            />
          </TableHeaderCell>
          <SortableHeader dataSource={source} column="name" colSpan={2}>
            {t("name")}
          </SortableHeader>
          <TableHeaderCell>{t("secrets")}</TableHeaderCell>
          <SortableHeader dataSource={source} column="revisionDate">
            {t("lastEdited")}
          </SortableHeader>
          <TableHeaderCell className="tw-w-0">
            <MenuTrigger
              menu={
                <Menu>
                  <MenuItem
                    type="button"
                    variant="danger"
                    start={<Icon fixedWidth name="bwi-trash" />}
                    onClick={bulkDelete}
                  >
                    {t("deleteMachineAccounts")}
                  </MenuItem>
                </Menu>
              }
            >
              <IconButton type="button" icon="bwi-ellipsis-v" label={t("options")} />
            </MenuTrigger>
          </TableHeaderCell>
        </tr>
      }
    >
      {(rows) =>
        rows.map((account) => (
          <TableRow key={account.id}>
            <TableCell>
              <Checkbox checked={selected.has(account.id)} onChange={() => toggle(account.id)} />
            </TableCell>
            <TableCell className="tw-w-0 tw-pr-0">
              <Icon name="bwi-wrench" className="tw-text-muted" />
            </TableCell>
            <TableCell className="tw-break-all">
              {account.decryptionError ? (
                <span
                  className="tw-cursor-pointer tw-text-warning tw-underline"
                  role="button"
                  tabIndex={0}
                  title={t("clickToRenameServiceAccount")}
                  onClick={() => onEdit(account.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onEdit(account.id);
                    }
                  }}
                >
                  {account.name} <Icon name="bwi-pencil-square" className="tw-ml-1" />
                </span>
              ) : (
                <Link href={`#/sm/${account.organizationId}/machine-accounts/${account.id}`}>
                  {account.name}
                </Link>
              )}
            </TableCell>
            <TableCell>{account.accessToSecrets}</TableCell>
            <TableCell>{formatMediumDate(account.revisionDate, i18n.translationLocale)}</TableCell>
            <TableCell>
              <MenuTrigger
                menu={
                  <Menu>
                    <MenuItem
                      as="a"
                      href={`#/sm/${account.organizationId}/machine-accounts/${account.id}`}
                      start={<Icon name="bwi-eye" />}
                    >
                      {t("viewMachineAccount")}
                    </MenuItem>
                    <MenuItem
                      type="button"
                      start={<Icon name="bwi-pencil" />}
                      onClick={() => onEdit(account.id)}
                    >
                      {t("editMachineAccount")}
                    </MenuItem>
                    {viewEventsAllowed && (
                      <MenuItem
                        type="button"
                        start={<Icon name="bwi-billing" />}
                        onClick={() => openEvents(account)}
                      >
                        {t("viewEvents")}
                      </MenuItem>
                    )}
                    <MenuItem
                      type="button"
                      variant="danger"
                      start={<Icon fixedWidth name="bwi-trash" />}
                      onClick={() => onDelete([account])}
                    >
                      {t("deleteMachineAccount")}
                    </MenuItem>
                  </Menu>
                }
              >
                <IconButton type="button" icon="bwi-ellipsis-v" label={t("options")} />
              </MenuTrigger>
            </TableCell>
          </TableRow>
        ))
      }
    </Table>
  );
}

/** React route for the machine-account list. */
export function ServiceAccountsPage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const query = useQueryParams();
  const navigate = useNavigate();
  const service = useService(ServiceAccountService);
  const organizations = useService(OrganizationService);
  const accountsService = useService(AccountService);
  const dialogs = useService(DialogService);
  const angularDialogs = useService(AngularDialogService);
  const toast = useService(ToastService);
  const refresh = useSmRefresh(useMemo(() => [service.serviceAccount$], [service]));
  const [accounts, setAccounts] = useState<ServiceAccountSecretsDetailsView[]>();
  const [search, setSearch] = useState(query.search ?? "");
  const [enabled, setEnabled] = useState(false);
  const [admin, setAdmin] = useState(false);
  const request = useRef(0);
  const handled = useRef<string | undefined>(undefined);
  const openEvents = useCallback(
    (name: string, id: string) =>
      openEntityEventsDialog(angularDialogs, {
        data: { name, organizationId, entityId: id, entity: "service-account" },
      }),
    [angularDialogs, organizationId],
  );
  useEffect(() => {
    if (!organizationId) return;
    const sequence = ++request.current;
    void (async () => {
      const userId = await firstValueFrom(getUserId(accountsService.activeAccount$));
      const [org, rows] = await Promise.all([
        firstValueFrom(
          organizations.organizations$(userId).pipe(getOrganizationById(organizationId)),
        ),
        service.getServiceAccounts(organizationId, true),
      ]);
      if (sequence !== request.current) return;
      setEnabled(org?.enabled ?? false);
      setAdmin(org?.isAdmin ?? false);
      setAccounts(rows);
    })();
    return () => {
      request.current++;
    };
  }, [accountsService, organizationId, organizations, refresh, service]);
  useEffect(() => {
    const id = query.viewEvents;
    if (!id || !accounts || handled.current === id) return;
    handled.current = id;
    const target = accounts.find((a) => a.id === id);
    if (target) openEvents(target.name, target.id);
    else if (admin) openEvents(t("nameUnavailableServiceAccountDeleted", id), id);
    else toast.showToast({ variant: "error", title: null, message: t("unknownServiceAccount") });
    void navigate([], { queryParams: { search } });
  }, [accounts, admin, navigate, openEvents, query.viewEvents, search, t, toast]);
  const open = (operation: OperationType, id?: string) =>
    dialogs.open<void, ServiceAccountOperation>(ServiceAccountDialog, {
      data: {
        organizationId: organizationId!,
        serviceAccountId: id,
        operation,
        organizationEnabled: enabled,
      },
    });
  return (
    <>
      <WebHeader title={t("machineAccounts")}>
        <Search
          value={search}
          onChange={setSearch}
          placeholder={t("searchMachineAccounts")}
          className="tw-w-80"
        />
        <NewMenu onNewServiceAccount={() => open(OperationType.Add)} />
      </WebHeader>
      <ServiceAccountsList
        accounts={accounts}
        search={search}
        onAdd={() => open(OperationType.Add)}
        onEdit={(id) => open(OperationType.Edit, id)}
        onDelete={(items) =>
          dialogs.open<boolean, ServiceAccountDeleteDialogData>(ServiceAccountDeleteDialog, {
            data: { serviceAccounts: items },
          })
        }
      />
    </>
  );
}
