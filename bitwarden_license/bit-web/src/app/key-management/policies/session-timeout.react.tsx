import { ChangeEvent, useRef } from "react";
import { useFormContext } from "react-hook-form";
import { firstValueFrom } from "rxjs";

import {
  MaximumSessionTimeoutPolicyData,
  SessionTimeoutAction,
  SessionTimeoutType,
} from "@bitwarden/common/key-management/session-timeout";
import { VaultTimeoutAction } from "@bitwarden/common/key-management/vault-timeout";
import {
  Button,
  Dialog,
  DialogService,
  FormField,
  Input,
  Link,
  Select,
  SelectOption,
  Typography,
  useBitField,
  useDialogRef,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { EnabledSwitch } from "@bitwarden/web-vault/react/admin-console/policies/editors/simple-toggle";
import {
  PolicyEditorContext,
  PolicyEditorValues,
  ReactPolicyEditor,
} from "@bitwarden/web-vault/react/admin-console/policies/policy-editor";

const DEFAULT_HOURS = 8;
const DEFAULT_MINUTES = 0;

type SessionTimeoutData = {
  type: SessionTimeoutType;
  hours: number | null;
  minutes: number | null;
  action: SessionTimeoutAction;
};

const TYPE_OPTIONS: { key: string; value: SessionTimeoutType }[] = [
  { key: "immediately", value: "immediately" },
  { key: "custom", value: "custom" },
  { key: "onSystemLock", value: "onSystemLock" },
  { key: "onAppRestart", value: "onAppRestart" },
  { key: "never", value: "never" },
];

const ACTION_OPTIONS: { key: string; value: SessionTimeoutAction }[] = [
  { key: "userPreference", value: null },
  { key: "lock", value: VaultTimeoutAction.Lock },
  { key: "logOut", value: VaultTimeoutAction.LogOut },
];

/** Hours and minutes are enabled (and required) only for a custom timeout. */
const isCustom = (data: SessionTimeoutData) => data.type === "custom";

/** `data.status === "INVALID"`: the type is required, and so are custom hours and minutes. */
function invalidData(data: SessionTimeoutData): boolean {
  return data.type == null || (isCustom(data) && (data.hours == null || data.minutes == null));
}

/** React port of `SessionTimeoutConfirmationNeverComponent`. */
export function SessionTimeoutConfirmationNeverDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<boolean>();
  return (
    <Dialog
      size="small"
      titleContent={
        <div className="tw-mt-4 tw-flex tw-flex-col tw-gap-2 tw-text-center">
          <i
            className="bwi bwi-exclamation-triangle tw-text-3xl tw-text-warning"
            aria-hidden="true"
          ></i>
          <Typography
            as="h1"
            variant="h3"
            className="tw-break-words tw-hyphens-auto tw-whitespace-normal tw-max-w-fit tw-inline-block"
          >
            {t("sessionTimeoutConfirmationNeverTitle")}
          </Typography>
        </div>
      }
      footer={
        <div className="tw-flex tw-flex-col tw-flex-grow tw-gap-2">
          <Button
            type="button"
            buttonType="primary"
            onClick={() => {
              void ref.close(true);
            }}
          >
            {t("yes")}
          </Button>
          <Button
            type="button"
            buttonType="secondary"
            onClick={() => {
              void ref.close(false);
            }}
          >
            {t("no")}
          </Button>
        </div>
      }
    >
      <span className="tw-flex tw-flex-col tw-gap-2 tw-items-center tw-text-center tw-text-base tw-break-words tw-hyphens-auto">
        <p>{t("sessionTimeoutConfirmationNeverDescription")}</p>
        <Link
          target="_blank"
          rel="noreferrer"
          title={t("learnMoreAboutDeviceProtection")}
          aria-label={t("learnMoreAboutDeviceProtection")}
          href="https://bitwarden.com/help/vault-timeout/"
          className="tw-flex tw-flex-row tw-gap-1"
          endIcon="bwi-external-link"
        >
          {t("learnMoreAboutDeviceProtection")}
        </Link>
      </span>
    </Dialog>
  );
}

/** `confirmTypeChange`: "never" and "on system lock" need the admin's confirmation. */
async function confirmTypeChange(
  dialogs: DialogService,
  newType: SessionTimeoutType,
): Promise<boolean> {
  if (newType === "never") {
    const ref = dialogs.open<boolean>(SessionTimeoutConfirmationNeverDialog, {
      disableClose: true,
    });
    return !!(await firstValueFrom(ref.closed));
  } else if (newType === "onSystemLock") {
    return dialogs.openSimpleDialog({
      type: "info",
      title: { key: "sessionTimeoutConfirmationOnSystemLockTitle" },
      content: { key: "sessionTimeoutConfirmationOnSystemLockDescription" },
      acceptButtonText: { key: "continue" },
      cancelButtonText: { key: "cancel" },
    });
  }
  return true;
}

function NumberField({
  name,
  labelKey,
  max,
}: {
  name: "hours" | "minutes";
  labelKey: string;
  max?: number;
}) {
  const { t } = useI18n();
  const { control } = useFormContext<PolicyEditorValues<SessionTimeoutData>>();
  const field = useBitField({
    control,
    name: `data.${name}`,
    validators: [Validators.required],
  });
  return (
    <FormField
      controlId={name}
      label={t(labelKey)}
      control={field.control}
      className="tw-col-span-6 tw-self-start !tw-mb-0"
    >
      <Input
        {...field.field}
        type="number"
        min={0}
        max={max}
        value={field.field.value ?? ""}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const value = event.currentTarget.value;
          field.field.onChange(value === "" ? null : parseFloat(value));
        }}
        control={field.control}
      />
    </FormField>
  );
}

