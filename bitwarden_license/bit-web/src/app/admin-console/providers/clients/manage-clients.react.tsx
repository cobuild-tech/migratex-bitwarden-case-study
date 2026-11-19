import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, lastValueFrom, switchMap } from "rxjs";

import { GearIcon } from "@bitwarden/assets/svg";
import { ProviderApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/provider/provider-api.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { ProviderType, ProviderUserType } from "@bitwarden/common/admin-console/enums";
import { ProviderOrganizationOrganizationDetailsResponse } from "@bitwarden/common/admin-console/models/response/provider/provider-organization.response";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { BillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import {
  Avatar,
  Button,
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
  TableCell,
  TableDataSource,
  ToastService,
  VirtualTable,
} from "@bitwarden/react-components";
import {
  useI18n,
  useObservable,
  useParams,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";
import { BillingNotificationService } from "@bitwarden/web-vault/app/billing/services/billing-notification.service";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import { WebProviderService } from "../services/web-provider.service";

import {
  openAddExistingOrganizationDialog,
  openCreateClientDialog,
  openManageClientNameDialog,
  openManageClientSubscriptionDialog,
} from "./client-dialogs.react";

const SEARCH_DEBOUNCE_MS = 200;

/** React counterpart of the legacy `replace` pipe used for provider plan labels. */
export function replace(value: string | null | undefined, search: string, replacement: string) {
  return value?.replace(search, replacement) ?? "";
}

/** React port of the provider clients page; provider cryptography remains in `WebProviderService`. */
export function ManageClientsPage() {
  const { t } = useI18n();
  const { providerId = "" } = useParams();
  const query = useQueryParams();
  const accounts = useService(AccountService);
  const providerService = useService(ProviderService);
  const providerApi = useService(ProviderApiServiceAbstraction);
  const billingApi = useService(BillingApiServiceAbstraction);
  const billingNotifications = useService(BillingNotificationService);
  const webProvider = useService(WebProviderService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const validation = useService(ValidationService);
  const i18n = useService(I18nService);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(query.search ?? "");
  const [plans, setPlans] = useState<PlanResponse[]>([]);
  const [labels, setLabels] = useState({
    pageTitle: t("clients"),
    clientColumnHeader: t("client"),
    newClientButtonLabel: t("newClient"),
  });
  const loadSequence = useRef(0);
  const dataSource = useMemo(
    () => new TableDataSource<ProviderOrganizationOrganizationDetailsResponse>(),
    [],
  );

  const provider$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => providerService.get$(providerId, userId)),
      ),
    [accounts, providerId, providerService],
  );
  const provider = useObservable(provider$, undefined);
  const suspensionActive =
    (provider?.type === ProviderUserType.ProviderAdmin ||
      provider?.type === ProviderUserType.ServiceUser) &&
    !provider.enabled;

  const load = useCallback(async () => {
    if (!providerId) return;
    const sequence = ++loadSequence.current;
    try {
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const currentProvider = await firstValueFrom(providerService.get$(providerId, userId));
      if (sequence !== loadSequence.current) return;
      if (currentProvider?.providerType === ProviderType.BusinessUnit) {
        setLabels({
          pageTitle: t("businessUnits"),
          clientColumnHeader: t("businessUnit"),
          newClientButtonLabel: t("newBusinessUnit"),
        });
      }
      const [organizations, availablePlans] = await Promise.all([
        providerApi.getProviderOrganizations(providerId),
        billingApi.getPlans(),
      ]);
      if (sequence !== loadSequence.current) return;
      dataSource.setData(organizations.data);
      setPlans(availablePlans.data);
      setLoading(false);
    } catch (error: unknown) {
      billingNotifications.handleError(error);
    }
  }, [
    accounts,
    billingApi,
    billingNotifications,
    dataSource,
    providerApi,
    providerId,
    providerService,
    t,
  ]);

  useEffect(() => {
    void load();
    return () => {
      loadSequence.current++;
    };
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const normalized = search.toLowerCase();
      dataSource.filter = (row) => row.organizationName.toLowerCase().includes(normalized);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [dataSource, search]);

  const reloadAfter = async (closed: ReturnType<typeof openCreateClientDialog>["closed"]) => {
    if ((await lastValueFrom(closed, { defaultValue: "closed" })) === "submitted") {
      await load();
    }
  };

  const createClient = () => {
    void reloadAfter(openCreateClientDialog(dialogs, { providerId, plans, webProvider }).closed);
  };
  const addExistingOrganization = () => {
    if (provider) {
      void reloadAfter(
        openAddExistingOrganizationDialog(dialogs, { provider, webProvider }).closed,
      );
    }
  };
  const manageName = (organization: ProviderOrganizationOrganizationDetailsResponse) => {
    void reloadAfter(
      openManageClientNameDialog(dialogs, {
        providerId,
        organization: {
          id: organization.id,
          name: organization.organizationName,
          seats: organization.seats ?? 0,
        },
      }).closed,
    );
  };
  const manageSubscription = (organization: ProviderOrganizationOrganizationDetailsResponse) => {
    if (provider) {
      void reloadAfter(
        openManageClientSubscriptionDialog(dialogs, { organization, provider }).closed,
      );
    }
  };
  const remove = async (organization: ProviderOrganizationOrganizationDetailsResponse) => {
    const confirmed = await dialogs.openSimpleDialog({
      title: organization.organizationName,
      content: { key: "detachOrganizationConfirmation" },
      type: "warning",
    });
    if (!confirmed) return;
    try {
      await webProvider.detachOrganization(providerId, organization.id);
      toast.showToast({
        variant: "success",
        title: "",
        message: i18n.t("detachedOrganization", organization.organizationName),
      });
      await load();
    } catch (error: unknown) {
      validation.showError(error);
    }
  };

  return (
    <>
      <WebHeader title={labels.pageTitle}>
        <Search value={search} onChange={setSearch} placeholder={t("search")} />
        {provider?.type === ProviderUserType.ProviderAdmin && (
          <MenuTrigger
            menu={
              <Menu>
                <MenuItem
                  type="button"
                  disabled={suspensionActive}
                  title={suspensionActive ? t("providerIsDisabled") : undefined}
                  onClick={createClient}
                  start={<Icon name="bwi-business" />}
                >
                  {labels.newClientButtonLabel}
                </MenuItem>
                <MenuItem
                  type="button"
                  disabled={suspensionActive}
                  title={suspensionActive ? t("providerIsDisabled") : undefined}
                  onClick={addExistingOrganization}
                  start={<Icon name="bwi-grid" />}
                >
                  {t("existingOrganization")}
                </MenuItem>
              </Menu>
            }
          >
            <Button
              type="button"
              buttonType="primary"
              startIcon="bwi-plus"
              disabled={suspensionActive}
              title={suspensionActive ? t("providerIsDisabled") : undefined}
            >
              {t("add")}
            </Button>
          </MenuTrigger>
        )}
      </WebHeader>

      {loading ? (
        <Spinner aria-label={t("loading")} />
      ) : dataSource.data.length === 0 ? (
        <div className="tw-mt-10">
          <StatusLockup
            graphic={<Svg content={GearIcon} />}
            title={t("noClients")}
            button={
              provider?.type === ProviderUserType.ProviderAdmin ? (
                <Button
                  type="button"
                  buttonType="primary"
                  startIcon="bwi-plus"
                  disabled={suspensionActive}
                  onClick={createClient}
                >
                  {t("addNewOrganization")}
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <VirtualTable
          dataSource={dataSource}
          rowSize={53}
          scrollLayout
          getKey={(row) => row.id}
          className="tw-overflow-hidden"
          header={
            <tr>
              <SortableHeader
                dataSource={dataSource}
                column="organizationName"
                colSpan={2}
                defaultDirection="asc"
              >
                {labels.clientColumnHeader}
              </SortableHeader>
              <SortableHeader dataSource={dataSource} column="seats">
                {t("assigned")}
              </SortableHeader>
              <SortableHeader dataSource={dataSource} column="occupiedSeats">
                {t("used")}
              </SortableHeader>
              <SortableHeader dataSource={dataSource} column="remainingSeats">
                {t("remaining")}
              </SortableHeader>
              <SortableHeader dataSource={dataSource} column="plan">
                {t("billingPlan")}
              </SortableHeader>
              <th />
            </tr>
          }
        >
          {(row) => (
            <>
              <TableCell className="tw-w-[30px]">
                <Avatar text={row.organizationName} id={row.id} />
              </TableCell>
              <TableCell className="tw-w-[325px]">
                <div className="tw-flex tw-items-center tw-gap-4 tw-break-all">
                  <Link href={`#/organizations/${row.organizationId}`}>{row.organizationName}</Link>
                </div>
              </TableCell>
              <TableCell className="tw-whitespace-nowrap tw-text-muted">{row.seats}</TableCell>
              <TableCell className="tw-whitespace-nowrap tw-text-muted">
                {row.occupiedSeats}
              </TableCell>
              <TableCell className="tw-whitespace-nowrap tw-text-muted">
                {row.remainingSeats}
              </TableCell>
              <TableCell className="tw-w-[150px] tw-whitespace-nowrap tw-text-muted">
                {replace(row.plan, " (Monthly)", "")}
              </TableCell>
              <TableCell className="tw-text-right">
                <MenuTrigger
                  menu={
                    <Menu>
                      <MenuItem
                        type="button"
                        disabled={suspensionActive}
                        title={suspensionActive ? t("providerIsDisabled") : undefined}
                        onClick={() => manageName(row)}
                        start={<Icon name="bwi-pencil-square" />}
                      >
                        {t("updateName")}
                      </MenuItem>
                      <MenuItem
                        type="button"
                        disabled={suspensionActive}
                        title={suspensionActive ? t("providerIsDisabled") : undefined}
                        onClick={() => manageSubscription(row)}
                        start={<Icon name="bwi-family" />}
                      >
                        {t("manageSubscription")}
                      </MenuItem>
                      {provider?.type === ProviderUserType.ProviderAdmin && (
                        <MenuItem
                          type="button"
                          variant="danger"
                          onClick={(): void => {
                            void remove(row);
                          }}
                          start={<Icon name="bwi-close" />}
                        >
                          {t("unlinkOrganization")}
                        </MenuItem>
                      )}
                    </Menu>
                  }
                >
                  <IconButton
                    type="button"
                    size="small"
                    icon="bwi-ellipsis-v"
                    label={t("options")}
                  />
                </MenuTrigger>
              </TableCell>
            </>
          )}
        </VirtualTable>
      )}
    </>
  );
}
