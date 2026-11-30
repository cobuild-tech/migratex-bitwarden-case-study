import {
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
  VirtualTable,
} from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";
import { VaultIcon } from "@bitwarden/vault/react/vault-icon";

import { ClickableCell, openRowClass, stopProp, useDefaultSort } from "./app-table-cells.react";
import type { ApplicationTableDataSource } from "./app-table-row-scrollable.component";

export const APP_TABLE_ROW_SIZE = 53;

export type AppTableRowScrollableProps = {
  dataSource: TableDataSource<ApplicationTableDataSource>;
  showRowMenuForCriticalApps?: boolean;
  showRowCheckBox?: boolean;
  selectedUrls?: Set<string>;
  openApplication?: string;
  showAppAtRiskMembers: (applicationName: string) => void;
  unmarkAsCritical?: (applicationName: string) => void;
  checkboxChange?: (applicationName: string, event: Event) => void;
};

/** React port of `<app-table-row-scrollable>` (v1 tables). */
export function AppTableRowScrollable({
  dataSource,
  showRowMenuForCriticalApps = false,
  showRowCheckBox = false,
  selectedUrls = new Set<string>(),
  openApplication = "",
  showAppAtRiskMembers,
  unmarkAsCritical,
  checkboxChange,
}: AppTableRowScrollableProps) {
  const { t } = useI18n();
  useDefaultSort(dataSource, "atRiskPasswordCount", "desc");
  const viewItem = t("viewItem");

  return (
    <VirtualTable
      dataSource={dataSource}
      rowSize={APP_TABLE_ROW_SIZE}
      scrollLayout
      getKey={(row) => row.applicationName}
      header={
        <tr>
          <th></th>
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
        const activate = () => showAppAtRiskMembers(row.applicationName);
        return (
          <>
            {showRowCheckBox ? (
              <TableCell className={open} onClick={stopProp}>
                {!row.isMarkedAsCritical && (
                  <Checkbox
                    checked={selectedUrls.has(row.applicationName)}
                    onChange={(event) => checkboxChange?.(row.applicationName, event.nativeEvent)}
                  />
                )}
                {row.isMarkedAsCritical && <Icon name="bwi-star-f" />}
              </TableCell>
            ) : (
              <TableCell className={open}>
                {row.isMarkedAsCritical && <Icon name="bwi-star-f" />}
              </TableCell>
            )}
            <ClickableCell className={open} ariaLabel={viewItem} onActivate={activate}>
              {row.iconCipher && <VaultIcon cipher={row.iconCipher} size={24} />}
            </ClickableCell>
            <ClickableCell
              bitCell={false}
              className={open}
              ariaLabel={viewItem}
              onActivate={activate}
            >
              <span>{row.applicationName}</span>
            </ClickableCell>
            <ClickableCell className={open} ariaLabel={viewItem} onActivate={activate}>
              <span>{row.atRiskPasswordCount}</span>
            </ClickableCell>
            <ClickableCell className={open} ariaLabel={viewItem} onActivate={activate}>
              <span>{row.passwordCount}</span>
            </ClickableCell>
            <ClickableCell className={open} ariaLabel={viewItem} onActivate={activate}>
              <span>{row.atRiskMemberCount}</span>
            </ClickableCell>
            <ClickableCell
              className={open}
              ariaLabel={viewItem}
              testId="total-membership"
              onActivate={activate}
            >
              {row.memberCount}
            </ClickableCell>
            {showRowMenuForCriticalApps && (
              <TableCell className={open} onClick={stopProp}>
                <MenuTrigger
                  menu={
                    <Menu>
                      <MenuItem onClick={() => unmarkAsCritical?.(row.applicationName)}>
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
