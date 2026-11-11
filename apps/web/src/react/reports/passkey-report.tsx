import { MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, lastValueFrom, switchMap } from "rxjs";

import { IconComponent as VaultIconComponent } from "@bitwarden/angular/vault/components/icon.component";
import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { PasskeyDirectoryApiService } from "@bitwarden/common/dirt/services/abstractions/passkey-directory-api.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { CipherId, UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { CipherRepromptType } from "@bitwarden/common/vault/enums/cipher-reprompt-type";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { LogService } from "@bitwarden/logging";
import {
  Badge,
  Berry,
  Breadcrumb,
  Breadcrumbs,
  Button,
  Callout,
  ChipFilter,
  Container,
  Link,
  TableCell,
  TableHeaderCell,
  TableDataSource,
  Toggle,
  ToggleGroup,
  VirtualTable,
} from "@bitwarden/react-components";
import {
  useI18n,
  useObservable,
  useOptionalService,
  useParams,
  useService,
} from "@bitwarden/react-core";
import { CipherFormConfigService } from "@bitwarden/vault";
import { VaultItemDialogResult } from "@bitwarden/vault-react";

import { AdminConsoleCipherFormConfigService } from "../../app/vault/org-vault/services/admin-console-cipher-form-config.service";
import { AngularComponentHost } from "../angular-component-host";
import { useWebVaultDialogs } from "../vault/web-vault-item-dialog";
import { WebHeader } from "../web-header";

import {
  applyPasskeyDialogResult,
  PasskeyCipherRow,
  PasskeyServiceEntry,
  passkeyFilterStatuses,
  processPasskeyCiphers,
  toPasskeyDirectory,
} from "./passkey-report-algorithms";

const VFO1_ICON_MAP: Readonly<Record<string, string>> = {
  "bwi-collection-shared": "bwi-shared-folder",
  "bwi-collection": "bwi-shared-folder",
};
const MAX_TOGGLE_ITEMS = 5;
const ROW_SIZE = 75;

type PasskeyScope = {
  organization: Organization;
  manageableCipherIds: ReadonlySet<string>;
};

/** `OrgPasskeyReportComponent.canManageCipher` — differs from the other organization reports. */
export function canManageOrganizationPasskeyCipher(cipher: CipherView, scope: PasskeyScope) {
  if (cipher.collectionIds.length === 0) {
    return true;
  }
  if (scope.organization.allowAdminAccessToAllCollectionItems) {
    return true;
  }
  return scope.manageableCipherIds.has(cipher.id);
}

function usePasskeyReport(scope: PasskeyScope | null, enabled: boolean) {
  const accounts = useService(AccountService);
  const ciphers = useService(CipherService);
  const sync = useService(SyncService);
  const directoryApi = useService(PasskeyDirectoryApiService);
  const formConfig = useService(CipherFormConfigService);
  const adminFormConfig = useOptionalService(AdminConsoleCipherFormConfigService);
  const { item: itemDialog, reprompt } = useWebVaultDialogs();
  const log = useService(LogService);
  const tag = scope ? "OrgPasskeyReportComponent" : "PasskeyReportComponent";
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [rows, setRows] = useState<PasskeyCipherRow[]>([]);
  const rowsRef = useRef<PasskeyCipherRow[]>([]);
  const services = useRef(new Map<string, PasskeyServiceEntry>());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const commit = useCallback((next: PasskeyCipherRow[]) => {
    rowsRef.current = next;
    setRows(next);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void (async () => {
      setLoading(true);
      setError(false);
      try {
        await sync.fullSync(false);
        const userId: UserId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
        if (services.current.size === 0) {
          try {
            services.current = toPasskeyDirectory(await directoryApi.getPasskeyDirectory(userId));
          } catch (e) {
            // The org report has no inner catch: the failure reaches the outer handler.
            if (scope) throw e;
            log.error(`[${tag}] Failed to load passkey directory`, e);
            if (mounted.current) setError(true);
            return;
          }
        }
        if (services.current.size === 0) return;
        const all = scope
          ? await ciphers.getAllFromApiForOrganization(scope.organization.id, true)
          : await ciphers.getAllDecrypted(userId);
        if (mounted.current) commit(processPasskeyCiphers(all, services.current));
      } catch (e) {
        log.error(`[${tag}] Failed to load report`, e);
        if (mounted.current) setError(true);
      } finally {
        if (mounted.current) setLoading(false);
      }
    })();
  }, [accounts, ciphers, commit, directoryApi, enabled, log, scope, sync, tag]);

  const selectCipher = useCallback(
    async (cipher: CipherView) => {
      if (cipher.reprompt !== CipherRepromptType.None && !(await reprompt.showPasswordPrompt())) {
        return;
      }
      const config = scope
        ? await adminFormConfig!.buildConfig("edit", cipher.id as CipherId, cipher.type)
        : await formConfig.buildConfig("edit", cipher.id as CipherId, cipher.type);
      const ref = itemDialog.open({
        mode: "view",
        formConfig: config,
        isAdminConsoleAction: scope != null,
      });
      const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
      if (result !== VaultItemDialogResult.Deleted && result !== VaultItemDialogResult.Saved) {
        return;
      }
      const action = result === VaultItemDialogResult.Deleted ? "deleted" : "saved";
      let updated: CipherView | undefined;
      if (action === "saved") {
        const userId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
        const encrypted = scope
          ? ((await adminFormConfig!.getCipher(cipher.id as CipherId, scope.organization)) ??
            (await ciphers.get(cipher.id, userId)))
          : await ciphers.get(cipher.id, userId);
        updated = await ciphers.decrypt(encrypted, userId);
      }
      if (!mounted.current) return;
      commit(applyPasskeyDialogResult(rowsRef.current, action, cipher, services.current, updated));
    },
    [accounts, adminFormConfig, ciphers, commit, formConfig, itemDialog, reprompt, scope],
  );

  return { loading, error, rows, selectCipher };
}

