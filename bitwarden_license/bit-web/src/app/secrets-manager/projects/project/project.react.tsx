import { useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { NoResults } from "@bitwarden/assets/svg";
import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  Breadcrumb,
  Breadcrumbs,
  Button,
  DialogService,
  Spinner,
  StatusLockup,
  Svg,
  TabNavBar,
  ToastService,
} from "@bitwarden/react-components";
import {
  useI18n,
  useIsActive,
  useNavigate,
  useObservable,
  useParams,
  useService,
} from "@bitwarden/react-core";
import { AngularRouterOutlet } from "@bitwarden/web-vault/react/angular-router-outlet";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import { ProjectCounts } from "../../models/view/counts.view";
import { ProjectView } from "../../models/view/project.view";
import { SecretListView } from "../../models/view/secret-list.view";
import {
  SecretDeleteDialog,
  SecretDeleteDialogData,
} from "../../secrets/dialog/secret-delete.react";
import {
  OperationType as SecretOperationType,
  SecretOperation,
} from "../../secrets/dialog/secret-dialog.component";
import { SecretDialog } from "../../secrets/dialog/secret-dialog.react";
import { openSecretVersionHistory } from "../../secrets/dialog/secret-version-dialog.react";
import { SecretViewDialogParams } from "../../secrets/dialog/secret-view-dialog.component";
import { SecretViewDialog } from "../../secrets/dialog/secret-view-dialog.react";
import { SecretService } from "../../secrets/secret.service";
import { AccessPolicySelector } from "../../shared/access-policies/access-policy-selector/access-policy-selector.react";
import { showAccessRemovalWarning } from "../../shared/access-policies/access-policy-selector/access-policy-selector-logic";
import {
  ApItemValueType,
  convertToPeopleAccessPoliciesView,
  convertToProjectServiceAccountsAccessPoliciesView,
} from "../../shared/access-policies/access-policy-selector/models/ap-item-value.type";
import {
  ApItemViewType,
  convertPotentialGranteesToApItemViewType,
  convertProjectServiceAccountsViewToApItemViews,
  convertToAccessPolicyItemViews,
} from "../../shared/access-policies/access-policy-selector/models/ap-item-view.type";
import { ApItemEnum } from "../../shared/access-policies/access-policy-selector/models/enums/ap-item.enum";
import { AccessPolicyService } from "../../shared/access-policies/access-policy.service";
import { CountService } from "../../shared/counts/count.service";
import { NewMenu } from "../../shared/new-menu.react";
import { SecretsListComponent } from "../../shared/secrets-list.component";
import { SecretsList } from "../../shared/secrets-list.react";
import { useSmRefresh } from "../../shared/use-sm-refresh.react";
import {
  OperationType as ProjectOperationType,
  ProjectOperation,
} from "../dialog/project-dialog.component";
import { ProjectDialog } from "../dialog/project-dialog.react";
import { ProjectService } from "../project.service";

function selectedValues(items: ApItemViewType[]): ApItemValueType[] {
  return items.map((item) => ({
    type: item.type,
    id: item.id,
    permission: item.permission!,
    ...(item.type === ApItemEnum.User ? { currentUser: item.currentUser } : {}),
    ...(item.type === ApItemEnum.Group ? { currentUserInGroup: item.currentUserInGroup } : {}),
  }));
}

