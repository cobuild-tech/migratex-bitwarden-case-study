import { useSyncExternalStore } from "react";

import {
  Badge,
  Checkbox,
  SortableHeader,
  TableCell,
  TableDataSource,
  TableHeaderCell,
  tableCellClasses,
  Tooltip,
  VirtualTable,
} from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";
import { VaultIcon } from "@bitwarden/vault/react/vault-icon";

import { ClickableCell, openRowClass, stopProp, useDefaultSort } from "./app-table-cells.react";
import type { ApplicationTableDataSource } from "./app-table-row-scrollable.component";
import { APP_TABLE_ROW_SIZE } from "./app-table-row-scrollable.react";

export type AppTableRowScrollableM11Props = {
  dataSource: TableDataSource<ApplicationTableDataSource>;
  selectedUrls?: Set<string>;
  openApplication?: string;
  showAppAtRiskMembers?: (applicationName: string) => void;
  onCheckboxChange?: (change: { applicationName: string; checked: boolean }) => void;
  onSelectAllChange?: (checked: boolean) => void;
};

/** Same rule as `AppTableRowScrollableM11Component.allAppsSelected()`. */
export function allAppsSelected<T extends { applicationName: string }>(
  filteredData: T[] | undefined,
  selectedUrls: Set<string> | undefined,
): boolean {
  if (!filteredData || !selectedUrls) {
    return false;
  }
  return (
    filteredData.length > 0 && filteredData.every((row) => selectedUrls.has(row.applicationName))
  );
}

/** React port of `<app-table-row-scrollable-m11>`. */
export function AppTableRowScrollableM11({
  dataSource,
  selectedUrls,
  openApplication = "",
  showAppAtRiskMembers,
  onCheckboxChange,
  onSelectAllChange,
}: AppTableRowScrollableM11Props) {
  const { t } = useI18n();
  useDefaultSort(dataSource, "atRiskPasswordCount", "desc");
  // Re-render when the filter changes so select-all tracks `filteredData`.
  useSyncExternalStore(dataSource.subscribe, dataSource.getSnapshot, dataSource.getSnapshot);
  const allSelected = allAppsSelected(dataSource.filteredData, selectedUrls);
  const selectAllLabel = allSelected ? t("deselectAll") : t("selectAll");

  return (
    <VirtualTable
      dataSource={dataSource}
      rowSize={APP_TABLE_ROW_SIZE}
      scrollLayout
      getKey={(row) => row.applicationName}
      header={
        <tr>
          <TableHeaderCell>
            <Tooltip content={selectAllLabel}>
              <Checkbox
                data-testid="selectAll"
                checked={allSelected}
                onChange={(event) => onSelectAllChange?.(event.currentTarget.checked)}
                aria-label={selectAllLabel}
                disabled={dataSource.filteredData?.length === 0}
              />
            </Tooltip>
          </TableHeaderCell>
          <TableHeaderCell></TableHeaderCell>
          <SortableHeader
            dataSource={dataSource}
            column="applicationName"
            className={tableCellClasses}
            tabIndex={0}
            {...{ bitcell: "" }}
          >
            {t("application")}
          </SortableHeader>
          <SortableHeader
            dataSource={dataSource}
            column="atRiskPasswordCount"
            defaultDirection="desc"
            className={tableCellClasses}
            tabIndex={0}
            {...{ bitcell: "" }}
          >
            {t("atRiskPasswords")}
          </SortableHeader>
          <SortableHeader
            dataSource={dataSource}
            column="passwordCount"
            className={tableCellClasses}
            tabIndex={0}
            {...{ bitcell: "" }}
          >
            {t("totalPasswords")}
          </SortableHeader>
          <SortableHeader
            dataSource={dataSource}
            column="atRiskMemberCount"
            className={tableCellClasses}
            tabIndex={0}
            {...{ bitcell: "" }}
          >
            {t("atRiskMembers")}
          </SortableHeader>
          <SortableHeader
            dataSource={dataSource}
            column="memberCount"
            className={tableCellClasses}
            tabIndex={0}
            {...{ bitcell: "" }}
          >
            {t("totalMembers")}
          </SortableHeader>
        </tr>
      }
    >
      {(row) => {
        const open = openRowClass(row.applicationName, openApplication);
        // Angular calls `showAppAtRiskMembers()(name)`; an unset input would throw there.
        const activate = () => showAppAtRiskMembers!(row.applicationName);
        return (
          <>
            <TableCell className={open} aria-label={t("select")} onClick={stopProp}>
              <Checkbox
                checked={selectedUrls?.has(row.applicationName) ?? false}
                onChange={(event) =>
                  onCheckboxChange?.({
                    applicationName: row.applicationName,
                    checked: event.currentTarget.checked,
                  })
                }
              />
            </TableCell>
            <ClickableCell className={open} ariaLabel={row.applicationName} onActivate={activate}>
              {row.iconCipher && <VaultIcon cipher={row.iconCipher} size={24} />}
            </ClickableCell>
            <ClickableCell
              bitCell={false}
              className={["tw-align-middle", open].filter(Boolean).join(" ")}
              ariaLabel={
                row.applicationName + " " + (row.isMarkedAsCritical ? t("criticalBadge") : "")
              }
              onActivate={activate}
            >
              <div className="tw-flex tw-items-center tw-gap-2">
                <div className="tw-max-w-md tw-truncate" title={row.applicationName}>
                  {row.applicationName}
                </div>
                {row.isMarkedAsCritical && (
                  <Badge as="span" aria-label={t("criticalBadge")}>
                    {t("criticalBadge")}
                  </Badge>
                )}
              </div>
            </ClickableCell>
            <ClickableCell
              className={open}
              ariaLabel={t("atRiskPasswords") + " " + row.atRiskPasswordCount}
              onActivate={activate}
            >
              <span>{row.atRiskPasswordCount}</span>
            </ClickableCell>
            <ClickableCell
              className={open}
              ariaLabel={t("totalPasswords") + " " + row.passwordCount}
              onActivate={activate}
            >
              <span>{row.passwordCount}</span>
            </ClickableCell>
            <ClickableCell
              className={open}
              ariaLabel={t("atRiskMembers") + " " + row.atRiskMemberCount}
              onActivate={activate}
            >
              <span>{row.atRiskMemberCount}</span>
            </ClickableCell>
            <ClickableCell
              className={open}
              ariaLabel={t("totalMembers") + " " + row.memberCount}
              testId="total-membership"
              onActivate={activate}
            >
              {row.memberCount}
            </ClickableCell>
          </>
        );
      }}
    </VirtualTable>
  );
}
