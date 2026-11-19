import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import { firstValueFrom, lastValueFrom } from "rxjs";

import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import {
  Button,
  Dialog,
  DialogService,
  FormField,
  IconButton,
  Input,
  Select,
  SelectOption,
  Tab,
  TabGroup,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { AutofocusInput } from "../../shared/autofocus-input.react";
import { ProjectListView } from "../../models/view/project-list.view";
import { ProjectView } from "../../models/view/project.view";
import { SecretListView } from "../../models/view/secret-list.view";
import { SecretProjectView } from "../../models/view/secret-project.view";
import { SecretView } from "../../models/view/secret.view";
import { ProjectService } from "../../projects/project.service";
import { AccessPolicySelector } from "../../shared/access-policies/access-policy-selector/access-policy-selector.react";
import { showSecretAccessRemovalWarning } from "../../shared/access-policies/access-policy-selector/access-policy-selector-logic";
import {
  ApItemValueType,
  convertToSecretAccessPoliciesView,
} from "../../shared/access-policies/access-policy-selector/models/ap-item-value.type";
import {
  ApItemViewType,
  convertPotentialGranteesToApItemViewType,
  convertSecretAccessPoliciesToApItemViews,
} from "../../shared/access-policies/access-policy-selector/models/ap-item-view.type";
import { ApItemEnum } from "../../shared/access-policies/access-policy-selector/models/enums/ap-item.enum";
import { AccessPolicyService } from "../../shared/access-policies/access-policy.service";
import { SecretService } from "../secret.service";
import { OperationType, SecretOperation } from "./secret-dialog.component";
import { SecretDeleteDialog, SecretDeleteDialogData } from "./secret-delete.react";

type FormState = {
  name: string;
  value: string;
  notes: string;
  project: string;
  newProjectName: string;
  people: ApItemValueType[];
  serviceAccounts: ApItemValueType[];
};

const EMPTY_FORM: FormState = {
  name: "",
  value: "",
  notes: "",
  project: "",
  newProjectName: "",
  people: [],
  serviceAccounts: [],
};

/** React add/edit secret dialog, including projects and access-policy tabs. */
export function SecretDialog() {
  const { t } = useI18n();
  const data = useDialogData<SecretOperation>();
  const dialogRef = useDialogRef<void, SecretOperation>();
  const secretService = useService(SecretService);
  const projectService = useService(ProjectService);
  const policies = useService(AccessPolicyService);
  const organizations = useService(OrganizationService);
  const accounts = useService(AccountService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  const newProjectId = useMemo(() => Utils.newGuid(), []);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [projects, setProjects] = useState<ProjectListView[]>([]);
  const [peopleItems, setPeopleItems] = useState<ApItemViewType[]>([]);
  const [serviceAccountItems, setServiceAccountItems] = useState<ApItemViewType[]>([]);
  const [currentPeople, setCurrentPeople] = useState<ApItemViewType[]>([]);
  const [originalValue, setOriginalValue] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [touched, setTouched] = useState(false);
  const [selectedTab, setSelectedTab] = useState(0);
  const addingProject = form.project === newProjectId;

  useEffect(() => {
    let current = true;
    void (async () => {
      if (
        data.operation !== OperationType.Add &&
        !(data.operation === OperationType.Edit && data.secretId)
      ) {
        await dialogRef.close();
        throw new Error("The secret dialog was not called with the appropriate operation values.");
      }

      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const organization = await firstValueFrom(
        organizations.organizations$(userId).pipe(getOrganizationById(data.organizationId)),
      );
      const writableProjects = (await projectService.getProjects(data.organizationId)).filter(
        (project) => project.write,
      );
      const peoplePotential = convertPotentialGranteesToApItemViewType(
        await policies.getPeoplePotentialGrantees(data.organizationId),
      );
      const servicePotential = convertPotentialGranteesToApItemViewType(
        await policies.getServiceAccountsPotentialGrantees(data.organizationId),
      );
      if (!current) return;
      setIsAdmin(organization?.isAdmin ?? false);

      if (data.operation === OperationType.Edit && data.secretId) {
        const secret = await secretService.getBySecretId(data.secretId);
        const access = convertSecretAccessPoliciesToApItemViews(
          await policies.getSecretAccessPolicies(data.organizationId, data.secretId),
        );
        const existingPeople = access.filter(
          (policy) => policy.type === ApItemEnum.User || policy.type === ApItemEnum.Group,
        );
        const existingServiceAccounts = access.filter(
          (policy) => policy.type === ApItemEnum.ServiceAccount,
        );
        const currentProject = secret.projects[0];
        if (
          currentProject &&
          !writableProjects.some((project) => project.id === currentProject.id)
        ) {
          const project = new ProjectListView();
          project.id = currentProject.id;
          project.name = currentProject.name;
          writableProjects.push(project);
        }
        existingServiceAccounts.forEach((policy) => {
          if (!servicePotential.some((item) => item.id === policy.id))
            servicePotential.push(policy);
        });
        if (!current) return;
        setCurrentPeople(existingPeople);
        setOriginalValue(secret.value);
        setForm({
          name: secret.name,
          value: secret.value,
          notes: secret.note,
          project: currentProject?.id ?? "",
          newProjectName: "",
          people: existingPeople.map((policy) => ({
            id: policy.id,
            type: policy.type,
            permission: policy.permission!,
            ...(policy.type === ApItemEnum.User ? { currentUser: policy.currentUser } : {}),
            ...(policy.type === ApItemEnum.Group
              ? { currentUserInGroup: policy.currentUserInGroup }
              : {}),
          })),
          serviceAccounts: existingServiceAccounts.map((policy) => ({
            id: policy.id,
            type: policy.type,
            permission: policy.permission!,
          })),
        });
      } else {
        writableProjects.sort((a, b) => a.name.localeCompare(b.name));
        if (!data.projectId) {
          const addProject = new ProjectListView();
          addProject.id = newProjectId;
          addProject.name = i18n.t("newProject");
          writableProjects.unshift(addProject);
        }
        setForm((value) => ({ ...value, project: data.projectId ?? "" }));
      }

      if (!current) return;
      setProjects(
        data.operation === OperationType.Edit
          ? writableProjects.sort((a, b) => a.name.localeCompare(b.name))
          : writableProjects,
      );
      setPeopleItems(peoplePotential);
      setServiceAccountItems(servicePotential);
      setLoading(false);
    })();
    return () => {
      current = false;
    };
  }, [
    accounts,
    data.operation,
    data.organizationId,
    data.projectId,
    data.secretId,
    dialogRef,
    i18n,
    newProjectId,
    organizations,
    policies,
    projectService,
    secretService,
  ]);

  const invalid =
    form.name.trim().length === 0 ||
    form.name.trim().length !== form.name.length ||
    form.name.length > 500 ||
    form.value.length === 0 ||
    form.value.length > 25000 ||
    form.notes.trim().length !== form.notes.length ||
    form.notes.length > 7000 ||
    (!isAdmin && form.project.length === 0) ||
    (addingProject &&
      (form.newProjectName.trim().length === 0 ||
        form.newProjectName.trim().length !== form.newProjectName.length ||
        form.newProjectName.length > 500));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!data.organizationEnabled) {
      toast.showToast({ variant: "error", title: null, message: t("secretsCannotCreate") });
      return;
    }
    setTouched(true);
    if (invalid) {
      if (selectedTab !== 0) {
        toast.showToast({
          variant: "error",
          title: null,
          message: t("fieldOnTabRequiresAttention", t("nameValuePair")),
        });
      }
      return;
    }
    setSubmitting(true);
    try {
      if (
        data.operation === OperationType.Edit &&
        (await showSecretAccessRemovalWarning(
          { organizations, accounts },
          data.organizationId,
          currentPeople,
          form.people,
        )) &&
        !(await dialogs.openSimpleDialog({
          title: { key: "smAccessRemovalWarningSecretTitle" },
          content: { key: "smAccessRemovalSecretMessage" },
          acceptButtonText: { key: "removeAccess" },
          cancelButtonText: { key: "cancel" },
          type: "warning",
        }))
      ) {
        return;
      }

      let selectedProject: SecretProjectView | undefined = projects.find(
        (project) => project.id === form.project,
      );
      if (addingProject) {
        const project = new ProjectView();
        project.organizationId = data.organizationId;
        project.name = form.newProjectName;
        selectedProject = await projectService.create(data.organizationId, project);
      }
      const secret = new SecretView();
      secret.organizationId = data.organizationId;
      secret.name = form.name;
      secret.value = form.value;
      secret.note = form.notes;
      secret.projects = selectedProject ? [selectedProject] : [];
      const access = convertToSecretAccessPoliciesView([...form.people, ...form.serviceAccounts]);
      if (data.operation === OperationType.Add) {
        await secretService.create(data.organizationId, secret, access);
        toast.showToast({ variant: "success", title: null, message: t("secretCreated") });
      } else {
        secret.id = data.secretId!;
        await secretService.update(
          data.organizationId,
          secret,
          access,
          secret.value !== originalValue,
        );
        toast.showToast({ variant: "success", title: null, message: t("secretEdited") });
      }
      await dialogRef.close();
    } finally {
      setSubmitting(false);
    }
  };

  const deleteSecret = async () => {
    const secret = new SecretListView();
    secret.organizationId = data.organizationId;
    secret.id = data.secretId!;
    secret.name = form.name;
    secret.projects = form.project
      ? [projects.find((project) => project.id === form.project)!]
      : [];
    const ref = dialogs.open<boolean, SecretDeleteDialogData>(SecretDeleteDialog, {
      data: { secrets: [secret] },
      centerPosition: true,
    });
    if ((await lastValueFrom(ref.closed)) !== undefined) await dialogRef.close();
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <Dialog
        size="large"
        loading={loading}
        title={t(data.operation === OperationType.Add ? "addSecret" : "editSecret")}
        subtitle={data.operation === OperationType.Edit ? form.name : undefined}
        footer={
          <>
            <Button type="submit" buttonType="primary" loading={submitting}>
              {t("save")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => {
                void dialogRef.close();
              }}
            >
              {t("cancel")}
            </Button>
            {data.operation === OperationType.Edit && (
              <IconButton
                className="tw-ml-auto"
                type="button"
                buttonType="dangerGhost"
                icon="bwi-trash"
                label={t("delete")}
                disabled={loading}
                action={deleteSecret}
              />
            )}
          </>
        }
      >
        <TabGroup
          selectedIndex={selectedTab}
          onSelectedIndexChange={setSelectedTab}
          preserveContent
        >
          <Tab label={t("nameValuePair")}>
            <div className="tw-flex tw-gap-4 tw-pt-4">
              <FormField
                className="tw-w-1/3"
                label={t("name")}
                required
                control={touched && form.name.trim().length === 0 ? invalidControl : undefined}
              >
                <AutofocusInput
                  value={form.name}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    setForm({ ...form, name: event.target.value })
                  }
                />
              </FormField>
              <FormField
                className="tw-w-full"
                label={t("value")}
                required
                control={touched && form.value.length === 0 ? invalidControl : undefined}
              >
                <Input
                  as="textarea"
                  rows={4}
                  value={form.value}
                  onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
                    setForm({ ...form, value: event.target.value })
                  }
                />
              </FormField>
            </div>
            <FormField label={t("notes")}>
              <Input
                as="textarea"
                rows={4}
                value={form.notes}
                onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
                  setForm({ ...form, notes: event.target.value })
                }
              />
            </FormField>
            <hr />
            <FormField label={t("project")} required={!isAdmin}>
              <Select<string>
                value={form.project}
                onChange={(project) => setForm({ ...form, project: project ?? "" })}
              >
                <SelectOption value="" label={t("selectPlaceholder")} />
                {projects.map((project) => (
                  <SelectOption key={project.id} value={project.id} label={project.name} />
                ))}
              </Select>
            </FormField>
            {addingProject && (
              <FormField label={t("projectName")} required>
                <Input
                  value={form.newProjectName}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    setForm({ ...form, newProjectName: event.target.value })
                  }
                />
              </FormField>
            )}
          </Tab>
          <Tab label={t("people")}>
            <p>{t("secretPeopleDescription")}</p>
            <AccessPolicySelector
              items={peopleItems}
              value={form.people}
              onChange={(people) => setForm({ ...form, people })}
              label={t("people")}
              hint={t("projectPeopleSelectHint")}
              columnTitle={t("name")}
              emptyMessage={t("secretPeopleEmptyMessage")}
            />
          </Tab>
          <Tab label={t("machineAccounts")}>
            <p>{t("secretMachineAccountsDescription")}</p>
            <AccessPolicySelector
              items={serviceAccountItems}
              value={form.serviceAccounts}
              onChange={(serviceAccounts) => setForm({ ...form, serviceAccounts })}
              label={t("machineAccounts")}
              hint={t("projectMachineAccountsSelectHint")}
              columnTitle={t("machineAccounts")}
              emptyMessage={t("secretMachineAccountsEmptyMessage")}
            />
          </Tab>
        </TabGroup>
      </Dialog>
    </form>
  );
}

const invalidControl = {
  status: "INVALID" as const,
  touched: true,
  dirty: true,
  errors: { required: true },
  required: true,
  requiredTrue: false,
  markAsUntouched: (): void => {},
};
