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
import { ServiceAccountView } from "../../models/view/service-account.view";
import { ServiceAccountService } from "../service-account.service";
import { OperationType, ServiceAccountOperation } from "./service-account-dialog.component";

/** React add/edit machine-account dialog. */
export function ServiceAccountDialog() {
  const { t } = useI18n();
  const data = useDialogData<ServiceAccountOperation>();
  const ref = useDialogRef<void, ServiceAccountOperation>();
  const serviceAccounts = useService(ServiceAccountService);
  const toast = useService(ToastService);
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(data.operation === OperationType.Edit);
  const [submitting, setSubmitting] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    let current = true;
    void (async () => {
      if (data.operation === OperationType.Edit && data.serviceAccountId) {
        const account = await serviceAccounts.getByServiceAccountId(
          data.serviceAccountId,
          data.organizationId,
        );
        if (current) {
          setName(account.name);
          setLoading(false);
        }
      }
    })();
    return () => {
      current = false;
    };
  }, [data.operation, data.organizationId, data.serviceAccountId, serviceAccounts]);

  const invalid = name.length === 0 || name.trim() !== name || name.length > 500;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!data.organizationEnabled) {
      toast.showToast({ variant: "error", title: null, message: t("machineAccountsCannotCreate") });
      return;
    }
    setTouched(true);
    if (invalid) return;
    setSubmitting(true);
    try {
      const account = new ServiceAccountView();
      account.organizationId = data.organizationId;
      account.name = name;
      if (data.operation === OperationType.Add) {
        const created = await serviceAccounts.create(data.organizationId, account);
        toast.showToast({ variant: "success", title: null, message: t("machineAccountCreated") });
        await navigate(`/sm/${data.organizationId}/machine-accounts/${created.id}`);
      } else {
        await serviceAccounts.update(data.serviceAccountId!, data.organizationId, account);
        toast.showToast({ variant: "success", title: null, message: t("machineAccountUpdated") });
      }
      await ref.close();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <Dialog
        loading={loading}
        title={t(data.operation === OperationType.Add ? "addMachineAccount" : "editMachineAccount")}
        footer={
          <>
            <Button type="submit" buttonType="primary" loading={submitting}>
              {t("save")}
            </Button>
            <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
              {t("cancel")}
            </Button>
          </>
        }
      >
        <FormField
          label={t("machineAccountName")}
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