function SessionTimeoutPolicyFields() {
  const { t } = useI18n();
  const dialogs = useService(DialogService);
  const { control, getValues, setValue, watch } =
    useFormContext<PolicyEditorValues<SessionTimeoutData>>();
  const type = useBitField({ control, name: "data.type", validators: [Validators.required] });
  const action = useBitField({ control, name: "data.action" });
  // Hours and minutes show (and are required) only for a custom timeout.
  const custom = watch("data.type") === "custom";

  // `lastConfirmedType$` and the `concatMap` that confirms one type change at a time.
  const lastConfirmedType = useRef<SessionTimeoutType>(getValues("data.type"));
  const queue = useRef<Promise<void>>(Promise.resolve());

  const onTypeChange = (newType: SessionTimeoutType) => {
    type.field.onChange(newType);
    queue.current = queue.current.then(async () => {
      if (await confirmTypeChange(dialogs, newType)) {
        lastConfirmedType.current = newType;
      } else {
        // `setValue(lastConfirmedType, { emitEvent: false })`: a revert, not a user edit.
        setValue("data.type", lastConfirmedType.current);
      }
    });
  };

  return (
    <>
      <p>{t("sessionTimeoutPolicyDescription")}</p>
      <EnabledSwitch id="enabled" />
      <div className="tw-grid tw-grid-cols-12 tw-gap-4">
        <FormField
          controlId="type"
          label={t("maximumAllowedTimeout")}
          control={type.control}
          className="tw-col-span-12 !tw-mb-0"
        >
          <Select<SessionTimeoutType>
            value={type.field.value}
            onChange={(value) => onTypeChange(value ?? null)}
            onBlur={type.field.onBlur}
          >
            {TYPE_OPTIONS.map((option) => (
              <SelectOption key={option.key} value={option.value} label={t(option.key)} />
            ))}
          </Select>
        </FormField>
        {custom && (
          <>
            <NumberField name="hours" labelKey="hours" />
            <NumberField name="minutes" labelKey="minutes" max={59} />
          </>
        )}
        <FormField
          controlId="action"
          label={t("sessionTimeoutAction")}
          control={action.control}
          className="tw-col-span-12"
        >
          <Select<SessionTimeoutAction>
            value={action.field.value}
            onChange={(value) => action.field.onChange(value ?? null)}
            onBlur={action.field.onBlur}
          >
            {ACTION_OPTIONS.map((option) => (
              <SelectOption key={option.key} value={option.value} label={t(option.key)} />
            ))}
          </Select>
        </FormField>
      </div>
    </>
  );
}

/** `buildRequestData`: validation errors become the toast, and only custom keeps its minutes. */
export function sessionTimeoutRequestData(
  data: SessionTimeoutData,
  { t }: Pick<PolicyEditorContext, "t">,
): MaximumSessionTimeoutPolicyData {
  if (invalidData(data)) {
    if (data.type == null) {
      throw new Error(t("maximumAllowedTimeoutRequired"));
    }
    throw new Error(t("sessionTimeoutPolicyInvalidTime"));
  }

  let minutes: number;
  if (isCustom(data)) {
    minutes = data.hours! * 60 + data.minutes!;
    if (minutes <= 0) {
      throw new Error(t("sessionTimeoutPolicyInvalidTime"));
    }
  } else {
    // For backwards compatibility, older clients get an 8-hour timeout.
    minutes = DEFAULT_HOURS * 60 + DEFAULT_MINUTES;
  }
  return { type: data.type, minutes, action: data.action };
}

/**
 * React port of `SessionTimeoutPolicyComponent` (maximum vault timeout). Policy data without a
 * `type` (older servers) is read as custom when it has minutes.
 */
export const sessionTimeoutPolicyEditor: ReactPolicyEditor<SessionTimeoutData> = {
  defaultValues: (policyResponse) => {
    const saved = policyResponse.data as MaximumSessionTimeoutPolicyData | null | undefined;
    if (saved == null) {
      return {
        enabled: policyResponse.enabled ?? false,
        data: { type: null, hours: DEFAULT_HOURS, minutes: DEFAULT_MINUTES, action: null },
      };
    }
    const minutes = saved.minutes ?? null;
    return {
      enabled: policyResponse.enabled ?? false,
      data: {
        type: saved.type ?? (minutes ? "custom" : null),
        hours: minutes ? Math.floor(minutes / 60) : DEFAULT_HOURS,
        minutes: minutes ? minutes % 60 : DEFAULT_MINUTES,
        action: saved.action ?? null,
      },
    };
  },
  // `getRawValue()` includes the disabled hours and minutes.
  rawData: (values) => values.data,
  invalid: (values) => invalidData(values.data),
  buildRequest: (values, ctx) => ({
    policy: {
      enabled: values.enabled ?? false,
      data: sessionTimeoutRequestData(values.data, ctx),
    },
    metadata: null,
  }),
  Fields: SessionTimeoutPolicyFields,
};
