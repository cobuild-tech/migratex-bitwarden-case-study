import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, lastValueFrom } from "rxjs";

import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { DialogService, Search, ToastService } from "@bitwarden/react-components";
import { useI18n, useNavigate, useParams, useQueryParams, useService } from "@bitwarden/react-core";
import { openEntityEventsDialog } from "@bitwarden/web-vault/app/dirt/event-logs/components/entity-events/entity-events.component";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import { ProjectListView } from "../../models/view/project-list.view";
import {
  ProjectDeleteDialog,
  ProjectDeleteDialogData,
} from "../dialog/project-delete-dialog.react";
import { OperationType, ProjectOperation } from "../dialog/project-dialog.component";
import { ProjectDialog } from "../dialog/project-dialog.react";
import { ProjectService } from "../project.service";
import {
  BulkConfirmationDetails,
  BulkConfirmationDialog,
  BulkConfirmationResult,
} from "../../shared/dialogs/bulk-dialogs.react";
import { NewMenu } from "../../shared/new-menu.react";
import { ProjectsList } from "../../shared/projects-list.react";
import { useSmRefresh } from "../../shared/use-sm-refresh.react";

/** React route for `#/sm/:organizationId/projects`. */
export function ProjectsPage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const query = useQueryParams();
  const navigate = useNavigate();
  const projectService = useService(ProjectService);
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
  const dialogs = useService(DialogService);
  const angularDialogs = useService(AngularDialogService);
  const toast = useService(ToastService);
  const sources = useMemo(() => [projectService.project$], [projectService]);
  const refresh = useSmRefresh(sources);
  const [projects, setProjects] = useState<ProjectListView[]>();
  const [search, setSearch] = useState(query.search ?? "");
  const [organizationEnabled, setOrganizationEnabled] = useState(false);
  const [userIsAdmin, setUserIsAdmin] = useState(false);
  const request = useRef(0);
  const handledViewEvents = useRef<string | undefined>(undefined);

  const openEventsById = useCallback(
    (name: string, id: string) =>
      openEntityEventsDialog(angularDialogs, {
        data: { name, organizationId, entityId: id, entity: "project" },
      }),
    [angularDialogs, organizationId],
  );

  useEffect(() => {
    if (!organizationId) return;
    const sequence = ++request.current;
    void (async () => {
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const organization = await firstValueFrom(
        organizations.organizations$(userId).pipe(getOrganizationById(organizationId)),
      );
      const rows = await projectService.getProjects(organizationId);
      if (sequence !== request.current) return;
      setOrganizationEnabled(organization?.enabled ?? false);
      setUserIsAdmin(organization?.isAdmin ?? false);
      setProjects(rows);
    })();
    return () => {
      request.current++;
    };
  }, [accounts, organizationId, organizations, projectService, refresh]);

  useEffect(() => {
    const id = query.viewEvents;
    if (!id || !projects || handledViewEvents.current === id) return;
    handledViewEvents.current = id;
    const target = projects.find((project) => project.id === id);
    if (target) {
      openEventsById(target.name, target.id);
    } else if (userIsAdmin) {
      openEventsById(t("nameUnavailableProjectDeleted", id), id);
    } else {
      toast.showToast({ variant: "error", title: null, message: t("unknownProject") });
    }
    void navigate([], { queryParams: { search } });
  }, [navigate, openEventsById, projects, query.viewEvents, search, t, toast, userIsAdmin]);

  const openProject = (operation: OperationType, projectId?: string) =>
    dialogs.open<void, ProjectOperation>(ProjectDialog, {
      data: { organizationId: organizationId!, operation, projectId, organizationEnabled },
    });

  const deleteProjects = async (selected: ProjectListView[]) => {
    let projectsToDelete = selected;
    const readOnly = selected.filter((project) => !project.write);
    if (readOnly.length > 0) {
      const ref = dialogs.open<BulkConfirmationResult, BulkConfirmationDetails>(
        BulkConfirmationDialog,
        {
          data: {
            title: "deleteProjects",
            columnTitle: "projectName",
            message: "smProjectsDeleteBulkConfirmation",
            details: readOnly.map((project) => ({
              id: project.id,
              name: project.name,
              description: "smProjectDeleteAccessRestricted",
            })),
          },
        },
      );
      if ((await lastValueFrom(ref.closed)) !== BulkConfirmationResult.Continue) return;
      projectsToDelete = selected.filter((project) => project.write);
    }
    dialogs.open<boolean, ProjectDeleteDialogData>(ProjectDeleteDialog, {
      data: { projects: projectsToDelete },
    });
  };

  return (
    <>
      <WebHeader title={t("projects")}>
        <Search
          value={search}
          onChange={setSearch}
          placeholder={t("searchProjects")}
          className="tw-w-80"
        />
        <NewMenu onNewProject={() => openProject(OperationType.Add)} />
      </WebHeader>
      <ProjectsList
        projects={projects}
        search={search}
        onNewProject={() => openProject(OperationType.Add)}
        onEditProject={(id) => openProject(OperationType.Edit, id)}
        onDeleteProjects={(items) => void deleteProjects(items)}
      />
    </>
  );
}
