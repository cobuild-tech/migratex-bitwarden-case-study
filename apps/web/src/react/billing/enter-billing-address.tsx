import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";

import { FormField, Icon, Input, Select } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import {
  BillingAddress,
  findTaxIdTypeByValue,
  getTaxIdTypeForCountry,
  normalizeTaxIdValue,
  selectableCountries,
  taxIdTypes,
} from "../../app/billing/payment/types";
import { TaxIdWarningType, TaxIdWarningTypes } from "../../app/billing/warnings/types";

export type BillingAddressFields = {
  country: string;
  postalCode: string;
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  taxId: string | null;
};

export type BillingAddressScenario =
  | { type: "checkout"; supportsTaxId: boolean }
  | {
      type: "update";
      existing?: BillingAddress;
      supportsTaxId: boolean;
      taxIdWarning?: TaxIdWarningType;
    };

export const emptyBillingAddress = (): BillingAddressFields => ({
  country: "",
  postalCode: "",
  line1: null,
  line2: null,
  city: null,
  state: null,
  taxId: null,
});

export function getBillingAddressFromFields(fields: BillingAddressFields): BillingAddress {
  const { taxId, ...addressFields } = fields;
  const normalizedTaxId = taxId ? normalizeTaxIdValue(taxId) : null;
  const taxIdType = normalizedTaxId
    ? getTaxIdTypeForCountry(addressFields.country, normalizedTaxId)
    : null;
  return {
    ...addressFields,
    taxId: taxIdType ? { code: taxIdType.code, value: normalizedTaxId! } : null,
  };
}

export function EnterBillingAddress({
  scenario,
  value,
  onChange,
}: {
  scenario: BillingAddressScenario;
  value?: BillingAddressFields;
  onChange?: (value: BillingAddressFields) => void;
}) {
  const { t } = useI18n();
  const initial = useMemo<BillingAddressFields>(() => {
    const existing = scenario.type === "update" ? scenario.existing : undefined;
    return existing
      ? { ...emptyBillingAddress(), ...existing, taxId: existing.taxId?.value ?? null }
      : emptyBillingAddress();
  }, [scenario]);
  const [internal, setInternal] = useState(initial);
  const fields = value ?? internal;
  const previousSupportsTaxId = useRef<boolean | undefined>(undefined);
  const supportsTaxId =
    scenario.supportsTaxId &&
    fields.country !== "US" &&
    taxIdTypes.some((type) => type.iso === fields.country);

  const update = (patch: Partial<BillingAddressFields>) => {
    const next = { ...fields, ...patch };
    if (value === undefined) setInternal(next);
    onChange?.(next);
  };

  useEffect(() => {
    if (previousSupportsTaxId.current && !supportsTaxId && fields.taxId != null) {
      update({ taxId: null });
    }
    previousSupportsTaxId.current = supportsTaxId;
    // Only support changes initiate the Angular control's reset behavior.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supportsTaxId]);

  const types = taxIdTypes.filter((type) => type.iso === fields.country);
  const resolved =
    types.length === 1
      ? types[0]
      : fields.taxId
        ? findTaxIdTypeByValue(types, fields.taxId)
        : undefined;
  const warningActive =
    scenario.type === "update" && scenario.taxIdWarning === TaxIdWarningTypes.FailedVerification;
  let taxIdHint: string | null = null;
  if (supportsTaxId) {
    if (warningActive) {
      taxIdHint = resolved
        ? `${t("checkInputFormat")} ${t("taxIdFormatExample", resolved.example)}`
        : t("checkInputFormat");
    } else if (types.length === 1) {
      taxIdHint = t("taxIdFormatExample", types[0].example);
    } else if (resolved) {
      taxIdHint = t("recognizedTaxIdFormat", resolved.description);
    }
  }

  const field = (
    key: keyof BillingAddressFields,
    label: string,
    autocomplete?: string,
    testId?: string,
  ) => (
    <FormField label={t(label)} disableMargin>
      <Input
        value={fields[key] ?? ""}
        onChange={(event: ChangeEvent<HTMLInputElement>) =>
          update({ [key]: event.currentTarget.value })
        }
        autoComplete={autocomplete}
        data-testid={testId}
      />
    </FormField>
  );

  return (
    <div className="tw-grid tw-grid-cols-12 tw-gap-4">
      <div className="tw-col-span-6">
        <FormField label={t("country")} disableMargin required>
          <Select
            value={fields.country}
            onChange={(country) => update({ country: country ?? "" })}
            items={selectableCountries.map((country) => ({
              value: country.value,
              label: country.name,
              disabled: country.disabled,
            }))}
            data-testid="country"
          />
        </FormField>
      </div>
      <div className="tw-col-span-6">
        {field("postalCode", "zipPostalCodeLabel", "postal-code", "postal-code")}
      </div>
      {scenario.type === "update" && (
        <>
          <div className="tw-col-span-6">
            {field("line1", "address1", "address-line1", "address-line1")}
          </div>
          <div className="tw-col-span-6">
            {field("line2", "address2", "address-line2", "address-line2")}
          </div>
          <div className="tw-col-span-6">{field("city", "cityTown", "address-level2", "city")}</div>
          <div className="tw-col-span-6">
            {field("state", "stateProvince", "address-level1", "state")}
          </div>
        </>
      )}
      {supportsTaxId && (
        <div className="tw-col-span-12">
          <FormField
            label={t("taxIdNumber")}
            disableMargin
            hint={
              taxIdHint ? (
                <>
                  {warningActive && <Icon name="bwi-exclamation-triangle" className="tw-mr-1" />}
                  {taxIdHint}
                </>
              ) : undefined
            }
          >
            <Input
              value={fields.taxId ?? ""}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                update({ taxId: event.currentTarget.value })
              }
              data-testid="tax-id"
            />
          </FormField>
        </div>
      )}
    </div>
  );
}
