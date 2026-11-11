import { useEffect } from "react";
import { useFormContext } from "react-hook-form";

import { Callout, Checkbox, FormControl, Link, useBitField } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import {
  disabledControl,
  patchData,
  PolicyEditorFieldsProps,
  PolicyEditorValues,
  ReactPolicyEditor,
} from "../policy-editor";

import { EnabledSwitch } from "./simple-toggle";
import { useEnabledValue, useVfo1T } from "./use-vfo1";

type ResetPasswordData = { autoEnrollEnabled: boolean };

function ResetPasswordPolicyFields({ organization }: PolicyEditorFieldsProps) {
  const { t } = useI18n();
  const vfo1T = useVfo1T();
  const { control, watch, setValue } = useFormContext<PolicyEditorValues<ResetPasswordData>>();
  const autoEnroll = useBitField({ control, name: "data.autoEnrollEnabled" });
  const enabled = useEnabledValue();

  // The constructor's `enabled.valueChanges`: turning the policy off clears auto-enrollment.
  useEffect(() => {
    const subscription = watch((value, { name }) => {
      if (name === "enabled" && !value.enabled) {
        setValue("data.autoEnrollEnabled", false);
      }
    });
    return () => subscription.unsubscribe();
  }, [watch, setValue]);

  return (
    <>
      <Callout type="info" title={t("prerequisite")}>
        {vfo1T("accountRecoveryPolicySingleOrgReqV2", "accountRecoveryPolicySingleOrgReqV2Vfo1")}
      </Callout>
      {organization.keyConnectorEnabled && (
        <Callout type="info">{t("keyConnectorPolicyRestriction")}</Callout>
      )}
      <p>
        {t("accountRecoveryPolicyDescV3Part1")}
        <Link href="https://bitwarden.com/help/account-recovery/" target="_blank" rel="noreferrer">
          {t("accountRecoveryDescLinkText")}
        </Link>
        {t("accountRecoveryPolicyDescV3Part2")}
      </p>
      <EnabledSwitch id="enabled" />
      <FormControl label={t("resetPasswordPolicyAutoEnrollCheckboxV2")}>
        <Checkbox
          id="autoEnrollEnabled"
          checked={!!autoEnroll.field.value}
          onChange={(event) => autoEnroll.field.onChange(event.target.checked)}
          onBlur={autoEnroll.field.onBlur}
          disabled={!enabled}
          control={disabledControl(autoEnroll.control, !enabled)}
        />
      </FormControl>
    </>
  );
}

/**
 * React port of `ResetPasswordPolicyComponent` (account recovery). Auto-enrollment is disabled
 * while the policy is off; `getRawValue()` still sends it.
 */
export const resetPasswordPolicyEditor: ReactPolicyEditor<ResetPasswordData> = {
  defaultValues: (policyResponse) => ({
    enabled: policyResponse.enabled ?? false,
    data: patchData<ResetPasswordData>({ autoEnrollEnabled: false }, policyResponse.data),
  }),
  rawData: (values) => values.data,
  Fields: ResetPasswordPolicyFields,
};
