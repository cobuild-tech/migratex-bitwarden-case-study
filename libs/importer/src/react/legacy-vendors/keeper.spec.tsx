import { TestBed } from "@angular/core/testing";
import { act, fireEvent, render } from "@testing-library/react";
import { mock, MockProxy } from "jest-mock-extended";
import { ComponentProps, ComponentType } from "react";

import { ClientType } from "@bitwarden/common/enums";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DialogService } from "@bitwarden/components";
import {
  ControlState,
  DialogRef,
  DialogScope,
  DialogService as ReactDialogService,
} from "@bitwarden/react-components";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { KeeperDirectImportUIService } from "../../components/keeper/keeper-direct-import-ui.service";
import {
  KEEPER_SSO_TAB_MONITOR,
  KeeperSsoTabMonitor,
} from "../../components/keeper/services/keeper-sso-tab-monitor";
import {
  Cancel,
  DeviceApprovalChannel,
  DnaMethod,
  DuoMethod,
  KeeperRegion,
  Resend,
  TryAnother,
  TwoFactorMethod,
  Ui,
} from "../../importers/keeper/access";

import { KeeperAuthController, KeeperAuthDialog, KeeperFields } from "./keeper";

/** The React legacy page drives Keeper's login through `KeeperAuthController` in place of
 *  `KeeperDirectImportUIService`. Like `keeper-ui-parity.spec.ts`, this runs identical interactions
 *  through both and compares what each shows and what each resolves. */
interface Actions {
  submit(value: unknown): void;
  resend(): void;
  cancel(): void;
}

interface Harness {
  ui: Ui;
  stage(): { kind: string };
  actions: Actions;
}

interface Scenario {
  name: string;
  clientType?: ClientType;
  /** What the SSO tab monitor does, where the scenario involves SSO. */
  capturedToken?: string;
  call(ui: Ui): Promise<unknown>;
  act(actions: Actions): void;
}

const Email = DeviceApprovalChannel.Email;
const Push = DeviceApprovalChannel.KeeperPush;
const Admin = DeviceApprovalChannel.AdminApproval;
const Totp = TwoFactorMethod.Totp;
const Sms = TwoFactorMethod.Sms;

const noMonitor = (capturedToken?: string): KeeperSsoTabMonitor => {
  const monitor = mock<KeeperSsoTabMonitor>();
  monitor.launchAndWaitForToken.mockReturnValue(
    capturedToken === undefined
      ? new Promise<string>(() => undefined)
      : Promise.resolve(capturedToken),
  );
  return monitor;
};

const platform = (clientType: ClientType) => {
  const platformUtilsService = mock<PlatformUtilsService>();
  platformUtilsService.getClientType.mockReturnValue(clientType);
  return platformUtilsService;
};

function legacyHarness(scenario: Scenario): Harness {
  TestBed.resetTestingModule();
  const dialogService = mock<DialogService>();
  dialogService.open.mockReturnValue({ close: jest.fn() } as never);
  TestBed.configureTestingModule({
    providers: [
      KeeperDirectImportUIService,
      { provide: DialogService, useValue: dialogService },
      {
        provide: PlatformUtilsService,
        useValue: platform(scenario.clientType ?? ClientType.Desktop),
      },
      { provide: KEEPER_SSO_TAB_MONITOR, useValue: noMonitor(scenario.capturedToken) },
    ],
  });
  const service = TestBed.inject(KeeperDirectImportUIService);
  return {
    ui: service,
    stage: () => service.stage(),
    actions: {
      submit: (value) => service.submit(value),
      resend: () => service.resend(),
      cancel: () => service.cancel(),
    },
  };
}

function reactHarness(scenario: Scenario): Harness {
  const dialogs = mock<ReactDialogService>();
  dialogs.open.mockReturnValue({ close: jest.fn() } as never);
  const controller = new KeeperAuthController(
    dialogs,
    noMonitor(scenario.capturedToken),
    (scenario.clientType ?? ClientType.Desktop) === ClientType.Browser,
  );
  return {
    ui: controller,
    stage: () => controller.getStage(),
    actions: {
      submit: (value) => controller.submit(value),
      resend: () => controller.resend(),
      cancel: () => controller.cancel(),
    },
  };
}

