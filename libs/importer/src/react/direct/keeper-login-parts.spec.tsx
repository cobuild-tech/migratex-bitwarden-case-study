import { act, fireEvent, render } from "@testing-library/react";
import { mock } from "jest-mock-extended";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import {
  KeeperInlineAuthUi,
  KeeperInlineScreen,
} from "../../components/import-controls/direct/keeper/keeper-inline-auth-ui";
import {
  DeviceApprovalChannel,
  DnaMethod,
  DuoMethod,
  TwoFactorMethod,
  Ui,
} from "../../importers/keeper/access";

import { DirectImport } from "./use-direct-import";
import { DirectImportPanel, KeeperLogin } from "./direct-import-view";
import { createHarness, Harness } from "./direct-import.spec-harness";

/** Ports of the specs for the Angular login card's parts: `importer-controls-direct` (intro),
 *  `importer-controls-keeper-code-field`, `-method-picker` and `-waiting`. In React they are parts of
 *  `KeeperLogin`/`DirectImportPanel`, so each is rendered through them with the prompt that shows it. */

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

function fakeUi() {
  let answerer: (() => void) | undefined;
  const ui = {
    submit: jest.fn(),
    resend: jest.fn(),
    registerAnswerer: (next: (() => void) | undefined) => {
      answerer = next;
    },
  };
  return { ui, answer: () => act(() => answerer?.()) };
}

function renderLogin(stage: KeeperInlineScreen, busy = false) {
  const { ui, answer } = fakeUi();
  const view = render(
    <ServicesProvider locator={locator}>
      <KeeperLogin ui={ui as unknown as KeeperInlineAuthUi} stage={stage} busy={busy} />
    </ServicesProvider>,
  );
  const rerender = (next: KeeperInlineScreen, nextBusy = busy) =>
    view.rerender(
      <ServicesProvider locator={locator}>
        <KeeperLogin ui={ui as unknown as KeeperInlineAuthUi} stage={next} busy={nextBusy} />
      </ServicesProvider>,
    );
  return { ui, answer, view, rerender };
}

describe("React DirectImportPanel: intro", () => {
  const text = () => document.body.textContent ?? "";
  const tiles = () => Array.from(document.querySelectorAll<HTMLElement>("bit-icon-tile"));
  const rows = () => tiles().map((tile) => tile.parentElement as HTMLElement);

  beforeEach(() => {
    const direct = {
      step: "intro",
      keeperStage: { kind: "idle" },
      lastPassStage: { kind: "idle" },
      isLastPass: false,
    } as unknown as DirectImport;
    render(
      <ServicesProvider locator={locator}>
        <DirectImportPanel direct={direct} importType="keeper" vendorName="Keeper" />
      </ServicesProvider>,
    );
  });

  it("shows each value prop with an icon tile, not a bare icon", () => {
    expect(rows()).toHaveLength(3);
    for (const row of rows()) {
      expect(row.children[0].tagName.toLowerCase()).toBe("bit-icon-tile");
    }
    const icons = tiles().map(
      (tile) =>
        ["bwi-lock", "bwi-eye", "bwi-download"].find((icon) => tile.querySelector(`.${icon}`)) ??
        null,
    );
    expect(icons).toEqual(["bwi-lock", "bwi-eye", "bwi-download"]);
  });

  it("uses the base tile size", () => {
    for (const tile of tiles()) {
      // The CL's `base` size: a 32px tile.
      expect(tile.querySelector(".tw-size-8, [class*='tw-size-8']") ?? tile).toBeTruthy();
      expect(tile.outerHTML).toContain("tw-size-8");
    }
  });

  it("centers the tile on a 44px row, with 16px between the rows", () => {
    for (const row of rows()) {
      expect(row.classList).toContain("tw-items-center");
      expect(row.classList).toContain("tw-min-h-11");
      expect(row.classList).toContain("tw-gap-4");
    }
    const column = rows()[0].parentElement as HTMLElement;
    expect(column.classList).toContain("tw-flex-col");
    expect(column.classList).toContain("tw-gap-4");
  });

  it("zeroes the margins under a value prop's heading and text explicitly", () => {
    for (const row of rows()) {
      expect((row.querySelector("h3") as HTMLElement).classList).toContain("tw-mb-0");
      expect((row.querySelector("p") as HTMLElement).classList).toContain("tw-mb-0");
    }
  });

  it("keeps 16px between the subtitle and the first value prop explicitly", () => {
    const subtitle = document.querySelector("h2 + p") as HTMLElement;
    expect(subtitle.classList).toContain("tw-mb-4");
  });

  it("uses the product-approved wording for the first two value props", () => {
    expect(text()).toContain("importDataSecureByDesignTitleV2");
    expect(text()).toContain("importDataSecureByDesignBodyV2");
    expect(text()).toContain("importDataLoginInfoTitleV2");
    expect(text()).toContain("importDataLoginInfoBodyV2");
    expect(text()).not.toContain("importDataSecureByDesignTitle ");
    expect(text()).not.toContain("importDataLoginInfoTitle ");
  });

  it("words the third value prop as the automatic transfer", () => {
    expect(text()).toContain("importDataAutomaticTransferTitle");
    expect(text()).toContain("importDataAutomaticTransferBody");
    expect(text()).not.toContain("importDataEverythingTransfers");
  });
});

