import { combineLatest, filter, firstValueFrom, Observable, startWith, switchMap } from "rxjs";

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
import { UserId } from "@bitwarden/common/types/guid";
import { SessionTimeoutSettingsComponentService } from "@bitwarden/key-management-ui/session-timeout/services/session-timeout-settings-component.service";
import { LogService } from "@bitwarden/logging";
import {
  DialogService,
  ToastService,
  ValidationErrors,
  Validators,
} from "@bitwarden/react-components";

/** `Validators.compose`: every failing validator's errors merged, or null. */
function compose(...results: (ValidationErrors | null)[]): ValidationErrors | null {
  const merged = Object.assign({}, ...results.filter((r) => r != null));
  return Object.keys(merged).length ? merged : null;
}

/** Angular's number value accessor: an empty field is `null`. */
function parseNumber(raw: string): number | null {
  return raw === "" ? null : parseFloat(raw);
}

type CustomField = { value: number | null; touched: boolean };

export type SessionTimeoutServices = {
  vaultTimeoutSettings: VaultTimeoutSettingsService;
  componentService: SessionTimeoutSettingsComponentService;
  dialogs: DialogService;
  toasts: ToastService;
  i18n: I18nService;
  log: LogService;
};

/**
 * The state of `SessionTimeoutSettingsComponent` (its `formGroup`) and of the
 * `SessionTimeoutInputComponent` bound to its `timeout` control, kept as the two Angular forms
 * kept it so the save timing matches: the input reports a value only when its custom fields are
 * valid, the parent saves each distinct value in order, and a value written into the parent
 * echoes back from the input as a view change (and so is saved again).
 */
export class SessionTimeoutFormModel {
  // Parent `formGroup`
  timeout: VaultTimeout | null = null;
  timeoutTouched = false;
  timeoutAction: VaultTimeoutAction = VaultTimeoutAction.Lock;
  formDisabled = false;
  actionDisabled = false;
  availableActions: VaultTimeoutAction[] = [];

  // Child `form`
  vaultTimeout: VaultTimeout | null = null;
  hours: CustomField = { value: 0, touched: false };
  minutes: CustomField = { value: 0, touched: false };
  /** The input's options; null until `availableTimeoutOptions$` emits and the input is created. */
  options: VaultTimeoutOption[] | null = null;
  policyData: MaximumSessionTimeoutPolicyData | null = null;

