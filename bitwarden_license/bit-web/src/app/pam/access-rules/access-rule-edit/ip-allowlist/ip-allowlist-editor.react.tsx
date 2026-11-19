import { ChangeEvent, useEffect } from "react";

import {
  Button,
  FormField,
  IconButton,
  Input,
  Typography,
  ValidatorFn,
  useControlState,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { CidrValidationService } from "./cidr-validation.service";
import { duplicateCidrValues } from "./cidr.validator";

/** One CIDR row. `key` stands in for Angular's track-by-control identity. */
export type CidrRow = { key: number; value: string };

let nextRowKey = 0;

export function cidrRow(value = ""): CidrRow {
  return { key: nextRowKey++, value };
}

/** The array-level errors the Angular `FormArray` validators report, in the same order. */
export function cidrArrayErrors(rows: readonly CidrRow[]): Record<string, true> | null {
  const values = rows.map((r) => r.value);
  if (duplicateCidrValues(values).size > 0) {
    return { duplicateCidrs: true };
  }
  if (!values.some((v) => v.trim() !== "")) {
    return { atLeastOneCidr: true };
  }
  return null;
}

/** Whether any row fails the per-row format check (`cidrValidator`); a blank row passes. */
export function anyRowInvalid(rows: readonly CidrRow[], isValid: (v: string) => boolean): boolean {
  return rows.some((r) => {
    const value = r.value.trim();
    return value !== "" && !isValid(value);
  });
}

export type IpAllowlistEditorProps = {
  rows: CidrRow[];
  /** User edits; the host marks the form dirty. */
  onChange: (rows: CidrRow[]) => void;
  /** Programmatic seeding (the initial empty row), which leaves the form pristine. */
  onSeed: (rows: CidrRow[]) => void;
  /** `cidrArray().touched`. */
  touched: boolean;
  onTouched: () => void;
  /** Bumped by the host's submit, as `markAllAsTouched` reaches every row control. */
  touchAllVersion: number;
  readonly?: boolean;
};

/** React port of `IpAllowlistEditorComponent`. */
export function IpAllowlistEditor({
  rows,
  onChange,
  onSeed,
  touched,
  onTouched,
  touchAllVersion,
  readonly = false,
}: IpAllowlistEditorProps) {
  const { t } = useI18n();

  // ngOnInit: keep at least one input to type into.
  useEffect(() => {
    if (rows.length === 0) {
      onSeed([cidrRow()]);
    }
    // Mount only, as ngOnInit.
  }, []);

  const duplicated = duplicateCidrValues(rows.map((r) => r.value));

  const addRow = () => {
    // `FormArray.push` leaves the form pristine; only removal marks it dirty.
    onSeed([...rows, cidrRow()]);
    onTouched();
  };

  const removeRow = (index: number) => {
    const next = rows.filter((_, i) => i !== index);
    onChange(next.length === 0 ? [cidrRow()] : next);
    onTouched();
  };

  const showAtLeastOne = touched && cidrArrayErrors(rows)?.atLeastOneCidr === true;

  return (
    <>
      <Typography as="p" variant="body2">
        {t("accessRuleIpAllowlistHelpText")}
      </Typography>

      <div className="tw-flex tw-flex-col tw-gap-2">
        {rows.map((row, index) => (
          <CidrRowField
            key={row.key}
            value={row.value}
            duplicate={duplicated.has(row.value.trim())}
            removable={!readonly && rows.length > 1}
            readonly={readonly}
            touchAllVersion={touchAllVersion}
            onChange={(value) => onChange(rows.map((r, i) => (i === index ? { ...r, value } : r)))}
            onBlur={onTouched}
            onRemove={() => removeRow(index)}
          />
        ))}
      </div>

      {showAtLeastOne && (
        <Typography as="p" variant="helper" className="tw-text-danger">
          {t("accessRuleIpAllowlistAtLeastOne")}
        </Typography>
      )}

      {!readonly && (
        <Button
          type="button"
          buttonType="secondary"
          startIcon="bwi-plus"
          className="tw-mt-3"
          onClick={addRow}
          id="ip-allowlist-editor_button_add-row"
        >
          {t("accessRuleIpAllowlistAddRow")}
        </Button>
      )}
    </>
  );
}

function CidrRowField({
  value,
  duplicate,
  removable,
  readonly,
  touchAllVersion,
  onChange,
  onBlur,
  onRemove,
}: {
  value: string;
  duplicate: boolean;
  removable: boolean;
  readonly: boolean;
  touchAllVersion: number;
  onChange: (value: string) => void;
  onBlur: () => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const cidrValidation = useService(CidrValidationService);

  // `invalidCidr` first, so a malformed repeated row shows the format error.
  const invalidCidr: ValidatorFn = ({ value: v }) => {
    const trimmed = String(v ?? "").trim();
    return trimmed === "" || cidrValidation.isValid(trimmed)
      ? null
      : { invalidCidr: { message: t("accessRuleIpAllowlistInvalidCidr") } };
  };
  const duplicateCidr: ValidatorFn = () =>
    duplicate ? { duplicateCidr: { message: t("accessRuleIpAllowlistDuplicateCidr") } } : null;

  const { state, markAsTouched } = useControlState({
    value,
    validators: [invalidCidr, duplicateCidr],
    touchAllVersion,
  });

  // `syncDuplicateErrors` marks a repeated row touched so its error shows at once.
  useEffect(() => {
    if (duplicate) {
      markAsTouched();
    }
  }, [duplicate]);

  return (
    <FormField
      label={t("accessRuleIpAllowlistCidrLabel")}
      control={state}
      readOnly={readonly}
      inlineEnd={
        removable ? (
          <IconButton
            icon="bwi-trash"
            type="button"
            buttonType="dangerGhost"
            title={t("accessRuleIpAllowlistRemoveRow")}
            label={t("accessRuleIpAllowlistRemoveRow")}
            onClick={onRemove}
          />
        ) : undefined
      }
    >
      <Input
        type="text"
        value={value}
        placeholder={t("accessRuleIpAllowlistCidrPlaceholder")}
        readOnly={readonly}
        onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
        onBlur={() => {
          markAsTouched();
          onBlur();
        }}
      />
    </FormField>
  );
}
