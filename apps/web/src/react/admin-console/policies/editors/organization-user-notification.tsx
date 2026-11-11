import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { map, Observable, switchMap } from "rxjs";

import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import {
  Checkbox,
  FormControl,
  FormField,
  Icon,
  Input,
  runValidators,
  Tooltip,
  Typography,
  useBitField,
  ValidatorFn,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import {
  disabledControl,
  patchData,
  PolicyEditorContext,
  PolicyEditorValues,
  ReactPolicyEditor,
} from "../policy-editor";

import { EnabledSwitch } from "./simple-toggle";

type NotificationData = {
  header: string | null;
  description: string | null;
  buttonText: string | null;
  showAfterEveryLogin: boolean | null;
  /**
   * Whether the button text control is enabled. Not policy data: Angular enables it only when the
   * header changes (with the policy on), so turning the policy off and on leaves it disabled.
   */
  buttonTextEnabled: boolean;
};

function lengthValidCustomMessage(customMessage: string, max: number): ValidatorFn {
  return ({ value }) =>
    value && value.length > max ? { maxLength: { message: customMessage } } : null;
}

function requiredCustomMessage(customMessage: string): ValidatorFn {
  return ({ value }) => (value?.trim() ? null : { requiredCustom: { message: customMessage } });
}

function fieldValidators(t: PolicyEditorContext["t"]) {
  return {
    header: [
      lengthValidCustomMessage(t("tooManyCharacters", t("header").toLocaleLowerCase(), 40), 40),
    ],
    description: [
      requiredCustomMessage(t("enterADescription")),
      lengthValidCustomMessage(
        t("tooManyCharacters", t("description").toLocaleLowerCase(), 250),
        250,
      ),
    ],
    buttonText: [
      lengthValidCustomMessage(t("tooManyCharactersAlt", t("button").toLocaleLowerCase(), 20), 20),
    ],
  };
}

/** Reads an observable's current value the way `toSignal` does in a constructor. */
function synchronousValue<T>(source$: Observable<T>, initialValue: T): T {
  let value = initialValue;
  // eslint-disable-next-line no-restricted-syntax -- a synchronous read, unsubscribed at once.
  source$.subscribe((v) => (value = v)).unsubscribe();
  return value;
}

function OrganizationUserNotificationPolicyFields() {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const policies = useService(PolicyService);
  // The constructor reads `singleOrgEnabled()` once: with no synchronous value it is false, and the
  // enable switch stays disabled.
  const [singleOrgEnabled] = useState(() =>
    synchronousValue(
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => policies.policies$(userId)),
        map((list) => list.find((p) => p.type === PolicyType.SingleOrg)?.enabled ?? false),
      ),
      false,
    ),
  );
  const validators = useMemo(() => fieldValidators(t), [t]);
  const { control, setValue, getValues } = useFormContext<PolicyEditorValues<NotificationData>>();
  const enabled = useWatch({ control, name: "enabled" });
  const buttonTextEnabled = useWatch({ control, name: "data.buttonTextEnabled" });

  // `enabled.valueChanges`: turning the policy off disables the button text too; turning it on
  // leaves the button text as it is.
  const previousEnabled = useRef(enabled);
  useEffect(() => {
    if (previousEnabled.current !== enabled && !enabled) {
      setValue("data.buttonTextEnabled", false);
    }
    previousEnabled.current = enabled;
  }, [enabled, setValue]);

  const header = useBitField({
    control,
    name: "data.header",
    validators: enabled ? validators.header : [],
  });
  const description = useBitField({
    control,
    name: "data.description",
    validators: enabled ? validators.description : [],
  });
  const buttonText = useBitField({
    control,
    name: "data.buttonText",
    validators: buttonTextEnabled ? validators.buttonText : [],
  });
  const showAfterEveryLogin = useBitField({ control, name: "data.showAfterEveryLogin" });

  return (
    <>
      <EnabledSwitch id="enabled" labelKey="enableBanner" disabled={!singleOrgEnabled} />
      <Typography as="h3" variant="h3" className="tw-mt-4">
        {t("createBannerMessage")}
      </Typography>

      <FormField
        label={t("header")}
        hint={t("maximumOfXCharacters", 40)}
        control={disabledControl(header.control, !enabled)}
      >
        <Input
          {...header.field}
          type="text"
          value={header.field.value ?? ""}
          disabled={!enabled}
          control={disabledControl(header.control, !enabled)}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            const value = event.currentTarget.value;
            header.field.onChange(value);
            setValue("data.buttonTextEnabled", !!(getValues("enabled") && value?.trim()));
          }}
        />
      </FormField>

      <FormField
        label={t("description")}
        hint={t("maximumOfXCharacters", 250)}
        required
        control={disabledControl(description.control, !enabled)}
      >
        <Input
          {...description.field}
          as="textarea"
          rows={3}
          required
          value={description.field.value ?? ""}
          disabled={!enabled}
          control={disabledControl(description.control, !enabled)}
        />
      </FormField>

      <FormField
        label={
          <>
            {t("button")}{" "}
            <Tooltip content={t("organizationUserNotificationPolicyButtonTooltip")}>
              <span>
                <Icon name="bwi-question-circle" />
              </span>
            </Tooltip>
          </>
        }
        hint={t("maximumOfXCharacters", 20)}
        control={disabledControl(buttonText.control, !buttonTextEnabled)}
      >
        <Input
          {...buttonText.field}
          type="text"
          value={buttonText.field.value ?? ""}
          disabled={!buttonTextEnabled}
          control={disabledControl(buttonText.control, !buttonTextEnabled)}
        />
      </FormField>

      <FormControl label={t("showAfterEveryLogin")} hint={t("seeMessageEveryLogin")}>
        <Checkbox
          id="showAfterEveryLogin"
          checked={!!showAfterEveryLogin.field.value}
          disabled={!enabled}
          onChange={(event) => showAfterEveryLogin.field.onChange(event.target.checked)}
          onBlur={showAfterEveryLogin.field.onBlur}
          control={disabledControl(showAfterEveryLogin.control, !enabled)}
        />
      </FormControl>
    </>
  );
}