  private userId!: UserId;
  /** `startWith(timeout)` + `distinctUntilChanged` + `pairwise` on the timeout's valueChanges. */
  private lastDistinct: VaultTimeout | undefined;
  private saveQueue: Promise<void> = Promise.resolve();
  private version = 0;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly services: SessionTimeoutServices) {}

  // --- store plumbing
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getVersion = () => this.version;
  private changed() {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  // --- child form derived state
  get isCustomTimeoutType(): boolean {
    return this.vaultTimeout === VaultTimeoutStringType.Custom;
  }

  get customMinutesMin(): number {
    return this.hours.value === 0 ? 1 : 0;
  }

  get maxPolicyHours(): number {
    return Math.floor((this.policyData?.minutes ?? 0) / 60);
  }

  get maxPolicyMinutes(): number {
    return (this.policyData?.minutes ?? 0) % 60;
  }

  private get customTotal(): number {
    return (this.hours.value ?? 0) * 60 + (this.minutes.value ?? 0);
  }

  get exceedsPolicyMaximumTimeout(): boolean {
    return (
      this.policyData?.type === VaultTimeoutStringType.Custom &&
      this.isCustomTimeoutType &&
      this.customTotal > this.maxPolicyMinutes + 60 * this.maxPolicyHours
    );
  }

  /** A disabled Angular control skips its validators, so it reports no errors. */
  hoursErrors(): ValidationErrors | null {
    return this.formDisabled ? null : this.rawHoursErrors();
  }

  minutesErrors(): ValidationErrors | null {
    return this.formDisabled ? null : this.rawMinutesErrors();
  }

  formErrors(): ValidationErrors | null {
    return this.formDisabled ? null : this.rawFormErrors();
  }

  private rawHoursErrors(): ValidationErrors | null {
    const control = { value: this.hours.value };
    return compose(Validators.required(control), Validators.min(0)(control));
  }

  private rawMinutesErrors(): ValidationErrors | null {
    const control = { value: this.minutes.value };
    return compose(
      Validators.required(control),
      Validators.min(0)(control),
      Validators.max(59)(control),
    );
  }

  /** The child form's group-level validator (`formValidator`). */
  private rawFormErrors(): ValidationErrors | null {
    if (!this.isCustomTimeoutType) {
      return null;
    }
    if (this.hours.value == null || this.minutes.value == null) {
      return { required: true };
    }
    if (this.customTotal === 0) {
      return { minTimeoutError: true };
    }
    if (this.exceedsPolicyMaximumTimeout) {
      return { maxTimeoutError: true };
    }
    return null;
  }

  private get customValid(): boolean {
    return this.rawHoursErrors() == null && this.rawMinutesErrors() == null;
  }

  /** `Validators.required` plus the input's `validate()`, which applies once the input exists. */
  private get timeoutInvalid(): boolean {
    if (this.formDisabled) {
      return false;
    }
    return this.timeout == null || (this.options != null && this.formErrors() != null);
  }

  /** Runs `ngOnInit` against `userId`; returns the teardown. */
  async start(
    userId: UserId,
    sessionTimeoutActionFromPolicy$: Observable<string | null>,
    refreshTimeoutActionSettings: Observable<void>,
  ): Promise<() => void> {
    const { vaultTimeoutSettings, log } = this.services;
    this.userId = userId;

    const timeout = await firstValueFrom(vaultTimeoutSettings.getVaultTimeoutByUserId$(userId));
    const action = await firstValueFrom(
      vaultTimeoutSettings.getVaultTimeoutActionByUserId$(userId),
    );
    this.writeTimeout(timeout);
    this.timeoutAction = action;
    this.lastDistinct = timeout ?? undefined;
    this.changed();

    const sync = vaultTimeoutSettings
      .getVaultTimeoutByUserId$(userId)
      .pipe(filter((value) => this.timeout !== value))
      .subscribe((value) => {
        log.debug(
          `[SessionTimeoutSettings] Updating initial form timeout from ${this.timeout} to ${value}`,
        );
        this.writeTimeout(value);
        this.changed();
      });

    const actions = refreshTimeoutActionSettings
      .pipe(
        startWith(undefined),
        switchMap(() =>
          combineLatest([
            vaultTimeoutSettings.availableVaultTimeoutActions$(userId),
            vaultTimeoutSettings.getVaultTimeoutActionByUserId$(userId),
            sessionTimeoutActionFromPolicy$,
            vaultTimeoutSettings.isVaultTimeoutSuppressed$(userId),
          ]),
        ),
      )
      .subscribe(([availableActions, currentAction, actionFromPolicy, isSuppressed]) => {
        this.availableActions = availableActions;
        this.timeoutAction = currentAction;
        // Disable the entire form when vault timeout is suppressed by shared unlock
        if (isSuppressed) {
          this.formDisabled = true;
          this.actionDisabled = true;
        } else {
          this.formDisabled = false;
          this.actionDisabled = actionFromPolicy != null || availableActions.length <= 1;
        }
        this.changed();
      });

    return () => {
      sync.unsubscribe();
      actions.unsubscribe();
    };
  }

  // --- parent control writes (`setValue(..., { emitEvent: false })`)
  /** Sets the parent control without a valueChanges event; the input then echoes it back. */
  writeTimeout(value: VaultTimeout | null) {
    this.timeout = value;
    if (this.options != null) {
      this.inputWriteValue(value);
    }
  }

  /** `SessionTimeoutInputComponent.writeValue`. */
  private inputWriteValue(value: VaultTimeout | null) {
    if (value == null) {
      return;
    }
    const matching = this.options!.some((opt) => opt.value === value);
    if (!matching) {
      this.services.log.debug(
        `[SessionTimeoutInputComponent] form control write value as custom ${value}`,
      );
      this.vaultTimeout = VaultTimeoutStringType.Custom;
      this.hours = { ...this.hours, value: Math.floor((value as number) / 60) };
      this.minutes = { ...this.minutes, value: (value as number) % 60 };
      this.inputFormChanged();
      return;
    }
    this.services.log.debug(
      `[SessionTimeoutInputComponent] form control write value as preset ${value}`,
    );
    this.vaultTimeout = value;
    this.presetChanged(value);
    this.inputFormChanged();
  }

  /** The input was created with these options: `writeValue` with the current value, then `registerOnChange`. */
  inputCreated(options: VaultTimeoutOption[]) {
    this.options = options;
    if (this.timeout != null) {
      // Before registerOnChange: patch the child form, no echo.
      const matching = options.some((opt) => opt.value === this.timeout);
      if (!matching) {
        this.vaultTimeout = VaultTimeoutStringType.Custom;
        this.hours = { ...this.hours, value: Math.floor((this.timeout as number) / 60) };
        this.minutes = { ...this.minutes, value: (this.timeout as number) % 60 };
      } else {
        // The vaultTimeout valueChanges subscription is set up in ngOnInit, after writeValue.
        this.vaultTimeout = this.timeout;
      }
    }
    this.changed();
  }

  /**
   * New options for the existing input. Angular only updates the `availableTimeoutOptions` input
   * here; it doesn't call `writeValue` again, so the form state stays as it is.
   */
  setOptions(options: VaultTimeoutOption[]) {
    if (this.options != null) {
      this.options = options;
      this.changed();
    }
  }

  inputDestroyed() {
    this.options = null;
  }

  /** The input's policy subscription (`ngOnInit`); returns the teardown. */
  watchPolicy(policyData$: Observable<MaximumSessionTimeoutPolicyData>): () => void {
    const sub = policyData$.subscribe((data) => this.setPolicyData(data));
    return () => sub.unsubscribe();
  }

  /** Re-validate with new policy data: `custom.updateValueAndValidity()` bubbles a form value change. */
  setPolicyData(data: MaximumSessionTimeoutPolicyData) {
    this.policyData = data;
    this.inputFormChanged();
    this.changed();
  }

  // --- child form events
  /** `vaultTimeout.valueChanges` for a non-custom value: seeds the custom fields, marks them touched. */
  private presetChanged(value: VaultTimeout) {
    if (value === VaultTimeoutStringType.Custom) {
      return;
    }
    const current = isVaultTimeoutTypeNumeric(value)
      ? (value as number)
      : VaultTimeoutNumberType.EightHours;
    this.hours = { value: Math.floor(current / 60), touched: true };
    this.minutes = { value: current % 60, touched: true };
  }

  /** The child `form.valueChanges` subscription: report the value when it is usable. */
  private inputFormChanged() {
    if (this.options == null) {
      return;
    }
    const vaultTimeout = this.isCustomTimeoutType ? this.customTotal : this.vaultTimeout;
    if (vaultTimeout == null) {
      return;
    }
    if (!this.isCustomTimeoutType || this.customValid) {
      this.viewChange(vaultTimeout);
    }
  }

  selectTimeout(value: VaultTimeout | null) {
    this.vaultTimeout = value;
    if (value != null) {
      this.presetChanged(value);
    }
    this.inputFormChanged();
    this.changed();
  }

  setCustomField(field: "hours" | "minutes", raw: string) {
    // bitInput clears touched on every keystroke.
    this[field] = { value: parseNumber(raw), touched: false };
    this.inputFormChanged();
    this.changed();
  }

  touchCustomField(field: "hours" | "minutes") {
    this[field] = { ...this[field], touched: true };
    this.changed();
  }

  // --- parent control, from the view
  private viewChange(value: VaultTimeout) {
    this.timeout = value;
    if (value == null || value === this.lastDistinct) {
      return;
    }
    const previous = this.lastDistinct;
    this.lastDistinct = value;
    if (previous === undefined) {
      return;
    }
    // concatMap: one save at a time, in order.
    this.saveQueue = this.saveQueue.then(() => this.saveTimeout(previous, value));
  }

  async saveTimeout(previousValue: VaultTimeout, newValue: VaultTimeout) {
    const { vaultTimeoutSettings, componentService, dialogs, log } = this.services;
    this.timeoutTouched = true;
    if (this.timeoutInvalid) {
      return;
    }

    log.debug("[SessionTimeoutSettings] Saving timeout", { previousValue, newValue });

    if (newValue === VaultTimeoutStringType.Never) {
      const confirmed = await dialogs.openSimpleDialog({
        title: { key: "warning" },
        content: { key: "neverLockWarning" },
        type: "warning",
      });
      if (!confirmed) {
        this.writeTimeout(previousValue);
        this.changed();
        return;
      }
    }

    const vaultTimeoutAction = await firstValueFrom(
      vaultTimeoutSettings.getVaultTimeoutActionByUserId$(this.userId),
    );
    await vaultTimeoutSettings.setVaultTimeoutOptions(this.userId, newValue, vaultTimeoutAction);
    componentService.onTimeoutSave(newValue);
  }

  /** The action select's change; saves run concurrently (`map(async ...)`), as in Angular. */
  selectTimeoutAction(value: VaultTimeoutAction | null | undefined) {
    if (value == null) {
      return;
    }
    this.timeoutAction = value;
    this.changed();
    void this.saveTimeoutAction(value);
  }

  async saveTimeoutAction(value: VaultTimeoutAction) {
    const { vaultTimeoutSettings, dialogs, log } = this.services;
    log.debug("[SessionTimeoutSettings] Saving timeout action", value);

    if (value === VaultTimeoutAction.LogOut) {
      const confirmed = await dialogs.openSimpleDialog({
        title: { key: "vaultTimeoutLogOutConfirmationTitle" },
        content: { key: "vaultTimeoutLogOutConfirmation" },
        type: "warning",
      });
      if (!confirmed) {
        this.timeoutAction = VaultTimeoutAction.Lock;
        this.changed();
        return;
      }
    }

    // Angular checks `timeout.hasError("policyError")` here and shows the "vaultTimeoutTooLarge"
    // toast. Nothing sets that error, so the branch never runs; it is kept for parity.
    if (this.hasPolicyError()) {
      this.services.toasts.showToast({
        variant: "error",
        message: this.services.i18n.t("vaultTimeoutTooLarge"),
      });
      return;
    }

    await vaultTimeoutSettings.setVaultTimeoutOptions(this.userId, this.timeout!, value);
  }

  private hasPolicyError(): boolean {
    return false;
  }
}