/** React project shell with counts, write-gated tabs and routed children. */
export function ProjectShellPage() {
  const { t } = useI18n();
  const { organizationId, projectId } = useParams();
  const projects = useService(ProjectService);
  const secrets = useService(SecretService);
  const policies = useService(AccessPolicyService);
  const counts = useService(CountService);
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
  const config = useService(ConfigService);
  const dialogs = useService(DialogService);
  const sources = useMemo(
    () => [projects.project$, secrets.secret$, policies.accessPolicy$],
    [policies, projects, secrets],
  );
  const refresh = useSmRefresh(sources);
  const [project, setProject] = useState<ProjectView>();
  const [projectCounts, setProjectCounts] = useState<ProjectCounts>();
  const [organizationEnabled, setOrganizationEnabled] = useState(false);
  const request = useRef(0);
  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1 = useObservable(vfo1$, false);
  const base = `/sm/${organizationId}/projects/${projectId}`;
  const secretsActive = useIsActive([base, "secrets"]);
  const peopleActive = useIsActive([base, "people"]);
  const serviceAccountsActive = useIsActive([base, "machine-accounts"]);

  useEffect(() => {
    if (!organizationId || !projectId) return;
    const sequence = ++request.current;
    void (async () => {
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const [loadedProject, loadedCounts, organization] = await Promise.all([
        projects.getByProjectId(projectId, refresh > 0),
        counts.getProjectCounts(projectId),
        firstValueFrom(
          organizations.organizations$(userId).pipe(getOrganizationById(organizationId)),
        ),
      ]);
      if (sequence !== request.current) return;
      setProject(loadedProject);
      setProjectCounts(loadedCounts);
      setOrganizationEnabled(organization?.enabled ?? false);
    })();
    return () => {
      request.current++;
    };
  }, [accounts, counts, organizationId, organizations, projectId, projects, refresh]);

  if (!project) {
    return (
      <div className="tw-items-center tw-justify-center tw-pt-64 tw-text-center">
        <Spinner size="lg" />
      </div>
    );
  }

  const tabs = [
    {
      label: t("secrets"),
      href: `#${base}/secrets`,
      active: secretsActive,
      end: <div className="tw-text-muted">{projectCounts?.secrets}</div>,
    },
    ...(project.write
      ? [
          {
            label: t("people"),
            href: `#${base}/people`,
            active: peopleActive,
            end: <div className="tw-text-muted">{projectCounts?.people}</div>,
          },
          {
            label: t("machineAccounts"),
            href: `#${base}/machine-accounts`,
            active: serviceAccountsActive,
            end: <div className="tw-text-muted">{projectCounts?.serviceAccounts}</div>,
          },
        ]
      : []),
  ];
  const breadcrumbs = (
    <Breadcrumbs>
      <Breadcrumb icon="bwi-angle-left" href={`#/sm/${organizationId}/projects`}>
        {t("projects")}
      </Breadcrumb>
      {vfo1 && <Breadcrumb active>{project.name}</Breadcrumb>}
    </Breadcrumbs>
  );
  const openProject = (operation: ProjectOperationType) =>
    dialogs.open<void, ProjectOperation>(ProjectDialog, {
      data: {
        organizationId: organizationId!,
        operation,
        projectId: operation === ProjectOperationType.Edit ? projectId : undefined,
        organizationEnabled,
      },
    });

  // VFO1 puts the button with the header actions; otherwise Angular projects it into
  // `[slot=secondary]`, the row under them.
  const editButton = project.write && (
    <Button
      type="button"
      buttonType="secondary"
      onClick={() => openProject(ProjectOperationType.Edit)}
    >
      {t("editProject")}
    </Button>
  );
  return (
    <>
      <WebHeader
        title={project.name}
        icon="bwi-collection"
        breadcrumbs={breadcrumbs}
        tabs={<TabNavBar links={tabs} />}
        secondary={!vfo1 && editButton}
      >
        {vfo1 && editButton}
        <NewMenu onNewProject={() => openProject(ProjectOperationType.Add)} />
      </WebHeader>
      <AngularRouterOutlet />
    </>
  );
}

