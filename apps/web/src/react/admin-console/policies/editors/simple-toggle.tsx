import { useFormContext } from "react-hook-form";

import { Checkbox, FormControl, Switch, useBitField } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import { PolicyEditorValues, ReactPolicyEditor } from "../policy-editor";

/** The `enabled` switch, `<bit-switch [formControl]="enabled">` with "Turn on policy". */
export function EnabledSwitch({
  id,
  labelKey = "enablePolicy",
  disabled = false,
}: {
  id?: string;
  labelKey?: string;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const { control } = useFormContext<PolicyEditorValues>();
  const enabled = useBitField({ control, name: "enabled" });
  return (
    <FormControl label={t(labelKey)}>
      <Switch
        id={id}
        selected={!!enabled.field.value}
        onChange={enabled.field.onChange}
        onBlur={enabled.field.onBlur}
        disabled={disabled}
        control={enabled.control}
      />
    </FormControl>
  );
}

/** The `enabled` checkbox, `<input bitCheckbox [formControl]="enabled">` with "Turn on". */
export function EnabledCheckbox({ labelKey = "turnOn" }: { labelKey?: string }) {
  const { t } = useI18n();
  const { control } = useFormContext<PolicyEditorValues>();
  const enabled = useBitField({ control, name: "enabled" });
  return (
    <FormControl label={t(labelKey)}>
      <Checkbox
        id="enabled"
        checked={!!enabled.field.value}
        onChange={(event) => enabled.field.onChange(event.target.checked)}
        onBlur={enabled.field.onBlur}
        control={enabled.control}
      />
    </FormControl>
  );
}

/** `ngOnInit` for an editor with no `data` group. */
export function enabledOnlyValues(policyResponse: { enabled?: boolean }): PolicyEditorValues<null> {
  return { enabled: policyResponse.enabled ?? false, data: null };
}

/** React port of `SimpleTogglePolicyComponent`. */
export const simpleTogglePolicyEditor: ReactPolicyEditor<null> = {
  defaultValues: enabledOnlyValues,
  Fields: function SimpleTogglePolicyFields() {
    return <EnabledSwitch />;
  },
};
