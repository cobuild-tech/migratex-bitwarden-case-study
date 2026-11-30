import { useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, lastValueFrom } from "rxjs";

import { OrganizationMetadataServiceAbstraction } from "@bitwarden/common/billing/abstractions/organization-metadata.service.abstraction";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  Avatar,
  Breadcrumb,
  Breadcrumbs,
  Button,
  DialogService,
  Link,
  Search,
  SortableHeader,
  Spinner,
  TableCell,
  TableDataSource,
  ToastService,
  VirtualTable,
} from "@bitwarden/react-components";
import { useI18n, useParams, useService } from "@bitwarden/react-core";
import { ExportHelper } from "@bitwarden/vault-export-core";
import {
  EditMemberDialog,
  EditMemberDialogParams,
  MemberDialogResult,
  MemberDialogTab,
} from "@bitwarden/web-vault/react/admin-console/members/edit-member-dialog";
import { useVfo1Enabled } from "@bitwarden/web-vault/react/admin-console/access-selector/access-selector";
import { exportToCSV } from "@bitwarden/web-vault/app/dirt/reports/report-utils";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import { MemberAccessReportService } from "./services/member-access-report.service";
import { userReportItemHeaders } from "./view/member-access-export.view";
import { MemberAccessReportView } from "./view/member-access-report.view";

const SEARCH_DEBOUNCE_MS = 200;

function memberName(member: MemberAccessReportView): string {
  return member.name?.trim() ? member.name : member.email;
}

