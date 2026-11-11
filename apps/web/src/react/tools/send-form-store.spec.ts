import { mock } from "jest-mock-extended";
import { BehaviorSubject, of } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { WhoCanAccessType } from "@bitwarden/common/tools/models/send-who-can-access-type";
import { Send } from "@bitwarden/common/tools/send/models/domain/send";
import { SendView } from "@bitwarden/common/tools/send/models/view/send.view";
import { SendApiService } from "@bitwarden/common/tools/send/services/send-api.service.abstraction";
import { SendDecryptionService } from "@bitwarden/common/tools/send/services/send-decryption.service";
import { SendService } from "@bitwarden/common/tools/send/services/send.service.abstraction";
import { AuthType } from "@bitwarden/common/tools/send/types/auth-type";
import { SendType } from "@bitwarden/common/tools/send/types/send-type";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { SendItemDialogResult, SendPolicyService } from "@bitwarden/send-ui";

import {
  registerUnsavedSendEditsHandler,
  unsavedSendEditsHandler,
} from "../../app/tools/guards/unsaved-send-edits-handler";

import { SendFormStore } from "./send-form-store";

function setup({
  whoCanAccess = null as WhoCanAccessType | null,
  disableHideEmail = false,
  discard = true,
} = {}) {
  const api = mock<SendApiService>();
  const decryption = mock<SendDecryptionService>();
  const toast = mock<ToastService>();
  const dialogs = mock<DialogService>();
  const sends = mock<SendService>();
  const policy = {
    whoCanAccess$: new BehaviorSubject(whoCanAccess),
    disableHideEmail$: new BehaviorSubject(disableHideEmail),
  } as unknown as SendPolicyService;
  const accounts = { activeAccount$: of({ id: "user-id" }) } as unknown as AccountService;
  const i18n = { t: (key: string) => key } as I18nService;
  const unsavedEditsDialog = jest.fn().mockResolvedValue(discard);
  const store = new SendFormStore(
    { accounts, api, sends, decryption, policy, dialogs, toast, i18n },
    unsavedEditsDialog,
  );
  return { store, api, decryption, toast, unsavedEditsDialog };
}

const addConfig = {
  mode: "add" as const,
  sendType: SendType.Text,
  areSendsAllowed: true as const,
};

