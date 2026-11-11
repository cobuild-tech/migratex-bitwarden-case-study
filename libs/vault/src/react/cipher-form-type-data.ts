import { normalizeExpiryYearFormat } from "@bitwarden/common/autofill/utils";
import { ClientType } from "@bitwarden/common/enums";
import { BankAccountType } from "@bitwarden/common/vault/enums/bank-account-type";
import { BankAccountView } from "@bitwarden/common/vault/models/view/bank-account.view";
import { CardView } from "@bitwarden/common/vault/models/view/card.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { DriversLicenseView } from "@bitwarden/common/vault/models/view/drivers-license.view";
import { IdentityView } from "@bitwarden/common/vault/models/view/identity.view";
import { PassportView } from "@bitwarden/common/vault/models/view/passport.view";
import { SshKeyView } from "@bitwarden/common/vault/models/view/ssh-key.view";

import type { CipherFormConfig } from "../cipher-form/abstractions/cipher-form-config.service";

/**
 * Framework-free rules of the cipher-form type sections (card, identity, passport, driver's
 * license, bank account, SSH key), copied from the Angular components in
 * `cipher-form/components/*-section`.
 */

type T = (key: string, ...args: unknown[]) => string;
type InitialValues = CipherFormConfig["initialValues"];
type Option<V> = { label: string; value: V };

// ---------------------------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------------------------

export type CardFormValue = {
  cardholderName: string | null | undefined;
  number: string | null | undefined;
  brand: string | null | undefined;
  expMonth: string | null | undefined;
  expYear: string | number | null | undefined;
  code: string | null | undefined;
};

export function cardBrandOptions(t: T): Option<string | null>[] {
  return [
    { label: "-- " + t("select") + " --", value: null },
    { label: "Visa", value: "Visa" },
    { label: "Mastercard", value: "Mastercard" },
    { label: "American Express", value: "Amex" },
    { label: "Discover", value: "Discover" },
    { label: "Diners Club", value: "Diners Club" },
    { label: "JCB", value: "JCB" },
    { label: "Maestro", value: "Maestro" },
    { label: "UnionPay", value: "UnionPay" },
    { label: "RuPay", value: "RuPay" },
    { label: t("other"), value: "Other" },
  ];
}

const MONTH_KEYS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

export function cardExpirationMonthOptions(t: T): Option<string | null>[] {
  return [
    { label: "-- " + t("select") + " --", value: null },
    ...MONTH_KEYS.map((key, i) => ({
      label: String(i + 1).padStart(2, "0") + " - " + t(key),
      value: String(i + 1),
    })),
  ];
}

/** `ngOnInit`: from the prefill cipher (initial values win with `??`) or for a new card (`||`). */
export function initialCardValue(
  prefill: CipherView | null,
  initialValues: InitialValues,
): CardFormValue {
  if (prefill) {
    const card = prefill.card ?? new CardView();
    return {
      cardholderName: initialValues?.cardholderName ?? card.cardholderName,
      number: initialValues?.number ?? card.number,
      brand: initialValues?.brand ?? card.brand,
      expMonth: initialValues?.expMonth ?? card.expMonth,
      expYear: initialValues?.expYear ?? card.expYear,
      code: initialValues?.code ?? card.code,
    };
  }
  return {
    cardholderName: initialValues?.cardholderName || "",
    number: initialValues?.number || "",
    expMonth: initialValues?.expMonth || "",
    expYear: initialValues?.expYear || "",
    code: initialValues?.code || "",
    brand: CardView.getCardBrandByPatterns(initialValues?.number) || "",
  };
}

/** The `number` control's subscriber: a detected brand replaces the selected one. */
export function withCardNumber(value: CardFormValue, number: string): CardFormValue {
  const brand = CardView.getCardBrandByPatterns(number);
  return { ...value, number, ...(brand ? { brand } : {}) };
}

export function patchCard(cipher: CipherView, value: CardFormValue): CipherView {
  cipher.card.cardholderName = value.cardholderName as string;
  cipher.card.number = value.number as string;
  cipher.card.brand = value.brand as string;
  cipher.card.expMonth = value.expMonth as string;
  cipher.card.expYear = normalizeExpiryYearFormat(value.expYear as string) ?? "";
  cipher.card.code = value.code as string;
  return cipher;
}

export function cardSectionHeading(brand: string | null | undefined, t: T): string {
  return brand && brand !== "Other" ? t("cardBrandDetails", brand) : t("cardDetails");
}

