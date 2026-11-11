import { useFormContext } from "react-hook-form";

import {
  UriMatchStrategy,
  UriMatchStrategySetting,
} from "@bitwarden/common/models/domain/domain-service";
import {
  FormField,
  Select,
  SelectOption,
  useBitField,
  Validators,
} from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import { PolicyEditorValues, ReactPolicyEditor } from "../policy-editor";

import { EnabledSwitch } from "./simple-toggle";

type UriMatchData = { uriMatchDetection: UriMatchStrategySetting | null | undefined };

/** React port of `UriMatchDefaultPolicyComponent`. */
export const uriMatchDefaultPolicyEditor: ReactPolicyEditor<UriMatchData> = {
  defaultValues: (policyResponse) => ({
    enabled: policyResponse.enabled ?? false,
    // `loadData` patches the saved value only when there is saved data.
    data: {
      uriMatchDetection:
        policyResponse.data != null
          ? policyResponse.data.uriMatchDetection
          : UriMatchStrategy.Domain,
    },
  }),
  rawData: (values) => values.data,
  invalid: (values) => values.data.uriMatchDetection == null,
  buildRequest: (values, { t }) => {
    if (values.data.uriMatchDetection == null) {
      throw new Error(t("invalidUriMatchDefaultPolicySetting"));
    }
    return {
      policy: {
        enabled: values.enabled ?? false,
        data: { uriMatchDetection: values.data.uriMatchDetection },
      },
      metadata: null,
    };
  },
  Fields: function UriMatchDefaultPolicyFields() {
    const { t } = useI18n();
    const { control } = useFormContext<PolicyEditorValues<UriMatchData>>();
    const uriMatch = useBitField({
      control,
      name: "data.uriMatchDetection",
      validators: [Validators.required],
    });
    return (
      <>
        <EnabledSwitch id="enabled" />
        <FormField
          controlId="uriMatchDetection"
          className="tw-flex-auto"
          label={t("uriMatchDetectionOptionsLabel")}
          control={uriMatch.control}
        >
          <Select<UriMatchStrategySetting>
            value={uriMatch.field.value ?? null}
            onChange={(value) => uriMatch.field.onChange(value ?? null)}
            onBlur={uriMatch.field.onBlur}
          >
            <SelectOption value={UriMatchStrategy.Domain} label={t("baseDomain")} />
            <SelectOption value={UriMatchStrategy.Host} label={t("host")} />
            <SelectOption value={UriMatchStrategy.Exact} label={t("exact")} />
            <SelectOption value={UriMatchStrategy.Never} label={t("never")} />
          </Select>
        </FormField>
      </>
    );
  },
};