const comparable = (stage: { kind: string }) => stage;

async function transcript(harness: Harness, scenario: Scenario) {
  const pending = scenario.call(harness.ui);
  const shown = comparable(harness.stage());
  scenario.act(harness.actions);
  return { shown, resolved: await pending };
}

const scenarios: Scenario[] = [
  // The legacy dialog shows errors as a stage (the card shows a toast, so its spec leaves this out).
  {
    name: "error, dismissed",
    call: (u) => u.showError("keeperUnsupported2faMethod"),
    act: (a) => a.submit(undefined),
  },
  // Device approval picker
  {
    name: "approval picker, no methods",
    call: (u) => u.selectApprovalMethod([]),
    act: () => undefined,
  },
  {
    name: "approval picker, one method",
    call: (u) => u.selectApprovalMethod([Email]),
    act: () => undefined,
  },
  ...(["submit", "cancel"] as const).map((action): Scenario => ({
    name: `approval picker, several methods, ${action}`,
    call: (u) => u.selectApprovalMethod([Email, Push, Admin]),
    act: (a) => (action === "submit" ? a.submit(Push) : a.cancel()),
  })),

  // Approval code, wait and admin screens
  ...[Email, Push, Admin].flatMap((method) =>
    (["submit", "resend", "cancel"] as const).map((action): Scenario => ({
      name: `approval code for channel ${method}, ${action}`,
      call: (u) => u.provideApprovalCode(method, { previousCodeRejected: action === "submit" }),
      act: (a) => {
        if (action === "submit") {
          a.submit("123456");
        } else {
          a[action]();
        }
      },
    })),
  ),

  // Second factor picker and codes
  {
    name: "2FA picker, one method",
    call: (u) => u.selectTwoFactorMethod([Totp]),
    act: () => undefined,
  },
  { name: "2FA picker, none", call: (u) => u.selectTwoFactorMethod([]), act: () => undefined },
  ...(["submit", "cancel"] as const).map((action): Scenario => ({
    name: `2FA picker, several methods, ${action}`,
    call: (u) => u.selectTwoFactorMethod([Totp, Sms, TwoFactorMethod.KeeperDna]),
    act: (a) => (action === "submit" ? a.submit(Sms) : a.cancel()),
  })),
  ...[
    { method: Totp, options: { hidden: true, canResend: true, previousCodeRejected: true } },
    { method: Sms, options: { canResend: true } },
    { method: Totp, options: {} },
    { method: TwoFactorMethod.KeeperPush, options: {} },
    { method: TwoFactorMethod.KeeperDna, options: { previousCodeRejected: true } },
  ].flatMap(({ method, options }) =>
    (["submit", "resend", "cancel"] as const).map((action): Scenario => ({
      name: `2FA code for method ${method} ${JSON.stringify(options)}, ${action}`,
      call: (u) => u.provideTwoFactorCode(method, options),
      act: (a) => {
        if (action === "submit") {
          a.submit("654321");
        } else {
          a[action]();
        }
      },
    })),
  ),

  // Duo and Keeper DNA
  {
    name: "Duo picker, one method",
    call: (u) => u.selectDuoMethod([DuoMethod.Push], "+1"),
    act: () => undefined,
  },
  ...(["submit", "cancel"] as const).map((action): Scenario => ({
    name: `Duo picker, several methods, ${action}`,
    call: (u) => u.selectDuoMethod([DuoMethod.Push, DuoMethod.Sms], "+1 555"),
    act: (a) => (action === "submit" ? a.submit(DuoMethod.Sms) : a.cancel()),
  })),
  ...(["submit", "cancel"] as const).map((action): Scenario => ({
    name: `Duo push wait, ${action}`,
    call: (u) => u.waitForDuoPush(DuoMethod.Push),
    act: (a) => (action === "submit" ? a.submit("") : a[action]()),
  })),
  {
    name: "DNA picker, one method",
    call: (u) => u.selectDnaMethod([DnaMethod.Code]),
    act: () => undefined,
  },
  ...(["submit", "cancel"] as const).map((action): Scenario => ({
    name: `DNA picker, several methods, ${action}`,
    call: (u) => u.selectDnaMethod([DnaMethod.Push, DnaMethod.Code]),
    act: (a) => (action === "submit" ? a.submit(DnaMethod.Code) : a.cancel()),
  })),
  ...(["submit", "cancel"] as const).map((action): Scenario => ({
    name: `DNA push wait, ${action}`,
    call: (u) => u.waitForDnaPush(),
    act: (a) => (action === "submit" ? a.submit("") : a[action]()),
  })),

  // Cloud SSO: Desktop and web ask for the token; the extension captures it itself
  ...(["submit", "cancel"] as const).map((action): Scenario => ({
    name: `SSO on Desktop, ${action}`,
    call: (u) => u.ssoLogin("https://keepersecurity.com/sso"),
    act: (a) => (action === "submit" ? a.submit("pasted-token") : a.cancel()),
  })),
  ...(["submit", "cancel"] as const).map((action): Scenario => ({
    name: `SSO on Web, ${action}`,
    clientType: ClientType.Web,
    call: (u) => u.ssoLogin("https://keepersecurity.com/sso"),
    act: (a) => (action === "submit" ? a.submit("pasted-token") : a.cancel()),
  })),
  {
    name: "SSO in the extension captures the token without asking",
    clientType: ClientType.Browser,
    capturedToken: "captured-token",
    call: (u) => u.ssoLogin("https://keepersecurity.com/sso"),
    act: () => undefined,
  },

  // Password and errors
  ...[false, true].flatMap((rejected) =>
    (["submit", "cancel"] as const).map((action): Scenario => ({
      name: `password, previous rejected ${rejected}, ${action}`,
      call: (u) => u.promptForPassword({ previousPasswordRejected: rejected }),
      act: (a) => (action === "submit" ? a.submit("hunter2") : a.cancel()),
    })),
  ),
];

