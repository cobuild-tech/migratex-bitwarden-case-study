import { MouseEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AuditService } from "@bitwarden/common/abstractions/audit.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PasswordStrengthServiceAbstraction } from "@bitwarden/common/tools/password-strength";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import {
  Badge,
  Berry,
  Breadcrumb,
  Breadcrumbs,
  Button,
  Callout,
  ChipAction,
  ChipFilter,
  Container,
  Link,
  SortableHeader,
  TableCell,
  TableHeaderCell,
  tableCellClasses,
  TableDataSource,
  Toggle,
  ToggleGroup,
  VirtualTable,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useParams, useService } from "@bitwarden/react-core";
import { IconComponent as VaultIconComponent } from "@bitwarden/angular/vault/components/icon.component";
import { VaultItemDialogResult } from "@bitwarden/vault-react";

import { AngularComponentHost } from "../angular-component-host";
import { WebHeader } from "../web-header";

import {
  ExposedPasswordResult,
  findExposedPasswords,
  findInactiveTwoFactor,
  findReusedPasswords,
  findUnsecuredWebsites,
  findWeakPasswords,
  InactiveTwoFactorResult,
  loadTwoFactorDirectory,
  ReusedPasswordResult,
  WeakPasswordResult,
} from "./cipher-report-algorithms";
import { OrganizationReportScope } from "./organization-report-scope";
import { ReportSurfaceState } from "./report-components";
import {
  CipherReportAnalyzer,
  CipherReportController,
  CipherReportFilter,
  useCipherReport,
} from "./use-cipher-report";

/** Mirrors `Vfo1TerminologyService`'s icon map, applied by the Angular `vfo1Icon` pipe. */
const VFO1_ICON_MAP: Readonly<Record<string, string>> = {
  "bwi-collection-shared": "bwi-shared-folder",
  "bwi-collection": "bwi-shared-folder",
};
const vfo1Icon = (icon: string, enabled: boolean) =>
  enabled ? (VFO1_ICON_MAP[icon] ?? icon) : icon;

type ReportDefinition<T extends CipherView> = {
  titleKey: string;
  descriptionKey: string;
  emptyKey: string;
  foundTitleKey: string;
  foundDescriptionKey: string;
  rowSize: number;
  resultHeaderKey?: string;
  renderResult?: (row: T) => ReactNode;
  autoLoad?: boolean;
  actionKey?: string;
  /** Column classes from each Angular template; they differ per report. */
  resultHeaderClassName?: string;
  /** The inactive 2FA owner badge has no `size="small"` in Angular. */
  ownerBadgeSize?: "small" | "default";
  /** Angular `bitSortable` columns; only the weak and exposed reports have them. */
  sortable?: boolean;
  /**
   * Parity quirk: the Angular weak and exposed reports copy each cipher with object spread,
   * which drops `CipherView`'s getters, so `subTitle` and `hasAttachments` render empty.
   */
  rowsLoseGetters?: boolean;
  resultSortColumn?: keyof T & string;
  defaultSort?: { column: keyof T & string; direction: "asc" | "desc" };
};

function ReportFilters<T extends CipherView>({ report }: { report: CipherReportController<T> }) {
  const { t } = useI18n();
  if (!report.showFilter) return null;
  if (report.useToggleGroup) {
    return (
      <ToggleGroup
        selected={report.selectedFilter}
        onSelectedChange={report.setSelectedFilter}
        label={t("addAccessFilter")}
      >
        {report.filters.map((filter) => (
          <Toggle
            key={filter}
            value={filter}
            berry={<Berry value={report.getFilterCount(filter)} />}
          >
            {filter === 0 || filter === 1
              ? t(report.getFilterName(filter))
              : report.getFilterName(filter)}
          </Toggle>
        ))}
      </ToggleGroup>
    );
  }
  const options = report.filters.map((filter) => ({
    value: filter,
    label: `${filter === 0 || filter === 1 ? t(report.getFilterName(filter)) : report.getFilterName(filter)} (${report.getFilterCount(filter)})`,
  }));
  return (
    <ChipFilter<CipherReportFilter>
      placeholderText={options[0].label}
      options={options}
      value={report.selectedFilter}
      onChange={(filter) => report.setSelectedFilter(filter ?? 0)}
      fullWidth
    />
  );
}