/** Card reveal events are logged only when shown and editing. */
export function shouldLogCardReveal(visible: boolean, mode: CipherFormConfig["mode"]): boolean {
  return visible && (mode === "edit" || mode === "partial-edit");
}

// ---------------------------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------------------------

export const IDENTITY_FIELDS = [
  "title",
  "firstName",
  "middleName",
  "lastName",
  "username",
  "company",
  "ssn",
  "passportNumber",
  "licenseNumber",
  "email",
  "phone",
  "address1",
  "address2",
  "address3",
  "city",
  "state",
  "postalCode",
  "country",
] as const;
export type IdentityField = (typeof IDENTITY_FIELDS)[number];
export type IdentityFormValue = Record<IdentityField, string | null | undefined>;

export function identityTitleOptions(t: T): Option<string | null>[] {
  return [
    { label: "-- " + t("select") + " --", value: null },
    ...["mr", "mrs", "ms", "mx", "dr"].map((key) => ({ label: t(key), value: t(key) })),
  ];
}

/**
 * `ngOnInit`. For an existing cipher Angular runs `initFromExistingCipher` and then
 * `populateFormData`, which overwrites every field with the identity's own value, so only
 * `initialValues.username` survives. A new identity takes every initial value (`||`).
 */
export function initialIdentityValue(
  prefill: CipherView | null,
  initialValues: InitialValues,
): IdentityFormValue {
  const iv = (initialValues ?? {}) as Partial<Record<IdentityField, string>>;
  if (prefill) {
    const identity = prefill.identity ?? new IdentityView();
    const value = {} as IdentityFormValue;
    for (const field of IDENTITY_FIELDS) {
      value[field] = identity[field];
    }
    value.username = iv.username ?? identity.username;
    return value;
  }
  const value = {} as IdentityFormValue;
  for (const field of IDENTITY_FIELDS) {
    value[field] = field === "title" ? null : iv[field] || "";
  }
  return value;
}

export function patchIdentity(cipher: CipherView, value: IdentityFormValue): CipherView {
  const data = new IdentityView();
  for (const field of IDENTITY_FIELDS) {
    (data as unknown as Record<string, unknown>)[field] = value[field];
  }
  cipher.identity = data;
  return cipher;
}

// ---------------------------------------------------------------------------------------------
// Passport and driver's license
// ---------------------------------------------------------------------------------------------

export const PASSPORT_FIELDS = [
  "surname",
  "givenName",
  "dateOfBirth",
  "sex",
  "birthPlace",
  "nationality",
  "issuingCountry",
  "passportNumber",
  "passportType",
  "nationalIdentificationNumber",
  "issuingAuthority",
  "issueDate",
  "expirationDate",
] as const;
export type PassportFormValue = Record<(typeof PASSPORT_FIELDS)[number], string | null | undefined>;

export const DRIVERS_LICENSE_FIELDS = [
  "firstName",
  "middleName",
  "lastName",
  "dateOfBirth",
  "licenseNumber",
  "issuingCountry",
  "issuingState",
  "issueDate",
  "expirationDate",
  "issuingAuthority",
  "licenseClass",
] as const;
export type DriversLicenseFormValue = Record<
  (typeof DRIVERS_LICENSE_FIELDS)[number],
  string | null | undefined
>;

const DATE_FIELDS = new Set(["dateOfBirth", "issueDate", "expirationDate"]);

/** The empty form: `""` for text controls, `null` for the date controls (`[undefined]`). */
function emptyValue<K extends string>(fields: readonly K[]): Record<K, string | null> {
  const value = {} as Record<K, string | null>;
  for (const field of fields) {
    value[field] = DATE_FIELDS.has(field) ? null : "";
  }
  return value;
}

/** Copies a view's fields over the empty form (`patchValue`). */
function fromView<K extends string>(
  fields: readonly K[],
  view: object | null | undefined,
): { value: Record<K, string | null | undefined>; prefilled: boolean } {
  const value: Record<K, string | null | undefined> = emptyValue(fields);
  if (!view) {
    return { value, prefilled: false };
  }
  for (const field of fields) {
    value[field] = (view as Record<string, string | null | undefined>)[field];
  }
  return { value, prefilled: true };
}

