import { act, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { SessionTimeoutTypeService } from "@bitwarden/common/key-management/session-timeout/abstractions/session-timeout-type.service";
import type { MaximumSessionTimeoutPolicyData } from "@bitwarden/common/key-management/session-timeout/types/maximum-session-timeout-policy.type";
import {
  VaultTimeout,
  VaultTimeoutAction,
  VaultTimeoutOption,
  VaultTimeoutSettingsService,
  VaultTimeoutStringType,
} from "@bitwarden/common/key-management/vault-timeout";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { UserId } from "@bitwarden/common/types/guid";
import { ClientType } from "@bitwarden/client-type";
import { SessionTimeoutSettingsComponentService } from "@bitwarden/key-management-ui";
import { LogService } from "@bitwarden/logging";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { WebSessionTimeoutTypeService } from "../../app/key-management/session-timeout/services/web-session-timeout-type.service";

import {
  policyTimeoutMessage,
  SessionTimeoutFormModel,
  SessionTimeoutPage,
} from "./session-timeout";

const USER = "user-1" as UserId;
const OPTIONS: VaultTimeoutOption[] = [
  { name: "oneMinute", value: 1 },
  { name: "fiveMinutes", value: 5 },
  { name: "fifteenMinutes", value: 15 },
  { name: "sessionTimeoutOnRestart", value: VaultTimeoutStringType.OnRestart },
  { name: "never", value: VaultTimeoutStringType.Never },
  { name: "custom", value: VaultTimeoutStringType.Custom },
];

const t = (key: string, ...args: unknown[]) =>
  [key, ...args.filter((a) => a != null && a !== "")].join(":");

function services({
  timeout = 15 as VaultTimeout,
  action = VaultTimeoutAction.Lock,
  actions = [VaultTimeoutAction.Lock, VaultTimeoutAction.LogOut],
  confirm = true,
  suppressed = false,
} = {}) {
  const timeout$ = new BehaviorSubject<VaultTimeout>(timeout);
  const action$ = new BehaviorSubject(action);
  const actions$ = new BehaviorSubject(actions);
  const suppressed$ = new BehaviorSubject(suppressed);
  const vaultTimeoutSettings = {
    getVaultTimeoutByUserId$: jest.fn(() => timeout$),
    getVaultTimeoutActionByUserId$: jest.fn(() => action$),
    availableVaultTimeoutActions$: jest.fn(() => actions$),
    isVaultTimeoutSuppressed$: jest.fn(() => suppressed$),
    setVaultTimeoutOptions: jest.fn().mockResolvedValue(undefined),
  };
  const componentService = {
    onTimeoutSave: jest.fn(),
    policyFilteredTimeoutOptions$: jest.fn(() => of(OPTIONS)),
  };
  const dialogs = { openSimpleDialog: jest.fn().mockResolvedValue(confirm) };
  const toasts = { showToast: jest.fn() };
  const i18n = { t };
  const log = { debug: jest.fn() };
  return {
    timeout$,
    action$,
    actions$,
    suppressed$,
    vaultTimeoutSettings,
    componentService,
    dialogs,
    toasts,
    i18n,
    log,
  };
}

type Svc = ReturnType<typeof services>;

async function startModel(svc: Svc, policyAction$ = new BehaviorSubject<string | null>(null)) {
  const model = new SessionTimeoutFormModel(svc as never);
  const stop = await model.start(USER, policyAction$, new BehaviorSubject<void>(undefined));
  model.inputCreated(OPTIONS);
  return { model, stop, policyAction$ };
}

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });

