import { Router } from "@angular/router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, of } from "rxjs";

import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { DialogService, Link, ToastService, Typography } from "@bitwarden/react-components";
import { useI18n, useObservable, useParams, useService } from "@bitwarden/react-core";
import { OrganizationFreeTrialWarning } from "@bitwarden/web-vault/react/billing/billing-warnings";
import { Onboarding, OnboardingTask } from "@bitwarden/web-vault/react/vault/onboarding";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import { OrganizationCounts } from "../models/view/counts.view";
import { ProjectListView } from "../models/view/project-list.view";
import { SecretListView } from "../models/view/secret-list.view";
import {
  ProjectDeleteDialog,
  ProjectDeleteDialogData,
} from "../projects/dialog/project-delete-dialog.react";
import {
  OperationType as ProjectOperationType,
  ProjectOperation,
} from "../projects/dialog/project-dialog.component";
import { ProjectDialog } from "../projects/dialog/project-dialog.react";
import { ProjectService } from "../projects/project.service";
import { SecretDeleteDialog, SecretDeleteDialogData } from "../secrets/dialog/secret-delete.react";
import { OperationType, SecretOperation } from "../secrets/dialog/secret-dialog.component";
import { SecretDialog } from "../secrets/dialog/secret-dialog.react";
import { openSecretVersionHistory } from "../secrets/dialog/secret-version-dialog.react";
import { SecretViewDialogParams } from "../secrets/dialog/secret-view-dialog.component";
import { SecretViewDialog } from "../secrets/dialog/secret-view-dialog.react";
import { SecretService } from "../secrets/secret.service";
import { ServiceAccountOperation } from "../service-accounts/dialog/service-account-dialog.component";
import { ServiceAccountDialog } from "../service-accounts/dialog/service-account-dialog.react";
import { ServiceAccountService } from "../service-accounts/service-account.service";
import { CountService } from "../shared/counts/count.service";
import { NewMenu } from "../shared/new-menu.react";
import { ProjectsList } from "../shared/projects-list.react";
import { SecretsListComponent } from "../shared/secrets-list.component";
import { SecretsList } from "../shared/secrets-list.react";
import { useSmRefresh } from "../shared/use-sm-refresh.react";

import { SmSection } from "./section.react";
import { SMOnboardingTasks, SMOnboardingTasksService } from "./sm-onboarding-tasks.service";

type OrganizationTasks = {
  importSecrets: boolean;
  createSecret: boolean;
  createProject: boolean;
  createServiceAccount: boolean;
};

type View = {
  allProjects: ProjectListView[];
  allSecrets: SecretListView[];
  latestProjects: ProjectListView[];
  latestSecrets: SecretListView[];
  tasks: OrganizationTasks;
  counts: OrganizationCounts;
};

const TABLE_SIZE = 10;

type Tagged<T> = { orgId: string; value: T };

/** Sorts in place, as Angular does, so `allProjects`/`allSecrets` share the order. */
function getRecentItems<T extends { revisionDate: string }>(items: T[], length: number): T[] {
  return items
    .sort((a, b) => new Date(b.revisionDate).getTime() - new Date(a.revisionDate).getTime())
    .slice(0, length);
}

