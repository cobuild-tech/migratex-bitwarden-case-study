import { act, fireEvent, render } from "@testing-library/react";
import { mock, MockProxy } from "jest-mock-extended";
import { ComponentType, ReactNode } from "react";
import { Subject } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ControlState, DialogRef, DialogScope, DialogService } from "@bitwarden/react-components";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { OobResult, OtpResult } from "../../importers/lastpass/access/models";

import {
  createLastPassDialogSession,
  LastPassFields,
  LastPassMultifactorPromptDialog,
  LastPassMultifactorPromptVariant,
  LastPassPasswordPromptDialog,
} from "./lastpass";

const i18n = mock<I18nService>({ t: (key: string) => key });
const locator: ServiceLocator = {
  get: ((token: unknown) => {
    if (token === I18nService) {
      return i18n;
    }
    throw new Error(`Missing service: ${(token as { name?: string }).name}`);
  }) as ServiceLocator["get"],
  getOptional: ((): null => null) as ServiceLocator["getOptional"],
};

function withServices(children: ReactNode) {
  return <ServicesProvider locator={locator}>{children}</ServicesProvider>;
}

/** Renders dialog content the way the dialog host does: inside its ref and data. */
function renderDialog(Content: ComponentType, data?: unknown) {
  const close = jest.fn().mockResolvedValue(true);
  const ref = { close } as unknown as DialogRef<unknown, unknown>;
  render(
    withServices(
      <DialogScope dialogRef={ref} data={data}>
        <Content />
      </DialogScope>,
    ),
  );
  return close;
}

const text = () => document.body.textContent ?? "";
const submitForm = () => act(() => void fireEvent.submit(document.querySelector("form")!));
const buttonWith = (label: string) =>
  Array.from(document.querySelectorAll("button")).find((button) =>
    button.textContent?.includes(label),
  )!;

/** Characterizes the legacy LastPass flow (`LastPassDirectImportUIService` and the Angular
 *  password/MFA prompt components), which the React legacy page reproduces with React dialogs. */
