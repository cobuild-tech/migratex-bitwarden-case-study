import { useFormContext } from "react-hook-form";

import { FormField, Input, useBitField } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";
import { EnabledSwitch } from "@bitwarden/web-vault/react/admin-console/policies/editors/simple-toggle";
import {
  patchData,
  PolicyEditorValues,
  ReactPolicyEditor,
} from "@bitwarden/web-vault/react/admin-console/policies/policy-editor";

type AutomaticAppLoginData = { idpHost: string | null };

function AutomaticAppLoginPolicyFields() {
  const { t } = useI18n();
  const { control } = useFormContext<PolicyEditorValues<AutomaticAppLoginData>>();
  const idpHost = useBitField({ control, name: "data.idpHost" });
  return (
    <>
      <EnabledSwitch id="enabled" />
      <FormField
        controlId="idpHost"
        label={t("automaticAppLoginIdpHostLabel")}
        hint={t("automaticAppLoginIdpHostDesc")}
        control={idpHost.control}
      >
        <Input
          {...idpHost.field}
          type="text"
          min="0"
          value={idpHost.field.value ?? ""}
          control={idpHost.control}
        />
      </FormField>
    </>
  );
}

/** React port of `AutomaticAppLoginPolicyComponent`. */
export const automaticAppLoginPolicyEditor: ReactPolicyEditor<AutomaticAppLoginData> = {
  defaultValues: (policyResponse) => ({
    enabled: policyResponse.enabled ?? false,
    data: patchData<AutomaticAppLoginData>({ idpHost: null }, policyResponse.data),
  }),
  rawData: (values) => values.data,
  Fields: AutomaticAppLoginPolicyFields,
};