/** React port of `OrganizationUserNotificationPolicyComponent`. */
export const organizationUserNotificationPolicyEditor: ReactPolicyEditor<NotificationData> = {
  defaultValues: (policyResponse) => {
    const enabled = policyResponse.enabled ?? false;
    const data = patchData<Omit<NotificationData, "buttonTextEnabled">>(
      { header: null, description: null, buttonText: null, showAfterEveryLogin: null },
      policyResponse.data,
    );
    return {
      enabled,
      data: { ...data, buttonTextEnabled: !!(enabled && data.header?.trim()) },
    };
  },
  rawData: ({ data }) => ({
    header: data.header,
    description: data.description,
    buttonText: data.buttonText,
    showAfterEveryLogin: data.showAfterEveryLogin,
  }),
  invalid: ({ enabled, data }, { t }) => {
    const validators = fieldValidators(t);
    return (
      (enabled &&
        (runValidators(validators.header, { value: data.header }) != null ||
          runValidators(validators.description, { value: data.description }) != null)) ||
      (data.buttonTextEnabled &&
        runValidators(validators.buttonText, { value: data.buttonText }) != null)
    );
  },
  buildRequest: ({ enabled, data }) => ({
    policy: {
      enabled: enabled ?? false,
      // `data.value` leaves out disabled controls: a disabled button text saves as null.
      data: enabled
        ? {
            header: data.header?.trim() || null,
            description: data.description?.trim() || null,
            buttonText: (data.buttonTextEnabled && data.buttonText?.trim()) || null,
            showAfterEveryLogin: data.showAfterEveryLogin,
          }
        : null,
    },
    metadata: null,
  }),
  Fields: OrganizationUserNotificationPolicyFields,
};
