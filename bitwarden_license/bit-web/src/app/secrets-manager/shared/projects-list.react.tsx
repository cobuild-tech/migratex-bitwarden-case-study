import { useEffect, useMemo, useState } from "react";

import { NoResults } from "@bitwarden/assets/svg";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DialogService } from "@bitwarden/components";
import {
  Button,
  Checkbox,
  cx,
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
  Table,
  TableCell,
  TableDataSource,
  TableHeaderCell,
  TableRow,
  ToastService,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { openEntityEventsDialog } from "@bitwarden/web-vault/app/dirt/event-logs/components/entity-events/entity-events.component";

import { formatMediumDate } from "./medium-date";
import { ProjectListView } from "../models/view/project-list.view";
import { useViewEventsAllowed } from "./use-view-events-allowed.react";

export type ProjectsListProps = {
  projects?: ProjectListView[];
  search?: string;
  showMenus?: boolean;
  onEditProject: (id: string) => void;
  onDeleteProjects: (projects: ProjectListView[]) => void;
  onNewProject: () => void;
  onCopyProjectUuid?: (id: string) => void;
};

/** React counterpart of `sm-projects-list`, including its read-only overview mode. */
export function ProjectsList({
  projects,
  search = "",
  showMenus = true,
  onEditProject,
  onDeleteProjects,
  onNewProject,
  onCopyProjectUuid,
}: ProjectsListProps) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const platform = useService(PlatformUtilsService);
  const toast = useService(ToastService);
  const dialogs = useService(DialogService);
  const viewEventsAllowed = useViewEventsAllowed();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const dataSource = useMemo(() => {
    const source = new TableDataSource<ProjectListView>();
    source.sort = { column: "name", direction: "asc" };
    return source;
  }, []);

  useEffect(() => {
    dataSource.setData(projects ?? []);
    setSelected(new Set());
  }, [dataSource, projects]);
  useEffect(() => {
    dataSource.filter = search;
    setSelected(new Set());
  }, [dataSource, search]);

  const allSelected = selected.size > 0 && selected.size === dataSource.filteredData.length;
  const toggleAll = () =>
    setSelected(
      allSelected ? new Set() : new Set(dataSource.filteredData.map((project) => project.id)),
    );
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelected(next);
  };
  const selectedHasWriteAccess =
    projects?.some((project) => selected.has(project.id) && project.write) ?? false;
  const bulkDelete = () => {
    if (selected.size === 0) {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("nothingSelected"),
      });
      return;
    }
    onDeleteProjects((projects ?? []).filter((project) => selected.has(project.id)));
  };
  const copyUuid = (id: string) => {
    if (onCopyProjectUuid) {
      onCopyProjectUuid(id);
      return;
    }
    platform.copyToClipboard(id);
    platform.showToast("success", null, t("valueCopied", t("projectId")));
  };
  const projectUrl = (project: ProjectListView) =>
    `#/sm/${project.organizationId}/projects/${project.id}`;
  const openEvents = (project: ProjectListView) =>
    openEntityEventsDialog(dialogs, {
      data: {
        name: project.name,
        organizationId: project.organizationId,
        entityId: project.id,
        entity: "project",
      },
    });

  if (projects == null) {
    return (
      <div className="tw-items-center tw-justify-center tw-pt-64 tw-text-center">
        <Spinner />
      </div>
    );
  }
  if (projects.length === 0) {
    return (
      <StatusLockup
        graphic={<Svg content={NoResults} />}
        title={t("projectsNoItemsTitle")}
        description={t("projectsNoItemsMessage")}
        button={
          <Button type="button" buttonType="secondary" onClick={onNewProject}>
            {t("addProject")}
          </Button>
        }
      />
    );
  }

  return (
    <Table
      dataSource={dataSource}
      header={
        <tr>
          {showMenus && (
            <TableHeaderCell className="tw-w-0">
              <Checkbox
                checked={allSelected}
                indeterminate={selected.size > 0 && !allSelected}
                aria-label={t("selectAll")}
                onChange={toggleAll}
              />
            </TableHeaderCell>
          )}
          <SortableHeader dataSource={dataSource} column="name">
            {t("name")}
          </SortableHeader>
          {showMenus && (
            <SortableHeader dataSource={dataSource} column="revisionDate">
              {t("lastEdited")}
            </SortableHeader>
          )}
          <TableHeaderCell
            className={cx("tw-w-0", showMenus && !selectedHasWriteAccess && "tw-invisible")}
          >
            {showMenus && (
              <MenuTrigger
                menu={
                  <Menu>
                    <MenuItem
                      type="button"
                      variant="danger"
                      start={<Icon fixedWidth name="bwi-trash" />}
                      onClick={bulkDelete}
                    >
                      {t("deleteProjects")}
                    </MenuItem>
                  </Menu>
                }
              >
                <IconButton type="button" icon="bwi-ellipsis-v" label={t("options")} />
              </MenuTrigger>
            )}
          </TableHeaderCell>
        </tr>
      }
    >
      {(rows) =>
        rows.map((project) => (
          <TableRow key={project.id}>
            {showMenus && (
              <TableCell>
                <Checkbox checked={selected.has(project.id)} onChange={() => toggle(project.id)} />
              </TableCell>
            )}
            <TableCell>
              <div className="tw-flex tw-items-center tw-gap-4 tw-break-all">
                <Icon name="bwi-collection" className="tw-text-muted" aria-hidden="true" />
                <div>
                  {project.decryptionError ? (
                    <span
                      className="tw-cursor-pointer tw-text-warning tw-underline"
                      role="button"
                      tabIndex={0}
                      title={t("clickToRenameProject")}
                      aria-label={t("clickToRenameProject")}
                      onClick={() => onEditProject(project.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onEditProject(project.id);
                        }
                      }}
                    >
                      {project.name} <Icon name="bwi-pencil-square" className="tw-ml-1" />
                    </span>
                  ) : project.linkable ? (
                    <Link href={projectUrl(project)}>{project.name}</Link>
                  ) : (
                    <span>{project.name}</span>
                  )}
                  <div className="tw-text-sm tw-text-muted tw-block">
                    {project.id}
                    <IconButton
                      type="button"
                      icon="bwi-clone"
                      size="small"
                      label={t("copyUuid")}
                      onClick={() => copyUuid(project.id)}
                    />
                  </div>
                </div>
              </div>
            </TableCell>
            {showMenus && (
              <TableCell className="tw-whitespace-nowrap">
                {formatMediumDate(project.revisionDate, i18n.translationLocale)}
              </TableCell>
            )}
            <TableCell>
              {showMenus && (
                <MenuTrigger
                  menu={
                    <Menu>
                      <MenuItem as="a" href={projectUrl(project)} start={<Icon name="bwi-eye" />}>
                        {t("viewProject")}
                      </MenuItem>
                      {project.write && (
                        <MenuItem
                          type="button"
                          start={<Icon fixedWidth name="bwi-pencil" />}
                          onClick={() => onEditProject(project.id)}
                        >
                          {t("editProject")}
                        </MenuItem>
                      )}
                      {viewEventsAllowed && (
                        <MenuItem
                          type="button"
                          start={<Icon fixedWidth name="bwi-billing" />}
                          onClick={() => openEvents(project)}
                        >
                          {t("viewEvents")}
                        </MenuItem>
                      )}
                      {project.write && (
                        <MenuItem
                          type="button"
                          variant="danger"
                          start={<Icon fixedWidth name="bwi-trash" />}
                          onClick={() => onDeleteProjects([project])}
                        >
                          {t("deleteProject")}
                        </MenuItem>
                      )}
                    </Menu>
                  }
                >
                  <IconButton type="button" icon="bwi-ellipsis-v" label={t("options")} />
                </MenuTrigger>
              )}
            </TableCell>
          </TableRow>
        ))
      }
    </Table>
  );
}
