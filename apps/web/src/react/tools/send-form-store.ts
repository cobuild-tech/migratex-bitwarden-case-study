import { firstValueFrom } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { WhoCanAccessType } from "@bitwarden/common/tools/models/send-who-can-access-type";
import { Send } from "@bitwarden/common/tools/send/models/domain/send";
import { SendView } from "@bitwarden/common/tools/send/models/view/send.view";
import { SendApiService } from "@bitwarden/common/tools/send/services/send-api.service.abstraction";
import { SendDecryptionService } from "@bitwarden/common/tools/send/services/send-decryption.service";
import { SendService } from "@bitwarden/common/tools/send/services/send.service.abstraction";
import { AuthType } from "@bitwarden/common/tools/send/types/auth-type";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { SendItemDialogResult } from "@bitwarden/send-ui/add-edit/send-item-dialog-result";
import { SendFormConfig } from "@bitwarden/send-ui/send-form/abstractions/send-form-config.service";
import { SendPolicyService } from "@bitwarden/send-ui/services/send-policy.service";

export type SendFormStoreDeps = {
  accounts: AccountService;
  api: SendApiService;
  sends: SendService;
  decryption: SendDecryptionService;
  policy: SendPolicyService;
  dialogs: DialogService;
  toast: ToastService;
  i18n: I18nService;
};

/** What the mounted React form exposes in place of Angular's `FormGroup` and view children. */
export type SendFormHandle = {
  /** `FormGroup.invalid` */
  invalid: () => Promise<boolean>;
  markAllAsTouched: () => void;
  /** `SendDetailsComponent.setGeneratedPassword` */
  setGeneratedPassword: (value: string) => void;
};

export type SendFormSnapshot = {
  config: SendFormConfig | null;
  originalSendView: SendView | null;
  updatedSendView: SendView | null;
  /** Bumped by `initialize`, so the form re-reads its initial values (Angular rebuilt its controls). */
  version: number;
};

/**
 * Framework-free port of `DefaultSendFormService` for the React Send drawer. The Angular service
 * stores state in a `FormGroup`; here the drawer's fields report `touched`/`invalid` back into the
 * store, which keeps the same `sendFormHasEdits` and `promptForUnsavedEdits` semantics.
 */
export class SendFormStore {
  private snapshot: SendFormSnapshot = {
    config: null,
    originalSendView: null,
    updatedSendView: null,
    version: 0,
  };
  private readonly listeners = new Set<() => void>();
  private file: File | null = null;
  private abortController: AbortController | null = null;
  private touched = false;
  private lockOrLogout = false;
  private form: SendFormHandle | null = null;

