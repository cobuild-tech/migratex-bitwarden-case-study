import { ChangeEvent } from "react";
import { useFormContext } from "react-hook-form";

import { Utils } from "@bitwarden/common/platform/misc/utils";
import {
  Callout,
  Checkbox,
  FormControl,
  FormField,
  Input,
  runValidators,
  Select,
  SelectOption,
  Typography,
  useBitField,
  Validators,
} from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import {
  numberInputValue,
  patchData,
  PolicyEditorFieldsProps,
  PolicyEditorValues,
  ReactPolicyEditor,
} from "../policy-editor";

import { EnabledSwitch } from "./simple-toggle";

type MasterPasswordData = {
  minComplexity: number | null;
  minLength: number | null;
  requireUpper: boolean;
  requireLower: boolean;
  requireNumbers: boolean;
  requireSpecial: boolean;
  enforceOnLogin: boolean;
};

const MIN_LENGTH = Utils.minimumPasswordLength;
const MAX_LENGTH = Utils.maximumPasswordLength;
const minLengthValidators = [Validators.min(MIN_LENGTH), Validators.max(MAX_LENGTH)];

type CheckboxKey =
  "enforceOnLogin" | "requireUpper" | "requireLower" | "requireNumbers" | "requireSpecial";

function DataCheckbox({
  name,
  labelKey,
  className,
}: {
  name: CheckboxKey;
  labelKey: string;
  className?: string;
}) {
  const { t } = useI18n();
  const { control } = useFormContext<PolicyEditorValues<MasterPasswordData>>();
  const field = useBitField({ control, name: `data.${name}` });
  return (
    <FormControl label={t(labelKey)} className={className}>
      <Checkbox
        id={name}
        checked={!!field.field.value}
        onChange={(event) => field.field.onChange(event.target.checked)}
        onBlur={field.field.onBlur}
        control={field.control}
      />
    </FormControl>
  );
}

function MasterPasswordPolicyFields({ organization }: PolicyEditorFieldsProps) {
  const { t } = useI18n();
  const { control } = useFormContext<PolicyEditorValues<MasterPasswordData>>();
  const minComplexity = useBitField({ control, name: "data.minComplexity" });
  const minLength = useBitField({
    control,
    name: "data.minLength",
    validators: minLengthValidators,
  });

  return (
    <>
      <p>{t("masterPassPolicyDesc")}</p>
      {organization.keyConnectorEnabled && (
        <Callout type="info">{t("keyConnectorPolicyRestriction")}</Callout>
      )}
      <EnabledSwitch id="enabled" />
      <DataCheckbox name="enforceOnLogin" labelKey="enforceOnLoginDesc" />
      <FormField
        controlId="minComplexity"
        label={t("minComplexityScore")}
        control={minComplexity.control}
      >
        <Select<number>
          value={minComplexity.field.value}
          onChange={(value) => minComplexity.field.onChange(value ?? null)}
          onBlur={minComplexity.field.onBlur}
        >
          <SelectOption value={null} label={`-- ${t("select")} --`} />
          <SelectOption value={0} label={`${t("weak")} (0)`} />
          <SelectOption value={1} label={`${t("weak")} (1)`} />
          <SelectOption value={2} label={`${t("weak")} (2)`} />
          <SelectOption value={3} label={`${t("good")} (3)`} />
          <SelectOption value={4} label={`${t("strong")} (4)`} />
        </Select>
      </FormField>
      <FormField controlId="minLength" label={t("minCharacterLength")} control={minLength.control}>
        <Input
          {...minLength.field}
          type="number"
          min={MIN_LENGTH}
          max={MAX_LENGTH}
          value={minLength.field.value ?? ""}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            minLength.field.onChange(numberInputValue(event.currentTarget.value))
          }
          control={minLength.control}
        />
      </FormField>
      <Typography as="p" variant="body2" className="tw-mb-1 tw-text-muted">
        {t("characterRequirements")}
      </Typography>
      <DataCheckbox name="requireUpper" labelKey="uppercasePolicy" className="!tw-mb-2" />
      <DataCheckbox name="requireLower" labelKey="lowercasePolicy" className="!tw-mb-2" />
      <DataCheckbox name="requireNumbers" labelKey="numbersPolicy" className="!tw-mb-2" />
      <DataCheckbox name="requireSpecial" labelKey="specialCharactersPolicy" />
    </>
  );
}

/**
 * React port of `MasterPasswordPolicyComponent`, which the Angular register opens in a single-step
 * `MultiStepPolicyEditDialogComponent`.
 */
export const masterPasswordPolicyEditor: ReactPolicyEditor<MasterPasswordData> = {
  presentation: "multiStep",
  defaultValues: (policyResponse) => ({
    enabled: policyResponse.enabled ?? false,
    data: patchData<MasterPasswordData>(
      {
        minComplexity: 0,
        minLength: MIN_LENGTH,
        requireUpper: false,
        requireLower: false,
        requireNumbers: false,
        requireSpecial: false,
        enforceOnLogin: false,
      },
      policyResponse.data,
    ),
  }),
  rawData: (values) => values.data,
  invalid: (values) => runValidators(minLengthValidators, { value: values.data.minLength }) != null,
  Fields: MasterPasswordPolicyFields,
};