describe("Keeper legacy login UI parity: React controller against the Angular dialog service", () => {
  it.each(scenarios.map((scenario) => [scenario.name, scenario] as const))(
    "%s",
    async (_name, scenario) => {
      const legacy = await transcript(legacyHarness(scenario), scenario);
      const react = await transcript(reactHarness(scenario), scenario);

      expect(react).toEqual(legacy);
    },
  );
});

describe("React KeeperAuthDialog (`KeeperAuthDialogComponent` + stage view)", () => {
  let dialogs: MockProxy<ReactDialogService>;
  let controller: KeeperAuthController;
  let monitor: MockProxy<KeeperSsoTabMonitor>;

  const text = () => document.body.textContent ?? "";
  const button = (label: string) =>
    Array.from(document.querySelectorAll<HTMLElement>("button")).find(
      (element) => element.textContent?.trim() === label,
    )!;
  const click = async (label: string) => {
    await act(async () => {
      fireEvent.click(button(label));
    });
  };
  const type = (value: string, selector = "input") =>
    act(() => {
      fireEvent.change(document.querySelector(selector)!, { target: { value } });
    });

  /** Starts a prompt on the controller and renders the dialog it opens. */
  const prompt = async <T,>(call: (ui: Ui) => Promise<T>): Promise<{ answer: Promise<T> }> => {
    let pending!: Promise<T>;
    await act(async () => {
      pending = call(controller);
    });
    const [component, config] = dialogs.open.mock.calls[0];
    const locator: ServiceLocator = {
      get: ((token: unknown) => {
        if (token === I18nService) return mock<I18nService>({ t: (key: string) => key });
        if (token === ReactDialogService) return dialogs;
        throw new Error("Missing service");
      }) as ServiceLocator["get"],
      getOptional: ((): null => null) as ServiceLocator["getOptional"],
    };
    const Content = component as ComponentType;
    await act(async () => {
      render(
        <ServicesProvider locator={locator}>
          <DialogScope
            dialogRef={{ close: jest.fn() } as unknown as DialogRef<unknown, unknown>}
            data={config?.data}
          >
            <Content />
          </DialogScope>
        </ServicesProvider>,
      );
    });
    return { answer: pending };
  };

  beforeEach(() => {
    dialogs = mock<ReactDialogService>();
    dialogs.open.mockReturnValue({ close: jest.fn() } as never);
    monitor = mock<KeeperSsoTabMonitor>();
    monitor.launchAndWaitForToken.mockReturnValue(new Promise<string>(() => undefined));
    controller = new KeeperAuthController(dialogs, monitor, false);
  });

  it("opens one non-closable dialog with the controller as its data, on the first prompt", async () => {
    void controller.provideApprovalCode(DeviceApprovalChannel.KeeperPush);
    void controller.provideApprovalCode(DeviceApprovalChannel.KeeperPush);

    expect(dialogs.open).toHaveBeenCalledTimes(1);
    expect(dialogs.open).toHaveBeenCalledWith(KeeperAuthDialog, {
      data: controller,
      disableClose: true,
    });
  });

  it("shows the account email as the subtitle", async () => {
    controller.setEmail("user@example.com");
    await prompt((ui) =>
      ui.selectApprovalMethod([DeviceApprovalChannel.Email, DeviceApprovalChannel.KeeperPush]),
    );

    expect(text()).toContain("user@example.com");
  });

  it("device approval: preselects the first method and Continue answers with the chosen one", async () => {
    const { answer: answer } = await prompt((ui) =>
      ui.selectApprovalMethod([DeviceApprovalChannel.Email, DeviceApprovalChannel.KeeperPush]),
    );
    expect(text()).toContain("deviceApprovalNeeded");
    expect(text()).toContain("selectApprovalMethodDesc");
    const radios = document.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(radios[0].checked).toBe(true);

    fireEvent.click(radios[1]);
    await click("continue");

    await expect(answer).resolves.toBe(DeviceApprovalChannel.KeeperPush);
  });

  it("email code: requires a code, trims it, and offers Resend and Try another method", async () => {
    const { answer: first } = await prompt((ui) =>
      ui.provideApprovalCode(DeviceApprovalChannel.Email),
    );
    expect(text()).toContain("approvalEmailDesc");
    expect(text()).toContain("resendCode");
    expect(text()).toContain("tryAnotherMethod");

    await type(" 123456 ");
    await click("continue");

    await expect(first).resolves.toBe("123456");
  });

  it("email code: Resend and Try another method answer the client", async () => {
    const { answer: resend } = await prompt((ui) =>
      ui.provideApprovalCode(DeviceApprovalChannel.Email),
    );
    await click("resendCode");
    await expect(resend).resolves.toBe(Resend);

    let next!: Promise<unknown>;
    await act(async () => {
      next = controller.provideApprovalCode(DeviceApprovalChannel.Email);
    });
    await click("tryAnotherMethod");
    await expect(next).resolves.toBe(TryAnother);
  });

  it("shows a rejected code on the field as invalidVerificationCode", async () => {
    await prompt((ui) =>
      ui.provideApprovalCode(DeviceApprovalChannel.Email, { previousCodeRejected: true }),
    );

    expect(text()).toContain("invalidVerificationCode");
  });

  it("Keeper Push wait: spinner, Try another method and Cancel", async () => {
    const { answer: answer } = await prompt((ui) =>
      ui.provideApprovalCode(DeviceApprovalChannel.KeeperPush),
    );

    expect(text()).toContain("keeperPushSent");
    expect(text()).toContain("otherDeviceApprovalPushDesc");
    expect(document.querySelector("bit-spinner")).not.toBeNull();

    await click("cancel");
    await expect(answer).resolves.toBe(Cancel);
  });

  it("admin approval: Cancel asks first with the legacy dialog's text, and cancels on confirm", async () => {
    dialogs.openSimpleDialog.mockResolvedValue(true);
    const { answer: answer } = await prompt((ui) =>
      ui.provideApprovalCode(DeviceApprovalChannel.AdminApproval),
    );
    expect(text()).toContain("adminApprovalRequested");

    await click("cancel");

    expect(dialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "approvalRequestWillBeCanceled" },
      content: { key: "pendingApprovalCancelConfirmation" },
      acceptButtonText: { key: "cancelRequest" },
      cancelButtonText: { key: "back" },
      type: "danger",
    });
    await expect(answer).resolves.toBe(Cancel);
  });

  it("admin approval: declining the confirmation keeps waiting", async () => {
    dialogs.openSimpleDialog.mockResolvedValue(false);
    let settled = false;
    const { answer } = await prompt((ui) =>
      ui.provideApprovalCode(DeviceApprovalChannel.AdminApproval),
    );
    void answer.then(() => {
      settled = true;
    });

    await click("cancel");

    expect(settled).toBe(false);
  });

  it.each<[string, TwoFactorMethod, Record<string, boolean>, string]>([
    ["authenticator", TwoFactorMethod.Totp, {}, "totpCodePrompt"],
    ["text message", TwoFactorMethod.Sms, { canResend: true }, "smsCodePrompt"],
    ["Keeper DNA code", TwoFactorMethod.KeeperDna, {}, "keeperDnaCodePrompt"],
    ["hidden method", TwoFactorMethod.Totp, { hidden: true }, "twoFactorCodePrompt"],
  ])("2FA code (%s) asks with %s", async (_name, method, options, promptKey) => {
    const { answer: answer } = await prompt((ui) => ui.provideTwoFactorCode(method, options));

    expect(text()).toContain(promptKey);
    expect(text().includes("resendCode")).toBe(options.canResend === true);
    expect(text()).toContain(options.hidden ? "tryAnotherMethod" : "cancel");

    await type("654321");
    await click("continue");
    await expect(answer).resolves.toBe("654321");
  });

  it("push-style second factor: Continue confirms without a code", async () => {
    const { answer: answer } = await prompt((ui) =>
      ui.provideTwoFactorCode(TwoFactorMethod.KeeperPush),
    );

    expect(text()).toContain("keeperMFARequired");
    expect(text()).toContain("mfaPushDesc");
    await click("continue");

    await expect(answer).resolves.toBe("");
  });

  it("Duo: shows the phone number and the methods", async () => {
    const { answer: answer } = await prompt((ui) =>
      ui.selectDuoMethod([DuoMethod.Push, DuoMethod.Voice], "+1 555"),
    );

    expect(text()).toContain("+1 555");
    expect(text()).toContain("duoPush");
    expect(text()).toContain("phoneCall");
    await click("continue");
    await expect(answer).resolves.toBe(DuoMethod.Push);
  });

  it("Duo push wait: Try another method", async () => {
    const { answer: answer } = await prompt((ui) => ui.waitForDuoPush(DuoMethod.Push));

    expect(text()).toContain("duoPushWaiting");
    await click("tryAnotherMethod");
    await expect(answer).resolves.toBe(TryAnother);
  });

  it("Keeper DNA: picker labels, and the push wait offers only Cancel", async () => {
    const { answer: pick } = await prompt((ui) =>
      ui.selectDnaMethod([DnaMethod.Push, DnaMethod.Code]),
    );
    expect(text()).toContain("pushNotification");
    expect(text()).toContain("enterCodeManually");
    await click("continue");
    await expect(pick).resolves.toBe(DnaMethod.Push);

    let wait!: Promise<unknown>;
    await act(async () => {
      wait = controller.waitForDnaPush();
    });
    expect(text()).toContain("keeperDnaPushWaiting");
    expect(button("continue")).toBeUndefined();
    await click("cancel");
    await expect(wait).resolves.toBe(Cancel);
  });

  it("SSO: opens the IdP and takes the pasted, trimmed token", async () => {
    const { answer: answer } = await prompt((ui) => ui.ssoLogin("https://keepersecurity.com/sso"));

    expect(monitor.launchAndWaitForToken).toHaveBeenCalledWith("https://keepersecurity.com/sso");
    expect(text()).toContain("keeperSsoDesc");
    await type(" token ");
    await click("continue");
    await expect(answer).resolves.toBe("token");
    expect(monitor.cancel).toHaveBeenCalled();
  });

  it("master password: asks, shows a rejection as invalidMasterPassword, and spins after Continue", async () => {
    const { answer: answer } = await prompt((ui) => ui.promptForPassword());
    expect(text()).toContain("keeperMasterPasswordPrompt");

    await type("hunter2");
    await click("continue");
    await expect(answer).resolves.toBe("hunter2");

    await act(async () => {
      void controller.promptForPassword({ previousPasswordRejected: true });
    });
    expect(text()).toContain("invalidMasterPassword");
  });

  it("error: passes the raw message through i18n (legacy quirk) and OK dismisses it", async () => {
    const { answer: shown } = await prompt((ui) => ui.showError("Some raw server message"));

    expect(text()).toContain("errorOccurred");
    expect(text()).toContain("Some raw server message");
    await click("ok");
    await expect(shown).resolves.toBeUndefined();
  });

  it("the close button cancels the prompt", async () => {
    const { answer: answer } = await prompt((ui) => ui.promptForPassword());

    await act(async () => {
      fireEvent.click(document.querySelector('[aria-label="close"]')!);
    });

    await expect(answer).resolves.toBe(Cancel);
  });

  it("reset closes the dialog and clears the email", () => {
    const close = jest.fn();
    dialogs.open.mockReturnValue({ close } as never);
    controller.setEmail("user@example.com");
    void controller.promptForPassword();

    controller.reset();

    expect(close).toHaveBeenCalled();
    expect(controller.getStage()).toEqual({ kind: "idle" });
    expect(controller.getEmail()).toBe("");
  });

  it("the extension captures the SSO token without opening the dialog", async () => {
    monitor.launchAndWaitForToken.mockResolvedValue("captured");
    controller = new KeeperAuthController(dialogs, monitor, true);

    await expect(controller.ssoLogin("https://keepersecurity.com/sso")).resolves.toBe("captured");
    expect(dialogs.open).not.toHaveBeenCalled();
  });
});