describe("SessionTimeoutFormModel", () => {
  it("initializes timeout and action from the service", async () => {
    const svc = services({ timeout: 5, action: VaultTimeoutAction.LogOut });
    const { model } = await startModel(svc);
    expect(model.timeout).toBe(5);
    expect(model.vaultTimeout).toBe(5);
    expect(model.timeoutAction).toBe(VaultTimeoutAction.LogOut);
    expect(model.availableActions).toEqual([VaultTimeoutAction.Lock, VaultTimeoutAction.LogOut]);
    expect(svc.vaultTimeoutSettings.setVaultTimeoutOptions).not.toHaveBeenCalled();
  });

  it("shows a value that matches no option as custom hours and minutes", async () => {
    const { model } = await startModel(services({ timeout: 125 }));
    expect(model.isCustomTimeoutType).toBe(true);
    expect(model.hours.value).toBe(2);
    expect(model.minutes.value).toBe(5);
  });

  it("disables the action when a policy sets it, or only one action exists", async () => {
    const svc = services();
    const { model, policyAction$ } = await startModel(svc);
    expect(model.actionDisabled).toBe(false);
    act(() => policyAction$.next("logOut"));
    expect(model.actionDisabled).toBe(true);
    act(() => policyAction$.next(null));
    act(() => svc.actions$.next([VaultTimeoutAction.Lock]));
    expect(model.actionDisabled).toBe(true);
  });

  it("disables the whole form while suppressed", async () => {
    const svc = services({ suppressed: true });
    const { model } = await startModel(svc);
    expect(model.formDisabled).toBe(true);
    act(() => svc.suppressed$.next(false));
    expect(model.formDisabled).toBe(false);
  });

  it("saves a selected preset with the stored action and calls onTimeoutSave", async () => {
    const svc = services();
    const { model } = await startModel(svc);
    model.selectTimeout(5);
    await flush();
    expect(svc.vaultTimeoutSettings.setVaultTimeoutOptions).toHaveBeenCalledWith(
      USER,
      5,
      VaultTimeoutAction.Lock,
    );
    expect(svc.componentService.onTimeoutSave).toHaveBeenCalledWith(5);
  });

  it("does not save the same value twice in a row", async () => {
    const svc = services();
    const { model } = await startModel(svc);
    model.selectTimeout(15);
    await flush();
    expect(svc.vaultTimeoutSettings.setVaultTimeoutOptions).not.toHaveBeenCalled();
  });

  it("seeds custom fields from the last preset and marks them touched", async () => {
    const { model } = await startModel(services());
    model.selectTimeout(5);
    expect(model.hours).toEqual({ value: 0, touched: true });
    expect(model.minutes).toEqual({ value: 5, touched: true });
    model.selectTimeout(VaultTimeoutStringType.OnRestart);
    expect(model.hours.value).toBe(8);
    expect(model.minutes.value).toBe(0);
    model.selectTimeout(VaultTimeoutStringType.Custom);
    expect(model.hours.value).toBe(8);
  });

  it("saves each valid custom keystroke and skips invalid custom values", async () => {
    const svc = services();
    const { model } = await startModel(svc);
    model.selectTimeout(VaultTimeoutStringType.Custom); // 15 → 0h15m, same value, no save
    model.setCustomField("minutes", "30");
    await flush();
    expect(svc.vaultTimeoutSettings.setVaultTimeoutOptions).toHaveBeenLastCalledWith(
      USER,
      30,
      VaultTimeoutAction.Lock,
    );
    svc.vaultTimeoutSettings.setVaultTimeoutOptions.mockClear();
    model.setCustomField("minutes", "60"); // max 59: not reported
    model.setCustomField("minutes", ""); // required: not reported
    model.setCustomField("minutes", "0"); // 0 total: reported, rejected by the validator
    await flush();
    expect(model.formErrors()).toEqual({ minTimeoutError: true });
    expect(svc.vaultTimeoutSettings.setVaultTimeoutOptions).not.toHaveBeenCalled();
  });

  it("flags a custom value above a custom-type policy and does not save it", async () => {
    const svc = services();
    const { model } = await startModel(svc);
    model.setPolicyData({ type: "custom", minutes: 90 } as MaximumSessionTimeoutPolicyData);
    model.selectTimeout(VaultTimeoutStringType.Custom);
    model.setCustomField("hours", "2");
    await flush();
    expect(model.exceedsPolicyMaximumTimeout).toBe(true);
    expect(model.formErrors()).toEqual({ maxTimeoutError: true });
    expect(model.maxPolicyHours).toBe(1);
    expect(model.maxPolicyMinutes).toBe(30);
    expect(svc.vaultTimeoutSettings.setVaultTimeoutOptions).not.toHaveBeenCalled();
    model.setCustomField("hours", "1");
    expect(model.exceedsPolicyMaximumTimeout).toBe(false);
  });

  it("only applies the policy maximum to custom-type policies", async () => {
    const { model } = await startModel(services({ timeout: 125 }));
    model.setPolicyData({ type: "never", minutes: 30 } as MaximumSessionTimeoutPolicyData);
    expect(model.exceedsPolicyMaximumTimeout).toBe(false);
  });

  it("reports no validation errors while the form is disabled", async () => {
    const svc = services({ timeout: 125 });
    const { model } = await startModel(svc);
    model.setPolicyData({ type: "custom", minutes: 60 } as MaximumSessionTimeoutPolicyData);
    expect(model.formErrors()).toEqual({ maxTimeoutError: true });
    act(() => svc.suppressed$.next(true));
    expect(model.formErrors()).toBeNull();
  });

  it("keeps an in-progress custom edit when new options arrive", async () => {
    const { model } = await startModel(services());
    model.selectTimeout(VaultTimeoutStringType.Custom);
    model.setCustomField("minutes", "");
    model.setOptions([...OPTIONS]);
    expect(model.isCustomTimeoutType).toBe(true);
    expect(model.minutes.value).toBeNull();
  });

  it("confirms Never and saves it when accepted", async () => {
    const svc = services();
    const { model } = await startModel(svc);
    model.selectTimeout(VaultTimeoutStringType.Never);
    await flush();
    expect(svc.dialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "warning" },
      content: { key: "neverLockWarning" },
      type: "warning",
    });
    expect(svc.vaultTimeoutSettings.setVaultTimeoutOptions).toHaveBeenCalledWith(
      USER,
      VaultTimeoutStringType.Never,
      VaultTimeoutAction.Lock,
    );
  });

  it("reverts to the previous value when Never is declined (which saves it again)", async () => {
    const svc = services({ confirm: false });
    const { model } = await startModel(svc);
    model.selectTimeout(VaultTimeoutStringType.Never);
    await flush();
    expect(model.timeout).toBe(15);
    expect(model.vaultTimeout).toBe(15);
    expect(svc.vaultTimeoutSettings.setVaultTimeoutOptions).toHaveBeenCalledTimes(1);
    expect(svc.vaultTimeoutSettings.setVaultTimeoutOptions).toHaveBeenCalledWith(
      USER,
      15,
      VaultTimeoutAction.Lock,
    );
  });

  it("syncs a new stored timeout into the form, and re-saves it", async () => {
    const svc = services();
    const { model } = await startModel(svc);
    act(() => svc.timeout$.next(5));
    await flush();
    expect(model.timeout).toBe(5);
    expect(model.vaultTimeout).toBe(5);
    expect(svc.vaultTimeoutSettings.setVaultTimeoutOptions).toHaveBeenCalledWith(
      USER,
      5,
      VaultTimeoutAction.Lock,
    );
  });

  it("does not sync when the stored timeout is unchanged", async () => {
    const svc = services();
    const { model } = await startModel(svc);
    act(() => svc.timeout$.next(15));
    await flush();
    expect(model.timeout).toBe(15);
    expect(svc.vaultTimeoutSettings.setVaultTimeoutOptions).not.toHaveBeenCalled();
  });

  it("saves the action with the current timeout", async () => {
    const svc = services();
    const { model } = await startModel(svc);
    model.selectTimeoutAction(VaultTimeoutAction.Lock);
    await flush();
    expect(svc.dialogs.openSimpleDialog).not.toHaveBeenCalled();
    expect(svc.vaultTimeoutSettings.setVaultTimeoutOptions).toHaveBeenCalledWith(
      USER,
      15,
      VaultTimeoutAction.Lock,
    );
  });

  it("confirms Log out, and falls back to Lock when declined", async () => {
    const svc = services({ confirm: false });
    const { model } = await startModel(svc);
    model.selectTimeoutAction(VaultTimeoutAction.LogOut);
    await flush();
    expect(svc.dialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: { key: "vaultTimeoutLogOutConfirmationTitle" },
      content: { key: "vaultTimeoutLogOutConfirmation" },
      type: "warning",
    });
    expect(model.timeoutAction).toBe(VaultTimeoutAction.Lock);
    expect(svc.vaultTimeoutSettings.setVaultTimeoutOptions).not.toHaveBeenCalled();
  });
});