function CipherName<T extends CipherView>({
  cipher,
  report,
  vfo1,
  scoped,
  rowsLoseGetters = false,
}: {
  cipher: T;
  report: CipherReportController<T>;
  vfo1: boolean;
  scoped: boolean;
  rowsLoseGetters?: boolean;
}) {
  const { t } = useI18n();
  // Angular: `!organization || canManageCipher(row)`.
  const manageable = !scoped || report.canManageCipher(cipher);
  return (
    <>
      {manageable ? (
        <Link
          href="#"
          title={t("editItemWithName", cipher.name)}
          onClick={(event: MouseEvent<HTMLAnchorElement>) => {
            event.preventDefault();
            void report.selectCipher(cipher);
          }}
        >
          {cipher.name}
        </Link>
      ) : (
        <span title={cipher.name}>{cipher.name}</span>
      )}
      {!scoped && cipher.organizationId && (
        <>
          <i
            className={`bwi ${vfo1Icon("bwi-collection-shared", vfo1)} tw-ml-1`}
            title={t("shared")}
          />
          <span className="tw-sr-only">{t("shared")}</span>
        </>
      )}
      {!rowsLoseGetters && cipher.hasAttachments && (
        <>
          <i className="bwi bwi-paperclip tw-ml-1" title={t("attachments")} />
          <span className="tw-sr-only">{t("attachments")}</span>
        </>
      )}
      <br />
      <small>{rowsLoseGetters ? undefined : cipher.subTitle}</small>
    </>
  );
}

function CipherReportPage<T extends CipherView>({
  definition,
  analyze,
  recalculate,
  scope,
  pending = false,
}: {
  definition: ReportDefinition<T>;
  scope?: OrganizationReportScope;
  /** Organization context still resolving: render the shell with a spinner, load nothing. */
  pending?: boolean;
  analyze: CipherReportAnalyzer<T>;
  recalculate?: Parameters<typeof useCipherReport<T>>[0]["recalculate"];
}) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const config = useService(ConfigService);
  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1 = useObservable(vfo1$, false);
  const report = useCipherReport<T>({
    analyze,
    recalculate,
    autoLoad: (definition.autoLoad ?? true) && !pending,
    organization: scope?.organization,
    loadCiphers: scope?.loadCiphers,
    canManageCipher: scope?.canManageCipher,
  });
  const { organizationId } = useParams();
  const scoped = scope != null || pending;
  const reportsRoute = organizationId
    ? `/organizations/${organizationId}/reporting/reports`
    : "/reports";
  const [dataSource] = useState(() => {
    const source = new TableDataSource<T>();
    if (definition.defaultSort) {
      source.sort = definition.defaultSort;
    }
    return source;
  });
  useEffect(() => {
    dataSource.setData(report.rows);
  }, [dataSource, report.rows]);
  const sortable = definition.sortable ?? false;
  const breadcrumbs = (
    <Breadcrumbs>
      <Breadcrumb icon="bwi-sliders" href={`#${reportsRoute}`}>
        {t("reports")}
      </Breadcrumb>
      {vfo1 && <Breadcrumb active>{t(definition.titleKey)}</Breadcrumb>}
    </Breadcrumbs>
  );
  return (
    <>
      <WebHeader title={t(definition.titleKey)} breadcrumbs={breadcrumbs} />
      <Container>
        <p>{t(definition.descriptionKey)}</p>
        {definition.actionKey && (
          <Button
            type="button"
            buttonType="primary"
            loading={report.status === "loading"}
            onClick={(): void => {
              void report.load();
            }}
          >
            {t(definition.actionKey)}
          </Button>
        )}
        {pending ? (
          <div>
            <i
              className="bwi bwi-spinner bwi-spin tw-text-muted"
              title={t("loading")}
              aria-label={t("loading")}
              role="img"
            />
            <span className="tw-sr-only">{t("loading")}</span>
          </div>
        ) : !report.hasLoaded && report.status === "loading" && !definition.actionKey ? (
          <div>
            <i
              className="bwi bwi-spinner bwi-spin tw-text-muted"
              title={t("loading")}
              aria-label={t("loading")}
              role="img"
            />
            <span className="tw-sr-only">{t("loading")}</span>
          </div>
        ) : report.status === "error" && !report.hasLoaded ? (
          <ReportSurfaceState kind="error" title={t("reportError")} />
        ) : report.hasLoaded ? (
          <div className="tw-mt-4">
            {report.allRows.length === 0 ? (
              <Callout type="success" title={t("goodNews")}>
                {t(definition.emptyKey)}
              </Callout>
            ) : (
              <>
                <Callout type="danger" title={t(definition.foundTitleKey)}>
                  {t(
                    definition.foundDescriptionKey,
                    new Intl.NumberFormat(i18n.translationLocale).format(report.allRows.length),
                    // Parity quirk: Angular passes `vaultMsg` untranslated ("vault"/"vaults").
                    report.vaultMessageKey,
                  )}
                </Callout>
                {!scoped && <ReportFilters report={report} />}
                <VirtualTable
                  dataSource={dataSource}
                  rowSize={definition.rowSize}
                  scrollLayout
                  layout="fixed"
                  getKey={(row) => row.id}
                  header={
                    <tr>
                      <TableHeaderCell className="tw-w-12" />
                      {sortable ? (
                        <SortableHeader
                          dataSource={dataSource}
                          column={"name" as keyof T & string}
                          className={tableCellClasses}
                        >
                          {t("name")}
                        </SortableHeader>
                      ) : (
                        <TableHeaderCell>{t("name")}</TableHeaderCell>
                      )}
                      {scoped ? null : sortable ? (
                        <SortableHeader
                          dataSource={dataSource}
                          column={"organizationId" as keyof T & string}
                          className={`tw-w-1/4 ${tableCellClasses}`}
                        >
                          {t("owner")}
                        </SortableHeader>
                      ) : (
                        <TableHeaderCell className="tw-w-1/4">{t("owner")}</TableHeaderCell>
                      )}
                      {definition.renderResult &&
                        (sortable && definition.resultSortColumn ? (
                          <SortableHeader
                            dataSource={dataSource}
                            column={definition.resultSortColumn}
                            defaultDirection={
                              definition.defaultSort?.column === definition.resultSortColumn
                                ? definition.defaultSort.direction
                                : "asc"
                            }
                            className={`${definition.resultHeaderClassName ?? "tw-w-1/4 tw-text-right"} ${tableCellClasses}`}
                          >
                            {definition.resultHeaderKey ? t(definition.resultHeaderKey) : null}
                          </SortableHeader>
                        ) : (
                          <TableHeaderCell
                            className={definition.resultHeaderClassName ?? "tw-w-1/4 tw-text-right"}
                          >
                            {definition.resultHeaderKey ? t(definition.resultHeaderKey) : null}
                          </TableHeaderCell>
                        ))}
                    </tr>
                  }
                >
                  {(row) => (
                    <>
                      <TableCell>
                        <AngularComponentHost
                          component={VaultIconComponent}
                          inputs={{ cipher: row }}
                        />
                      </TableCell>
                      <TableCell className="tw-truncate tw-max-w-0">
                        <CipherName
                          cipher={row}
                          report={report}
                          vfo1={vfo1}
                          scoped={scoped}
                          rowsLoseGetters={definition.rowsLoseGetters}
                        />
                      </TableCell>
                      {!scoped && (
                        <TableCell>
                          <Badge
                            variant="secondary"
                            size={definition.ownerBadgeSize === "default" ? undefined : "small"}
                          >
                            {row.organizationId
                              ? report.organizations.find((org) => org.id === row.organizationId)
                                  ?.name
                              : t("me")}
                          </Badge>
                        </TableCell>
                      )}
                      {definition.renderResult && (
                        <TableCell className="tw-text-right">
                          {definition.renderResult(row)}
                        </TableCell>
                      )}
                    </>
                  )}
                </VirtualTable>
              </>
            )}
          </div>
        ) : null}
      </Container>
    </>
  );
}