export function initialPassportValue(
  prefill: CipherView | null,
  original: CipherView | null,
): { value: PassportFormValue; prefilled: boolean } {
  return fromView(PASSPORT_FIELDS, prefill?.passport ?? original?.passport);
}

export function patchPassport(cipher: CipherView, value: PassportFormValue): CipherView {
  const data = new PassportView();
  Object.assign(data, value);
  cipher.passport = data;
  return cipher;
}

export function initialDriversLicenseValue(
  prefill: CipherView | null,
  original: CipherView | null,
): { value: DriversLicenseFormValue; prefilled: boolean } {
  return fromView(DRIVERS_LICENSE_FIELDS, prefill?.driversLicense ?? original?.driversLicense);
}

export function patchDriversLicense(
  cipher: CipherView,
  value: DriversLicenseFormValue,
): CipherView {
  const data = new DriversLicenseView();
  Object.assign(data, value);
  cipher.driversLicense = data;
  return cipher;
}

// ---------------------------------------------------------------------------------------------
// Bank account
// ---------------------------------------------------------------------------------------------

export const BANK_ACCOUNT_FIELDS = [
  "bankName",
  "nameOnAccount",
  "accountType",
  "accountNumber",
  "routingNumber",
  "branchNumber",
  "pin",
  "swiftCode",
  "iban",
  "bankContactPhone",
] as const;
export type BankAccountFormValue = Record<(typeof BANK_ACCOUNT_FIELDS)[number], string>;

export function bankAccountTypeOptions(t: T): Option<string>[] {
  return [
    { label: "-- " + t("bankAccountType") + " --", value: "" },
    { label: t("bankAccountTypeChecking"), value: BankAccountType.Checking },
    { label: t("bankAccountTypeSavings"), value: BankAccountType.Savings },
    {
      label: t("bankAccountTypeCertificateOfDeposit"),
      value: BankAccountType.CertificateOfDeposit,
    },
    { label: t("bankAccountTypeLineOfCredit"), value: BankAccountType.LineOfCredit },
    {
      label: t("bankAccountTypeInvestmentBrokerage"),
      value: BankAccountType.InvestmentBrokerage,
    },
    { label: t("bankAccountTypeMoneyMarket"), value: BankAccountType.MoneyMarket },
    { label: t("bankAccountTypeOther"), value: BankAccountType.Other },
  ];
}

/** `setInitialValues` (`|| ""`); `prefilled` is false when there is no bank account view. */
export function initialBankAccountValue(
  prefill: CipherView | null,
  original: CipherView | null,
): { value: BankAccountFormValue; prefilled: boolean } {
  const view = prefill?.bankAccount ?? original?.bankAccount;
  const value = {} as BankAccountFormValue;
  for (const field of BANK_ACCOUNT_FIELDS) {
    value[field] = ((view as unknown as Record<string, string> | undefined)?.[field] ||
      "") as string;
  }
  return { value, prefilled: !!view };
}

/** `setupNumericFilter`: digits only; empty stays empty. */
export function numericOnly(value: string): string {
  return value ? value.replace(/\D/g, "") : value;
}

export function patchBankAccount(cipher: CipherView, value: BankAccountFormValue): CipherView {
  const data = new BankAccountView();
  for (const field of BANK_ACCOUNT_FIELDS) {
    (data as unknown as Record<string, unknown>)[field] = value[field] ?? undefined;
  }
  cipher.bankAccount = data;
  return cipher;
}

// ---------------------------------------------------------------------------------------------
// SSH key
// ---------------------------------------------------------------------------------------------

export type SshKeyFormValue = { privateKey: string; publicKey: string; keyFingerprint: string };

export function sshKeyValue(view: {
  privateKey: string;
  publicKey: string;
  keyFingerprint: string;
}): SshKeyFormValue {
  return {
    privateKey: view.privateKey,
    publicKey: view.publicKey,
    keyFingerprint: view.keyFingerprint,
  };
}

/** Web has no clipboard read; `null` original means a new cipher (always editable). */
export function showSshImport(clientType: ClientType, original: CipherView | null): boolean {
  return clientType !== ClientType.Web && (original == null || !!original.edit);
}

export function patchSshKey(cipher: CipherView, value: SshKeyFormValue): CipherView {
  const data = new SshKeyView();
  data.privateKey = value.privateKey;
  data.publicKey = value.publicKey;
  data.keyFingerprint = value.keyFingerprint;
  cipher.sshKey = data;
  return cipher;
}
