// Angular-free billing address helpers, split out of `enter-billing-address.component.ts` so services
// and React code can use them without importing the Angular component.
import { getTaxIdTypeForCountry, normalizeTaxIdValue } from "../types";

export interface BillingAddressControls {
  country: string;
  postalCode: string;
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  taxId: string | null;
}

export const getBillingAddressFromControls = (controls: BillingAddressControls) => {
  const { taxId, ...addressFields } = controls;
  const normalizedTaxId = taxId ? normalizeTaxIdValue(taxId) : null;
  const taxIdType = normalizedTaxId
    ? getTaxIdTypeForCountry(addressFields.country, normalizedTaxId)
    : null;
  return taxIdType
    ? { ...addressFields, taxId: { code: taxIdType.code, value: normalizedTaxId! } }
    : { ...addressFields, taxId: null };
};