export function ReusedPasswordsReportPage({
  scope,
  pending,
}: { scope?: OrganizationReportScope; pending?: boolean } = {}) {
  const scoped = scope != null || pending === true;
  const { t } = useI18n();
  // Angular's `ciphersToCheckForReusedPasswords`: the candidate set an edit recalculates from.
  const candidates = useRef<CipherView[]>([]);
  const analyze = useCallback(
    async (ciphers: CipherView[]) => {
      candidates.current = ciphers;
      return findReusedPasswords(ciphers, { organization: scoped });
    },
    [scoped],
  );
  const recalculate = useCallback(
    async (result: VaultItemDialogResult, cipher: CipherView) => {
      candidates.current =
        result === VaultItemDialogResult.Deleted
          ? candidates.current.filter((candidate) => candidate.id !== cipher.id)
          : candidates.current.map((candidate) =>
              candidate.id === cipher.id ? cipher : candidate,
            );
      return findReusedPasswords(candidates.current, { organization: scoped });
    },
    [scoped],
  );
  return (
    <CipherReportPage<ReusedPasswordResult>
      analyze={analyze}
      recalculate={recalculate}
      scope={scope}
      pending={pending}
      definition={{
        titleKey: "reusedPasswordsReport",
        descriptionKey: "reusedPasswordsReportDesc",
        emptyKey: "noReusedPasswords",
        foundTitleKey: "reusedPasswordsFound",
        foundDescriptionKey: "reusedPasswordsFoundReportDesc",
        resultHeaderKey: "timesReused",
        rowSize: 75,
        renderResult: (row) => (
          <Badge variant="warning" size="small">
            {t("reusedXTimes", row.reusedCount)}
          </Badge>
        ),
      }}
    />
  );
}