describe("React KeeperLogin: code field", () => {
  const input = () =>
    document.getElementById("importer-controls_input_keeper-code") as HTMLInputElement;
  const resendLink = () => document.getElementById("importer-controls_button_keeper-resend-code");
  const smsCode = (canResend: boolean): KeeperInlineScreen =>
    ({
      kind: "twoFactorCode",
      method: TwoFactorMethod.Sms,
      needsInput: true,
      canResend,
      hidden: false,
      previousCodeRejected: false,
    }) as KeeperInlineScreen;

  it("binds the card's keeperCode control", () => {
    const { ui, answer } = renderLogin(smsCode(true));

    fireEvent.change(input(), { target: { value: "123456" } });
    answer();

    expect(input().value).toBe("123456");
    expect(ui.submit).toHaveBeenCalledWith("123456");
  });

  it("offers Resend only when the prompt allows it", () => {
    const { rerender } = renderLogin(smsCode(true));
    expect(resendLink()).not.toBeNull();

    rerender(smsCode(false));

    expect(resendLink()).toBeNull();
  });

  it("tells the card to resend, without taking focus from the field", () => {
    const { ui } = renderLogin(smsCode(true));

    const mousedown = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    resendLink()!.dispatchEvent(mousedown);
    fireEvent.click(resendLink()!);

    expect(mousedown.defaultPrevented).toBe(true);
    expect(ui.resend).toHaveBeenCalledTimes(1);
  });

  it("shows the card's required error on the field once it is touched", () => {
    renderLogin(smsCode(true));

    fireEvent.blur(input());

    expect(document.body.textContent).toContain("verificationCodeRequired");
  });
});

describe("React KeeperLogin: method picker", () => {
  const radio = (method: number) =>
    document.getElementById(
      `importer-controls_radio_keeper-two-factor-${method}-input`,
    ) as HTMLInputElement;
  const picker = {
    kind: "selectTwoFactor",
    methods: [TwoFactorMethod.Totp, TwoFactorMethod.Sms, TwoFactorMethod.Duo],
  } as KeeperInlineScreen;

  it("draws one radio per method with the id prefix followed by the method", () => {
    renderLogin(picker);

    expect(
      [TwoFactorMethod.Totp, TwoFactorMethod.Sms, TwoFactorMethod.Duo].map(
        (method) => radio(method) != null,
      ),
    ).toEqual([true, true, true]);
    expect(document.body.textContent).toContain("selectTwoFactorMethod");
    expect(document.body.textContent).toContain("authenticatorAppTotp");
    expect(document.body.textContent).toContain("duoSecurity");
  });

  it("shows the card's control value as the chosen radio", () => {
    renderLogin(picker);

    // The card preselects the first method, as the legacy dialog did.
    expect(radio(TwoFactorMethod.Totp).checked).toBe(true);
    expect(radio(TwoFactorMethod.Sms).checked).toBe(false);
  });

  it("writes the user's choice back to the card's control", () => {
    const { ui, answer } = renderLogin(picker);

    fireEvent.click(radio(TwoFactorMethod.Duo));
    answer();

    expect(ui.submit).toHaveBeenCalledWith(TwoFactorMethod.Duo);
  });

  it("locks the radios while the card's control is disabled", () => {
    renderLogin(picker, true);

    expect(radio(TwoFactorMethod.Totp).disabled).toBe(true);
    expect(radio(TwoFactorMethod.Duo).disabled).toBe(true);
  });
});