/** React port of the enterprise member-access report. */
export function MemberAccessReportPage() {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const { organizationId: organizationIdParam } = useParams();
  const organizationId = organizationIdParam as OrganizationId | undefined;
  const reportService = useService(MemberAccessReportService);
  const metadataService = useService(OrganizationMetadataServiceAbstraction);
  const fileDownload = useService(FileDownloadService);
  const dialogs = useService(DialogService);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const vfo1 = useVfo1Enabled();

  const dataSource = useMemo(() => {
    const source = new TableDataSource<MemberAccessReportView>();
    source.sort = { column: "email", direction: "asc" };
    return source;
  }, []);
  const [loading, setLoading] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [isOnSecretsManagerStandalone, setIsOnSecretsManagerStandalone] = useState(false);
  const loadSequence = useRef(0);

  const load = async (orgId: OrganizationId, sequence = loadSequence.current) => {
    const rows = await reportService.generateMemberAccessReportViewV2(orgId);
    if (sequence === loadSequence.current) dataSource.setData(rows);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      dataSource.filter = searchText;
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [dataSource, searchText]);

  useEffect(() => {
    if (organizationId == null) return;
    const sequence = ++loadSequence.current;
    setLoading(true);

    void (async () => {
      try {
        try {
          const metadata = await firstValueFrom(
            metadataService.getOrganizationMetadata$(organizationId),
          );
          if (sequence === loadSequence.current) {
            setIsOnSecretsManagerStandalone(metadata.isOnSecretsManagerStandalone);
          }
        } catch (billingError: unknown) {
          log.warning(
            "[MemberAccessReportComponent] Failed to load billing metadata, using defaults",
            billingError,
          );
          if (sequence === loadSequence.current) setIsOnSecretsManagerStandalone(false);
        }

        await load(organizationId, sequence);
      } catch (error: unknown) {
        log.error("[MemberAccessReportComponent] Failed to load member access report", error);
        if (sequence === loadSequence.current) {
          toast.showToast({
            variant: "error",
            title: "",
            message: i18n.t("memberAccessReportLoadError"),
          });
          dataSource.setData([]);
        }
      } finally {
        if (sequence === loadSequence.current) setLoading(false);
      }
    })();

    return () => {
      loadSequence.current++;
    };
  }, [dataSource, i18n, log, metadataService, organizationId, reportService, toast]);

  const exportReport = async () => {
    if (organizationId == null) return;
    const items = await reportService.generateUserReportExportItemsV2(organizationId);
    fileDownload.download({
      fileName: ExportHelper.getFileName("member-access"),
      blobData: exportToCSV(items, userReportItemHeaders),
      blobOptions: { type: "text/plain" },
    });
  };

  const edit = async (member: MemberAccessReportView) => {
    if (organizationId == null) return;
    const ref = dialogs.open<MemberDialogResult, EditMemberDialogParams>(EditMemberDialog, {
      data: {
        kind: "Edit",
        name: memberName(member),
        profileName: member.name,
        email: member.email,
        organizationId,
        organizationUserId: member.userGuid,
        usesKeyConnector: member.usesKeyConnector,
        isOnSecretsManagerStandalone,
        initialTab: MemberDialogTab.Details,
      },
    });
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (
      result === MemberDialogResult.Deleted ||
      result === MemberDialogResult.Saved ||
      result === MemberDialogResult.Revoked ||
      result === MemberDialogResult.Restored
    ) {
      await load(organizationId);
    }
  };

  const breadcrumbs = (
    <Breadcrumbs>
      <Breadcrumb
        icon="bwi-sliders"
        href={`#/organizations/${organizationId ?? ""}/reporting/reports`}
      >
        {t("reports")}
      </Breadcrumb>
      {vfo1 && <Breadcrumb active>{t("memberAccessReport")}</Breadcrumb>}
    </Breadcrumbs>
  );

  return (
    <>
      <WebHeader title={t("memberAccessReport")} breadcrumbs={breadcrumbs}>
        {!loading && (
          <>
            <Search
              value={searchText}
              onChange={setSearchText}
              placeholder={t("searchMembers")}
              className="tw-grow"
            />
            <Button type="button" buttonType="primary" endIcon="bwi-import" action={exportReport}>
              {t("exportVerb")}
            </Button>
          </>
        )}
      </WebHeader>

      <div className="tw-max-w-4xl">
        <p>{t(vfo1 ? "memberAccessReportPageDescV3" : "memberAccessReportPageDesc")}</p>
      </div>

      {loading ? (
        <div className="tw-flex tw-flex-col tw-justify-center tw-items-center tw-gap-5 tw-mt-4">
          <Spinner className="tw-text-primary-600" aria-label={t("loading")} size="md" />
          <h2 className="tw-text-2xl tw-font-semibold">{t("loading")}</h2>
        </div>
      ) : (
        <VirtualTable
          dataSource={dataSource}
          rowSize={53}
          scrollLayout
          getKey={(row) => row.userGuid}
          header={
            <tr>
              <SortableHeader dataSource={dataSource} column="email">
                {t("members")}
              </SortableHeader>
              <SortableHeader dataSource={dataSource} column="groupsCount" className="tw-w-[278px]">
                {t("groups")}
              </SortableHeader>
              <SortableHeader
                dataSource={dataSource}
                column="collectionsCount"
                className="tw-w-[278px]"
              >
                {t(vfo1 ? "sharedFolders" : "collections")}
              </SortableHeader>
              <SortableHeader dataSource={dataSource} column="itemsCount" className="tw-w-[278px]">
                {t("items")}
              </SortableHeader>
            </tr>
          }
        >
          {(row) => (
            <>
              <TableCell>
                <div className="tw-flex tw-items-center">
                  <Avatar
                    text={row.name || row.email}
                    id={row.userIdFromOrgUser ?? undefined}
                    color={row.avatarColor}
                    className="tw-mr-3"
                  />
                  <div className="tw-flex tw-flex-col">
                    <Link as="button" type="button" onClick={() => void edit(row)}>
                      {row.name}
                    </Link>
                    <div className="tw-text-sm tw-mt-1 tw-text-muted">{row.email}</div>
                  </div>
                </div>
              </TableCell>
              <TableCell className="tw-text-muted tw-w-[278px]">{row.groupsCount}</TableCell>
              <TableCell className="tw-text-muted tw-w-[278px]">{row.collectionsCount}</TableCell>
              <TableCell className="tw-text-muted tw-w-[278px]">{row.itemsCount}</TableCell>
            </>
          )}
        </VirtualTable>
      )}
    </>
  );
}
