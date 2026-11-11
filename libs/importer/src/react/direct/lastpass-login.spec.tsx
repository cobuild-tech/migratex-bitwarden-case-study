import { LastPassLoginSession } from "../../components/lastpass/lastpass-login-session";
import { ImportResult } from "../../models";

import { createHarness, Harness } from "./direct-import.spec-harness";

/** Port of `import-controls-lastpass-login.spec.ts`, driven through the DOM of the React card. */
describe("React ImportControls: LastPass login in the card", () => {
  let h: Harness;
  const EMAIL = "importer-controls_input_lastpass-email";
  const PASSWORD = "importer-controls_input_lastpass-password";
  const CODE = "importer-controls_input_lastpass-code";
  const MANUAL = "importer-controls_button_import-manually-instead";
  const CSV = "url,username,password\n";

  const text = () => h.text();
  const byId = (id: string) => h.byId(id);
  const onIntro = () => text().includes("importDataDirectTitle");
  const inManualMode = () => byId("importer-controls_button_directly-import-instead") != null;
  const typePassword = (value: string) => h.typeAndContinue(PASSWORD, value);
  const typeCode = (value: string) => h.typeAndContinue(CODE, value);

  const mount = async () => {
    await h.mount();
    await h.continueFromIntro();
  };

  /** Fills the email, then runs `script` as LastPass's login, driving the same session the
   *  service drives. */
  const startLogin = async (script: (session: LastPassLoginSession) => Promise<unknown>) => {
    await mount();
    await h.type(EMAIL, "user@example.com");
    h.lastPassService.handleImport.mockImplementation(async (_email, _shared, session) => {
      await script(session!);
      return CSV;
    });
    await h.submit();
  };

  beforeEach(() => {
    h = createHarness("lastpasscsv");
  });

  describe("email", () => {
    it("labels the field Email and keeps the shared-folders option", async () => {
      await mount();

      expect(text()).toContain("email");
      expect(text()).not.toContain("lastPassEmail");
      expect(text()).toContain("includeSharedFolders");
    });

    it("focuses the Email field when the credentials step appears", async () => {
      await mount();
      await h.settle();

      expect(document.activeElement).toBe(byId(EMAIL));
    });

    it("explains an empty or invalid email with the design's messages", async () => {
      await mount();

      await h.submit();
      expect(h.fieldError(EMAIL)).toBe("lastPassLoginEmailRequired");

      await h.typeAndContinue(EMAIL, "not-an-email");
      expect(h.fieldError(EMAIL)).toBe("lastPassLoginEmailInvalid");
      expect(h.lastPassService.handleImport).not.toHaveBeenCalled();
    });

    it("shows the logo, heading and subtitle", async () => {
      await mount();

      expect(text()).toContain("importDataLoginTitle");
      expect(text()).toContain("importDataLoginSubtitle");
    });
  });

  describe("master password", () => {
    it("asks in the card, masked and with a show/hide toggle, not in a dialog", async () => {
      let answer: string | undefined;
      await startLogin(async (session) => {
        answer = await session.promptForPassword({ previousPasswordRejected: false });
      });

      const input = h.input(PASSWORD);
      expect(input.type).toBe("password");
      expect(
        document.querySelector("[bitPasswordInputToggle], [bitpasswordinputtoggle]"),
      ).toBeTruthy();
      expect(text()).toContain("masterPassword");
      expect(text()).toContain("lastPassLoginPasswordDesc");
      expect(h.isShown(EMAIL)).toBe(false);
      expect(h.continueDisabled()).toBe(false);
      expect(h.ngDialogs.open).not.toHaveBeenCalled();
      expect(h.reactDialogs.open).not.toHaveBeenCalled();

      await typePassword("hunter2");

      expect(answer).toBe("hunter2");
    });

    it("requires a password, marking the field instead of answering", async () => {
      const prompt = jest.fn();
      await startLogin(async (session) => {
        prompt(await session.promptForPassword({ previousPasswordRejected: false }));
      });

      await h.submit();

      expect(h.fieldError(PASSWORD)).toBe("lastPassLoginPasswordRequired");
      expect(prompt).not.toHaveBeenCalled();
    });

    it("shows a rejected password on its field and keeps the user there", async () => {
      await startLogin(async (session) => {
        await session.promptForPassword({ previousPasswordRejected: false });
        await session.promptForPassword({ previousPasswordRejected: true });
      });

      await typePassword("wrong");

      expect(h.isShown(PASSWORD)).toBe(true);
      expect(h.fieldError(PASSWORD)).toBe("lastPassLoginPasswordInvalid");
      expect(h.input(PASSWORD).value).toBe("");
      expect(h.toast.showToast).not.toHaveBeenCalled();
    });
  });

  describe("verification code", () => {
    it("asks in the card with the design's subtitle, not in a dialog", async () => {
      let code: string | undefined;
      await startLogin(async (session) => {
        code = (await session.provideGoogleAuthPasscode()).passcode;
      });

      expect(text()).toContain("verificationCode");
      expect(text()).toContain("lastPassLoginCodeDesc");
      expect(h.continueDisabled()).toBe(false);
      expect(h.ngDialogs.open).not.toHaveBeenCalled();
      expect(h.reactDialogs.open).not.toHaveBeenCalled();

      await typeCode("  123456 ");

      expect(code).toBe("123456");
    });

    it("requires a code, marking the field instead of answering", async () => {
      const prompt = jest.fn();
      await startLogin(async (session) => {
        prompt(await session.provideYubikeyPasscode());
      });

      await h.submit();

      expect(h.fieldError(CODE)).toBe("verificationCodeRequired");
      expect(prompt).not.toHaveBeenCalled();
    });

    it("shows a rejected code on its field and keeps the user there", async () => {
      await startLogin(async (session) => {
        await session.provideGoogleAuthPasscode();
        session.rejectSubmittedCode();
        await session.provideGoogleAuthPasscode();
      });

      await typeCode("000000");

      expect(h.isShown(CODE)).toBe(true);
      expect(h.fieldError(CODE)).toBe("lastPassLoginCodeInvalid");
      expect(h.input(CODE).value).toBe("000000");
      expect(h.toast.showToast).not.toHaveBeenCalled();
    });

    it("takes the code for an out-of-band login, and locks the prompt once it is approved in the app", async () => {
      let approve: () => void = () => undefined;
      const approved = new Promise<void>((resolve) => {
        approve = resolve;
      });
      let finishLogin: () => void = () => undefined;
      const loginFinished = new Promise<void>((resolve) => {
        finishLogin = resolve;
      });
      await startLogin(async (session) => {
        void session.approveLastPassAuth();
        await approved;
        session.closeMFADialog();
        await loginFinished;
      });

      expect(text()).toContain("verificationCode");

      approve();
      await h.settle();

      expect(await h.continueBusy()).toBe(true);
      expect(byId(CODE)!.closest("[inert]")).not.toBeNull();
      expect(text()).not.toContain("importingYourAccount");

      finishLogin();
      await h.settle();
    });
  });

  describe("SSO", () => {
    it("shows the waiting card with Continue disabled, and Back and Import manually instead active", async () => {
      await startLogin(async (session) => {
        await session.prepareSso();
        await session.waitForSsoCancel();
      });

      expect(text()).toContain("lastPassLoginWaitingForSso");
      expect(text()).toContain("lastPassLoginWaitingForSsoDesc");
      expect(document.querySelector("[role=status] bit-spinner")).toBeTruthy();
      expect(h.continueDisabled()).toBe(true);
      expect(await h.continueBusy()).toBe(false);
      expect(h.backDisabled()).toBe(false);
      expect(h.isDisabled(MANUAL)).toBe(false);
    });

    it("cancels at once on Back, without a confirmation or an error", async () => {
      let cancelled: unknown;
      await startLogin(async (session) => {
        try {
          await session.waitForSsoCancel();
        } catch (error) {
          cancelled = error;
          throw error;
        }
      });

      await h.click("importer-controls_button_back");

      expect((cancelled as Error).message).toBe("SSO auth cancelled");
      expect(h.ngDialogs.openSimpleDialog).not.toHaveBeenCalled();
      expect(h.toast.showToast).not.toHaveBeenCalled();
      expect(text()).not.toContain("lastPassLoginWaitingForSso");
      expect(h.onBack).not.toHaveBeenCalled();
    });

    it("cancels at once on Import manually instead, and shows the file import", async () => {
      await startLogin(async (session) => {
        await session.waitForSsoCancel();
      });

      await h.click(MANUAL);

      expect(inManualMode()).toBe(true);
      expect(h.ngDialogs.openSimpleDialog).not.toHaveBeenCalled();
      expect(h.toast.showToast).not.toHaveBeenCalled();
      expect(text()).not.toContain("lastPassLoginWaitingForSso");
    });

    it("imports without any click once SSO completes", async () => {
      let release: () => void = () => undefined;
      const callback = new Promise<void>((resolve) => {
        release = resolve;
      });
      await startLogin(async (session) => {
        void session.waitForSsoCancel().catch((): void => undefined);
        await callback;
        session.completeSso();
      });

      release();
      await h.settle();

      expect(h.importService.import).toHaveBeenCalledWith({}, CSV, undefined, undefined, false);
      expect(h.onComplete).toHaveBeenCalledTimes(1);
    });
  });

  describe("failures", () => {
    it("shows an unknown account on the email field, back on the email screen", async () => {
      await startLogin(async () => {
        throw new Error("Invalid username");
      });

      expect(h.fieldError(EMAIL)).toBe("incorrectUsernameOrPassword");
      expect(h.isShown(EMAIL)).toBe(true);
      expect(h.input(EMAIL).value).toBe("user@example.com");
      expect(h.toast.showToast).not.toHaveBeenCalled();
    });

    it("toasts any other failure and starts over from the intro", async () => {
      await startLogin(async () => {
        throw new Error("No accounts to transform");
      });

      expect(h.toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: undefined,
        message: "noLastPassDataFound",
      });
      expect(onIntro()).toBe(true);
      await h.continueFromIntro();
      expect(h.input(EMAIL).value).toBe("");
    });

    it("recovers on a retry after a failure, instead of leaving submit() blocked", async () => {
      await startLogin(async () => {
        throw new Error("Invalid username");
      });
      expect(h.importService.import).not.toHaveBeenCalled();

      h.lastPassService.handleImport.mockResolvedValueOnce(CSV);
      await h.submit();

      expect(h.lastPassService.handleImport).toHaveBeenCalledTimes(2);
      expect(h.importService.import).toHaveBeenCalledTimes(1);
    });
  });

  describe("importing", () => {
    it("locks Back and Import manually instead while the vault is written", async () => {
      let finishImport: (value: ImportResult) => void = () => undefined;
      h.importService.import.mockReturnValue(
        new Promise<ImportResult>((resolve) => {
          finishImport = resolve;
        }),
      );
      await startLogin(async () => undefined);

      expect(await h.continueBusy()).toBe(true);
      expect(h.backDisabled()).toBe(true);
      expect(h.isDisabled(MANUAL)).toBe(true);

      finishImport(h.result);
      await h.settle();
    });
  });

  describe("busy state", () => {
    const waitForServer = () => {
      let release: () => void = () => undefined;
      const replies = new Promise<void>((resolve) => {
        release = resolve;
      });
      return { replies, release: () => release() };
    };

    it("keeps the email field on screen while Continue shows the spinner", async () => {
      const server = waitForServer();
      await startLogin(async () => server.replies);

      expect(h.isShown(EMAIL)).toBe(true);
      expect(await h.continueBusy()).toBe(true);
      expect(text()).not.toContain("importingYourAccount");

      server.release();
      await h.settle();
    });

    it("keeps the password field on screen, locked and cleared, while Continue shows the spinner", async () => {
      const server = waitForServer();
      await startLogin(async (session) => {
        await session.promptForPassword({ previousPasswordRejected: false });
        await server.replies;
      });
      const input = h.input(PASSWORD);

      await typePassword("hunter2");

      expect(await h.continueBusy()).toBe(true);
      expect(h.input(PASSWORD)).toBe(input);
      expect(input.value).toBe("");
      expect(input.closest("[inert]")).not.toBeNull();
      expect(input.disabled).toBe(true);
      expect(text()).not.toContain("lastPassLoginPasswordRequired");
      expect(text()).toContain("lastPassLoginPasswordDesc");

      server.release();
      await h.settle();
    });

    it("keeps the code field on screen, locked and showing what was entered, while Continue shows the spinner", async () => {
      const server = waitForServer();
      await startLogin(async (session) => {
        await session.provideGoogleAuthPasscode();
        await server.replies;
      });
      const input = h.input(CODE);

      await typeCode("123456");

      expect(await h.continueBusy()).toBe(true);
      expect(h.input(CODE)).toBe(input);
      expect(input.value).toBe("123456");
      expect(input.closest("[inert]")).not.toBeNull();
      expect(input.disabled).toBe(true);
      expect(text()).not.toContain("verificationCodeRequired");
      expect(text()).toContain("lastPassLoginCodeDesc");

      server.release();
      await h.settle();
    });

    it("unlocks the field when LastPass rejects the answer", async () => {
      await startLogin(async (session) => {
        await session.promptForPassword({ previousPasswordRejected: false });
        await session.promptForPassword({ previousPasswordRejected: true });
      });

      await typePassword("wrong");

      expect(await h.continueBusy()).toBe(false);
      expect(byId(PASSWORD)!.closest("[inert]")).toBeNull();
    });
  });
});