export function WeakPasswordsReportPage({
  scope,
  pending,
}: { scope?: OrganizationReportScope; pending?: boolean } = {}) {
  const scoped = scope != null || pending === true;
  const { t } = useI18n();
  const passwordStrength = useService(PasswordStrengthServiceAbstraction);
  const analyze = useCallback(
    async (ciphers: CipherView[]) =>
      findWeakPasswords(ciphers, { organization: scoped }, passwordStrength),
    [passwordStrength, scoped],
  );
  return (
    <CipherReportPage<WeakPasswordResult>
      analyze={analyze}
      scope={scope}
      pending={pending}
      definition={{
        titleKey: "weakPasswordsReport",
        descriptionKey: "weakPasswordsReportDesc",
        emptyKey: "noWeakPasswords",
        foundTitleKey: "weakPasswordsFound",
        foundDescriptionKey: "weakPasswordsFoundReportDesc",
        resultHeaderKey: "weakness",
        resultHeaderClassName: "tw-text-right",
        sortable: true,
        rowsLoseGetters: true,
        resultSortColumn: "scoreKey",
        defaultSort: { column: "scoreKey", direction: "desc" },
        rowSize: 54,
        renderResult: (row) => (
          <Badge variant={row.reportValue.badgeVariant} size="small">
            {t(row.reportValue.label)}
          </Badge>
        ),
      }}
    />
  );
}

export function ExposedPasswordsReportPage({
  scope,
  pending,
}: { scope?: OrganizationReportScope; pending?: boolean } = {}) {
  const scoped = scope != null || pending === true;
  const audit = useService(AuditService);
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const analyze = useCallback(
    (ciphers: CipherView[]) => findExposedPasswords(ciphers, { organization: scoped }, audit),
    [audit, scoped],
  );
  return (
    <CipherReportPage<ExposedPasswordResult>
      analyze={analyze}
      scope={scope}
      pending={pending}
      definition={{
        titleKey: "exposedPasswordsReport",
        descriptionKey: "exposedPasswordsReportDesc",
        emptyKey: "noExposedPasswords",
        foundTitleKey: "exposedPasswordsFound",
        foundDescriptionKey: "exposedPasswordsFoundReportDesc",
        resultHeaderKey: "timesExposed",
        actionKey: "checkExposedPasswords",
        sortable: true,
        rowsLoseGetters: true,
        resultSortColumn: "exposedXTimes",
        rowSize: 54,
        renderResult: (row) => (
          <Badge variant="warning" size="small">
            {t(
              "exposedXTimes",
              new Intl.NumberFormat(i18n.translationLocale).format(row.exposedXTimes),
            )}
          </Badge>
        ),
      }}
    />
  );
}

export function UnsecuredWebsitesReportPage({
  scope,
  pending,
}: { scope?: OrganizationReportScope; pending?: boolean } = {}) {
  const scoped = scope != null || pending === true;
  const analyze = useCallback(
    async (ciphers: CipherView[]) => findUnsecuredWebsites(ciphers, { organization: scoped }),
    [scoped],
  );
  return (
    <CipherReportPage
      analyze={analyze}
      scope={scope}
      pending={pending}
      definition={{
        titleKey: "unsecuredWebsitesReport",
        descriptionKey: "unsecuredWebsitesReportDesc",
        emptyKey: "noUnsecuredWebsites",
        foundTitleKey: "unsecuredWebsitesFound",
        foundDescriptionKey: "unsecuredWebsitesFoundReportDesc",
        rowSize: 75,
      }}
    />
  );
}

export function InactiveTwoFactorReportPage({
  scope,
  pending,
}: { scope?: OrganizationReportScope; pending?: boolean } = {}) {
  const scoped = scope != null || pending === true;
  const directory = useRef(new Map<string, string>());
  const analyze = useCallback(
    async (ciphers: CipherView[]) => {
      if (directory.current.size === 0) directory.current = await loadTwoFactorDirectory();
      return findInactiveTwoFactor(ciphers, { organization: scoped }, directory.current);
    },
    [scoped],
  );
  const { t } = useI18n();
  return (
    <CipherReportPage<InactiveTwoFactorResult>
      analyze={analyze}
      scope={scope}
      pending={pending}
      definition={{
        titleKey: "inactive2faReport",
        descriptionKey: "inactive2faReportDesc",
        emptyKey: "noInactive2fa",
        foundTitleKey: "inactive2faFound",
        foundDescriptionKey: "inactive2faFoundReportDesc",
        resultHeaderClassName: "tw-w-1/4",
        ownerBadgeSize: "default",
        rowSize: 75,
        renderResult: (row) =>
          row.instructionsUrl ? (
            <ChipAction
              as="a"
              href={row.instructionsUrl}
              label={t("instructions")}
              target="_blank"
              rel="noreferrer"
            />
          ) : null,
      }}
    />
  );
}