/** React route for `#/sm/:organizationId` (the overview). */
export function OverviewPage() {
  const { t } = useI18n();
  const { organizationId: organizationIdParam } = useParams();
  const organizationId = organizationIdParam as OrganizationId;
  const projectService = useService(ProjectService);
  const secretService = useService(SecretService);
  const serviceAccountService = useService(ServiceAccountService);
  const countService = useService(CountService);
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
  const platform = useService(PlatformUtilsService);
  const i18n = useService(I18nService);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const dialogs = useService(DialogService);
  const router = useService(Router);
  const tasksService = useService(SMOnboardingTasksService);

  // Each list re-fetches on the same buses as its Angular `combineLatest`.
  const projectRefresh = useSmRefresh(useMemo(() => [projectService.project$], [projectService]));
  const secretRefresh = useSmRefresh(
    useMemo(
      () => [secretService.secret$, projectService.project$],
      [secretService, projectService],
    ),
  );
  const accountRefresh = useSmRefresh(
    useMemo(() => [serviceAccountService.serviceAccount$], [serviceAccountService]),
  );

  const userId$ = useMemo(() => getUserId(accounts.activeAccount$), [accounts]);
  const userId = useObservable(userId$, undefined);
  const organization$ = useMemo(
    () =>
      userId
        ? organizations.organizations$(userId).pipe(getOrganizationById(organizationId))
        : of(undefined),
    [organizationId, organizations, userId],
  );
  const organization = useObservable<Organization | undefined>(organization$, undefined);

  // Each result is tagged with its organization so a stale result is never combined with a new
  // `:organizationId`, as Angular's `switchMap` restarts `combineLatest` on an id change.
  const [projects, setProjects] = useState<Tagged<ProjectListView[]>>();
  const [secrets, setSecrets] = useState<Tagged<SecretListView[]>>();
  const [serviceAccounts, setServiceAccounts] = useState<Tagged<unknown[]>>();
  const [counts, setCounts] = useState<Tagged<OrganizationCounts>>();
  const [view, setView] = useState<View>();
  const [loading, setLoading] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const firstViewFor = useRef<string | undefined>(undefined);
  const orgSeenFor = useRef<string | undefined>(undefined);

  // Angular sets `loading = true` on every organization emission. Its first emission always
  // precedes the first view there, so only later emissions re-show the spinner (kept quirk).
  useEffect(() => {
    if (!organization) return;
    if (orgSeenFor.current !== organizationId) {
      orgSeenFor.current = organizationId;
      if (firstViewFor.current === organizationId) return;
    }
    setLoading(true);
  }, [organization, organizationId]);

  useEffect(() => {
    let live = true;
    void projectService
      .getProjects(organizationId)
      .then((rows) => live && setProjects({ orgId: organizationId, value: rows }));
    return () => {
      live = false;
    };
  }, [organizationId, projectRefresh, projectService]);

  useEffect(() => {
    let live = true;
    void secretService
      .getSecrets(organizationId)
      .then((rows) => live && setSecrets({ orgId: organizationId, value: rows }));
    void countService
      .getOrganizationCounts(organizationId)
      .then((value) => live && setCounts({ orgId: organizationId, value }));
    return () => {
      live = false;
    };
  }, [countService, organizationId, secretRefresh, secretService]);

  useEffect(() => {
    let live = true;
    void serviceAccountService
      .getServiceAccounts(organizationId, false)
      .then((rows) => live && setServiceAccounts({ orgId: organizationId, value: rows }));
    return () => {
      live = false;
    };
  }, [accountRefresh, organizationId, serviceAccountService]);

  const saveCompletedTasks = useCallback(
    async (orgId: string, orgTasks: OrganizationTasks): Promise<OrganizationTasks> => {
      const prevTasks = (await firstValueFrom(
        tasksService.smOnboardingTasks$,
      )) as SMOnboardingTasks;
      const newlyCompleted = Object.fromEntries(
        Object.entries(orgTasks).filter(([, v]) => v === true),
      );
      const nextOrgTasks = {
        importSecrets: false,
        createSecret: false,
        createProject: false,
        createServiceAccount: false,
        ...prevTasks[orgId],
        ...newlyCompleted,
      };
      await tasksService.setSmOnboardingTasks({ ...prevTasks, [orgId]: nextOrgTasks });
      return nextOrgTasks as OrganizationTasks;
    },
    [tasksService],
  );

  useEffect(() => {
    const current = [projects, secrets, serviceAccounts, counts];
    if (current.some((entry) => entry?.orgId !== organizationId)) return;
    const projectRows = projects!.value;
    const secretRows = secrets!.value;
    const accountRows = serviceAccounts!.value;
    const countValues = counts!.value;
    let live = true;
    void (async () => {
      const tasks = await saveCompletedTasks(organizationId, {
        importSecrets: secretRows.length > 0,
        createSecret: secretRows.length > 0,
        createProject: projectRows.length > 0,
        createServiceAccount: accountRows.length > 0,
      });
      if (!live) return;
      setView({
        latestProjects: getRecentItems(projectRows, TABLE_SIZE),
        latestSecrets: getRecentItems(secretRows, TABLE_SIZE),
        allProjects: projectRows,
        allSecrets: secretRows,
        tasks,
        counts: {
          projects: countValues.projects,
          secrets: countValues.secrets,
          serviceAccounts: countValues.serviceAccounts,
        },
      });
      // Angular decides onboarding visibility from the first view per organization only.
      if (firstViewFor.current !== organizationId) {
        firstViewFor.current = organizationId;
        setShowOnboarding(Object.values(tasks).includes(false));
        setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [counts, organizationId, projects, saveCompletedTasks, secrets, serviceAccounts]);

  useEffect(() => () => dialogs.closeAll(), [dialogs]);

  const organizationEnabled = organization?.enabled ?? false;
  const userIsAdmin = organization?.isAdmin ?? false;
  const base = `#/sm/${organizationId}`;

  const openProjectDialog = (operation: ProjectOperationType, projectId?: string) =>
    dialogs.open<void, ProjectOperation>(ProjectDialog, {
      data: { organizationId, operation, organizationEnabled, projectId },
    });
  const openServiceAccountDialog = () =>
    dialogs.open<void, ServiceAccountOperation>(ServiceAccountDialog, {
      data: { organizationId, operation: OperationType.Add, organizationEnabled },
    });
  const openSecretDialog = (operation: OperationType, secretId?: string, closeAll = true) => {
    if (closeAll) dialogs.closeAll();
    dialogs.open<void, SecretOperation>(SecretDialog, {
      data: { organizationId, operation, secretId, organizationEnabled },
    });
  };
  const hideOnboarding = async () => {
    setShowOnboarding(false);
    await saveCompletedTasks(organizationId, {
      importSecrets: true,
      createSecret: true,
      createProject: true,
      createServiceAccount: true,
    });
  };

  return (
    <>
      <OrganizationFreeTrialWarning
        organization={organization}
        onClick={() =>
          void router.navigate(
            ["organizations", `${organizationId}`, "billing", "payment-details"],
            {
              state: { launchPaymentModalAutomatically: true },
            },
          )
        }
      />
      <WebHeader title={organization?.name ?? ""}>
        <NewMenu
          onNewProject={() => openProjectDialog(ProjectOperationType.Add)}
          onNewSecret={() => openSecretDialog(OperationType.Add, undefined, false)}
        />
      </WebHeader>

      {!loading && view ? (
        <div>
          {showOnboarding && (
            <Onboarding
              title={t("getStartedWithSecretsManager")}
              subtitle={t("smOnboardingChecklistSubtitle")}
              startIcon="bwi-cli"
              onDismiss={() => void hideOnboarding()}
            >
              <OnboardingTask
                title={t("createMachineAccount")}
                ctaText={t("smOnboardingCreateMachineAccountCta")}
                ctaIcon="bwi-cli"
                onCtaClick={openServiceAccountDialog}
                completed={view.tasks.createServiceAccount}
              >
                {t("downloadThe")}{" "}
                <Link
                  href="https://bitwarden.com/help/secrets-manager-cli/"
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("smCLI")}
                </Link>
              </OnboardingTask>
              {userIsAdmin && (
                <OnboardingTask
                  title={t("createProject")}
                  subtitle={t("smOnboardingCreateProjectSubtitle")}
                  ctaText={t("smOnboardingCreateProjectCta")}
                  ctaIcon="bwi-collection"
                  onCtaClick={() => openProjectDialog(ProjectOperationType.Add)}
                  completed={view.tasks.createProject}
                />
              )}
              {userIsAdmin && (
                <OnboardingTask
                  title={t("importSecrets")}
                  subtitle={t("smOnboardingImportSecretsSubtitle")}
                  ctaText={t("importSecrets")}
                  ctaIcon="bwi-download"
                  href={`${base}/settings/import`}
                  completed={view.tasks.importSecrets}
                />
              )}
              {view.tasks.createProject && (
                <OnboardingTask
                  title={t("createSecret")}
                  subtitle={t("smOnboardingCreateSecretSubtitle")}
                  ctaText={t("smOnboardingCreateSecretCta")}
                  ctaIcon="bwi-key"
                  onCtaClick={() => openSecretDialog(OperationType.Add, undefined, false)}
                  completed={view.tasks.createSecret}
                />
              )}
            </Onboarding>
          )}

          <div className="tw-mt-6 tw-flex tw-flex-col tw-gap-6">
            <SmSection
              summary={
                <Typography as="h2" variant="h2" noMargin className="tw-mb-0">
                  {t("projects")}
                </Typography>
              }
            >
              {view.allProjects.length > 0 && (
                <div className="tw-ml-auto tw-mt-4 tw-max-w-max">
                  {t("showingPortionOfTotal", view.latestProjects.length, view.counts.projects)}
                  <Link href={`${base}/projects`} className="tw-ml-2">
                    {t("viewAll")}
                  </Link>
                </div>
              )}
              <ProjectsList
                projects={view.latestProjects}
                onNewProject={() => openProjectDialog(ProjectOperationType.Add)}
                onEditProject={(id) => openProjectDialog(ProjectOperationType.Edit, id)}
                onDeleteProjects={(items) =>
                  dialogs.open<boolean, ProjectDeleteDialogData>(ProjectDeleteDialog, {
                    data: { projects: items },
                  })
                }
              />
            </SmSection>
            <SmSection
              summary={
                <Typography as="h2" variant="h2" noMargin className="tw-mb-0">
                  {t("secrets")}
                </Typography>
              }
            >
              {view.allSecrets.length > 0 && (
                <div className="tw-ml-auto tw-mt-4 tw-max-w-max">
                  {t("showingPortionOfTotal", view.latestSecrets.length, view.counts.secrets)}
                  <Link href={`${base}/secrets`} className="tw-ml-2">
                    {t("viewAll")}
                  </Link>
                </div>
              )}
              <SecretsList
                secrets={view.latestSecrets}
                onDeleteSecrets={(items) =>
                  dialogs.open<boolean, SecretDeleteDialogData>(SecretDeleteDialog, {
                    data: { secrets: items },
                    centerPosition: true,
                  })
                }
                onNewSecret={() => openSecretDialog(OperationType.Add)}
                onEditSecret={(id) => openSecretDialog(OperationType.Edit, id)}
                onViewSecret={(secretId) =>
                  dialogs.open<void, SecretViewDialogParams>(SecretViewDialog, {
                    data: { organizationId, secretId },
                  })
                }
                onCopySecretName={(name) =>
                  SecretsListComponent.copySecretName(name, platform, i18n)
                }
                onCopySecretValue={(id) =>
                  void SecretsListComponent.copySecretValue(id, platform, i18n, secretService, log)
                }
                onCopySecretUuid={(id) => SecretsListComponent.copySecretUuid(id, platform, i18n)}
                onViewVersionHistory={(id) =>
                  void openSecretVersionHistory(
                    { dialogs, secrets: secretService, i18n, log, toast },
                    organizationId,
                    id,
                  )
                }
                onRestoreSecrets={() => undefined}
              />
            </SmSection>
          </div>
        </div>
      ) : (
        <div className="tw-items-center tw-justify-center tw-pt-64 tw-text-center">
          <i className="bwi bwi-spinner bwi-spin bwi-3x"></i>
        </div>
      )}
    </>
  );
}