describe("React legacy LastPass dialog session", () => {
  let dialogs: MockProxy<DialogService>;
  let opened: Array<{
    component: unknown;
    data: unknown;
    closed: Subject<unknown>;
    close: jest.Mock;
  }>;
  let simpleClosed: Subject<boolean>;
  let simpleClose: jest.Mock;

  beforeEach(() => {
    opened = [];
    dialogs = mock<DialogService>();
    dialogs.open.mockImplementation((component, config) => {
      const closed = new Subject<unknown>();
      const close = jest.fn((value?: unknown) => {
        closed.next(value);
        closed.complete();
        return Promise.resolve(true);
      });
      opened.push({ component, data: config?.data, closed, close });
      return { closed, close } as unknown as DialogRef<unknown, unknown>;
    });
    simpleClosed = new Subject<boolean>();
    simpleClose = jest.fn(() => {
      simpleClosed.next(true);
      simpleClosed.complete();
      return Promise.resolve(true);
    });
    dialogs.openSimpleDialogRef.mockReturnValue({
      closed: simpleClosed,
      close: simpleClose,
    } as unknown as ReturnType<DialogService["openSimpleDialogRef"]>);
  });

  const session = () => createLastPassDialogSession(dialogs, (key) => key);
  const answer = (value: unknown) => {
    const dialog = opened[opened.length - 1];
    dialog.closed.next(value);
    dialog.closed.complete();
  };

  it("asks for the password in the password prompt dialog", async () => {
    const password = session().promptForPassword({ previousPasswordRejected: false });

    expect(opened[0].component).toBe(LastPassPasswordPromptDialog);
    answer("hunter2");

    await expect(password).resolves.toBe("hunter2");
  });

  it("hands `undefined` to the login when the password prompt is dismissed (legacy quirk)", async () => {
    const password = session().promptForPassword({ previousPasswordRejected: false });

    answer(undefined);

    await expect(password).resolves.toBeUndefined();
  });

  it("ends the import on a wrong password instead of asking again (legacy quirk)", async () => {
    await expect(session().promptForPassword({ previousPasswordRejected: true })).rejects.toBe(
      "Invalid password",
    );
    expect(dialogs.open).not.toHaveBeenCalled();
  });

  it("does not re-prompt for a rejected code: a wrong code ends the import (legacy quirk)", () => {
    expect(session().rejectSubmittedCode()).toBe(false);
  });

  it.each<
    [string, (s: ReturnType<typeof session>) => Promise<unknown>, LastPassMultifactorPromptVariant]
  >([
    ["Google Authenticator", (s) => s.provideGoogleAuthPasscode(), "otp"],
    ["Microsoft Authenticator", (s) => s.provideMicrosoftAuthPasscode(), "otp"],
    ["YubiKey", (s) => s.provideYubikeyPasscode(), "yubikey"],
  ])(
    "%s opens the MFA prompt as %s and returns a non-remembered OTP",
    async (_name, call, variant) => {
      const result = call(session());

      expect(opened[0].component).toBe(LastPassMultifactorPromptDialog);
      expect(opened[0].data).toEqual({ variant });
      answer("123456");

      await expect(result).resolves.toEqual(new OtpResult("123456", false));
    },
  );

  it.each<[string, (s: ReturnType<typeof session>) => Promise<unknown>]>([
    ["LastPass Authenticator", (s) => s.approveLastPassAuth()],
    ["Duo", (s) => s.approveDuo()],
    ["Salesforce", (s) => s.approveSalesforceAuth()],
  ])("%s opens the out-of-band MFA prompt and returns its passcode", async (_name, call) => {
    const result = call(session());

    expect(opened[0].data).toEqual({ variant: "oob" });
    answer("654321");

    await expect(result).resolves.toEqual(new OobResult(false, "654321", false));
  });

  it("sends the string 'cancel' as the passcode when MFA is cancelled (legacy quirk)", async () => {
    const result = session().provideGoogleAuthPasscode();

    answer("cancel");

    await expect(result).resolves.toEqual(new OtpResult("cancel", false));
  });

  it("closes the open MFA prompt when the out-of-band approval lands", () => {
    const s = session();
    void s.approveLastPassAuth();

    s.closeMFADialog();

    expect(opened[0].close).toHaveBeenCalled();
  });

  it("shows the awaiting-SSO dialog and fails with 'SSO auth cancelled' when it is closed", async () => {
    const wait = session().waitForSsoCancel();

    expect(dialogs.openSimpleDialogRef).toHaveBeenCalledWith({
      title: "awaitingSSO",
      content: "awaitingSSODesc",
      type: "warning",
      icon: "bwi-key",
      acceptButtonText: "cancel",
      cancelButtonText: null,
    });
    simpleClosed.next(true);

    await expect(wait).rejects.toThrow("SSO auth cancelled");
  });

  it("closes the awaiting-SSO dialog once SSO completes", () => {
    const s = session();
    void s.waitForSsoCancel().catch((): void => undefined);

    s.completeSso();

    expect(simpleClose).toHaveBeenCalled();
  });

  it("never reports that the user left, and prepares SSO at once", async () => {
    const s = session();

    expect(s.userLeft).toBe(false);
    await expect(s.prepareSso()).resolves.toBeUndefined();
  });
});

