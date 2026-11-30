import { useSyncExternalStore } from "react";

import {
  Badge,
  Checkbox,
  Icon,
  IconButton,
  Menu,
  MenuItem,
  MenuTrigger,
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

import {
  ClickableCell,
  openRowClass,
  stopProp,
  useDefaultSort,
} from "../../../shared/app-table-cells.react";
import { allAppsSelected } from "../../../shared/app-table-row-scrollable-m11.react";
import { APP_TABLE_ROW_SIZE } from "../../../shared/app-table-row-scrollable.react";

import type { ApplicationTableRowV2 } from "./applications-table-v2.component";

export type ApplicationsTableV2Props = {
  dataSource: TableDataSource<ApplicationTableRowV2>;
  selectedUrls?: Set<string>;
  openApplication?: string;
  /** Critical badge on the app name; always checkboxes (combined tab). */
  showCriticalBadge?: boolean;
  /** When set: unmark-as-critical row menu, no checkboxes / select-all (critical tab). */
  onUnmarkAsCritical?: (appName: string) => void;
  onShowAppAtRiskMembers?: (applicationName: string) => void;
  onCheckboxChange?: (change: { applicationName: string; checked: boolean }) => void;
  onSelectAllChange?: (checked: boolean) => void;
};

/** React port of `<dirt-applications-table-v2>`. */
export function ApplicationsTableV2({
  dataSource,
  selectedUrls = new Set<string>(),
  openApplication = "",
  showCriticalBadge = false,
  onUnmarkAsCritical,
  onShowAppAtRiskMembers,
  onCheckboxChange,
  onSelectAllChange,
}: ApplicationsTableV2Props) {
  const { t } = useI18n();
  useDefaultSort(dataSource, "atRiskPasswordCount", "desc");
  useSyncExternalStore(dataSource.subscribe, dataSource.getSnapshot, dataSource.getSnapshot);
  const allSelected = allAppsSelected(dataSource.filteredData, selectedUrls);

  const showStar = (critical: boolean) => !!onUnmarkAsCritical || (!showCriticalBadge && critical);
  const showCheckbox = (critical: boolean) =>
    !onUnmarkAsCritical && (showCriticalBadge || !critical);

  return (
    <VirtualTable
      dataSource={dataSource}
      rowSize={APP_TABLE_ROW_SIZE}
      scrollLayout
      getKey={(row) => row.applicationName}
      header={
        <tr>
          <TableHeaderCell colSpan={2}>
            {!onUnmarkAsCritical && (
              <Tooltip content={t("selectAll")}>
                <Checkbox
                  className="tw-mr-2"
                  data-testid="selectAll"
                  checked={allSelected}
                  onChange={(event) => onSelectAllChange?.(event.currentTarget.checked)}
                  aria-label={t("selectAll")}
                  disabled={dataSource.filteredData?.length === 0}
                />
              </Tooltip>
            )}
          </TableHeaderCell>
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
          {onUnmarkAsCritical && <TableHeaderCell></TableHeaderCell>}
        </tr>
      }
    >
      {(row) => {
        const open = openRowClass(row.applicationName, openApplication);
        const activate = () => onShowAppAtRiskMembers?.(row.applicationName);
        const badge = showCriticalBadge && row.isMarkedAsCritical;
        return (
          <>
            <TableCell className={open} aria-label={t("select")} onClick={stopProp}>
              {showStar(row.isMarkedAsCritical) ? (
                <Icon name="bwi-star-f" className="tw-text-xl" />
              ) : showCheckbox(row.isMarkedAsCritical) ? (
                <Checkbox
                  checked={selectedUrls.has(row.applicationName)}
                  onChange={(event) =>
                    onCheckboxChange?.({
                      applicationName: row.applicationName,
                      checked: event.currentTarget.checked,
                    })
                  }
                  aria-label={t("selectApplication")}
                />
              ) : null}
            </TableCell>
            <ClickableCell className={open} ariaLabel={row.applicationName} onActivate={activate}>
              {row.iconCipher ? (
                <VaultIcon cipher={row.iconCipher} size={24} />
              ) : (
                <Icon name="bwi-globe" className="tw-text-2xl tw-text-muted" />
              )}
            </ClickableCell>
            <ClickableCell
              bitCell={false}
              className={["tw-align-middle", open].filter(Boolean).join(" ")}
              ariaLabel={row.applicationName + " " + (badge ? t("criticalBadge") : "")}
              onActivate={activate}
            >
              <div className="tw-flex tw-items-center tw-gap-2">
                <div className="tw-max-w-md tw-truncate" title={row.applicationName}>
                  {row.applicationName}
                </div>
                {badge && (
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
            {onUnmarkAsCritical && (
              <TableCell className={open} onClick={stopProp}>
                <MenuTrigger
                  menu={
                    <Menu>
                      <MenuItem onClick={() => onUnmarkAsCritical(row.applicationName)}>
                        {t("unmarkAsCritical")}
                      </MenuItem>
                    </Menu>
                  }
                >
                  <IconButton
                    type="button"
                    icon="bwi-ellipsis-v"
                    size="small"
                    label={t("options")}
                    tabIndex={0}
                  />
                </MenuTrigger>
              </TableCell>
            )}
          </>
        );
      }}
    </VirtualTable>
  );
}
