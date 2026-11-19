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

import { ServiceAccountView } from "../../models/view/service-account.view";
import { BulkStatusDetails, BulkStatusDialog } from "../../shared/dialogs/bulk-dialogs.react";
import { ServiceAccountService } from "../service-account.service";

export interface ServiceAccountDeleteDialogData {
  serviceAccounts: ServiceAccountView[];
}

/** Typed delete confirmation for one or many machine accounts. */
export function ServiceAccountDeleteDialog() {
  const { t } = useI18n();
  const data = useDialogData<ServiceAccountDeleteDialogData>();
  const ref = useDialogRef<boolean, ServiceAccountDeleteDialogData>();
  const serviceAccounts = useService(ServiceAccountService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const [confirmation, setConfirmation] = useState("");
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  if (!data.serviceAccounts?.length) {
    void ref.close();
    throw new Error("The service account delete dialog requires accounts.");
  }
  const single = data.serviceAccounts.length === 1;
  const title = single ? "deleteMachineAccount" : "deleteMachineAccounts";
  const required = single
    ? t("deleteProjectConfirmMessage", data.serviceAccounts[0].name)
    : t("deleteMachineAccountsConfirmMessage", data.serviceAccounts.length.toString());
  const invalid = confirmation.toLowerCase() !== required.toLowerCase();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (invalid) return;
    setSubmitting(true);
    try {
      const failures = (await serviceAccounts.delete(data.serviceAccounts)).filter(
        (result) => result.errorMessage,
      );
      if (failures.length)
        dialogs.open<void, BulkStatusDetails>(BulkStatusDialog, {
          data: {
            title: "deleteMachineAccounts",
            subTitle: "machineAccounts",
            columnTitle: "machineAccountName",
            message: "bulkDeleteProjectsErrorMessage",
            details: failures,
          },
        });
      else
        toast.showToast({
          variant: "success",
          title: null,
          message: t(single ? "deleteMachineAccountToast" : "deleteMachineAccountsToast"),
        });
      await ref.close(true);
    } finally {
      setSubmitting(false);
    }
  };
  const control = {
    status: "INVALID" as const,
    touched: true,
    dirty: true,
    errors: { confirmationDoesntMatchError: { message: t("smConfirmationRequired") } },
    required: false,
    requiredTrue: false,
    markAsUntouched: (): void => {},
  };
  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <Dialog
        title={t(title)}
        subtitle={
          single
            ? data.serviceAccounts[0].name
            : `${data.serviceAccounts.length} ${t("machineAccounts")}`
        }
        footer={
          <>
            <Button type="submit" buttonType="danger" loading={submitting}>
              {t(title)}
            </Button>
            <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
              {t("cancel")}
            </Button>
          </>
        }
      >
        <Callout type="warning" title={t("warning")}>
          {single
            ? t("deleteMachineAccountDialogMessage", data.serviceAccounts[0].name)
            : t("deleteMachineAccountsDialogMessage")}
        </Callout>
        <FormField
          label={t("deleteProjectInputLabel", required)}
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
