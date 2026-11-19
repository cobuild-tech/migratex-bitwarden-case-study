import { useEffect, useMemo, useState } from "react";

import { NoResults } from "@bitwarden/assets/svg";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { DialogService } from "@bitwarden/components";
import {
  Badge,
  Button,
  Checkbox,
  Icon,
  IconButton,
  Link,
  Menu,
  MenuItem,
  MenuTrigger,
  SortableHeader,
  Spinner,
  StatusLockup,
  Svg,
  TableCell,
  TableDataSource,
  TableHeaderCell,
  ToastService,
  VirtualTable,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";
import { openEntityEventsDialog } from "@bitwarden/web-vault/app/dirt/event-logs/components/entity-events/entity-events.component";

import { formatMediumDate } from "./medium-date";
import { SecretListView } from "../models/view/secret-list.view";
import { useViewEventsAllowed } from "./use-view-events-allowed.react";

export type SecretsListProps = {
  secrets?: SecretListView[];
  search?: string;
  trash?: boolean;
  onEditSecret: (id: string) => void;
  onViewSecret: (id: string) => void;
  onCopySecretName: (name: string) => void;
  onCopySecretValue: (id: string) => void;
  onCopySecretUuid: (id: string) => void;
  onSecretChecked?: (ids: string[]) => void;
  onDeleteSecrets: (secrets: SecretListView[]) => void;
  onNewSecret: () => void;
  onRestoreSecrets: (ids: string[]) => void;
  onViewVersionHistory: (id: string) => void;
};

const sortProjects = (a: SecretListView, b: SecretListView): number => {
  if (a.projects.length !== b.projects.length) return a.projects.length - b.projects.length;
  return a.projects[0]?.name.localeCompare(b.projects[0]?.name ?? "") ?? 0;
};

/** React counterpart of `sm-secrets-list`, shared by the SM list pages. */
export function SecretsList({
  secrets,
  search = "",
  trash = false,
  onEditSecret,
  onViewSecret,
  onCopySecretName,
  onCopySecretValue,
  onCopySecretUuid,
  onSecretChecked,
  onDeleteSecrets,
  onNewSecret,
  onRestoreSecrets,
  onViewVersionHistory,
}: SecretsListProps) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const toast = useService(ToastService);
  const dialogs = useService(DialogService);
  const config = useService(ConfigService);
  const viewEventsAllowed = useViewEventsAllowed();
  const versioning$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.SecretVersioning), [config]);
  const versioningEnabled = useObservable(versioning$, false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const dataSource = useMemo(() => {
    const source = new TableDataSource<SecretListView>();
    source.sort = { column: "name", direction: "asc" };
    return source;
  }, []);

  useEffect(() => {
    dataSource.setData(secrets ?? []);
    setSelected(new Set());
  }, [dataSource, secrets]);
  useEffect(() => {
    dataSource.filter = search;
    setSelected(new Set());
  }, [dataSource, search]);

  const updateSelection = (next: Set<string>) => {
    setSelected(next);
    onSecretChecked?.([...next]);
  };
  const allSelected = selected.size > 0 && selected.size === dataSource.filteredData.length;
  const toggleAll = () =>
    updateSelection(
      allSelected ? new Set() : new Set(dataSource.filteredData.map((secret) => secret.id)),
    );
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    updateSelection(next);
  };
  const requireSelection = (): boolean => {
    if (selected.size > 0) return true;
    toast.showToast({
      variant: "error",
      title: t("errorOccurred"),
      message: t("nothingSelected"),
    });
    return false;
  };
  const edit = (secret: SecretListView) =>
    secret.write ? onEditSecret(secret.id) : onViewSecret(secret.id);
  const openEvents = (secret: SecretListView) =>
    openEntityEventsDialog(dialogs, {
      data: {
        name: secret.name,
        organizationId: secret.organizationId,
        entityId: secret.id,
        entity: "secret",
      },
    });

  if (secrets == null) {
    return (
      <div className="tw-items-center tw-justify-center tw-pt-64 tw-text-center">
        <Spinner />
      </div>
    );
  }
  if (secrets.length === 0) {
    return (
      <StatusLockup
        graphic={<Svg content={NoResults} />}
        title={t("secretsNoItemsTitle")}
        description={t(trash ? "secretsTrashNoItemsMessage" : "secretsNoItemsMessage")}
        button={
          trash ? undefined : (
            <Button type="button" buttonType="secondary" onClick={onNewSecret}>
              {t("addSecret")}
            </Button>
          )
        }
      />
    );
  }

  const bulkMenu = (
    <Menu>
      {trash && (
        <MenuItem
          type="button"
          start={<Icon fixedWidth name="bwi-refresh" />}
          onClick={() => requireSelection() && onRestoreSecrets([...selected])}
        >
          {t("restoreSelected")}
        </MenuItem>
      )}
      <MenuItem
        type="button"
        variant="danger"
        start={<Icon fixedWidth name="bwi-trash" />}
        onClick={() =>
          requireSelection() && onDeleteSecrets(secrets.filter((secret) => selected.has(secret.id)))
        }
      >
        {t("deleteSecrets")}
      </MenuItem>
    </Menu>
  );

  return (
    <VirtualTable
      dataSource={dataSource}
      rowSize={66}
      scrollLayout
      getKey={(secret) => secret.id}
      header={
        <tr>
          <TableHeaderCell className="tw-w-0">
            <Checkbox
              checked={allSelected}
              indeterminate={selected.size > 0 && !allSelected}
              aria-label={t("selectAll")}
              onChange={toggleAll}
            />
          </TableHeaderCell>
          <SortableHeader dataSource={dataSource} column="name">
            {t("name")}
          </SortableHeader>
          <SortableHeader dataSource={dataSource} column="projects" sortFn={sortProjects}>
            {t("project")}
          </SortableHeader>
          <SortableHeader dataSource={dataSource} column="revisionDate">
            {t("lastEdited")}
          </SortableHeader>
          <TableHeaderCell className="tw-w-0">
            <MenuTrigger menu={bulkMenu}>
              <IconButton type="button" icon="bwi-ellipsis-v" label={t("options")} />
            </MenuTrigger>
          </TableHeaderCell>
        </tr>
      }
    >
      {(secret) => (
        <>
          <TableCell>
            <Checkbox checked={selected.has(secret.id)} onChange={() => toggle(secret.id)} />
          </TableCell>
          <TableCell>
            <div className="tw-flex tw-items-center tw-gap-4 tw-break-all">
              <Icon name="bwi-key" className="tw-text-muted" aria-hidden="true" />
              <div>
                {!trash &&
                  (secret.decryptionError ? (
                    <span
                      className="tw-cursor-pointer tw-text-warning tw-underline"
                      role="button"
                      tabIndex={0}
                      title={t("clickToRenameSecret")}
                      aria-label={t("clickToRenameSecret")}
                      onClick={() => edit(secret)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          edit(secret);
                        }
                      }}
                    >
                      {secret.name} <Icon name="bwi-pencil-square" className="tw-ml-1" />
                    </span>
                  ) : (
                    <Link as="button" type="button" onClick={() => edit(secret)}>
                      {secret.name}
                    </Link>
                  ))}
                {trash && secret.name}
                <div className="tw-text-sm tw-text-muted">
                  {secret.id}
                  <IconButton
                    type="button"
                    icon="bwi-clone"
                    size="small"
                    label={t("copyUuid")}
                    onClick={() => onCopySecretUuid(secret.id)}
                  />
                </div>
              </div>
            </div>
          </TableCell>
          <TableCell>
            {secret.projects.map((project) => (
              <Badge
                key={project.id}
                variant={project.decryptionError ? "warning" : "secondary"}
                className="tw-ms-1"
                maxWidthClass="tw-max-w-60"
                tooltip={project.decryptionError ? t("cannotDecryptProjectName") : project.name}
                startIcon={project.decryptionError ? "bwi-exclamation-triangle" : null}
              >
                {project.name}
              </Badge>
            ))}
            {secret.projects.length === 0 && (
              <Badge variant="warning" className="tw-ml-1">
                {t("unassigned")}
              </Badge>
            )}
          </TableCell>
          <TableCell className="tw-whitespace-nowrap">
            {formatMediumDate(secret.revisionDate, i18n.translationLocale)}
          </TableCell>
          <TableCell>
            <MenuTrigger
              menu={
                <Menu>
                  {secret.write && !trash && (
                    <MenuItem
                      type="button"
                      start={<Icon fixedWidth name="bwi-pencil" />}
                      onClick={() => edit(secret)}
                    >
                      {t("editSecret")}
                    </MenuItem>
                  )}
                  {!trash && (
                    <MenuItem
                      type="button"
                      start={<Icon fixedWidth name="bwi-clone" />}
                      onClick={() => onCopySecretName(secret.name)}
                    >
                      {t("copySecretName")}
                    </MenuItem>
                  )}
                  {!trash && (
                    <MenuItem
                      type="button"
                      start={<Icon fixedWidth name="bwi-clone" />}
                      onClick={() => onCopySecretValue(secret.id)}
                    >
                      {t("copySecretValue")}
                    </MenuItem>
                  )}
                  {trash && (
                    <MenuItem
                      type="button"
                      start={<Icon fixedWidth name="bwi-refresh" />}
                      onClick={() => onRestoreSecrets([secret.id])}
                    >
                      {t("restoreSecret")}
                    </MenuItem>
                  )}
                  {viewEventsAllowed && (
                    <MenuItem
                      type="button"
                      start={<Icon fixedWidth name="bwi-billing" />}
                      onClick={() => openEvents(secret)}
                    >
                      {t("viewEvents")}
                    </MenuItem>
                  )}
                  {!trash && versioningEnabled && (
                    <MenuItem
                      type="button"
                      start={<Icon fixedWidth name="bwi-clock" />}
                      onClick={() => onViewVersionHistory(secret.id)}
                    >
                      {t("versionHistory")}
                    </MenuItem>
                  )}
                  {secret.write && (
                    <MenuItem
                      type="button"
                      variant="danger"
                      start={<Icon fixedWidth name="bwi-trash" />}
                      onClick={() => onDeleteSecrets([secret])}
                    >
                      {t(trash ? "permanentlyDelete" : "deleteSecret")}
                    </MenuItem>
                  )}
                </Menu>
              }
            >
              <IconButton type="button" icon="bwi-ellipsis-v" label={t("options")} />
            </MenuTrigger>
          </TableCell>
        </>
      )}
    </VirtualTable>
  );
}