/** React project secrets tab. */
export function ProjectSecretsPage() {
  const { t } = useI18n();
  const { organizationId: organizationIdParam, projectId } = useParams();
  const organizationId = organizationIdParam as OrganizationId;
  const projects = useService(ProjectService);
  const secretsService = useService(SecretService);
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
  const dialogs = useService(DialogService);
  const platform = useService(PlatformUtilsService);
  const i18n = useService(I18nService);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const sources = useMemo(
    () => [projects.project$, secretsService.secret$],
    [projects, secretsService],
  );
  const refresh = useSmRefresh(sources);
  const [project, setProject] = useState<ProjectView>();
  const [secrets, setSecrets] = useState<SecretListView[]>();
  const [organizationEnabled, setOrganizationEnabled] = useState(false);
  const request = useRef(0);

  useEffect(() => {
    if (!organizationId || !projectId) return;
    const sequence = ++request.current;
    void (async () => {
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const [loadedProject, loadedSecrets, organization] = await Promise.all([
        projects.getByProjectId(projectId, false),
        secretsService.getSecretsByProject(organizationId, projectId),
        firstValueFrom(
          organizations.organizations$(userId).pipe(getOrganizationById(organizationId)),
        ),
      ]);
      if (sequence !== request.current) return;
      setProject(loadedProject);
      setSecrets(loadedSecrets);
      setOrganizationEnabled(organization?.enabled ?? false);
    })();
    return () => {
      request.current++;
    };
  }, [accounts, organizationId, organizations, projectId, projects, refresh, secretsService]);
  useEffect(() => () => dialogs.closeAll(), [dialogs]);

  const openSecret = (operation: SecretOperationType, secretId?: string) => {
    dialogs.closeAll();
    dialogs.open<void, SecretOperation>(SecretDialog, {
      data: {
        organizationId,
        operation,
        secretId,
        projectId: operation === SecretOperationType.Add ? projectId : undefined,
        organizationEnabled,
      },
    });
  };
  const openVersions = async (secretId: string) =>
    openSecretVersionHistory(
      { dialogs, secrets: secretsService, i18n, log, toast },
      organizationId,
      secretId,
    );

  if (!project || !secrets) {
    return (
      <div className="tw-items-center tw-justify-center tw-pt-64 tw-text-center">
        <Spinner size="lg" />
      </div>
    );
  }
  if (secrets.length === 0 && !project.write) {
    return (
      <StatusLockup
        graphic={<Svg content={NoResults} />}
        title={t("secretsNoItemsTitle")}
        description={t("smProjectSecretsNoItemsNoAccess")}
      />
    );
  }

  return (
    <>
      {secrets.length > 0 && project.write && (
        <div className="tw-flex tw-mt-3 tw-justify-end">
          <Button
            type="button"
            buttonType="secondary"
            startIcon="bwi-plus"
            onClick={() => openSecret(SecretOperationType.Add)}
          >
            {t("newSecret")}
          </Button>
        </div>
      )}
      <SecretsList
        secrets={secrets}
        onNewSecret={() => openSecret(SecretOperationType.Add)}
        onEditSecret={(id) => openSecret(SecretOperationType.Edit, id)}
        onViewSecret={(secretId) =>
          dialogs.open<void, SecretViewDialogParams>(SecretViewDialog, {
            data: { organizationId, secretId },
          })
        }
        onDeleteSecrets={(items) =>
          dialogs.open<boolean, SecretDeleteDialogData>(SecretDeleteDialog, {
            data: { secrets: items },
            centerPosition: true,
          })
        }
        onCopySecretName={(name) => SecretsListComponent.copySecretName(name, platform, i18n)}
        onCopySecretValue={(id) =>
          void SecretsListComponent.copySecretValue(id, platform, i18n, secretsService, log)
        }
        onCopySecretUuid={(id) => SecretsListComponent.copySecretUuid(id, platform, i18n)}
        onViewVersionHistory={(id) => void openVersions(id)}
        onRestoreSecrets={() => undefined}
      />
    </>
  );
}