describe("policyTimeoutMessage", () => {
  const web = new WebSessionTimeoutTypeService({ isDev: () => false } as never);
  const msg = (data: Partial<MaximumSessionTimeoutPolicyData>) =>
    policyTimeoutMessage(data as MaximumSessionTimeoutPolicyData, web, t);

  it("formats each policy type as the Angular input did", async () => {
    expect(await msg({ type: "custom", minutes: 90 })).toBe(
      "sessionTimeoutSettingsPolicySetMaximumTimeoutToHoursMinutes:1:30",
    );
    // web promotes immediately to one minute, and on-system-lock and never to on-restart
    expect(await msg({ type: "immediately" })).toBe(
      "sessionTimeoutSettingsPolicySetMaximumTimeoutToHoursMinutes:0:1",
    );
    expect(await msg({ type: "onSystemLock" })).toBe(
      "sessionTimeoutSettingsPolicySetDefaultTimeoutToOnRestart",
    );
    expect(await msg({ type: "onAppRestart" })).toBe(
      "sessionTimeoutSettingsPolicySetDefaultTimeoutToOnRestart",
    );
    expect(await msg({ type: "never" })).toBe(
      "sessionTimeoutSettingsPolicySetDefaultTimeoutToOnRestart",
    );
  });

  it("returns null for never when Never stays available", async () => {
    const dev = new WebSessionTimeoutTypeService({ isDev: () => true } as never);
    expect(
      await policyTimeoutMessage({ type: "never" } as MaximumSessionTimeoutPolicyData, dev, t),
    ).toBeNull();
  });
});

