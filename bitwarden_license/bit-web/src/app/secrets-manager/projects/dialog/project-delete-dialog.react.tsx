import { ChangeEvent, FormEvent, useState } from "react";

import {
  Button,
  Callout,
  Dialog,
  DialogService,
  FormField,
  Input,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { ProjectListView } from "../../models/view/project-list.view";
import { BulkStatusDetails, BulkStatusDialog } from "../../shared/dialogs/bulk-dialogs.react";
import { ProjectService } from "../project.service";

export interface ProjectDeleteDialogData {
  projects: ProjectListView[];
}

/** React project deletion confirmation, including the typed confirmation phrase. */
export function ProjectDeleteDialog() {
  const { t } = useI18n();
  const data = useDialogData<ProjectDeleteDialogData>();
  const dialogRef = useDialogRef<boolean, ProjectDeleteDialogData>();
  const projects = useService(ProjectService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const [confirmation, setConfirmation] = useState("");
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!(data.projects?.length >= 1)) {
    void dialogRef.close();
    throw new Error(
      "The project delete dialog was not called with the appropriate operation values.",
    );
  }

  const single = data.projects.length === 1;
  const title = single ? "deleteProject" : "deleteProjects";
  const requiredConfirmation = single
    ? t("deleteProjectConfirmMessage", data.projects[0].name)
    : t("deleteProjectsConfirmMessage", data.projects.length.toString());
  const invalid = requiredConfirmation.toLowerCase() !== confirmation.toLowerCase();
  const control = {
    status: "INVALID" as const,
    touched: true,
    dirty: true,
    errors: { confirmationDoesntMatchError: { message: t("smConfirmationRequired") } },
    required: false,
    requiredTrue: false,
    markAsUntouched: (): void => {},
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (invalid) return;
    setSubmitting(true);
    try {
      const failures = (await projects.delete(data.projects)).filter(
        (response) => response.errorMessage,
      );
      if (failures.length > 0) {
        dialogs.open<void, BulkStatusDetails>(BulkStatusDialog, {
          data: {
            title: "deleteProjects",
            subTitle: "projects",
            columnTitle: "projectName",
            message: "bulkDeleteProjectsErrorMessage",
            details: failures,
          },
        });
      } else {
        toast.showToast({
          variant: "success",
          title: null,
          message: t(single ? "deleteProjectToast" : "deleteProjectsToast"),
        });
      }
      await dialogRef.close(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <Dialog
        title={t(title)}
        subtitle={single ? data.projects[0].name : `${data.projects.length} ${t("projects")}`}
        footer={
          <>
            <Button type="submit" buttonType="danger" loading={submitting}>
              {t(title)}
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
        <Callout type="warning" title={t("warning")}>
          {single
            ? t("deleteProjectDialogMessage", data.projects[0].name)
            : t("deleteProjectsDialogMessage")}
        </Callout>
        <FormField
          label={t("deleteProjectInputLabel", requiredConfirmation)}
          control={touched && invalid ? control : undefined}
        >
          <Input
            value={confirmation}
            onChange={(event: ChangeEvent<HTMLInputElement>) => setConfirmation(event.target.value)}
          />
        </FormField>
      </Dialog>
    </form>
  );
}