describe("SendFormStore", () => {
  it("presets the auth type from the who-can-access policy in add mode", async () => {
    const { store } = setup({ whoCanAccess: WhoCanAccessType.PasswordProtected });
    await store.initializeSendForm(addConfig);
    expect(store.updatedSendView()?.authType).toBe(AuthType.Password);
    expect(store.updatedSendView()?.type).toBe(SendType.Text);
    expect(store.originalSendView()).toBeNull();
  });

  it("decrypts the original Send in edit mode", async () => {
    const { store, decryption } = setup();
    const view = Object.assign(new SendView(), { id: "send-id", name: "original" });
    decryption.decryptSend.mockResolvedValue(view);
    await store.initializeSendForm({
      mode: "edit",
      sendType: SendType.Text,
      areSendsAllowed: true,
      originalSend: {} as Send,
    });
    expect(store.originalSendView()).toBe(view);
    expect(store.updatedSendView()?.name).toBe("original");
  });

  it("reports edits only once a field was touched, ignoring the password", async () => {
    const { store } = setup();
    await store.initializeSendForm(addConfig);
    store.patchSend((send) => Object.assign(send, { password: "secret" }));
    store.markAsTouched();
    expect(store.sendFormHasEdits()).toBe(true);

    await store.initializeSendForm(addConfig);
    store.patchSend((send) => Object.assign(send, { name: "changed" }));
    expect(store.sendFormHasEdits()).toBe(false);
    store.markAsTouched();
    expect(store.sendFormHasEdits()).toBe(true);
  });

  it("closes without prompting for a dialog result, and prompts for unsaved edits", async () => {
    const { store, unsavedEditsDialog } = setup({ discard: false });
    await store.initializeSendForm(addConfig);
    store.patchSend((send) => Object.assign(send, { name: "changed" }));
    store.markAsTouched();

    await expect(
      store.promptForUnsavedEdits({ result: SendItemDialogResult.Created }),
    ).resolves.toBe(true);
    expect(unsavedEditsDialog).not.toHaveBeenCalled();
    await expect(store.promptForUnsavedEdits()).resolves.toBe(false);
    expect(unsavedEditsDialog).toHaveBeenCalledTimes(1);
  });

  it("marks the form untouched after discarding", async () => {
    const { store } = setup({ discard: true });
    await store.initializeSendForm(addConfig);
    store.patchSend((send) => Object.assign(send, { name: "changed" }));
    store.markAsTouched();
    await expect(store.promptForUnsavedEdits()).resolves.toBe(true);
    expect(store.sendFormHasEdits()).toBe(false);
  });

  it("does not save an invalid form and marks every field touched", async () => {
    const { store, api } = setup();
    await store.initializeSendForm(addConfig);
    const markAllAsTouched = jest.fn();
    store.attachForm({
      invalid: async () => true,
      markAllAsTouched,
      setGeneratedPassword: jest.fn(),
    });
    await expect(store.submitSendForm()).resolves.toBeUndefined();
    expect(markAllAsTouched).toHaveBeenCalled();
    expect(api.saveView).not.toHaveBeenCalled();
  });

  it("blocks hidden email when the policy disables it", async () => {
    const { store, api, toast } = setup({ disableHideEmail: true });
    await store.initializeSendForm(addConfig);
    store.patchSend((send) => Object.assign(send, { hideEmail: true }));
    await expect(store.submitSendForm()).resolves.toBeUndefined();
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "error", message: "hideEmailPolicyInEffect" }),
    );
    expect(api.saveView).not.toHaveBeenCalled();
  });

  it("saves, decrypts, and clears its views", async () => {
    const { store, api, decryption } = setup();
    await store.initializeSendForm(addConfig);
    const file = new File(["x"], "x.txt");
    store.setFile(file);
    store.patchSend((send) => Object.assign(send, { password: "pw" }));
    const saved = {} as Send;
    const view = new SendView();
    api.saveView.mockResolvedValue(saved);
    decryption.decryptSend.mockResolvedValue(view);

    await expect(store.submitSendForm()).resolves.toBe(view);
    expect(api.saveView).toHaveBeenCalledWith(
      expect.any(SendView),
      file,
      "pw",
      expect.any(AbortSignal),
    );
    expect(store.updatedSendView()).toBeNull();
  });

  it("swallows an aborted submission", async () => {
    const { store, api } = setup();
    await store.initializeSendForm(addConfig);
    api.saveView.mockImplementation(
      (_view, _file, _password, signal) =>
        new Promise((_resolve, reject) =>
          signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          ),
        ),
    );
    const submission = store.submitSendForm();
    await Promise.resolve();
    await Promise.resolve();
    store.abortPendingSubmission();
    await expect(submission).resolves.toBeUndefined();
  });

  it("hands a generated password to the mounted form", () => {
    const { store } = setup();
    const setGeneratedPassword = jest.fn();
    const detach = store.attachForm({
      invalid: async () => false,
      markAllAsTouched: jest.fn(),
      setGeneratedPassword,
    });
    store.setGeneratedPassword("generated");
    expect(setGeneratedPassword).toHaveBeenCalledWith("generated");
    detach();
    store.setGeneratedPassword("ignored");
    expect(setGeneratedPassword).toHaveBeenCalledTimes(1);
  });
});

describe("SendFormStore lock/logout flag", () => {
  it("stays set once the account leaves Unlocked", () => {
    const { store } = setup();
    store.noteAuthStatus(AuthenticationStatus.Unlocked);
    expect(store.lockOrLogoutInFlight).toBe(false);
    store.noteAuthStatus(AuthenticationStatus.Locked);
    store.noteAuthStatus(AuthenticationStatus.Unlocked);
    expect(store.lockOrLogoutInFlight).toBe(true);
  });
});

describe("unsaved Send edits handler", () => {
  it("routes the guard to the registered React handler until it is released", async () => {
    const handler = jest.fn().mockResolvedValue(false);
    const release = registerUnsavedSendEditsHandler(handler);
    await expect(unsavedSendEditsHandler()?.()).resolves.toBe(false);
    release();
    expect(unsavedSendEditsHandler()).toBeNull();
  });

  it("keeps a newer handler when an older one is released", () => {
    const releaseOld = registerUnsavedSendEditsHandler(jest.fn());
    const newer = jest.fn();
    const releaseNew = registerUnsavedSendEditsHandler(newer);
    releaseOld();
    expect(unsavedSendEditsHandler()).toBe(newer);
    releaseNew();
  });
});
