import { useLayoutEffect, useMemo, useState } from "react";

import { ApplicationHealthView } from "@bitwarden/bit-common/dirt/access-intelligence/models";
import {
  Icon,
  IconButton,
  Search,
  TableCell,
  TableDataSource,
  TableHeaderCell,
  typographyClasses,
  VirtualTable,
} from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";
import { VaultIcon } from "@bitwarden/vault/react/vault-icon";

export type ReviewApplicationsViewV2Props = {
  applications: ApplicationHealthView[];
  selectedApplications: Set<string>;
  /** `(onToggleSelection)` */
  onToggleSelection?: (applicationName: string) => void;
  /** `(onToggleAll)` */
  onToggleAll?: () => void;
};

const ROW_SIZE = 53;

/** React port of `<dirt-review-applications-view-v2>`. */
export function ReviewApplicationsViewV2({
  applications,
  selectedApplications,
  onToggleSelection,
  onToggleAll,
}: ReviewApplicationsViewV2Props) {
  const { t } = useI18n();
  const [searchText, setSearchText] = useState("");
  const [dataSource] = useState(() => new TableDataSource<ApplicationHealthView>());

  const filteredApplications = useMemo(() => {
    const search = searchText.toLowerCase();
    if (!search) {
      return applications;
    }
    return applications.filter((app) => app.applicationName.toLowerCase().includes(search));
  }, [applications, searchText]);

  // Constructor `effect`: dataSource.data follows filteredApplications.
  useLayoutEffect(() => {
    dataSource.data = filteredApplications;
  }, [dataSource, filteredApplications]);

  const isAllSelected =
    filteredApplications.length > 0 &&
    filteredApplications.every((app) => selectedApplications.has(app.applicationName));

  // `bitTypography` on each `th` / `td`.
  const body2 = typographyClasses("body2").join(" ");
  const body1 = typographyClasses("body1").join(" ");
  const headerCell = `${body2} tw-py-3 tw-px-2 tw-font-medium`;

  return (
    <div className="tw-space-y-3">
      <Search placeholder={t("searchApps")} value={searchText} onChange={setSearchText} />

      {/* `bitScrollLayoutHost`: the CDK class makes this box the table's scroller. */}
      <div className="cdk-virtual-scrollable tw-h-96">
        <VirtualTable
          dataSource={dataSource}
          rowSize={ROW_SIZE}
          scrollLayout
          getKey={(app) => app.applicationName}
          header={
            <tr>
              <TableHeaderCell className={`${body2} tw-text-left tw-py-3 tw-px-2 tw-w-12`}>
                <IconButton
                  type="button"
                  icon={isAllSelected ? "bwi-star-f" : "bwi-star"}
                  label={t(isAllSelected ? "unselectAll" : "selectAll")}
                  onClick={() => onToggleAll?.()}
                />
              </TableHeaderCell>
              <TableHeaderCell className={`tw-text-left ${headerCell}`}>
                {t("application")}
              </TableHeaderCell>
              <TableHeaderCell className={`tw-text-right ${headerCell}`}>
                {t("atRiskPasswords")}
              </TableHeaderCell>
              <TableHeaderCell className={`tw-text-right ${headerCell}`}>
                {t("totalPasswords")}
              </TableHeaderCell>
              <TableHeaderCell className={`tw-text-right ${headerCell}`}>
                {t("atRiskMembers")}
              </TableHeaderCell>
            </tr>
          }
        >
          {(app) => {
            const selected = selectedApplications.has(app.applicationName);
            return (
              <>
                <TableCell className="tw-py-3 tw-px-2">
                  <IconButton
                    type="button"
                    icon={selected ? "bwi-star-f" : "bwi-star"}
                    label={selected ? t("unselectApplication") : t("selectApplication")}
                    onClick={() => onToggleSelection?.(app.applicationName)}
                  />
                </TableCell>
                <TableCell className={`${body1} tw-py-3 tw-px-2`}>
                  <div className="tw-flex tw-items-center tw-gap-2">
                    {app.iconCipher ? (
                      <VaultIcon cipher={app.iconCipher} size={24} />
                    ) : (
                      <Icon name="bwi-globe" className="tw-text-2xl tw-text-muted" />
                    )}
                    <span>{app.applicationName}</span>
                  </div>
                </TableCell>
                <TableCell className={`${body1} tw-py-3 tw-px-2 tw-text-right`}>
                  {app.atRiskPasswordCount}
                </TableCell>
                <TableCell className={`${body1} tw-py-3 tw-px-2 tw-text-right`}>
                  {app.passwordCount}
                </TableCell>
                <TableCell className={`${body1} tw-py-3 tw-px-2 tw-text-right`}>
                  {app.atRiskMemberCount}
                </TableCell>
              </>
            );
          }}
        </VirtualTable>
      </div>
    </div>
  );
}