  constructor(
    private readonly deps: SendFormStoreDeps,
    private readonly unsavedEditsDialog: () => Promise<boolean>,
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = () => this.snapshot;

  get config() {
    return this.snapshot.config;
  }
  originalSendView() {
    return this.snapshot.originalSendView;
  }
  updatedSendView() {
    return this.snapshot.updatedSendView;
  }

  /** Registers the mounted form; returns the cleanup that detaches it. */
  attachForm(form: SendFormHandle) {
    this.form = form;
    return () => {
      if (this.form === form) {
        this.form = null;
      }
    };
  }

  setGeneratedPassword(value: string) {
    this.form?.setGeneratedPassword(value);
  }

  /**
   * Lock/logout always wins over the unsaved-edits prompt (`SendComponent.lockOrLogoutInFlight`):
   * set as soon as the status leaves `Unlocked`, before the reload fires, and never cleared.
   */
  noteAuthStatus(status: AuthenticationStatus) {
    if (status !== AuthenticationStatus.Unlocked) {
      this.lockOrLogout = true;
    }
  }

  get lockOrLogoutInFlight() {
    return this.lockOrLogout;
  }

  markAsTouched() {
    this.touched = true;
  }

  async decryptSend(send: Send): Promise<SendView> {
    const userId = await firstValueFrom(this.deps.accounts.activeAccount$.pipe(getUserId));
    return this.deps.decryption.decryptSend(send, userId);
  }

  patchSend(updateFn: (current: SendView) => SendView) {
    this.set({ updatedSendView: updateFn(this.snapshot.updatedSendView as SendView) });
  }

  setFile(file: File | null) {
    this.file = file;
  }

  async initializeSendForm(config: SendFormConfig) {
    this.touched = false;
    this.file = null;
    let originalSendView: SendView | null = null;
    let updatedSendView = new SendView();
    if (config.mode === "add") {
      updatedSendView.type = config.sendType;
      const whoCanAccess = await firstValueFrom(this.deps.policy.whoCanAccess$);
      if (whoCanAccess === WhoCanAccessType.PasswordProtected) {
        updatedSendView.authType = AuthType.Password;
      } else if (whoCanAccess === WhoCanAccessType.SpecificPeople) {
        updatedSendView.authType = AuthType.Email;
      }
      updatedSendView = Object.assign(updatedSendView, config.presetSendFields ?? {});
    } else {
      if (!config.originalSend) {
        throw new Error("Original send is required for edit or clone mode");
      }
      originalSendView = await this.decryptSend(config.originalSend);
      updatedSendView = Object.assign(updatedSendView, originalSendView);
    }
    this.set({
      config,
      originalSendView,
      updatedSendView,
      version: this.snapshot.version + 1,
    });
  }

  async submitSendForm(): Promise<SendView | undefined> {
    const abortController = new AbortController();
    this.abortController = abortController;
    if (this.form && (await this.form.invalid())) {
      this.form.markAllAsTouched();
      return undefined;
    }

    if (this.snapshot.updatedSendView?.hideEmail === true) {
      const disableHideEmail = await firstValueFrom(this.deps.policy.disableHideEmail$);
      if (disableHideEmail) {
        this.deps.toast.showToast({
          message: this.deps.i18n.t("hideEmailPolicyInEffect", this.deps.i18n.t("hideYourEmail")),
          variant: "error",
        });
        return undefined;
      }
    }

    try {
      const updated = this.snapshot.updatedSendView as SendView;
      const newSend = await this.deps.api.saveView(
        updated,
        this.file as File,
        updated.password,
        abortController.signal,
      );
      const sendView = await this.decryptSend(newSend);
      this.set({ originalSendView: null, updatedSendView: null });
      return sendView;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return undefined;
      }
      throw err;
    } finally {
      if (this.abortController === abortController) {
        this.abortController = null;
      }
    }
  }

  abortPendingSubmission() {
    this.abortController?.abort();
  }

  sendFormHasEdits() {
    const replacer = (key: string, value: unknown) => (key === "password" ? undefined : value);
    return (
      this.touched &&
      JSON.stringify(this.snapshot.originalSendView, replacer) !==
        JSON.stringify(this.snapshot.updatedSendView, replacer)
    );
  }

  async promptForUnsavedEdits(result?: SendItemDialogResult): Promise<boolean> {
    if (result?.result) {
      return true;
    }
    if (this.sendFormHasEdits()) {
      if (await this.unsavedEditsDialog()) {
        this.touched = false;
        return true;
      }
      return false;
    }
    return true;
  }

  async removeSendPassword(): Promise<boolean> {
    const original = this.snapshot.originalSendView;
    if (!original?.id) {
      return false;
    }
    const confirmed = await this.deps.dialogs.openSimpleDialog({
      title: { key: "removePassword" },
      content: { key: "removePasswordConfirmation" },
      type: "warning",
    });
    if (!confirmed) {
      return false;
    }

    await this.deps.api.removePassword(original.id);
    this.deps.toast.showToast({
      variant: "success",
      message: this.deps.i18n.t("removedPassword"),
    });

    const updatedSend = await firstValueFrom(this.deps.sends.get$(original.id));
    this.set({ originalSendView: await this.decryptSend(updatedSend) });
    return true;
  }

  private set(patch: Partial<SendFormSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((listener) => listener());
  }
}
