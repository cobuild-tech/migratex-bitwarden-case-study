import { ChangeEvent, useEffect, useRef, useMemo, useState, useSyncExternalStore } from "react";
import { BehaviorSubject, filter, firstValueFrom, map, Observable, switchMap } from "rxjs";

import { ClientType } from "@bitwarden/client-type";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { getFirstPolicy } from "@bitwarden/common/admin-console/services/policy/default-policy.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { SessionTimeoutTypeService } from "@bitwarden/common/key-management/session-timeout/abstractions/session-timeout-type.service";
import type { MaximumSessionTimeoutPolicyData } from "@bitwarden/common/key-management/session-timeout/types/maximum-session-timeout-policy.type";
import {
  isVaultTimeoutTypeNumeric,
  VaultTimeout,
  VaultTimeoutAction,
  VaultTimeoutNumberType,
  VaultTimeoutOption,
  VaultTimeoutSettingsService,
  VaultTimeoutStringType,
} from "@bitwarden/common/key-management/vault-timeout";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SessionTimeoutSettingsComponentService } from "@bitwarden/key-management-ui/session-timeout/services/session-timeout-settings-component.service";
import { LogService } from "@bitwarden/logging";
import {
  ControlState,
  DialogService,
  FormField,
  Hint,
  Input,
  Select,
  SelectOption,
  ToastService,
  ValidationErrors,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { SessionTimeoutFormModel } from "./session-timeout-form-model";

export { SessionTimeoutFormModel };

function useModelVersion(model: SessionTimeoutFormModel) {
  useSyncExternalStore(model.subscribe, model.getVersion);
}

function fieldState(errors: ValidationErrors | null, touched: boolean, disabled: boolean) {
  return {
    status: disabled ? "DISABLED" : errors ? "INVALID" : "VALID",
    touched,
    dirty: false,
    errors,
    required: true,
    requiredTrue: false,
  } satisfies ControlState;
}

/** React port of `bit-session-timeout-input` (web only; libs keeps the Angular one). */
export function SessionTimeoutInput({
  model,
  availableTimeoutOptions,
}: {
  model: SessionTimeoutFormModel;
  availableTimeoutOptions: VaultTimeoutOption[];
}) {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const policies = useService(PolicyService);
  const typeService = useService(SessionTimeoutTypeService);
  useModelVersion(model);
  // Created once with the first options, as `@if (options$ | async; as options)` keeps one input.
  const availableTimeoutOptionsRef = useRef(availableTimeoutOptions);

  useEffect(() => {
    model.inputCreated(availableTimeoutOptionsRef.current);
    return () => model.inputDestroyed();
  }, [model]);

  useEffect(() => {
    model.setOptions(availableTimeoutOptions);
  }, [model, availableTimeoutOptions]);

  const policyData$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => policies.policiesByType$(PolicyType.MaximumVaultTimeout, userId)),
        getFirstPolicy,
        filter((policy) => policy != null),
        map((policy) => policy.data as MaximumSessionTimeoutPolicyData),
      ),
    [accounts, policies],
  );

  useEffect(() => model.watchPolicy(policyData$), [policyData$, model]);

  const policyTimeoutMessage$ = useMemo(
    () => policyData$.pipe(switchMap((data) => policyTimeoutMessage(data, typeService, t))),
    [policyData$, typeService, t],
  );
  const policyMessage = useObservable<string | null>(policyTimeoutMessage$, null);

  const disabled = model.formDisabled;
  const hasMaxError = model.formErrors()?.maxTimeoutError === true;

  return (
    <div className="tw-mb-4">
      <FormField label={t("vaultTimeout1")} disableMargin={!model.isCustomTimeoutType}>
        <Select<VaultTimeout>
          value={model.vaultTimeout}
          disabled={disabled}
          onChange={(value) => model.selectTimeout(value ?? null)}
        >
          {availableTimeoutOptions.map((option) => (
            <SelectOption key={String(option.value)} value={option.value} label={t(option.name)} />
          ))}
        </Select>
      </FormField>
      {model.isCustomTimeoutType && (
        <div className="tw-grid tw-grid-cols-12 tw-gap-4">
          <FormField
            className="tw-col-span-6"
            disableMargin
            label={t("hours")}
            control={fieldState(model.hoursErrors(), model.hours.touched, disabled)}
          >
            <Input
              type="number"
              min="0"
              value={model.hours.value ?? ""}
              disabled={disabled}
              aria-describedby="session-timeout-maximum-error"
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                model.setCustomField("hours", event.currentTarget.value)
              }
              onBlur={() => model.touchCustomField("hours")}
            />
          </FormField>
          <FormField
            className="tw-col-span-6 tw-self-start"
            disableMargin
            label={t("minutes")}
            control={fieldState(model.minutesErrors(), model.minutes.touched, disabled)}
          >
            <Input
              type="number"
              min={model.customMinutesMin}
              max="59"
              value={model.minutes.value ?? ""}
              disabled={disabled}
              aria-describedby="session-timeout-maximum-error"
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                model.setCustomField("minutes", event.currentTarget.value)
              }
              onBlur={() => model.touchCustomField("minutes")}
            />
          </FormField>
        </div>
      )}
      {hasMaxError ? (
        <div className="tw-mt-1 tw-text-danger tw-text-xs" id="session-timeout-maximum-error">
          <i className="bwi bwi-error" aria-hidden="true"></i>{" "}
          {t(
            "sessionTimeoutSettingsPolicyMaximumError",
            model.maxPolicyHours,
            model.maxPolicyMinutes,
          )}
        </div>
      ) : model.policyData != null && policyMessage != null ? (
        <Hint className="tw-mb-1" id="session-timeout-maximum-error">
          {policyMessage}
        </Hint>
      ) : null}
    </div>
  );
}

