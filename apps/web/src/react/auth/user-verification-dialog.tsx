import { FormEvent, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { VerificationWithSecret } from "@bitwarden/common/auth/types/verification";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import {
  Button,
  ButtonType,
  Callout,
  Dialog,
  DialogConfig,
  DialogService,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { UserVerificationFormInput } from "./user-verification-form-input";

export type UserVerificationDialogOptions = {
  title?: string;
  bodyText?: string;
  calloutOptions?: { text: string; type: "warning" | "danger" | "info" | "success" };
  confirmButtonOptions?: { text: string; type: ButtonType };
  verificationType?:
    | "default"
    | "client"
    | { type: "custom"; verificationFn: (secret: VerificationWithSecret) => Promise<boolean> };
};

export type UserVerificationDialogResult = {
  userAction: "confirm" | "cancel";
  verificationSuccess: boolean;
  noAvailableClientVerificationMethods?: boolean;
};

/** Web React port of the shared user-verification dialog. */
export function UserVerificationDialog() {
  const options = useDialogData<UserVerificationDialogOptions>();
  const ref = useDialogRef<UserVerificationDialogResult>();
  const { t } = useI18n();
  const verification = useService(UserVerificationService);
  const i18n = useService(I18nService);
  const toast = useService(ToastService);
  const secret = useRef<VerificationWithSecret | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [validationRequest, setValidationRequest] = useState(0);

  const cancel = () => ref.close({ userAction: "cancel", verificationSuccess: false });

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    setValidationRequest((value) => value + 1);
    if (!secret.current?.secret) return;
    try {
      const success =
        typeof options.verificationType === "object" && options.verificationType.type === "custom"
          ? await options.verificationType.verificationFn(secret.current)
          : await verification.verifyUser(secret.current);
      if (!success) {
        setInvalid(true);
        toast.showToast({
          variant: "error",
          title: i18n.t("error"),
          message: i18n.t("unexpectedError"),
        });
        return;
      }
      await ref.close({
        userAction: "confirm",
        verificationSuccess: true,
        noAvailableClientVerificationMethods: false,
      });
    } catch {
      setInvalid(true);
      toast.showToast({
        variant: "error",
        title: i18n.t("error"),
        message: i18n.t("userVerificationFailed"),
      });
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)}>
      <Dialog
        title={t(options.title ?? "verificationRequired")}
        footer={
          <>
            <Button type="submit" buttonType={options.confirmButtonOptions?.type ?? "primary"}>
              {t(options.confirmButtonOptions?.text ?? "submit")}
            </Button>
            <Button type="button" buttonType="secondary" onClick={(): void => void cancel()}>
              {t("cancel")}
            </Button>
          </>
        }
      >
        {options.bodyText && <p>{t(options.bodyText)}</p>}
        {options.calloutOptions && (
          <Callout type={options.calloutOptions.type}>{t(options.calloutOptions.text)}</Callout>
        )}
        <UserVerificationFormInput
          onChange={(value) => {
            secret.current = value;
          }}
          invalidSecret={invalid}
          onInvalidSecretChange={setInvalid}
          validationRequest={validationRequest}
          onPasteSubmit={() => void submit()}
        />
      </Dialog>
    </form>
  );
}

export async function openUserVerificationDialog(
  dialogs: Pick<DialogService, "open">,
  data: UserVerificationDialogOptions = {},
): Promise<UserVerificationDialogResult> {
  const result = await firstValueFrom(
    dialogs.open<UserVerificationDialogResult, UserVerificationDialogOptions>(
      UserVerificationDialog,
      { data },
    ).closed,
  );
  return result ?? { userAction: "cancel", verificationSuccess: false };
}

export type UserVerificationPromptData = {
  confirmDescription: string;
  confirmButtonText: string;
  modalTitle: string;
};

function UserVerificationPromptDialog() {
  const data = useDialogData<UserVerificationPromptData>();
  const ref = useDialogRef<boolean>();
  const verification = useService(UserVerificationService);
  const i18n = useService(I18nService);
  const toast = useService(ToastService);
  const secret = useRef<VerificationWithSecret | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [validationRequest, setValidationRequest] = useState(0);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setValidationRequest((value) => value + 1);
    if (!secret.current?.secret) return;
    try {
      await verification.verifyUser(secret.current);
      await ref.close(true);
    } catch (error) {
      setInvalid(true);
      toast.showToast({
        variant: "error",
        title: i18n.t("error"),
        message: error instanceof Error ? error.message : i18n.t("userVerificationFailed"),
      });
    }
  };
  return (
    <form onSubmit={(event) => void submit(event)}>
      <Dialog
        title={i18n.t(data.modalTitle)}
        footer={
          <>
            <Button type="submit" buttonType="primary">
              {i18n.t(data.confirmButtonText)}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => void ref.close(false)}
            >
              {i18n.t("cancel")}
            </Button>
          </>
        }
      >
        <p>{i18n.t(data.confirmDescription)}</p>
        <UserVerificationFormInput
          onChange={(value) => {
            secret.current = value;
          }}
          invalidSecret={invalid}
          onInvalidSecretChange={setInvalid}
          validationRequest={validationRequest}
        />
      </Dialog>
    </form>
  );
}

export function openUserVerificationPrompt(
  dialogs: Pick<DialogService, "open">,
  config: DialogConfig<UserVerificationPromptData>,
) {
  return dialogs.open<boolean, UserVerificationPromptData>(UserVerificationPromptDialog, config);
}