/** React project people-access tab. */
export function ProjectPeoplePage() {
  const { t } = useI18n();
  const { organizationId, projectId } = useParams();
  const access = useService(AccessPolicyService);
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
  const dialogs = useService(DialogService);
  const validation = useService(ValidationService);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const navigate = useNavigate();
  const [items, setItems] = useState<ApItemViewType[]>([]);
  const [value, setValue] = useState<ApItemValueType[]>([]);
  const [current, setCurrent] = useState<ApItemViewType[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [potential, policies] = await Promise.all([
          access.getPeoplePotentialGrantees(organizationId!),
          access.getProjectPeopleAccessPolicies(projectId!),
        ]);
        if (!active) return;
        const selected = convertToAccessPolicyItemViews(policies);
        setItems(convertPotentialGranteesToApItemViewType(potential));
        setCurrent(selected);
        setValue(selectedValues(selected));
        setLoading(false);
      } catch {
        log.info("Error fetching project people access policies.");
        await navigate(`/sm/${organizationId}/projects`);
      }
    })();
    return () => {
      active = false;
    };
  }, [access, log, navigate, organizationId, projectId]);

  const submit = async () => {
    setSubmitting(true);
    const warns = await showAccessRemovalWarning(
      { organizations, accounts },
      organizationId!,
      value,
    );
    if (
      warns &&
      !(await dialogs.openSimpleDialog({
        title: { key: "smAccessRemovalWarningProjectTitle" },
        content: { key: "smAccessRemovalWarningProjectMessage" },
        acceptButtonText: { key: "removeAccess" },
        cancelButtonText: { key: "cancel" },
        type: "warning",
      }))
    ) {
      setValue(selectedValues(current));
      setSubmitting(false);
      return;
    }
    try {
      const updated = convertToAccessPolicyItemViews(
        await access.putProjectPeopleAccessPolicies(
          projectId!,
          convertToPeopleAccessPoliciesView(value),
        ),
      );
      setCurrent(updated);
      setValue(selectedValues(updated));
      if (warns) await navigate(`/sm/${organizationId}/projects`);
      toast.showToast({ variant: "success", title: null, message: t("projectAccessUpdated") });
    } catch (error) {
      validation.showError(error);
      setValue(selectedValues(current));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <CenteredSpinner />;
  return (
    <div className="tw-w-full tw-max-w-[1200px]">
      <p className="tw-mt-8">{t("projectPeopleDescription")}</p>
      <AccessPolicySelector
        items={items}
        value={value}
        onChange={setValue}
        disabled={submitting}
        addButtonMode
        label={t("people")}
        hint={t("projectPeopleSelectHint")}
        columnTitle={t("name")}
        emptyMessage={t("projectEmptyPeopleAccessPolicies")}
      />
      <Button
        className="tw-mt-7"
        type="button"
        buttonType="primary"
        loading={submitting}
        onClick={(): void => void submit()}
      >
        {t("save")}
      </Button>
    </div>
  );
}

/** React project machine-account access tab. */
export function ProjectServiceAccountsPage() {
  const { t } = useI18n();
  const { organizationId, projectId } = useParams();
  const access = useService(AccessPolicyService);
  const validation = useService(ValidationService);
  const toast = useService(ToastService);
  const [items, setItems] = useState<ApItemViewType[]>([]);
  const [potential, setPotential] = useState<ApItemViewType[]>([]);
  const [value, setValue] = useState<ApItemValueType[]>([]);
  const [current, setCurrent] = useState<ApItemViewType[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const mergeItems = (available: ApItemViewType[], selected: ApItemViewType[]) => [
    ...available,
    ...selected.filter((policy) => !available.some((item) => item.id === policy.id)),
  ];

  useEffect(() => {
    let active = true;
    void (async () => {
      const [grantees, policies] = await Promise.all([
        access.getServiceAccountsPotentialGrantees(organizationId!),
        access.getProjectServiceAccountsAccessPolicies(organizationId!, projectId!),
      ]);
      if (!active) return;
      const available = convertPotentialGranteesToApItemViewType(grantees);
      const selected = convertProjectServiceAccountsViewToApItemViews(policies);
      setPotential(available);
      setItems(mergeItems(available, selected));
      setCurrent(selected);
      setValue(selectedValues(selected));
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [access, organizationId, projectId]);

  const submit = async () => {
    setSubmitting(true);
    try {
      const updated = convertProjectServiceAccountsViewToApItemViews(
        await access.putProjectServiceAccountsAccessPolicies(
          organizationId!,
          projectId!,
          convertToProjectServiceAccountsAccessPoliciesView(value),
        ),
      );
      setItems(mergeItems(potential, updated));
      setCurrent(updated);
      setValue(selectedValues(updated));
      toast.showToast({ variant: "success", title: null, message: t("projectAccessUpdated") });
    } catch (error) {
      validation.showError(error);
      setValue(selectedValues(current));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <CenteredSpinner />;
  return (
    <div className="tw-w-full tw-max-w-[1200px]">
      <p className="tw-mt-8">{t("projectMachineAccountsDescription")}</p>
      <AccessPolicySelector
        items={items}
        value={value}
        onChange={setValue}
        disabled={submitting}
        addButtonMode
        label={t("machineAccounts")}
        hint={t("projectMachineAccountsSelectHint")}
        columnTitle={t("machineAccounts")}
        emptyMessage={t("projectEmptyMachineAccountAccessPolicies")}
      />
      <Button
        className="tw-mt-7"
        type="button"
        buttonType="primary"
        loading={submitting}
        onClick={(): void => void submit()}
      >
        {t("save")}
      </Button>
    </div>
  );
}

function CenteredSpinner() {
  return (
    <div className="tw-items-center tw-justify-center tw-pt-64 tw-text-center">
      <Spinner size="lg" />
    </div>
  );
}