function PasskeyReportView({
  scope,
  enabled,
  missing = false,
}: {
  scope: PasskeyScope | null;
  enabled: boolean;
  /** Org not found: Angular never loads and shows the empty state (`loading` starts false). */
  missing?: boolean;
}) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const config = useService(ConfigService);
  const accounts = useService(AccountService);
  const organizationsService = useService(OrganizationService);
  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1 = useObservable(vfo1$, false);
  const organizations$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => organizationsService.organizations$(userId)),
      ),
    [accounts, organizationsService],
  );
  const organizations = useObservable(organizations$, [] as Organization[]);
  const report = usePasskeyReport(scope, enabled);
  const [filter, setFilter] = useState<number | string>(0);
  const [dataSource] = useState(() => new TableDataSource<PasskeyCipherRow>());
  const statuses = useMemo(() => passkeyFilterStatuses(report.rows), [report.rows]);
  const scoped = scope != null || missing || !enabled;
  const showFilter = !scoped && statuses.length > 2;

  const filteredRows = useMemo(
    () =>
      report.rows.filter((r) =>
        filter === 1
          ? !r.cipher.organizationId
          : typeof filter === "string"
            ? r.cipher.organizationId === filter
            : true,
      ),
    [filter, report.rows],
  );
  useEffect(() => {
    dataSource.setData(filteredRows);
  }, [dataSource, filteredRows]);

  const getName = (id: number | string) =>
    id === 0
      ? t("all")
      : id === 1
        ? t("myVault")
        : t("orgNameVault", organizations.find((o) => o.id === id)?.name ?? "");
  const getCount = (id: number | string) =>
    id === 0
      ? report.rows.length
      : id === 1
        ? report.rows.filter((r) => !r.cipher.organizationId).length
        : report.rows.filter((r) => r.cipher.organizationId === id).length;
  const canManage = (cipher: CipherView) =>
    scope == null || canManageOrganizationPasskeyCipher(cipher, scope);
  const { organizationId } = useParams();
  const reportsRoute = organizationId
    ? `/organizations/${organizationId}/reporting/reports`
    : "/reports";

  return (
    <>
      <WebHeader
        title={t("passkeyLoginReport")}
        breadcrumbs={
          <Breadcrumbs>
            <Breadcrumb icon="bwi-sliders" href={`#${reportsRoute}`}>
              {t("reports")}
            </Breadcrumb>
            {vfo1 && <Breadcrumb active>{t("passkeyLoginReport")}</Breadcrumb>}
          </Breadcrumbs>
        }
      />
      <Container>
        <p>
          {t("passkeyLoginReportDesc")}{" "}
          <Link
            href="https://bitwarden.com/blog/how-do-passkeys-work/"
            target="_blank"
            rel="noreferrer"
          >
            {t("passkeyLoginReportHowTheyWork")}
          </Link>{" "}
          {t("passkeyLoginReportAnd")}{" "}
          <Link
            href="https://bitwarden.com/help/storing-passkeys/"
            target="_blank"
            rel="noreferrer"
          >
            {t("passkeyLoginReportHowToUse")}
          </Link>
        </p>
        {(!enabled && !missing) || report.loading ? (
          <div>
            <i
              className="bwi bwi-spinner bwi-spin tw-text-muted"
              title={t("loading")}
              aria-hidden="true"
            />
            <span className="tw-sr-only">{t("loading")}</span>
          </div>
        ) : (
          <div className="tw-mt-4">
            {report.error ? (
              <Callout type="danger">{t("reportError")}</Callout>
            ) : report.rows.length === 0 ? (
              <Callout type="success" title={t("goodNews")}>
                {t("noPasskeyLogin")}
              </Callout>
            ) : (
              <>
                <Callout type="info" title={t("passkeyLoginFound")}>
                  {t("passkeyLoginFoundInfoPrefix")}{" "}
                  <strong className="tw-font-semibold">
                    {t(
                      "loginsCount",
                      new Intl.NumberFormat(i18n.translationLocale).format(report.rows.length),
                    )}
                  </strong>{" "}
                  {t(
                    showFilter
                      ? "passkeyLoginFoundInfoSuffixPlural"
                      : "passkeyLoginFoundInfoSuffixSingular",
                  )}
                </Callout>
                {showFilter &&
                  (statuses.length <= MAX_TOGGLE_ITEMS ? (
                    <ToggleGroup
                      selected={filter}
                      onSelectedChange={(value) => setFilter(value ?? 0)}
                      label={t("addAccessFilter")}
                    >
                      {statuses.map((status) => (
                        <Toggle
                          key={status}
                          value={status}
                          berry={<Berry value={getCount(status)} />}
                        >
                          {getName(status)}
                        </Toggle>
                      ))}
                    </ToggleGroup>
                  ) : (
                    <ChipFilter<number | string>
                      placeholderText={`${getName(0)} (${getCount(0)})`}
                      options={statuses.map((status) => ({
                        value: status,
                        label: `${getName(status)} (${getCount(status)})`,
                      }))}
                      value={filter}
                      onChange={(value) => setFilter(value ?? 0)}
                      fullWidth
                    />
                  ))}
                <VirtualTable
                  dataSource={dataSource}
                  rowSize={ROW_SIZE}
                  scrollLayout
                  layout="fixed"
                  getKey={(row) => row.cipher.id}
                  header={
                    <tr>
                      <TableHeaderCell className={scoped ? "tw-w-2/3" : "tw-w-5/12"}>
                        {t("name")}
                      </TableHeaderCell>
                      {!scoped && (
                        <TableHeaderCell className="tw-w-3/12">{t("vault")}</TableHeaderCell>
                      )}
                      <TableHeaderCell className="tw-w-1/6">{t("type")}</TableHeaderCell>
                      <TableHeaderCell className="tw-w-1/6 tw-text-right">
                        {t("options")}
                      </TableHeaderCell>
                    </tr>
                  }
                >
                  {(row) => (
                    <>
                      <TableCell>
                        <div className="tw-flex tw-items-center tw-gap-4">
                          <AngularComponentHost
                            component={VaultIconComponent}
                            inputs={{ cipher: row.cipher }}
                          />
                          <span className="tw-truncate tw-min-w-0">
                            {canManage(row.cipher) ? (
                              <Link
                                href="#"
                                title={t("editItemWithName", row.cipher.name)}
                                onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                                  event.preventDefault();
                                  void report.selectCipher(row.cipher);
                                }}
                              >
                                {row.cipher.name}
                              </Link>
                            ) : (
                              <span title={row.cipher.name}>{row.cipher.name}</span>
                            )}
                            {!scoped && row.cipher.organizationId && (
                              <>
                                <i
                                  className={`bwi ${vfo1 ? VFO1_ICON_MAP["bwi-collection-shared"] : "bwi-collection-shared"} tw-ml-1`}
                                  title={t("shared")}
                                  aria-hidden="true"
                                />
                                <span className="tw-sr-only">{t("shared")}</span>
                              </>
                            )}
                            {row.cipher.hasAttachments && (
                              <>
                                <i
                                  className="bwi bwi-paperclip tw-ml-1"
                                  title={t("attachments")}
                                  aria-hidden="true"
                                />
                                <span className="tw-sr-only">{t("attachments")}</span>
                              </>
                            )}
                            <br />
                            <small>{row.cipher.subTitle}</small>
                          </span>
                        </div>
                      </TableCell>
                      {!scoped && (
                        <TableCell className="tw-truncate">
                          {row.cipher.organizationId
                            ? t(
                                "orgNameVault",
                                organizations.find((o) => o.id === row.cipher.organizationId)
                                  ?.name ?? "",
                              )
                            : t("myVault")}
                        </TableCell>
                      )}
                      <TableCell>
                        <div className="tw-flex tw-gap-2 tw-items-center">
                          {row.supportsPasskeyLogin && (
                            <Badge size="small" variant="subtle">
                              {t("login")}
                            </Badge>
                          )}
                          {row.supportsPasskeyMfa && (
                            <Badge size="small" variant="subtle">
                              2FA
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        {row.instructions && (
                          <Button
                            as="a"
                            endIcon="bwi-external-link"
                            href={row.instructions}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {t("instructions")}
                          </Button>
                        )}
                      </TableCell>
                    </>
                  )}
                </VirtualTable>
              </>
            )}
          </div>
        )}
      </Container>
    </>
  );
}

export function PasskeyReportPage() {
  return <PasskeyReportView scope={null} enabled />;
}

export function OrganizationPasskeyReportPage() {
  const { organizationId } = useParams();
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const ciphers = useService(CipherService);
  const [scope, setScope] = useState<PasskeyScope | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let current = true;
    void (async () => {
      const userId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
      const organization = await firstValueFrom(
        organizations.organizations$(userId).pipe(getOrganizationById(organizationId as string)),
      );
      // Angular filters out a missing organization and never loads.
      if (organization == null) {
        if (current) setMissing(true);
        return;
      }
      const manageable = await ciphers.getAll(userId);
      if (current) {
        setScope({ organization, manageableCipherIds: new Set(manageable.map((c) => c.id)) });
      }
    })();
    return () => {
      current = false;
    };
  }, [accounts, ciphers, organizationId, organizations]);

  return (
    <PasskeyReportView
      key={scope?.organization.id}
      scope={scope}
      enabled={scope != null}
      missing={missing}
    />
  );
}
