import { readFileSync } from "fs";
import { join } from "path";

import { act, fireEvent } from "@testing-library/react";
import { mock } from "jest-mock-extended";

import { ClientType } from "@bitwarden/common/enums";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";

import {
  KEEPER_SSO_TAB_MONITOR,
  KeeperSsoTabMonitor,
} from "../../components/keeper/services/keeper-sso-tab-monitor";
import {
  Cancel,
  DeviceApprovalChannel,
  KeeperAuthError,
  KeeperAuthErrorCode,
  Resend,
  TwoFactorMethod,
  Ui,
} from "../../importers/keeper/access";
import { ImportResult } from "../../models";

import { createHarness, Harness } from "./direct-import.spec-harness";

/** Port of `import-controls-keeper-login.spec.ts`: the same scenarios, driven through the DOM of the
 *  React card. Angular reads form-control state; here the same state is read from what renders. */
describe("React ImportControls: Keeper login in the card", () => {
  let h: Harness;
  const EMAIL = "importer-controls_input_keeper-email";
  const CODE = "importer-controls_input_keeper-code";
  const PASSWORD = "importer-controls_input_keeper-password";
  const SSO = "importer-controls_input_keeper-sso-token";
  const RESEND = "importer-controls_button_keeper-resend-code";
  const BACK = "importer-controls_button_back";
  const MANUAL = "importer-controls_button_import-manually-instead";
  const REGION = "importer-controls_select_keeper-region";

  const text = () => h.text();
  const byId = (id: string) => h.byId(id);
  const codeInput = () => h.input(CODE);
  const continueDisabled = () => h.continueDisabled();
  const backDisabled = () => h.backDisabled();
  const continueBusy = () => h.continueBusy();
  const onIntro = () => text().includes("importDataDirectTitle");
  const inManualMode = () => byId("importer-controls_button_directly-import-instead") != null;
  const emailError = () => h.fieldError(EMAIL);
  const regionLabel = () =>
    byId(REGION)?.querySelector("[data-testid=bit-select-value]")?.textContent?.trim() ?? "";
  const back = () => h.click(BACK);

  // A scripted Keeper client answers only after `reply()`, so each prompt passes through the busy
  // state a real login has between a submit and the server's answer.
  let replies: Array<() => void>;
  const serverReply = () => new Promise<void>((resolve) => replies.push(resolve));
  const reply = async () => {
    await h.settle();
    replies.shift()?.();
    await h.settle();
  };
  const typeCode = (value: string) => h.typeAndContinue(CODE, value);
  const typePassword = (value: string) => h.typeAndContinue(PASSWORD, value);
  /** The radio's input; the id names its `bit-radio-button` host, as in Angular. */
  const radio = (id: string) => (byId(`${id}-input`) ?? byId(id)) as HTMLInputElement;
  const chooseRadio = async (id: string) => {
    fireEvent.click(radio(id));
    await h.settle();
  };

  const mount = async (clientType: ClientType = ClientType.Desktop, extra: unknown[] = []) => {
    await h.mount(clientType, extra);
    await h.continueFromIntro();
  };

  /** Fills the email, then runs `script` as Keeper's login, driving the same Ui the SDK drives. */
  const startLogin = async (
    script: (ui: Ui) => Promise<unknown>,
    clientType: ClientType = ClientType.Desktop,
    extra: unknown[] = [],
  ) => {
    await mount(clientType, extra);
    await h.type(EMAIL, "user@example.com");
    h.keeperService.handleImport.mockImplementation(async (_email, _region, ui) => {
      await script(ui);
      return { result: h.result, errors: [] };
    });
    await h.submit();
  };

  beforeEach(() => {
    replies = [];
    h = createHarness("keeper");
  });

  describe("credentials", () => {
    it("labels the fields Email and Server, per the design", async () => {
      await mount();

      expect(text()).toContain("email");
      expect(text()).toContain("keeperLoginServerLabel");
      expect(text()).not.toContain("keeperEmailHint");
    });

    it("sets the card header's margins explicitly, so the title and subtitle sit together", async () => {
      await mount();

      const title = Array.from(document.querySelectorAll("h2")).find((el) =>
        el.textContent?.includes("importDataLoginTitle"),
      )!;
      const subtitle = title.nextElementSibling as HTMLElement;

      expect(title.classList).toContain("tw-mb-0");
      expect(subtitle.classList).toContain("tw-mb-0");
    });

    it("focuses the email field when the credentials step appears", async () => {
      await mount();
      await h.settle();

      expect(document.activeElement).toBe(byId(EMAIL));
    });

    it("explains an empty or invalid email with the design's messages", async () => {
      await mount();

      await h.submit();
      expect(emailError()).toBe("keeperLoginEmailRequired");

      await h.typeAndContinue(EMAIL, "not-an-email");
      expect(emailError()).toBe("keeperLoginEmailInvalid");
      expect(h.keeperService.handleImport).not.toHaveBeenCalled();
    });
  });

  describe("device approval", () => {
    it("shows the method picker in the card, not in the legacy dialog, and Continue answers it", async () => {
      let selected: unknown;
      await startLogin(async (ui) => {
        selected = await ui.selectApprovalMethod([
          DeviceApprovalChannel.Email,
          DeviceApprovalChannel.KeeperPush,
        ]);
      });

      expect(text()).toContain("keeperLoginApprovalMethod");
      expect(byId("importer-controls_radio_keeper-approval-1")).toBeTruthy();
      expect(byId("importer-controls_radio_keeper-approval-2")).toBeTruthy();
      expect(radio("importer-controls_radio_keeper-approval-1").checked).toBe(true);
      expect(continueDisabled()).toBe(false);
      expect(h.ngDialogs.open).not.toHaveBeenCalled();
      expect(h.reactDialogs.open).not.toHaveBeenCalled();

      await chooseRadio("importer-controls_radio_keeper-approval-2");
      await h.submit();

      expect(selected).toBe(DeviceApprovalChannel.KeeperPush);
      expect(h.importService.importImportResult).toHaveBeenCalled();
    });

    it("offers Keeper DNA, and choosing it waits for the device with no code field", async () => {
      await startLogin(async (ui) => {
        await ui.selectApprovalMethod([
          DeviceApprovalChannel.Email,
          DeviceApprovalChannel.TwoFactor,
          DeviceApprovalChannel.KeeperDna,
        ]);
        await ui.provideTwoFactorCode(TwoFactorMethod.Totp, { hidden: true });
      });
      expect(text()).toContain("keeperDna");

      await chooseRadio(
        `importer-controls_radio_keeper-approval-${DeviceApprovalChannel.KeeperDna}`,
      );
      await h.submit();

      expect(text()).toContain("keeperLoginDnaSent");
      expect(text()).toContain("keeperLoginDnaSentDesc");
      expect(byId(CODE)).toBeNull();
      expect(continueDisabled()).toBe(true);
    });

    it("labels the two-factor approval channel 'Two-factor method'", async () => {
      await startLogin(async (ui) => {
        await ui.selectApprovalMethod([
          DeviceApprovalChannel.Email,
          DeviceApprovalChannel.TwoFactor,
        ]);
      });

      expect(text()).toContain("twoFactorMethod");
    });
  });

  describe("an email code followed by a second-factor code", () => {
    it("accepts the TOTP code typed after the email code, without a 'required' error", async () => {
      const answers: unknown[] = [];
      await startLogin(async (ui) => {
        answers.push(await ui.provideApprovalCode(DeviceApprovalChannel.Email));
        await serverReply();
        answers.push(await ui.provideTwoFactorCode(TwoFactorMethod.Totp));
      });

      await typeCode("111111");
      await reply();

      expect(text()).toContain("keeperLoginAuthenticatorDesc");
      expect(codeInput().disabled).toBe(false);
      expect(h.fieldError(CODE)).toBeNull();

      await h.type(CODE, "222222");
      expect(codeInput().value).toBe("222222");
      await h.submit();

      expect(answers).toEqual(["111111", "222222"]);
    });
  });

  describe("a rejected code, after the server has had time to answer", () => {
    const rejectedAfterServerReplies = async (
      firstPrompt: (ui: Ui) => Promise<unknown>,
      secondPrompt: (ui: Ui) => Promise<unknown>,
      submitFirst: () => Promise<void>,
    ) => {
      await startLogin(async (ui) => {
        await firstPrompt(ui);
        await serverReply();
        await secondPrompt(ui);
      });
      await submitFirst();
      expect(await continueBusy()).toBe(true);
      expect(text()).not.toContain("importingYourAccount");
      await reply();
    };

    it("shows 'invalid' on the email verification code field, not 'required'", async () => {
      await rejectedAfterServerReplies(
        (ui) => ui.provideApprovalCode(DeviceApprovalChannel.Email),
        (ui) => ui.provideApprovalCode(DeviceApprovalChannel.Email, { previousCodeRejected: true }),
        () => typeCode("000000"),
      );

      expect(h.fieldError(CODE)).toBe("keeperLoginCodeInvalid");
    });

    it("shows 'invalid' on the TOTP code field, not 'required'", async () => {
      await rejectedAfterServerReplies(
        (ui) => ui.provideTwoFactorCode(TwoFactorMethod.Totp),
        (ui) => ui.provideTwoFactorCode(TwoFactorMethod.Totp, { previousCodeRejected: true }),
        () => typeCode("000000"),
      );

      expect(h.fieldError(CODE)).toBe("keeperLoginCodeInvalid");
    });

    it("shows 'invalid' on the master password field, not 'required'", async () => {
      await rejectedAfterServerReplies(
        (ui) => ui.promptForPassword(),
        (ui) => ui.promptForPassword({ previousPasswordRejected: true }),
        () => typePassword("wrong"),
      );

      expect(h.fieldError(PASSWORD)).toBe("keeperLoginPasswordInvalid");
    });
  });

  describe("login sequences as the Keeper client runs them", () => {
    it("email code rejected, then accepted", async () => {
      const answers: unknown[] = [];
      await startLogin(async (ui) => {
        answers.push(await ui.provideApprovalCode(DeviceApprovalChannel.Email));
        await serverReply();
        answers.push(
          await ui.provideApprovalCode(DeviceApprovalChannel.Email, { previousCodeRejected: true }),
        );
      });
      expect(text()).toContain("keeperLoginEmailCodeDesc");

      await typeCode("000000");
      expect(await continueBusy()).toBe(true);
      expect(text()).toContain("keeperLoginEmailCodeDesc");
      await reply();

      expect(text()).toContain("keeperLoginEmailCodeDesc");
      expect(text()).toContain("keeperLoginCodeInvalid");
      expect(codeInput().value).toBe("000000");

      await typeCode("123456");

      expect(answers).toEqual(["000000", "123456"]);
    });

    it("email code, then an authenticator code, then a rejected and an accepted password", async () => {
      const answers: unknown[] = [];
      await startLogin(async (ui) => {
        answers.push(await ui.provideApprovalCode(DeviceApprovalChannel.Email));
        await serverReply();
        answers.push(await ui.provideTwoFactorCode(TwoFactorMethod.Totp));
        await serverReply();
        answers.push(await ui.promptForPassword());
        await serverReply();
        answers.push(await ui.promptForPassword({ previousPasswordRejected: true }));
      });

      await typeCode("111111");
      await reply();
      expect(text()).toContain("keeperLoginAuthenticatorDesc");
      expect(text()).not.toContain("keeperLoginEmailCodeDesc");
      expect(text()).not.toContain("verificationCodeRequired");

      await typeCode("222222");
      await reply();
      expect(text()).toContain("keeperLoginPasswordDesc");
      expect(text()).not.toContain("keeperLoginPasswordRequired");

      await typePassword("wrong");
      await reply();
      expect(text()).toContain("keeperLoginPasswordInvalid");
      expect(h.input(PASSWORD).value).toBe("");

      await typePassword("right");

      expect(answers).toEqual(["111111", "222222", "wrong", "right"]);
    });

    it("authenticator code rejected, then accepted", async () => {
      const answers: unknown[] = [];
      await startLogin(async (ui) => {
        answers.push(await ui.provideTwoFactorCode(TwoFactorMethod.Totp));
        await serverReply();
        answers.push(
          await ui.provideTwoFactorCode(TwoFactorMethod.Totp, { previousCodeRejected: true }),
        );
      });

      await typeCode("000000");
      await reply();
      expect(text()).toContain("keeperLoginAuthenticatorDesc");
      expect(text()).toContain("keeperLoginCodeInvalid");

      await typeCode("654321");

      expect(answers).toEqual(["000000", "654321"]);
    });

    it("resending an email code keeps the field and shows no error", async () => {
      const answers: unknown[] = [];
      await startLogin(async (ui) => {
        answers.push(await ui.provideApprovalCode(DeviceApprovalChannel.Email));
        answers.push(await ui.provideApprovalCode(DeviceApprovalChannel.Email));
      });

      await h.click(RESEND);

      expect(answers).toEqual([Resend]);
      expect(h.toast.showToast).toHaveBeenCalled();
      expect(text()).toContain("keeperLoginEmailCodeDesc");
      expect(text()).not.toContain("keeperLoginCodeInvalid");
      expect(codeInput().value).toBe("");
    });

    describe("Resend code as the code field's hint", () => {
      const resendHint = () => document.querySelector(`bit-hint #${RESEND}`);
      const emailCodeLogin = (rejectedSecondTime = false) =>
        startLogin(async (ui) => {
          await ui.provideApprovalCode(DeviceApprovalChannel.Email);
          await ui.provideApprovalCode(DeviceApprovalChannel.Email, {
            previousCodeRejected: rejectedSecondTime,
          });
        });

      it("shows below the field, as its hint", async () => {
        await emailCodeLogin();

        expect(resendHint()).not.toBeNull();
        expect(text()).not.toContain("verificationCodeRequired");
      });

      it("is replaced by the inline error when an empty field is submitted", async () => {
        await emailCodeLogin();

        await h.submit();

        expect(text()).toContain("verificationCodeRequired");
        expect(byId(RESEND)).toBeNull();
      });

      it("returns as soon as the user starts typing again", async () => {
        await emailCodeLogin();
        await h.submit();
        expect(byId(RESEND)).toBeNull();

        await h.type(CODE, "1");

        expect(resendHint()).not.toBeNull();
        expect(text()).not.toContain("verificationCodeRequired");
      });

      it("is replaced by the inline error when the code was rejected, and returns when typing", async () => {
        await emailCodeLogin(true);
        await typeCode("000000");
        expect(text()).toContain("keeperLoginCodeInvalid");
        expect(byId(RESEND)).toBeNull();

        await h.type(CODE, "1");

        expect(resendHint()).not.toBeNull();
        expect(text()).not.toContain("keeperLoginCodeInvalid");
      });
    });

    it("offers Resend for a text message and for the unknown-method path, not an authenticator code", async () => {
      await startLogin(async (ui) => {
        await ui.provideTwoFactorCode(TwoFactorMethod.Sms, { canResend: true });
        await serverReply();
        await ui.provideTwoFactorCode(TwoFactorMethod.Totp, { hidden: true, canResend: true });
        await serverReply();
        await ui.provideTwoFactorCode(TwoFactorMethod.Totp);
      });
      expect(text()).toContain("keeperLoginSmsDesc");
      expect(byId(RESEND)).toBeTruthy();

      await typeCode("123456");
      await reply();
      expect(text()).toContain("twoFactorCodePrompt");
      expect(byId(RESEND)).toBeTruthy();

      await typeCode("123456");
      await reply();
      expect(text()).toContain("keeperLoginAuthenticatorDesc");
      expect(byId(RESEND)).toBeNull();
    });

    it("Keeper DNA wait blocks Continue, and Back cancels the login", async () => {
      let answer: unknown;
      await startLogin(async (ui) => {
        answer = await ui.waitForDnaPush();
      });

      expect(text()).toContain("keeperLoginDnaSentDesc");
      expect(continueDisabled()).toBe(true);

      await back();

      expect(answer).toBe(Cancel);
    });

    it("Back from the hidden Two-factor method code shows a fresh step 2, not the approval picker", async () => {
      const picked: unknown[] = [];
      const methods = [DeviceApprovalChannel.Email, DeviceApprovalChannel.TwoFactor];
      await startLogin(async (ui) => {
        picked.push(await ui.selectApprovalMethod(methods));
        picked.push(
          await ui.provideTwoFactorCode(TwoFactorMethod.Totp, { hidden: true, canResend: true }),
        );
      });
      expect(text()).toContain("keeperLoginApprovalMethodDesc");

      await chooseRadio(
        `importer-controls_radio_keeper-approval-${DeviceApprovalChannel.TwoFactor}`,
      );
      await h.submit();
      expect(text()).toContain("twoFactorCodePrompt");

      await back();

      expect(picked).toEqual([DeviceApprovalChannel.TwoFactor, Cancel]);
      expect(text()).not.toContain("keeperLoginApprovalMethodDesc");
      expect(onIntro()).toBe(true);
    });

    it("an unsupported second factor shows an error toast and stays on the email and server, with no error on the email", async () => {
      await startLogin(async (ui) => {
        await ui.showError("keeperUnsupported2faMethod");
        throw new KeeperAuthError(KeeperAuthErrorCode.UnsupportedTwoFactorMethod, "none");
      });

      expect(h.toast.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "error", message: "keeperLoginUnsupportedTwoFactor" }),
      );
      expect(onIntro()).toBe(false);
      expect(h.isShown(EMAIL)).toBe(true);
      expect(h.input(EMAIL).value).toBe("user@example.com");
      expect(regionLabel()).toContain("US");
      expect(emailError()).toBeNull();
      expect(continueDisabled()).toBe(false);
    });

    it("an unsupported-method failure the card did not report still shows on the email", async () => {
      await startLogin(async () => {
        throw new KeeperAuthError(KeeperAuthErrorCode.UnsupportedTwoFactorMethod, "none");
      });

      expect(emailError()).toBe("keeperUnsupported2faMethod");
      expect(h.toast.showToast).not.toHaveBeenCalled();
    });
  });

  describe("copy on each screen, against the Figma frames", () => {
    type Message = { message: string; placeholders?: Record<string, { content: string }> };
    const messages: Record<string, Message> = JSON.parse(
      readFileSync(join(__dirname, "../../../../../apps/web/src/locales/en/messages.json"), "utf8"),
    );
    const real = (key: string, ...subs: string[]): string => {
      const entry = messages[key];
      if (entry === undefined) {
        throw new Error(`No en message for ${key}`);
      }
      return Object.entries(entry.placeholders ?? {}).reduce(
        (copy, [name, { content }]) =>
          copy.replace(
            new RegExp(`\\$${name.toUpperCase()}\\$`, "g"),
            subs[Number(content.slice(1)) - 1],
          ),
        entry.message,
      );
    };
    const withRealCopy = [
      {
        provide: I18nService,
        useValue: mock<I18nService>({ t: (key: string, ...s: string[]) => real(key, ...s) }),
      },
    ];
    const login = (script: (ui: Ui) => Promise<unknown>) =>
      startLogin(script, ClientType.Desktop, withRealCopy);
    const shows = (...expected: string[]) => expected.forEach((t) => expect(text()).toContain(t));

    it("credentials: logo title, default subtitle, labels, and the email errors", async () => {
      await mount(ClientType.Desktop, withRealCopy);
      shows(
        "Log in to Keeper",
        "Your credentials are encrypted in transit and never stored.",
        "Email",
        "Server",
        "Import manually instead",
        "Back",
        "Continue",
      );

      await h.submit();
      expect(emailError()).toBe("Email is required.");

      await h.typeAndContinue(EMAIL, "not-an-email");
      expect(emailError()).toBe("Enter a valid email address.");
    });

    it("device approval picker: subtitle, group label and the four choices", async () => {
      await login(async (ui) => {
        await ui.selectApprovalMethod([
          DeviceApprovalChannel.Email,
          DeviceApprovalChannel.KeeperPush,
          DeviceApprovalChannel.TwoFactor,
          DeviceApprovalChannel.KeeperDna,
        ]);
      });
      shows(
        "Log in to Keeper",
        "Approve this device by selecting a method below.",
        "Device approval method",
        "Email",
        "Keeper Push",
        "Two-factor method",
        "Keeper DNA",
      );
      expect(text()).not.toContain("Your credentials are encrypted");
    });

    it("email code: subtitle, label, Resend, and both code errors", async () => {
      await login(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.Email);
        await serverReply();
        await ui.provideApprovalCode(DeviceApprovalChannel.Email, { previousCodeRejected: true });
      });
      shows(
        "Please check your email and enter the verification code below.",
        "Verification code",
        "Resend code",
      );

      await h.submit();
      shows("Verification code is required.");

      await typeCode("000000");
      await reply();
      shows("Enter a valid verification code.");
    });

    it("resending shows the toast text from Figma", async () => {
      await login(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.Email);
      });

      await h.click(RESEND);

      expect(h.toast.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "success", message: "Resent verification code" }),
      );
    });

    it.each([
      [
        "authenticator app",
        (ui: Ui) => ui.provideTwoFactorCode(TwoFactorMethod.Totp),
        "Please enter the code from your authenticator app.",
        false,
      ],
      [
        "text message",
        (ui: Ui) => ui.provideTwoFactorCode(TwoFactorMethod.Sms, { canResend: true }),
        "Please enter the code sent as a text message.",
        true,
      ],
    ])("%s: subtitle and label, Resend: %s", async (_name, script, subtitle, resend) => {
      await login(async (ui) => {
        await script(ui);
      });

      shows(subtitle, "Verification code");
      expect(text().includes("Resend code")).toBe(resend);
    });

    it("Keeper Push wait: title, body, and a disabled Continue", async () => {
      await login(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.KeeperPush);
      });

      shows(
        "Your credentials are encrypted in transit and never stored.",
        "Keeper Push sent",
        "Keeper Push notification sent to approved device.",
      );
      expect(continueDisabled()).toBe(true);
    });

    it("Keeper DNA wait: title, body, and a disabled Continue", async () => {
      await login(async (ui) => {
        await ui.selectApprovalMethod([
          DeviceApprovalChannel.TwoFactor,
          DeviceApprovalChannel.KeeperDna,
        ]);
        await ui.provideTwoFactorCode(TwoFactorMethod.Totp, { hidden: true });
      });
      await chooseRadio(
        `importer-controls_radio_keeper-approval-${DeviceApprovalChannel.KeeperDna}`,
      );
      await h.submit();

      shows(
        "Your credentials are encrypted in transit and never stored.",
        "Keeper DNA sent",
        "Approve the Keeper DNA notification on your device.",
      );
      expect(continueDisabled()).toBe(true);
    });

    it("admin approval wait: title and body", async () => {
      await login(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.AdminApproval);
      });

      shows("Admin approval requested", "We’ve sent an admin approval request to your admin.");
      expect(continueDisabled()).toBe(true);
    });

    it("master password: subtitle, label and both password errors", async () => {
      await login(async (ui) => {
        await ui.promptForPassword();
        await serverReply();
        await ui.promptForPassword({ previousPasswordRejected: true });
      });
      shows("Please enter your Keeper master password.", "Master password");

      await h.submit();
      shows("Password is required.");

      await typePassword("wrong");
      await reply();
      shows("Enter a valid password.");
    });

    it("Cancel request dialog: title, body and buttons use the Figma text", async () => {
      await login(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.KeeperPush);
      });

      await back();

      const options = h.ngDialogs.openSimpleDialog.mock.calls[0][0] as {
        title: { key: string };
        content: { key: string };
        acceptButtonText: { key: string };
        cancelButtonText: { key: string };
        type: string;
      };
      expect(real(options.title.key)).toBe("Cancel request");
      expect(real(options.content.key)).toBe(
        "Your approval request will be canceled. Are you sure you want to proceed?",
      );
      expect(real(options.acceptButtonText.key)).toBe("Cancel request");
      expect(real(options.cancelButtonText.key)).toBe("Close");
      expect(options.type).toBe("danger");
    });

    it("unsupported second factor: the toast carries the design's message", async () => {
      await login(async (ui) => {
        await ui.showError("keeperUnsupported2faMethod");
        throw new KeeperAuthError(KeeperAuthErrorCode.UnsupportedTwoFactorMethod, "none");
      });

      expect(h.toast.showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: "error",
          message: "Unsupported two-factor method. Switch methods or import manually.",
        }),
      );
    });
  });

  describe("email verification", () => {
    it("says the code was sent to the user's email, as the legacy dialog does", async () => {
      await startLogin(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.Email);
      });

      expect(text()).toContain("keeperLoginEmailCodeDesc");
    });

    it("requires a code, trims it, and sends it", async () => {
      let code: unknown;
      await startLogin(async (ui) => {
        code = await ui.provideApprovalCode(DeviceApprovalChannel.Email);
      });

      expect(byId(CODE)).toBeTruthy();
      await h.submit();
      expect(h.fieldError(CODE)).toBe("verificationCodeRequired");
      expect(code).toBeUndefined();

      await typeCode(" 123456 ");

      expect(code).toBe("123456");
    });

    it("resends the code and tells the user", async () => {
      const prompts: unknown[] = [];
      await startLogin(async (ui) => {
        const first = await ui.provideApprovalCode(DeviceApprovalChannel.Email);
        prompts.push(first);
        if (first === Resend) {
          prompts.push(await ui.provideApprovalCode(DeviceApprovalChannel.Email));
        }
      });

      await h.click(RESEND);

      expect(prompts[0]).toBe(Resend);
      expect(h.toast.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "success", message: "keeperLoginCodeResent" }),
      );

      await typeCode("654321");
      expect(prompts[1]).toBe("654321");
    });

    it("shows a rejected code on the field, keeping what was entered", async () => {
      await startLogin(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.Email);
        await ui.provideApprovalCode(DeviceApprovalChannel.Email, { previousCodeRejected: true });
      });

      await typeCode("bad");

      expect(h.fieldError(CODE)).toBe("keeperLoginCodeInvalid");
      expect(codeInput().value).toBe("bad");
    });
  });

  describe("waiting states", () => {
    it("sets the margins under the title and body explicitly", async () => {
      await startLogin(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.KeeperPush);
      });

      const [title, body] = Array.from(document.querySelectorAll<HTMLElement>("[role=status] p"));

      expect(title.classList).toContain("tw-mb-3");
      expect(body.classList).toContain("tw-mb-0");
    });

    it.each([
      [
        "Keeper Push",
        DeviceApprovalChannel.KeeperPush,
        "keeperPushSent",
        "keeperLoginPushSentDesc",
      ],
      [
        "admin approval",
        DeviceApprovalChannel.AdminApproval,
        "adminApprovalRequested",
        "keeperLoginAdminRequestedDesc",
      ],
    ])(
      "%s shows a spinner and its message, disables Continue, and keeps Back active",
      async (_name, channel, title, body) => {
        await startLogin(async (ui) => {
          await ui.provideApprovalCode(channel);
        });

        expect(text()).toContain(title);
        expect(text()).toContain(body);
        expect(document.querySelector("[role=status] bit-spinner")).toBeTruthy();
        expect(continueDisabled()).toBe(true);
        expect(backDisabled()).toBe(false);
        expect(byId(MANUAL)).toBeTruthy();
      },
    );

    it("shows the Continue spinner right after Continue, before Keeper answers, and keeps the email form", async () => {
      h.keeperService.handleImport.mockReturnValue(new Promise(() => undefined));
      await mount();
      await h.type(EMAIL, "user@example.com");

      await h.submit();

      expect(await continueBusy()).toBe(true);
      expect(text()).not.toContain("importingYourAccount");
      expect(continueDisabled()).toBe(true);
      expect(backDisabled()).toBe(false);
      expect(h.isShown(EMAIL)).toBe(true);
    });
  });

  describe("busy state", () => {
    it("keeps the code field on screen, locked and showing what was entered, while Continue shows the spinner", async () => {
      await startLogin(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.Email);
        await serverReply();
      });
      const input = codeInput();

      await typeCode("123456");

      expect(await continueBusy()).toBe(true);
      expect(codeInput()).toBe(input);
      expect(codeInput().value).toBe("123456");
      expect(codeInput().closest("[inert]")).not.toBeNull();
      expect(text()).toContain("keeperLoginEmailCodeDesc");
      expect(text()).not.toContain("importingYourAccount");

      await reply();
    });

    it("keeps the password field on screen while Continue shows the spinner", async () => {
      await startLogin(async (ui) => {
        await ui.promptForPassword();
        await serverReply();
      });

      await typePassword("hunter2");

      expect(await continueBusy()).toBe(true);
      expect(byId(PASSWORD)).toBeTruthy();
      expect(text()).toContain("keeperLoginPasswordDesc");
      expect(text()).not.toContain("importingYourAccount");

      await reply();
    });

    it("keeps the method picker on screen after Continue", async () => {
      await startLogin(async (ui) => {
        await ui.selectApprovalMethod([
          DeviceApprovalChannel.Email,
          DeviceApprovalChannel.KeeperPush,
        ]);
        await serverReply();
      });

      await h.submit();

      expect(await continueBusy()).toBe(true);
      expect(byId("importer-controls_radio_keeper-approval-1")).toBeTruthy();

      await reply();
    });

    it("is not busy while waiting on a push, which keeps its own spinner card", async () => {
      await startLogin(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.KeeperPush);
      });

      expect(await continueBusy()).toBe(false);
      expect(text()).toContain("keeperPushSent");
      expect(continueDisabled()).toBe(true);
    });
  });

  describe("master password", () => {
    it("requires the password, shows a rejection, and clears the field after use", async () => {
      await startLogin(async (ui) => {
        await ui.promptForPassword();
        await ui.promptForPassword({ previousPasswordRejected: true });
      });

      expect(byId(PASSWORD)).toBeTruthy();
      await h.submit();
      expect(h.fieldError(PASSWORD)).toBe("keeperLoginPasswordRequired");

      await typePassword("hunter2");

      expect(h.fieldError(PASSWORD)).toBe("keeperLoginPasswordInvalid");
      expect(h.input(PASSWORD).value).toBe("");
    });
  });

  describe("cloud SSO", () => {
    it("asks desktop users to paste the token, with the help text behind the (?) icon", async () => {
      let token: unknown;
      await startLogin(async (ui) => {
        token = await ui.ssoLogin("https://keepersecurity.com/sso");
      });

      expect(h.platform.launchUri).toHaveBeenCalledWith("https://keepersecurity.com/sso");
      expect(byId(SSO)).toBeTruthy();
      expect(document.querySelector('[aria-label="ssoAuthRequired"]')).toBeTruthy();

      await h.submit();
      expect(h.fieldError(SSO)).toBe("inputRequired");
      expect(token).toBeUndefined();

      await h.typeAndContinue(SSO, " abc ");
      expect(token).toBe("abc");
    });

    it("shows only a spinner in the extension while the SSO tab captures the token", async () => {
      const monitor = mock<KeeperSsoTabMonitor>();
      monitor.launchAndWaitForToken.mockReturnValue(new Promise<string>(() => undefined));

      await startLogin(
        async (ui) => {
          await ui.ssoLogin("https://keepersecurity.com/sso");
        },
        ClientType.Browser,
        [{ provide: KEEPER_SSO_TAB_MONITOR, useValue: monitor }],
      );

      expect(monitor.launchAndWaitForToken).toHaveBeenCalled();
      expect(byId(SSO)).toBeNull();
      // The only spinner is Continue's: the SSO wait is the busy state over the email form.
      expect(await continueBusy()).toBe(true);
      expect(continueDisabled()).toBe(true);
    });
  });

  describe("second factor and errors", () => {
    it("lets Continue confirm a push-style second factor", async () => {
      let answer: unknown;
      await startLogin(async (ui) => {
        answer = await ui.provideTwoFactorCode(TwoFactorMethod.KeeperPush);
      });

      expect(text()).toContain("mfaPushDesc");
      expect(continueDisabled()).toBe(false);

      await h.submit();
      expect(answer).toBe("");
    });

    it("returns to the email form with the login error when Keeper rejects the login", async () => {
      await startLogin(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.Email);
        throw new KeeperAuthError(KeeperAuthErrorCode.MfaFailed, "mfa failed");
      });

      await typeCode("123456");

      expect(emailError()).toBe("multifactorAuthenticationFailed");
      expect(h.isShown(EMAIL)).toBe(true);
      expect(continueDisabled()).toBe(false);
    });
  });

  describe("leaving mid-login", () => {
    const cancelledByClient = async (ui: Ui, outcome: { value?: unknown }) => {
      outcome.value = await ui.provideApprovalCode(DeviceApprovalChannel.KeeperPush);
      if (outcome.value === Cancel) {
        throw new KeeperAuthError(KeeperAuthErrorCode.Cancelled, "cancelled");
      }
    };

    it("Close on the cancel dialog keeps waiting for the Keeper Push approval", async () => {
      const outcome: { value?: unknown } = {};
      h.ngDialogs.openSimpleDialog.mockResolvedValue(false);
      await startLogin((ui) => cancelledByClient(ui, outcome));

      await back();
      await h.click(MANUAL);

      expect(h.ngDialogs.openSimpleDialog).toHaveBeenCalledTimes(2);
      expect(outcome.value).toBeUndefined();
      expect(text()).toContain("keeperPushSent");
      expect(inManualMode()).toBe(false);
    });

    // The push is approved on the device while the cancel dialog is still open.
    const approvedWhileDialogOpen = async (next: (ui: Ui) => Promise<unknown>) => {
      let approve: () => void = () => undefined;
      const approved = new Promise<void>((resolve) => {
        approve = resolve;
      });
      let confirm: (value: boolean) => void = () => undefined;
      h.ngDialogs.openSimpleDialog.mockReturnValue(
        new Promise<boolean>((resolve) => {
          confirm = resolve;
        }),
      );
      const outcome: { value?: unknown } = {};
      await startLogin(async (ui) => {
        await Promise.race([ui.provideApprovalCode(DeviceApprovalChannel.KeeperPush), approved]);
        outcome.value = await next(ui);
        if (outcome.value === Cancel) {
          throw new KeeperAuthError(KeeperAuthErrorCode.Cancelled, "cancelled");
        }
      });

      await back();
      approve();
      await h.settle();
      return {
        confirm: async (value: boolean) => {
          confirm(value);
          await h.settle();
        },
        outcome,
      };
    };

    it("Cancel request does nothing once the approval has started the import", async () => {
      h.importService.importImportResult.mockReturnValue(
        new Promise<ImportResult>(() => undefined),
      );
      const { confirm } = await approvedWhileDialogOpen(async () => undefined);
      expect(await continueBusy()).toBe(true);

      await confirm(true);

      expect(await continueBusy()).toBe(true);
      expect(continueDisabled()).toBe(true);
      expect(onIntro()).toBe(false);
    });

    it("Cancel request still cancels when the approval moved the login to the password", async () => {
      const { confirm, outcome } = await approvedWhileDialogOpen((ui) => ui.promptForPassword());
      expect(text()).toContain("keeperLoginPasswordDesc");

      await confirm(true);

      expect(outcome.value).toBe(Cancel);
      expect(onIntro()).toBe(true);
    });

    it("Back asks first on a Keeper Push wait, then cancels and shows a fresh step 2", async () => {
      const outcome: { value?: unknown } = {};
      await startLogin((ui) => cancelledByClient(ui, outcome));

      await back();

      expect(h.ngDialogs.openSimpleDialog).toHaveBeenCalledWith(
        expect.objectContaining({
          title: { key: "cancelRequest" },
          content: { key: "keeperLoginCancelRequestDesc" },
          type: "danger",
        }),
      );
      expect(outcome.value).toBe(Cancel);
      expect(h.onBack).not.toHaveBeenCalled();
      expect(onIntro()).toBe(true);
      expect(h.onError).not.toHaveBeenCalled();
      expect(h.importService.importImportResult).not.toHaveBeenCalled();
      // The email's error state is checked once the credentials page is shown again.
      await h.continueFromIntro();
      expect(emailError()).toBeNull();
    });

    it("Back during admin approval cancels the request without asking", async () => {
      const outcome: { value?: unknown } = {};
      await startLogin(async (ui) => {
        outcome.value = await ui.provideApprovalCode(DeviceApprovalChannel.AdminApproval);
        if (outcome.value === Cancel) {
          throw new KeeperAuthError(KeeperAuthErrorCode.Cancelled, "cancelled");
        }
      });

      await back();

      expect(h.ngDialogs.openSimpleDialog).not.toHaveBeenCalled();
      expect(h.onBack).not.toHaveBeenCalled();
      expect(outcome.value).toBe(Cancel);
      await h.continueFromIntro();
      expect(emailError()).toBeNull();
    });

    it("Import manually instead cancels the login and opens the file flow", async () => {
      const outcome: { value?: unknown } = {};
      await startLogin((ui) => cancelledByClient(ui, outcome));

      await h.click(MANUAL);

      expect(outcome.value).toBe(Cancel);
      expect(inManualMode()).toBe(true);
      expect(h.onError).not.toHaveBeenCalled();
    });

    it("can't be left once the vault is being written, and the import completes", async () => {
      let finishImport: () => void = () => undefined;
      h.importService.importImportResult.mockReturnValue(
        new Promise<ImportResult>((resolve) => {
          finishImport = () => resolve(h.result);
        }),
      );
      await startLogin(async () => undefined);

      expect(await continueBusy()).toBe(true);
      expect(backDisabled()).toBe(true);
      expect(h.isDisabled(MANUAL)).toBe(true);
      expect(continueDisabled()).toBe(true);

      await back();
      await h.click(MANUAL);
      expect(h.onBack).not.toHaveBeenCalled();
      expect(inManualMode()).toBe(false);

      finishImport();
      await h.settle();

      expect(h.importService.importImportResult).toHaveBeenCalledTimes(1);
      expect(h.onComplete).toHaveBeenCalledTimes(1);
      expect(backDisabled()).toBe(false);
    });

    it("does not import a login that finishes after the user left", async () => {
      await startLogin(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.KeeperPush);
      });

      await back();

      expect(h.importService.importImportResult).not.toHaveBeenCalled();
    });

    it("cancels a pending prompt when the component is destroyed", async () => {
      const outcome: { value?: unknown } = {};
      await startLogin((ui) => cancelledByClient(ui, outcome));

      act(() => h.view.unmount());
      for (let i = 0; i < 10; i++) {
        await Promise.resolve();
      }

      expect(outcome.value).toBe(Cancel);
    });
  });

  describe("Back button clicked from the master password page", () => {
    it("starts step 2 over, even after the empty field was blurred", async () => {
      await startLogin(async (ui) => {
        await ui.promptForPassword();
      });
      byId(PASSWORD)!.focus();
      await h.blur(PASSWORD);

      await back();

      expect(onIntro()).toBe(true);
      expect(byId(PASSWORD)).toBeNull();
      expect(h.onBack).not.toHaveBeenCalled();
    });

    it.each([BACK, MANUAL])(
      "%s doesn't take focus from the field on mousedown, so the footer can't jump",
      async (id) => {
        await startLogin(async (ui) => {
          await ui.promptForPassword();
        });

        const mousedown = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
        byId(id)!.dispatchEvent(mousedown);

        expect(mousedown.defaultPrevented).toBe(true);
      },
    );

    it("Resend code doesn't take focus from the empty code field on mousedown", async () => {
      await startLogin(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.Email);
      });

      const mousedown = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
      byId(RESEND)!.dispatchEvent(mousedown);

      expect(mousedown.defaultPrevented).toBe(true);
    });
  });

  describe("Back starts step 2 over", () => {
    const stageScripts: Array<[string, (ui: Ui) => Promise<unknown>, boolean]> = [
      ["a method picker", (ui) => ui.selectApprovalMethod([1, 2]), false],
      ["the email code", (ui) => ui.provideApprovalCode(DeviceApprovalChannel.Email), false],
      [
        "a Keeper Push wait",
        (ui) => ui.provideApprovalCode(DeviceApprovalChannel.KeeperPush),
        true,
      ],
      ["a Keeper DNA wait", (ui) => ui.waitForDnaPush(), true],
      [
        "an admin approval wait",
        (ui) => ui.provideApprovalCode(DeviceApprovalChannel.AdminApproval),
        false,
      ],
      ["an authenticator code", (ui) => ui.provideTwoFactorCode(TwoFactorMethod.Totp), false],
      ["the master password", (ui) => ui.promptForPassword(), false],
    ];

    it.each(stageScripts)(
      "from %s: cancels the login and shows an empty first page, without leaving step 2",
      async (_name, script, asks) => {
        const outcome: { value?: unknown } = {};
        await startLogin(async (ui) => {
          outcome.value = await script(ui);
          if (outcome.value === Cancel) {
            throw new KeeperAuthError(KeeperAuthErrorCode.Cancelled, "cancelled");
          }
        });

        await back();

        expect(h.ngDialogs.openSimpleDialog).toHaveBeenCalledTimes(asks ? 1 : 0);
        expect(outcome.value).toBe(Cancel);
        expect(h.onBack).not.toHaveBeenCalled();
        expect(onIntro()).toBe(true);
        expect(h.importService.importImportResult).not.toHaveBeenCalled();
        await h.continueFromIntro();
        expect(h.input(EMAIL).value).toBe("");
        expect(emailError()).toBeNull();
      },
    );

    it("from the fresh first page, leaves for step 1", async () => {
      await startLogin(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.Email);
      });

      await back();
      expect(h.onBack).not.toHaveBeenCalled();

      await back();
      expect(h.onBack).toHaveBeenCalledTimes(1);
    });

    it("from the credentials page: shows the first page, with nothing typed", async () => {
      await mount();
      await h.type(EMAIL, "user@example.com");
      fireEvent.mouseDown(byId(`${REGION}-search`)!);
      await h.settle();
      const eu = Array.from(document.querySelectorAll<HTMLElement>("[role=option]")).find(
        (option) => option.textContent?.trim() === "EU",
      );
      fireEvent.click(eu!);
      await h.settle();
      expect(regionLabel()).toBe("EU");

      await back();

      expect(h.onBack).not.toHaveBeenCalled();
      expect(onIntro()).toBe(true);
      await h.continueFromIntro();
      expect(h.input(EMAIL).value).toBe("");
      expect(regionLabel()).toContain("US");
      expect(regionLabel()).not.toContain("EU");
    });
  });

  describe("keyboard focus", () => {
    const focusedId = () => document.activeElement?.id;

    it("moves focus to the verification code field when that prompt appears", async () => {
      await startLogin(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.Email);
      });

      expect(focusedId()).toBe(CODE);
    });

    it("moves focus to the chosen radio when a method picker appears", async () => {
      await startLogin(async (ui) => {
        await ui.selectApprovalMethod([
          DeviceApprovalChannel.Email,
          DeviceApprovalChannel.KeeperPush,
        ]);
      });

      const focused = document.activeElement as HTMLInputElement;
      expect(focused.type).toBe("radio");
      expect(focused.checked).toBe(true);
    });

    it("moves focus to the status message while waiting, not to the disabled Continue", async () => {
      await startLogin(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.KeeperPush);
      });

      expect(document.activeElement?.getAttribute("role")).toBe("status");
      expect(focusedId()).not.toBe("importer-controls_button_continue");
    });

    it("moves focus to the password field", async () => {
      await startLogin(async (ui) => {
        await ui.promptForPassword();
      });

      expect(focusedId()).toBe(PASSWORD);
    });

    it("returns focus to the Email field when a failed login brings the form back", async () => {
      await startLogin(async (ui) => {
        await ui.provideApprovalCode(DeviceApprovalChannel.Email);
        throw new KeeperAuthError(KeeperAuthErrorCode.MfaFailed, "mfa failed");
      });

      await typeCode("123456");

      expect(focusedId()).toBe(EMAIL);
    });
  });
});