/** `getPolicyTimeoutMessage` + `getPolicyAppliedTimeout` of the Angular input. */
export async function policyTimeoutMessage(
  policyData: MaximumSessionTimeoutPolicyData,
  typeService: SessionTimeoutTypeService,
  t: (key: string, p1?: string | number, p2?: string | number) => string,
): Promise<string | null> {
  let timeout: VaultTimeout | null;
  switch (policyData.type) {
    case "immediately":
      timeout = await typeService.getOrPromoteToAvailable(VaultTimeoutNumberType.Immediately);
      break;
    case "onSystemLock":
      timeout = await typeService.getOrPromoteToAvailable(VaultTimeoutStringType.OnLocked);
      break;
    case "onAppRestart":
      timeout = VaultTimeoutStringType.OnRestart;
      break;
    case "never": {
      const promoted = await typeService.getOrPromoteToAvailable(VaultTimeoutStringType.Never);
      // Don't display the message when the policy doesn't change the available options.
      timeout = promoted == VaultTimeoutStringType.Never ? null : promoted;
      break;
    }
    case "custom":
    default:
      timeout = policyData.minutes;
  }

  switch (timeout) {
    case null:
      return null;
    case VaultTimeoutNumberType.Immediately:
      return t("sessionTimeoutSettingsPolicySetDefaultTimeoutToImmediately");
    case VaultTimeoutStringType.OnLocked:
      return t("sessionTimeoutSettingsPolicySetDefaultTimeoutToOnLocked");
    case VaultTimeoutStringType.OnRestart:
      return t("sessionTimeoutSettingsPolicySetDefaultTimeoutToOnRestart");
    default:
      if (isVaultTimeoutTypeNumeric(timeout)) {
        const hours = Math.floor((timeout as number) / 60);
        const minutes = (timeout as number) % 60;
        return t("sessionTimeoutSettingsPolicySetMaximumTimeoutToHoursMinutes", hours, minutes);
      }
      throw new Error("Invalid timeout parameter");
  }
}

