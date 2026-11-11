import { ChangeEvent, useMemo, useState } from "react";
import { firstValueFrom, lastValueFrom } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { MasterPasswordUnlockService } from "@bitwarden/common/key-management/master-password/abstractions/master-password-unlock.service";
import { CipherRepromptType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import {
  Button,
  Dialog,
  DialogConfig,
  DialogService,
  FormField,
  Input,
  PasswordInputToggle,
  SubmitForm,
  ToastService,
  useControlState,
  useDialogData,
  useDialogRef,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { PasswordHistoryView } from "./leaves";

// ---------------------------------------------------------------------------------------------
// Password reprompt
// ---------------------------------------------------------------------------------------------

/**
 * React port of `PasswordRepromptComponent`. Closes with `true` once the master password proves
 * decryption through the existing `MasterPasswordUnlockService`; never closes with `false`.
 */
export function PasswordRepromptDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<boolean>();
  const unlock = useService(MasterPasswordUnlockService);
  const accounts = useService(AccountService);
  const toast = useService(ToastService);

  const [masterPassword, setMasterPassword] = useState("");
  const [touchAll, setTouchAll] = useState(0);
  const control = useControlState({
    value: masterPassword,
    validators: [Validators.required],
    touchAllVersion: touchAll,
  });

  const submit = async () => {
    // `updateOn: "submit"`: errors show only after a submit attempt.
    setTouchAll((value) => value + 1);
    if (!masterPassword) {
      return;
    }
    const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
    if (userId == null) {
      throw new Error("An active user is expected while doing password reprompt.");
    }
    if (!(await unlock.proofOfDecryption(masterPassword, userId))) {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("invalidMasterPassword"),
      });
      return;
    }
    await ref.close(true);
  };

  return (
    <SubmitForm noValidate onSubmit={submit}>
      <Dialog
        title={t("passwordConfirmation")}
        footer={
          <>
            <Button buttonType="primary" type="submit" formButton>
              <span>{t("ok")}</span>
            </Button>
            <Button
              buttonType="secondary"
              type="button"
              onClick={() => {
                void ref.close();
              }}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        {t("passwordConfirmationDesc")}
        <FormField
          className="tw-mt-6"
          disableMargin
          label={t("masterPass")}
          control={control.state}
          suffix={<PasswordInputToggle />}
        >
          <Input
            autoFocus
            id="masterPassword"
            type="password"
            value={masterPassword}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setMasterPassword(event.currentTarget.value)
            }
          />
        </FormField>
      </Dialog>
    </SubmitForm>
  );
}

/** Same field list as `PasswordRepromptService.protectedFields()`. */
export const PROTECTED_FIELDS = Object.freeze([
  "TOTP",
  "Password",
  "H_Field",
  "Card Number",
  "Security Code",
  "PIN",
  "Account Number",
  "IBAN",
  "SWIFT",
  "Passport Number",
  "National Identification Number",
  "License Number",
]);

export type PasswordReprompt = {
  enabled(): Promise<boolean>;
  protectedFields(): string[];
  showPasswordPrompt(): Promise<boolean>;
  passwordRepromptCheck(cipher: CipherViewLike): Promise<boolean>;
};

/** Builds the `PasswordRepromptService` contract on top of a React dialog service. */
export function createPasswordReprompt(
  dialogs: Pick<DialogService, "open">,
  userVerification: Pick<UserVerificationService, "hasMasterPassword">,
): PasswordReprompt {
  const enabled = () => userVerification.hasMasterPassword();
  const showPasswordPrompt = async () => {
    if (!(await enabled())) {
      return true;
    }
    const ref = dialogs.open<boolean>(PasswordRepromptDialog, { ariaModal: true });
    return (await lastValueFrom(ref.closed, { defaultValue: undefined })) === true;
  };
  return {
    enabled,
    protectedFields: () => [...PROTECTED_FIELDS],
    showPasswordPrompt,
    passwordRepromptCheck: async (cipher) =>
      cipher.reprompt === CipherRepromptType.None ? true : showPasswordPrompt(),
  };
}

/** React opener with the `PasswordRepromptService` API, showing the React dialog. */
export function usePasswordReprompt(): PasswordReprompt {
  const dialogs = useService(DialogService);
  const userVerification = useService(UserVerificationService);
  return useMemo(
    () => createPasswordReprompt(dialogs, userVerification),
    [dialogs, userVerification],
  );
}

// ---------------------------------------------------------------------------------------------
// Password history dialog
// ---------------------------------------------------------------------------------------------

export interface ViewPasswordHistoryDialogParams {
  cipher: CipherView;
}

/** React port of `PasswordHistoryComponent` (`app-vault-password-history`). */
export function PasswordHistoryDialog() {
  const { t } = useI18n();
  const ref = useDialogRef();
  const { cipher } = useDialogData<ViewPasswordHistoryDialogParams>();
  return (
    <Dialog
      background="alt"
      title={t("passwordHistory")}
      footer={
        <Button
          buttonType="primary"
          type="button"
          onClick={() => {
            void ref.close();
          }}
        >
          {t("close")}
        </Button>
      }
    >
      <PasswordHistoryView cipher={cipher} />
    </Dialog>
  );
}

/** `openPasswordHistoryDialog(dialogService, config)` for the React dialog service. */
export function openPasswordHistoryDialog(
  dialogService: Pick<DialogService, "open">,
  config: DialogConfig<ViewPasswordHistoryDialogParams>,
) {
  return dialogService.open(PasswordHistoryDialog, config);
}
