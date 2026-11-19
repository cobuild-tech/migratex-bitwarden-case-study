import { ChangeEvent, FormEvent, useEffect, useState } from "react";

import {
  Button,
  Dialog,
  FormField,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useService } from "@bitwarden/react-core";

import { AutofocusInput } from "../../shared/autofocus-input.react";
import { ProjectView } from "../../models/view/project.view";
import { ProjectService } from "../project.service";
import { OperationType, ProjectOperation } from "./project-dialog.component";

/** React add/edit project dialog. */
export function ProjectDialog() {
  const { t } = useI18n();
  const data = useDialogData<ProjectOperation>();
  const dialogRef = useDialogRef<void, ProjectOperation>();
  const projects = useService(ProjectService);
  const toast = useService(ToastService);
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(data.operation === OperationType.Edit);
  const [submitting, setSubmitting] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    let current = true;
    void (async () => {
      if (data.operation === OperationType.Edit && data.projectId) {
        const project = await projects.getByProjectId(data.projectId, true);
        if (current) {
          setName(project.name);
          setLoading(false);
        }
      } else if (data.operation !== OperationType.Add) {
        await dialogRef.close();
        throw new Error("The project dialog was not called with the appropriate operation values.");
      }
    })();
    return () => {
      current = false;
    };
  }, [data.operation, data.projectId, dialogRef, projects]);

  const invalid = name.trim().length === 0 || name.trim() !== name || name.length > 500;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!data.organizationEnabled) {
      toast.showToast({ variant: "error", title: null, message: t("projectsCannotCreate") });
      return;
    }
    setTouched(true);
    if (invalid) return;

    setSubmitting(true);
    try {
      const project = new ProjectView();
      project.organizationId = data.organizationId;
      project.name = name;
      if (data.operation === OperationType.Add) {
        const created = await projects.create(data.organizationId, project);
        toast.showToast({ variant: "success", title: null, message: t("projectCreated") });
        await navigate(`/sm/${data.organizationId}/projects/${created.id}`);
      } else {
        project.id = data.projectId!;
        await projects.update(data.organizationId, project);
        toast.showToast({ variant: "success", title: null, message: t("projectSaved") });
      }
      await dialogRef.close();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <Dialog
        loading={loading}
        title={t(data.operation === OperationType.Add ? "addProject" : "editProject")}
        footer={
          <>
            <Button type="submit" buttonType="primary" loading={submitting}>
              {t("save")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => void dialogRef.close()}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        <FormField
          label={t("projectName")}
          required
          control={touched && invalid ? invalidControl : undefined}
        >
          <AutofocusInput
            value={name}
            maxLength={500}
            onChange={(event: ChangeEvent<HTMLInputElement>) => setName(event.target.value)}
          />
        </FormField>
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