/** React port of `bit-session-timeout-settings` (web only; libs keeps the Angular one). */
export function SessionTimeoutSettings({
  refreshTimeoutActionSettings,
}: {
  refreshTimeoutActionSettings?: Observable<void>;
}) {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const policies = useService(PolicyService);
  const platformUtils = useService(PlatformUtilsService);
  const vaultTimeoutSettings = useService(VaultTimeoutSettingsService);
  const componentService = useService(SessionTimeoutSettingsComponentService);
  const dialogs = useService(DialogService);
  const toasts = useService(ToastService);
  const i18n = useService(I18nService);
  const log = useService(LogService);

  const [model] = useState(
    () =>
      new SessionTimeoutFormModel({
        vaultTimeoutSettings,
        componentService,
        dialogs,
        toasts,
        i18n,
        log,
      }),
  );
  useModelVersion(model);

  const [defaultRefresh] = useState(() => new BehaviorSubject<void>(undefined));
  const refresh$ = refreshTimeoutActionSettings ?? defaultRefresh;

  const userId$ = useMemo(() => accounts.activeAccount$.pipe(getUserId), [accounts]);
  const availableTimeoutOptions$ = useMemo(
    () =>
      userId$.pipe(
        switchMap((userId) => componentService.policyFilteredTimeoutOptions$(userId)),
        map((options) => {
          log.debug("[SessionTimeoutSettings] Available timeout options", options);
          return options;
        }),
      ),
    [userId$, componentService, log],
  );
  const sessionTimeoutActionFromPolicy$ = useMemo(
    () =>
      userId$.pipe(
        switchMap((userId) => policies.policiesByType$(PolicyType.MaximumVaultTimeout, userId)),
        getFirstPolicy,
        map((policy) => policy?.data as MaximumSessionTimeoutPolicyData | undefined),
        map((data) => data?.action ?? null),
      ),
    [userId$, policies],
  );
  const isTimeoutSuppressed$ = useMemo(
    () =>
      userId$.pipe(switchMap((userId) => vaultTimeoutSettings.isVaultTimeoutSuppressed$(userId))),
    [userId$, vaultTimeoutSettings],
  );

  const options = useObservable<VaultTimeoutOption[] | null>(availableTimeoutOptions$, null);
  const actionFromPolicy = useObservable<string | null | undefined>(
    sessionTimeoutActionFromPolicy$,
    undefined,
  );
  const isTimeoutSuppressed = useObservable(isTimeoutSuppressed$, false);

  useEffect(() => {
    let teardown: (() => void) | undefined;
    let cancelled = false;
    void firstValueFrom(userId$).then(async (userId) => {
      const stop = await model.start(userId, sessionTimeoutActionFromPolicy$, refresh$);
      if (cancelled) {
        stop();
      } else {
        teardown = stop;
      }
    });
    return () => {
      cancelled = true;
      teardown?.();
    };
  }, [model, userId$, sessionTimeoutActionFromPolicy$, refresh$]);

  const canLock = model.availableActions.includes(VaultTimeoutAction.Lock);
  const supportsLock =
    platformUtils.getClientType() !== ClientType.Web && actionFromPolicy !== "logOut";

  let hint: string | undefined;
  if (isTimeoutSuppressed) {
    hint = t("sessionTimeoutSuppressedByConnectedDevice");
  } else if (!canLock && supportsLock) {
    hint = t("sessionTimeoutSettingsSetUnlockMethodToChangeTimeoutAction");
  } else if (actionFromPolicy != null) {
    hint = t("sessionTimeoutSettingsManagedByOrganization");
  }

  return (
    <div>
      {options && <SessionTimeoutInput model={model} availableTimeoutOptions={options} />}
      <FormField label={t("sessionTimeoutSettingsAction")} disableMargin hint={hint}>
        <Select<VaultTimeoutAction>
          id="timeoutAction"
          value={model.timeoutAction}
          disabled={model.formDisabled || model.actionDisabled}
          onChange={(value) => model.selectTimeoutAction(value)}
        >
          {model.availableActions.map((action) => (
            <SelectOption key={action} value={action} label={t(action)} />
          ))}
        </Select>
      </FormField>
    </div>
  );
}

/** React port of the web `SessionTimeoutComponent` (`#/settings/security/session-timeout`). */
export function SessionTimeoutPage() {
  const { t } = useI18n();
  return (
    <>
      <h2 className="tw-mt-6 tw-mb-2 tw-pb-2.5">{t("sessionTimeoutHeader")}</h2>
      <div className="tw-max-w-lg">
        <SessionTimeoutSettings />
      </div>
    </>
  );
}