describe("SessionTimeoutPage", () => {
  function renderPage(svc: Svc, policies$ = new BehaviorSubject<unknown[]>([])) {
    const map = new Map<unknown, unknown>([
      [I18nService, { t, locale$: of("en-US"), translationLocale: "en-US" }],
      [AccountService, { activeAccount$: of({ id: USER }) }],
      [PolicyService, { policiesByType$: () => policies$ }],
      [PlatformUtilsService, { getClientType: () => ClientType.Web }],
      [VaultTimeoutSettingsService, svc.vaultTimeoutSettings],
      [SessionTimeoutSettingsComponentService, svc.componentService],
      [
        SessionTimeoutTypeService,
        new WebSessionTimeoutTypeService({ isDev: () => false } as never),
      ],
      [DialogService, svc.dialogs],
      [ToastService, svc.toasts],
      [LogService, svc.log],
    ]);
    const locator: ServiceLocator = {
      get: <T,>(token: abstract new (...args: never[]) => T) => {
        if (!map.has(token)) throw new Error(`Missing test service: ${String(token)}`);
        return map.get(token) as T;
      },
      getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
        (map.get(token) ?? null) as T | null,
    };
    render(
      createElement(
        ServicesProvider,
        { locator },
        createElement(
          NavigationProvider,
          {
            navigation: {
              navigate: jest.fn(),
              params$: new Subject(),
              queryParams$: new Subject(),
            },
          },
          createElement(SessionTimeoutPage),
        ),
      ),
    );
  }

  it("renders the heading, timeout select and action select", async () => {
    renderPage(services());
    expect(screen.getByText("sessionTimeoutHeader")).toBeTruthy();
    expect(await screen.findByText("vaultTimeout1")).toBeTruthy();
    expect(screen.getByText("sessionTimeoutSettingsAction")).toBeTruthy();
  });

  it("shows the managed-by-organization hint when a policy sets the action", async () => {
    renderPage(
      services(),
      new BehaviorSubject<unknown[]>([
        { enabled: true, data: { type: "custom", minutes: 90, action: "lock" } },
      ]),
    );
    expect(await screen.findByText("sessionTimeoutSettingsManagedByOrganization")).toBeTruthy();
    expect(
      await screen.findByText("sessionTimeoutSettingsPolicySetMaximumTimeoutToHoursMinutes:1:30"),
    ).toBeTruthy();
  });

  it("shows the suppressed hint over the others", async () => {
    renderPage(services({ suppressed: true }));
    expect(await screen.findByText("sessionTimeoutSuppressedByConnectedDevice")).toBeTruthy();
  });

  it("shows custom hour and minute fields for a non-preset value", async () => {
    renderPage(services({ timeout: 125 }));
    await waitFor(() => expect(screen.getByDisplayValue("2")).toBeTruthy());
    expect(screen.getByDisplayValue("5")).toBeTruthy();
  });
});