describe("React KeeperLogin: waiting", () => {
  const status = () => document.querySelector("[role=status]") as HTMLElement;
  const paragraphs = () =>
    Array.from(status().querySelectorAll("p")).map((p) => (p as HTMLElement).textContent);

  it("shows a spinner with the title and the body", () => {
    renderLogin({ kind: "approvalCode", variant: "push" } as KeeperInlineScreen);

    expect(status().querySelector("bit-spinner")).not.toBeNull();
    expect(paragraphs()).toEqual(["keeperPushSent", "keeperLoginPushSentDesc"]);
  });

  it("is a status region that can take focus, so the card can move focus onto it", () => {
    renderLogin({ kind: "approvalCode", variant: "push" } as KeeperInlineScreen);

    expect(status().getAttribute("tabindex")).toBe("-1");
  });

  // Every prompt the React card shows passes both keys (as every Angular caller does); the Duo push
  // wait is the one closest to a single-message wait, and it still renders exactly two lines.
  it("leaves out a title or body that isn't given", () => {
    renderLogin({ kind: "duoPush" } as KeeperInlineScreen);

    expect(paragraphs()).toEqual(["duoVerification", "duoPushWaiting"]);
    expect(paragraphs()).not.toContain("");
  });

  it("does not put a native title attribute on the host", () => {
    renderLogin({ kind: "approvalCode", variant: "push" } as KeeperInlineScreen);

    expect(status().hasAttribute("title")).toBe(false);
  });
});

/** The Angular `keeper-ui-parity.spec.ts` compares the shared `KeeperInlineAuthUi` (reused as is
 *  by React, and still covered by that spec) with the legacy dialog. What React adds is the
 *  rendering, so every Ui prompt is shown here in the real card and answered through Continue. */
describe("React card: every Keeper Ui prompt renders and answers through Continue", () => {
  let h: Harness;
  const prompts: Array<
    [string, (ui: Ui) => Promise<unknown>, string, (() => Promise<void>) | null, unknown]
  > = [
    [
      "selectApprovalMethod",
      (ui) =>
        ui.selectApprovalMethod([DeviceApprovalChannel.Email, DeviceApprovalChannel.KeeperPush]),
      "keeperLoginApprovalMethod",
      null,
      DeviceApprovalChannel.Email,
    ],
    [
      "selectTwoFactorMethod",
      (ui) => ui.selectTwoFactorMethod([TwoFactorMethod.Totp, TwoFactorMethod.Sms]),
      "selectTwoFactorMethod",
      null,
      TwoFactorMethod.Totp,
    ],
    [
      "selectDuoMethod",
      (ui) => ui.selectDuoMethod([DuoMethod.Push, DuoMethod.Passcode], "+1 555 0100"),
      "duoVerification",
      null,
      DuoMethod.Push,
    ],
    [
      "selectDnaMethod",
      (ui) => ui.selectDnaMethod([DnaMethod.Push, DnaMethod.Code]),
      "keeperDnaVerification",
      null,
      DnaMethod.Push,
    ],
    [
      "provideTwoFactorCode",
      (ui) => ui.provideTwoFactorCode(TwoFactorMethod.Totp),
      "keeperLoginAuthenticatorDesc",
      () => h.type("importer-controls_input_keeper-code", "111111"),
      "111111",
    ],
    [
      "provideApprovalCode",
      (ui) => ui.provideApprovalCode(DeviceApprovalChannel.Email),
      "keeperLoginEmailCodeDesc",
      () => h.type("importer-controls_input_keeper-code", "222222"),
      "222222",
    ],
    [
      "promptForPassword",
      (ui) => ui.promptForPassword(),
      "keeperLoginPasswordDesc",
      () => h.type("importer-controls_input_keeper-password", "pw"),
      "pw",
    ],
    [
      "ssoLogin",
      (ui) => ui.ssoLogin("https://keepersecurity.com/sso"),
      "keeperSsoDesc",
      () => h.type("importer-controls_input_keeper-sso-token", "token"),
      "token",
    ],
  ];

  beforeEach(() => {
    h = createHarness("keeper");
  });

  it.each(prompts)("%s", async (_name, call, shows, fill, expected) => {
    let answer: unknown;
    await h.mount();
    await h.continueFromIntro();
    await h.type("importer-controls_input_keeper-email", "user@example.com");
    h.keeperService.handleImport.mockImplementation(async (_email, _region, ui) => {
      answer = await call(ui);
      return { result: h.result, errors: [] };
    });
    await h.submit();

    expect(h.text()).toContain(shows);
    await fill?.();
    await h.submit();

    expect(answer).toEqual(expected);
  });

  it.each([
    ["waitForDuoPush", (ui: Ui) => ui.waitForDuoPush(DuoMethod.Push), "duoPushWaiting"],
    ["waitForDnaPush", (ui: Ui) => ui.waitForDnaPush(), "keeperLoginDnaSentDesc"],
  ])("%s shows its wait with Continue disabled", async (_name, call, shows) => {
    await h.mount();
    await h.continueFromIntro();
    await h.type("importer-controls_input_keeper-email", "user@example.com");
    h.keeperService.handleImport.mockImplementation(async (_email, _region, ui) => {
      await call(ui);
      return { result: h.result, errors: [] };
    });
    await h.submit();

    expect(h.text()).toContain(shows);
    expect(document.querySelector("[role=status]")).not.toBeNull();
    expect(h.continueDisabled()).toBe(true);
  });
});