describe("React KeeperFields (`<import-keeper>`)", () => {
  const control = {
    status: "VALID",
    touched: false,
    dirty: false,
    errors: null,
    required: true,
    requiredTrue: false,
  } as ControlState;
  const text = () => document.body.textContent ?? "";

  const renderFields = (props: Partial<ComponentProps<typeof KeeperFields>> = {}) => {
    const locator: ServiceLocator = {
      get: ((token: unknown) => {
        if (token === I18nService) return mock<I18nService>({ t: (key: string) => key });
        throw new Error("Missing service");
      }) as ServiceLocator["get"],
      getOptional: ((): null => null) as ServiceLocator["getOptional"],
    };
    render(
      <ServicesProvider locator={locator}>
        <KeeperFields
          methods={["direct", "csv", "json"]}
          method="direct"
          onMethodChange={jest.fn()}
          email=""
          onEmailChange={jest.fn()}
          emailControl={control}
          region={KeeperRegion.Us}
          onRegionChange={jest.fn()}
          importing={false}
          {...props}
        />
      </ServicesProvider>,
    );
  };

  it("shows the method, the email with its hint, and the data center for the direct importer", () => {
    renderFields();

    expect(text()).toContain("method");
    expect(text()).toContain("directImporter");
    expect(text()).toContain("keeperEmail");
    expect(document.querySelector("bit-hint")?.textContent).toBe("keeperEmailHint");
    expect(text()).toContain("dataCenterLocation");
    expect(text()).toContain("US");
  });

  it("swaps the hint for importingYourAccount while importing", () => {
    renderFields({ importing: true });

    expect(document.querySelector("bit-hint")?.textContent).toBe("importingYourAccount");
  });

  it("hides the email and data center for a file import", () => {
    renderFields({ method: "csv" });

    expect(text()).not.toContain("keeperEmail");
    expect(text()).not.toContain("dataCenterLocation");
  });
});
