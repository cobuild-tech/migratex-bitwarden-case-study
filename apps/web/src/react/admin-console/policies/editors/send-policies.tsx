import { useFormContext } from "react-hook-form";

import {
  Callout,
  Checkbox,
  FormControl,
  Typography,
  useBitField,
} from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import { patchData, PolicyEditorValues, ReactPolicyEditor } from "../policy-editor";

import { EnabledCheckbox, enabledOnlyValues } from "./simple-toggle";

/** React port of `DisableSendPolicyComponent`. */
export const disableSendPolicyEditor: ReactPolicyEditor<null> = {
  defaultValues: enabledOnlyValues,
  Fields: function DisableSendPolicyFields() {
    const { t } = useI18n();
    return (
      <>
        <Callout type="warning">{t("disableSendExemption")}</Callout>
        <EnabledCheckbox />
      </>
    );
  },
};

type SendOptionsData = { disableHideEmail: boolean };

/** React port of `SendOptionsPolicyComponent`. */
export const sendOptionsPolicyEditor: ReactPolicyEditor<SendOptionsData> = {
  defaultValues: (policyResponse) => ({
    enabled: policyResponse.enabled ?? false,
    data: patchData<SendOptionsData>({ disableHideEmail: false }, policyResponse.data),
  }),
  rawData: (values) => values.data,
  Fields: function SendOptionsPolicyFields() {
    const { t } = useI18n();
    const { control } = useFormContext<PolicyEditorValues<SendOptionsData>>();
    const disableHideEmail = useBitField({ control, name: "data.disableHideEmail" });
    return (
      <>
        <Callout type="warning">{t("sendOptionsExemption")}</Callout>
        <EnabledCheckbox />
        <Typography as="h3" variant="h3" className="tw-mt-4">
          {t("options")}
        </Typography>
        <FormControl label={t("disableHideEmail")}>
          <Checkbox
            id="disableHideEmail"
            checked={!!disableHideEmail.field.value}
            onChange={(event) => disableHideEmail.field.onChange(event.target.checked)}
            onBlur={disableHideEmail.field.onBlur}
            control={disableHideEmail.control}
          />
        </FormControl>
      </>
    );
  },
};
