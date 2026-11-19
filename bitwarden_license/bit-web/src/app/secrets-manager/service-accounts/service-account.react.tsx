import { useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import {
  Breadcrumb,
  Breadcrumbs,
  Button,
  DialogService,
  FormField,
  IconButton,
  Input,
  Spinner,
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

import { ServiceAccountCounts } from "../models/view/counts.view";
import { ProjectListView } from "../models/view/project-list.view";
import { ServiceAccountView } from "../models/view/service-account.view";
import { ProjectService } from "../projects/project.service";
import { AccessPolicySelector } from "../shared/access-policies/access-policy-selector/access-policy-selector.react";
import {
  isAccessRemoval,
  showAccessRemovalWarning,
} from "../shared/access-policies/access-policy-selector/access-policy-selector-logic";
import {
  ApItemValueType,
  convertToPeopleAccessPoliciesView,
  convertToServiceAccountGrantedPoliciesView,
} from "../shared/access-policies/access-policy-selector/models/ap-item-value.type";
import {
  ApItemViewType,
  convertGrantedPoliciesToAccessPolicyItemViews,
  convertPotentialGranteesToApItemViewType,
  convertToAccessPolicyItemViews,
} from "../shared/access-policies/access-policy-selector/models/ap-item-view.type";
import { ApItemEnum } from "../shared/access-policies/access-policy-selector/models/enums/ap-item.enum";
import { ApPermissionEnum } from "../shared/access-policies/access-policy-selector/models/enums/ap-permission.enum";
import { AccessPolicyService } from "../shared/access-policies/access-policy.service";
import { CountService } from "../shared/counts/count.service";
import { NewMenu } from "../shared/new-menu.react";
import { ProjectsList } from "../shared/projects-list.react";
import { useSmRefresh } from "../shared/use-sm-refresh.react";
import { AccessService } from "./access/access.service";
import { AccessTokenCreateData, AccessTokenCreateDialog } from "./access/access.react";
import { OperationType, ServiceAccountOperation } from "./dialog/service-account-dialog.component";
import { ServiceAccountDialog } from "./dialog/service-account-dialog.react";
import { ServiceAccountService } from "./service-account.service";

const selectedValues = (items: ApItemViewType[]): ApItemValueType[] =>
  items
    .filter((item) => !item.readOnly)
    .map((item) => ({
      id: item.id,
      type: item.type,
      permission: item.permission!,
      ...(item.type === ApItemEnum.User ? { currentUser: item.currentUser } : {}),
      ...(item.type === ApItemEnum.Group ? { currentUserInGroup: item.currentUserInGroup } : {}),
    }));

/** Machine-account detail shell and tab navigation. */
export function ServiceAccountShellPage() {
  const { t } = useI18n();
  const { organizationId, serviceAccountId } = useParams();
  const accounts = useService(ServiceAccountService);
  const policies = useService(AccessPolicyService);
  const access = useService(AccessService);
  const counts = useService(CountService);
  const organizations = useService(OrganizationService);
  const accountService = useService(AccountService);
  const config = useService(ConfigService);
  const dialogs = useService(DialogService);
  const refresh = useSmRefresh(
    useMemo(
      () => [accounts.serviceAccount$, policies.accessPolicy$, access.accessToken$],
      [access, accounts, policies],
    ),
  );
  const [account, setAccount] = useState<ServiceAccountView>();
  const [count, setCount] = useState<ServiceAccountCounts>();
  const [useEvents, setUseEvents] = useState(false);
  const [organizationEnabled, setOrganizationEnabled] = useState(false);
  const request = useRef(0);
  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1 = useObservable(vfo1$, false);
  const base = `/sm/${organizationId}/machine-accounts/${serviceAccountId}`;
  const projectsActive = useIsActive([base, "projects"]);
  const peopleActive = useIsActive([base, "people"]);
  const accessActive = useIsActive([base, "access"]);
  const eventsActive = useIsActive([base, "events"]);
  const configActive = useIsActive([base, "config"]);
  useEffect(() => {
    if (!organizationId || !serviceAccountId) return;
    const sequence = ++request.current;
    void (async () => {
      const userId = await firstValueFrom(getUserId(accountService.activeAccount$));
      const [loaded, loadedCount, org] = await Promise.all([
        accounts.getByServiceAccountId(serviceAccountId, organizationId),
        counts.getServiceAccountCounts(serviceAccountId),
        firstValueFrom(
          organizations.organizations$(userId).pipe(getOrganizationById(organizationId)),
        ),
      ]);
      if (sequence === request.current) {
        setAccount(loaded);
        setCount(loadedCount);
        setUseEvents(org?.useEvents ?? false);
        setOrganizationEnabled(org?.enabled ?? false);
      }
    })();
    return () => {
      request.current++;
    };
  }, [accountService, accounts, counts, organizationId, organizations, refresh, serviceAccountId]);
  if (!account)
    return (
      <div className="tw-items-center tw-justify-center tw-pt-64 tw-text-center">
        <Spinner size="lg" />
      </div>
    );
  const tabs = [
    {
      label: t("projects"),
      href: `#${base}/projects`,
      active: projectsActive,
      end: <div className="tw-text-muted">{count?.projects}</div>,
    },
    {
      label: t("people"),
      href: `#${base}/people`,
      active: peopleActive,
      end: <div className="tw-text-muted">{count?.people}</div>,
    },
    {
      label: t("accessTokens"),
      href: `#${base}/access`,
      active: accessActive,
      end: <div className="tw-text-muted">{count?.accessTokens}</div>,
    },
    ...(useEvents
      ? [{ label: t("eventLogs"), href: `#${base}/events`, active: eventsActive }]
      : []),
    { label: t("config"), href: `#${base}/config`, active: configActive },
  ];
  const createToken = () =>
    dialogs.open<void, AccessTokenCreateData>(AccessTokenCreateDialog, {
      data: { serviceAccountView: account },
    });
  const createAccount = () =>
    dialogs.open<void, ServiceAccountOperation>(ServiceAccountDialog, {
      data: {
        organizationId: organizationId!,
        operation: OperationType.Add,
        organizationEnabled,
      },
    });
  // VFO1 puts the button with the header actions; otherwise Angular projects it into
  // `[slot=secondary]`, the row under them.
  const createTokenButton = (
    <Button type="button" buttonType="secondary" startIcon="bwi-plus" onClick={createToken}>
      {t("createAccessToken")}
    </Button>
  );
  return (
    <>
      <WebHeader
        title={account.name}
        icon="bwi-wrench"
        breadcrumbs={
          <Breadcrumbs>
            <Breadcrumb icon="bwi-angle-left" href={`#/sm/${organizationId}/machine-accounts`}>
              {t("machineAccounts")}
            </Breadcrumb>
            {vfo1 && <Breadcrumb active>{account.name}</Breadcrumb>}
          </Breadcrumbs>
        }
        tabs={<TabNavBar links={tabs} />}
        secondary={!vfo1 && createTokenButton}
      >
        {vfo1 && createTokenButton}
        <NewMenu onNewServiceAccount={createAccount} />
      </WebHeader>
      <AngularRouterOutlet />
    </>
  );
}

export function ServiceAccountProjectsPage() {
  const { t } = useI18n();
  const { organizationId, serviceAccountId } = useParams();
  const policies = useService(AccessPolicyService);
  const validation = useService(ValidationService);
  const toast = useService(ToastService);
  const [items, setItems] = useState<ApItemViewType[]>([]);
  const [value, setValue] = useState<ApItemValueType[]>([]);
  const [current, setCurrent] = useState<ApItemViewType[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    if (organizationId && serviceAccountId)
      void Promise.all([
        policies.getProjectsPotentialGrantees(organizationId),
        policies.getServiceAccountGrantedPolicies(organizationId, serviceAccountId),
      ]).then(([potential, granted]) => {
        if (!active) return;
        const selected = convertGrantedPoliciesToAccessPolicyItemViews(granted);
        const choices = convertPotentialGranteesToApItemViewType(potential);
        selected.forEach((policy) => {
          if (!choices.some((item) => item.id === policy.id)) choices.push(policy);
        });
        setItems(choices);
        setCurrent(selected);
        setValue(selectedValues(selected));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [organizationId, policies, serviceAccountId]);
  const submit = async () => {
    setSaving(true);
    try {
      const readonly = current
        .filter((item) => item.readOnly)
        .map((item) => ({ id: item.id, type: item.type, permission: item.permission! }));
      const updated = await policies.putServiceAccountGrantedPolicies(
        organizationId!,
        serviceAccountId!,
        convertToServiceAccountGrantedPoliciesView([...value, ...readonly]),
      );
      const selected = convertGrantedPoliciesToAccessPolicyItemViews(updated);
      setCurrent(selected);
      setValue(selectedValues(selected));
      toast.showToast({
        variant: "success",
        title: null,
        message: t("serviceAccountAccessUpdated"),
      });
    } catch (error) {
      validation.showError(error);
      setValue(selectedValues(current));
    } finally {
      setSaving(false);
    }
  };
  if (loading) return <Spinner />;
  return (
    <div className="tw-w-full tw-max-w-[1200px]">
      <p className="tw-mt-8">{t("machineAccountProjectsDescription")}</p>
      <AccessPolicySelector
        items={items}
        value={value}
        onChange={setValue}
        addButtonMode
        label={t("projects")}
        hint={t("typeOrSelectProjects")}
        columnTitle={t("projects")}
        emptyMessage={t("serviceAccountEmptyProjectAccesspolicies")}
        disabled={saving}
      />
      <Button
        type="button"
        buttonType="primary"
        className="tw-mt-7"
        loading={saving}
        onClick={(): void => void submit()}
      >
        {t("save")}
      </Button>
    </div>
  );
}

export function ServiceAccountPeoplePage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { organizationId, serviceAccountId } = useParams();
  const policies = useService(AccessPolicyService);
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
  const dialogs = useService(DialogService);
  const validation = useService(ValidationService);
  const toast = useService(ToastService);
  const [items, setItems] = useState<ApItemViewType[]>([]);
  const [value, setValue] = useState<ApItemValueType[]>([]);
  const [current, setCurrent] = useState<ApItemViewType[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    if (organizationId && serviceAccountId)
      void Promise.all([
        policies.getPeoplePotentialGrantees(organizationId),
        policies.getServiceAccountPeopleAccessPolicies(serviceAccountId),
      ]).then(([potential, granted]) => {
        if (!active) return;
        const selected = convertToAccessPolicyItemViews(granted);
        setItems(convertPotentialGranteesToApItemViewType(potential));
        setCurrent(selected);
        setValue(selectedValues(selected));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [organizationId, policies, serviceAccountId]);
  const submit = async () => {
    setSaving(true);
    const warn = await showAccessRemovalWarning(
      { organizations, accounts },
      organizationId!,
      value,
    );
    if (
      warn &&
      !(await dialogs.openSimpleDialog({
        title: { key: "smAccessRemovalWarningMaTitle" },
        content: { key: "smAccessRemovalWarningMaMessage" },
        acceptButtonText: { key: "removeAccess" },
        cancelButtonText: { key: "cancel" },
        type: "warning",
      }))
    ) {
      setValue(selectedValues(current));
      setSaving(false);
      return;
    }
    try {
      const updated = await policies.putServiceAccountPeopleAccessPolicies(
        serviceAccountId!,
        convertToPeopleAccessPoliciesView(value),
      );
      if (warn) await navigate(`/sm/${organizationId}/machine-accounts`);
      else if (isAccessRemoval(current, value))
        await dialogs.openSimpleDialog({
          title: { key: "saPeopleWarningTitle" },
          content: { key: "maPeopleWarningMessage" },
          type: "warning",
          acceptButtonText: { key: "close" },
          cancelButtonText: null,
        });
      const selected = convertToAccessPolicyItemViews(updated);
      setCurrent(selected);
      setValue(selectedValues(selected));
      toast.showToast({
        variant: "success",
        title: null,
        message: t("machineAccountAccessUpdated"),
      });
    } catch (error) {
      validation.showError(error);
      setValue(selectedValues(current));
    } finally {
      setSaving(false);
    }
  };
  if (loading) return <Spinner />;
  return (
    <div className="tw-w-full tw-max-w-[1200px]">
      <p className="tw-mt-8">{t("machineAccountPeopleDescription")}</p>
      <AccessPolicySelector
        items={items}
        value={value}
        onChange={setValue}
        addButtonMode
        label={t("people")}
        hint={t("projectPeopleSelectHint")}
        columnTitle={t("name")}
        emptyMessage={t("projectEmptyPeopleAccessPolicies")}
        staticPermission={ApPermissionEnum.CanReadWrite}
        disabled={saving}
      />
      <Button
        type="button"
        buttonType="primary"
        className="tw-mt-7"
        loading={saving}
        onClick={(): void => void submit()}
      >
        {t("save")}
      </Button>
    </div>
  );
}

export function ServiceAccountConfigPage() {
  const { t } = useI18n();
  const { organizationId, serviceAccountId } = useParams();
  const environment = useService(EnvironmentService);
  const projectsService = useService(ProjectService);
  const policies = useService(AccessPolicyService);
  const platform = useService(PlatformUtilsService);
  const toast = useService(ToastService);
  const env = useObservable(environment.environment$, undefined);
  const [config, setConfig] = useState<{
    identityUrl: string;
    apiUrl: string;
    projects: ProjectListView[];
  }>();
  useEffect(() => {
    let active = true;
    if (env && organizationId && serviceAccountId)
      void Promise.all([
        projectsService.getProjects(organizationId),
        policies.getServiceAccountGrantedPolicies(organizationId, serviceAccountId),
      ]).then(([all, granted]) => {
        if (!active) return;
        setConfig({
          identityUrl: env.getIdentityUrl(),
          apiUrl: env.getApiUrl(),
          projects: granted.grantedProjectPolicies.map(
            (policy) =>
              ({
                id: policy.accessPolicy.grantedProjectId,
                name: policy.accessPolicy.grantedProjectName,
                organizationId,
                linkable: all.some(
                  (project) => project.id === policy.accessPolicy.grantedProjectId,
                ),
              }) as ProjectListView,
          ),
        });
      });
    return () => {
      active = false;
    };
  }, [env, organizationId, policies, projectsService, serviceAccountId]);
  if (!config) return <Spinner />;
  const copy = (value: string, label: string) => {
    platform.copyToClipboard(value);
    toast.showToast({ variant: "success", title: null, message: t("valueCopied", t(label)) });
  };
  const field = (label: string, value: string) => (
    <FormField className="tw-w-2/5 tw-min-w-80" label={t(label)}>
      <Input value={value} readOnly />
      <IconButton
        slot="suffix"
        type="button"
        icon="bwi-clone"
        label={t("copyCustomField", value)}
        onClick={() => copy(value, label)}
      />
    </FormField>
  );
  return (
    <>
      <div className="tw-rounded tw-border tw-border-solid tw-border-secondary-600 tw-p-6">
        <h2>{t("environmentVariables")}</h2>
        <div className="tw-flex tw-gap-6 tw-pt-4">
          {field("identityUrl", config.identityUrl)}
          {field("apiUrl", config.apiUrl)}
        </div>
        {field("organizationId", organizationId!)}
      </div>
      <div className="tw-pt-12">
        <h2 className="tw-mb-0">{t("projectIds")}</h2>
        {config.projects.length ? (
          <>
            <p className="tw-mt-4">{t("projectsAccessedByMachineAccount")}</p>
            <ProjectsList
              projects={config.projects}
              showMenus={false}
              onEditProject={() => {}}
              onDeleteProjects={() => {}}
              onNewProject={() => {}}
            />
          </>
        ) : (
          <p className="tw-mt-6">{t("projectsNoItemsTitle")}</p>
        )}
      </div>
    </>
  );
}