describe("React LastPassPasswordPromptDialog", () => {
  it("shows the title, the masked field with its hint, and the toggle", () => {
    renderDialog(LastPassPasswordPromptDialog);

    expect(text()).toContain("lastPassAuthRequired");
    expect(text()).toContain("lastPassMasterPassword");
    expect(text()).toContain("confirmIdentity");
    expect((document.querySelector("input") as HTMLInputElement).type).toBe("password");
  });

  it("requires a password before closing", () => {
    const close = renderDialog(LastPassPasswordPromptDialog);

    submitForm();

    expect(close).not.toHaveBeenCalled();
    expect(text()).toContain("inputRequired");
  });

  it("closes with the password", () => {
    const close = renderDialog(LastPassPasswordPromptDialog);
    const input = document.querySelector("input") as HTMLInputElement;

    fireEvent.change(input, { target: { value: "hunter2" } });
    submitForm();

    expect(close).toHaveBeenCalledWith("hunter2");
  });

  it("closes with nothing on Cancel", () => {
    const close = renderDialog(LastPassPasswordPromptDialog);

    fireEvent.click(buttonWith("cancel"));

    expect(close).toHaveBeenCalledWith();
  });
});

describe("React LastPassMultifactorPromptDialog", () => {
  it.each<[LastPassMultifactorPromptVariant, string]>([
    ["otp", "lastPassMFADesc"],
    ["oob", "lastPassOOBDesc"],
    ["yubikey", "lastPassYubikeyDesc"],
  ])("describes the %s variant with %s", (variant, description) => {
    renderDialog(LastPassMultifactorPromptDialog, { variant });

    expect(text()).toContain("lastPassMFARequired");
    expect(text()).toContain(description);
    expect(text()).toContain("passcode");
  });

  it("requires a passcode, then closes with it", () => {
    const close = renderDialog(LastPassMultifactorPromptDialog, { variant: "otp" });

    submitForm();
    expect(close).not.toHaveBeenCalled();

    fireEvent.change(document.querySelector("input")!, { target: { value: "123456" } });
    submitForm();

    expect(close).toHaveBeenCalledWith("123456");
  });

  it("closes with the string 'cancel' on Cancel, as bitDialogClose=\"cancel\" does", () => {
    const close = renderDialog(LastPassMultifactorPromptDialog, { variant: "otp" });

    fireEvent.click(buttonWith("cancel"));

    expect(close).toHaveBeenCalledWith("cancel");
  });
});

describe("React LastPassFields (`<import-lastpass>`)", () => {
  const control = {
    status: "VALID",
    touched: false,
    dirty: false,
    errors: null,
    required: true,
    requiredTrue: false,
  } as ControlState;

  const renderFields = (props: Partial<Parameters<typeof LastPassFields>[0]> = {}) => {
    const onEmailChange = jest.fn();
    const onIncludeSharedFoldersChange = jest.fn();
    render(
      withServices(
        <LastPassFields
          email=""
          onEmailChange={onEmailChange}
          includeSharedFolders={false}
          onIncludeSharedFoldersChange={onIncludeSharedFoldersChange}
          control={control}
          importing={false}
          {...props}
        />,
      ),
    );
    return { onEmailChange, onIncludeSharedFoldersChange };
  };

  it("labels the email field and the shared-folders checkbox", () => {
    renderFields();

    expect(text()).toContain("lastPassEmail");
    expect(text()).toContain("includeSharedFolders");
    expect(document.getElementById("import-lastpass_input_includeSharedFolders")).not.toBeNull();
  });

  it("reports the email and the shared-folders choice", () => {
    const { onEmailChange, onIncludeSharedFoldersChange } = renderFields();

    fireEvent.change(document.querySelector('input[type="text"]')!, {
      target: { value: "user@example.com" },
    });
    fireEvent.click(document.getElementById("import-lastpass_input_includeSharedFolders")!);

    expect(onEmailChange).toHaveBeenCalledWith("user@example.com");
    expect(onIncludeSharedFoldersChange).toHaveBeenCalledWith(true);
  });

  it("says the account is being imported only while the import runs", () => {
    renderFields({ importing: true });

    expect(document.querySelector("bit-hint")?.textContent).toBe("importingYourAccount");
  });

  it("keeps the empty hint under the field while idle, as Angular's async pipe does", () => {
    renderFields();

    expect(document.querySelector("bit-hint")).not.toBeNull();
    expect(document.querySelector("bit-hint")!.textContent).toBe("");
  });
});
