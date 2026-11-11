import { ChangeEvent } from "react";
import { useFormContext } from "react-hook-form";

import {
  Checkbox,
  FormControl,
  FormControlGroup,
  FormField,
  Input,
  runValidators,
  Select,
  SelectOption,
  Typography,
  useBitField,
  ValidatorFn,
  Validators,
} from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";
import { BuiltIn, Profile } from "@bitwarden/generator-core";

import {
  numberInputValue,
  patchData,
  PolicyEditorValues,
  ReactPolicyEditor,
} from "../policy-editor";

import { EnabledSwitch } from "./simple-toggle";

const PASSWORD_POLICY_VALUE = "password";
const PASSPHRASE_POLICY_VALUE = "passphrase";

type PasswordGeneratorData = {
  overridePasswordType: string | null;
  minLength: number | null;
  useUpper: boolean | null;
  useLower: boolean | null;
  useNumbers: boolean | null;
  useSpecial: boolean | null;
  minNumbers: number | null;
  minSpecial: number | null;
  minNumberWords: number | null;
  capitalize: boolean | null;
  includeNumber: boolean | null;
};

type NumberKey = "minLength" | "minNumbers" | "minSpecial" | "minNumberWords";
type CheckboxKey =
  "useUpper" | "useLower" | "useNumbers" | "useSpecial" | "capitalize" | "includeNumber";

const passwordConstraints = BuiltIn.password.profiles[Profile.account]!.constraints.default;
const passphraseConstraints = BuiltIn.passphrase.profiles[Profile.account]!.constraints.default;

const RANGES: Record<NumberKey, { min: number; max: number }> = {
  minLength: { min: passwordConstraints.length!.min!, max: passwordConstraints.length!.max! },
  minNumbers: {
    min: passwordConstraints.minNumber!.min!,
    max: passwordConstraints.minNumber!.max!,
  },
  minSpecial: {
    min: passwordConstraints.minSpecial!.min!,
    max: passwordConstraints.minSpecial!.max!,
  },
  minNumberWords: {
    min: passphraseConstraints.numWords!.min!,
    max: passphraseConstraints.numWords!.max!,
  },
};

const VALIDATORS = Object.fromEntries(
  Object.entries(RANGES).map(([key, { min, max }]) => [
    key,
    [Validators.min(min), Validators.max(max)],
  ]),
) as Record<NumberKey, ValidatorFn[]>;

/** `isEnabled`: a section shows when the override is unset or picks its type. */
function shows(overridePasswordType: string | null | undefined, type: string) {
  return (overridePasswordType ?? type) === type;
}

function NumberField({ name, labelKey }: { name: NumberKey; labelKey: string }) {
  const { t } = useI18n();
  const { control } = useFormContext<PolicyEditorValues<PasswordGeneratorData>>();
  const field = useBitField({ control, name: `data.${name}`, validators: VALIDATORS[name] });
  return (
    <FormField label={t(labelKey)} control={field.control}>
      <Input
        {...field.field}
        type="number"
        min={RANGES[name].min}
        max={RANGES[name].max}
        value={field.field.value ?? ""}
        onChange={(event: ChangeEvent<HTMLInputElement>) =>
          field.field.onChange(numberInputValue(event.currentTarget.value))
        }
        control={field.control}
      />
    </FormField>
  );
}

function DataCheckbox({ name, labelKey }: { name: CheckboxKey; labelKey: string }) {
  const { t } = useI18n();
  const { control } = useFormContext<PolicyEditorValues<PasswordGeneratorData>>();
  const field = useBitField({ control, name: `data.${name}` });
  return (
    <FormControl label={t(labelKey)} disableMargin>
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

function PasswordGeneratorPolicyFields() {
  const { t } = useI18n();
  const { control } = useFormContext<PolicyEditorValues<PasswordGeneratorData>>();
  const overrideType = useBitField({ control, name: "data.overridePasswordType" });
  const type = overrideType.field.value;

  return (
    <>
      <p>{t("passwordGeneratorPolicyDescV2")}</p>
      <EnabledSwitch id="enabled" />
      <FormField
        controlId="overrideType"
        label={t("overridePasswordTypePolicyV2")}
        control={overrideType.control}
      >
        <Select<string>
          value={type}
          onChange={(value) => overrideType.field.onChange(value ?? null)}
          onBlur={overrideType.field.onBlur}
        >
          <SelectOption value={null} label={t("userPreference")} />
          <SelectOption value={PASSWORD_POLICY_VALUE} label={t("password")} />
          <SelectOption value={PASSPHRASE_POLICY_VALUE} label={t("passphrase")} />
        </Select>
      </FormField>

      {shows(type, PASSWORD_POLICY_VALUE) && (
        <>
          <Typography as="h3" variant="h3" className="tw-mt-4">
            {t("generatedPassword")}
          </Typography>
          <NumberField name="minLength" labelKey="minLength" />
          <NumberField name="minNumbers" labelKey="minNumbers" />
          <NumberField name="minSpecial" labelKey="minSpecialCharacters" />
          <FormControlGroup label={t("characterRequirements")}>
            <DataCheckbox name="useUpper" labelKey="uppercasePolicy" />
            <DataCheckbox name="useLower" labelKey="lowercasePolicy" />
            <DataCheckbox name="useNumbers" labelKey="numbersPolicy" />
            <DataCheckbox name="useSpecial" labelKey="specialCharactersPolicy" />
          </FormControlGroup>
        </>
      )}

      {shows(type, PASSPHRASE_POLICY_VALUE) && (
        <>
          <Typography as="h3" variant="h3" className="tw-mt-4">
            {t("generatedPassphrase")}
          </Typography>
          <NumberField name="minNumberWords" labelKey="minimumNumberOfWords" />
          <FormControlGroup label={t("characterRequirements")}>
            <DataCheckbox name="capitalize" labelKey="uppercasePolicy" />
            <DataCheckbox name="includeNumber" labelKey="numbersPolicy" />
          </FormControlGroup>
        </>
      )}
    </>
  );
}

/** React port of `PasswordGeneratorPolicyComponent`. */
export const passwordGeneratorPolicyEditor: ReactPolicyEditor<PasswordGeneratorData> = {
  defaultValues: (policyResponse) => ({
    enabled: policyResponse.enabled ?? false,
    data: patchData<PasswordGeneratorData>(
      {
        overridePasswordType: null,
        minLength: null,
        useUpper: null,
        useLower: null,
        useNumbers: null,
        useSpecial: null,
        minNumbers: null,
        minSpecial: null,
        minNumberWords: null,
        capitalize: null,
        includeNumber: null,
      },
      policyResponse.data,
    ),
  }),
  rawData: (values) => values.data,
  // Hidden sections keep their controls, so their validators still count, as in Angular.
  invalid: (values) =>
    (Object.keys(VALIDATORS) as NumberKey[]).some(
      (key) => runValidators(VALIDATORS[key], { value: values.data[key] }) != null,
    ),
  Fields: PasswordGeneratorPolicyFields,
};
