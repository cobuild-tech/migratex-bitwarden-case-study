import { BillingAddress, getTaxIdTypeForCountry, normalizeTaxIdValue } from "./types";

/** Raw billing-address field values (framework-free; shared by the Angular form and React). */
export interface BillingAddressControls {
  country: string;
  postalCode: string;
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  taxId: string | null;
}

export const getBillingAddressFromControls = (controls: BillingAddressControls): BillingAddress => {
  const { taxId, ...addressFields } = controls;
  const normalizedTaxId = taxId ? normalizeTaxIdValue(taxId) : null;
  const taxIdType = normalizedTaxId
    ? getTaxIdTypeForCountry(addressFields.country, normalizedTaxId)
    : null;
  return taxIdType
    ? { ...addressFields, taxId: { code: taxIdType.code, value: normalizedTaxId! } }
    : { ...addressFields, taxId: null };
};
