import { ChangeEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SdkService } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import {
  Card,
  FormField,
  IconButton,
  Input,
  PasswordInputToggle,
  SectionHeader,
  Select,
  Typography,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { generate_ssh_key } from "@bitwarden/sdk-internal";

import { SshImportPromptService } from "../services/ssh-import-prompt.service";

import { LoginDetailsSection } from "./cipher-form-login-sections";
import { DateFieldGroup } from "./cipher-form-sections";
import { useCipherFormContainer, useInvalidCount } from "./cipher-form-store";
import {
  bankAccountTypeOptions,
  BankAccountFormValue,
  cardBrandOptions,
  cardExpirationMonthOptions,
  CardFormValue,
  cardSectionHeading,
  DriversLicenseFormValue,
  identityTitleOptions,
  IdentityField,
  IdentityFormValue,
  initialBankAccountValue,
  initialCardValue,
  initialDriversLicenseValue,
  initialIdentityValue,
  initialPassportValue,
  numericOnly,
  PassportFormValue,
  patchBankAccount,
  patchCard,
  patchDriversLicense,
  patchIdentity,
  patchPassport,
  patchSshKey,
  shouldLogCardReveal,
  showSshImport,
  SshKeyFormValue,
  sshKeyValue,
  withCardNumber,
} from "./cipher-form-type-data";

/**
 * React ports of the cipher-form type sections. Each section holds its own value, patches the
 * shared cipher on every change (Angular's `valueChanges` subscriber) and on init when Angular's
 * `patchValue`/`setValue` in `ngOnInit` would emit, and reports invalid date fields to the form.
 */

export type TypeSectionProps = {
  originalCipherView?: CipherView | null;
  /** `[disabled]="config.mode === 'partial-edit'"`. */
  disabled?: boolean;
};

const SECTION_CLASS = "tw-mb-5 bit-compact:tw-mb-4";

function Heading({ children }: { children: ReactNode }) {
  return (
    <SectionHeader>
      <Typography as="h2" variant="h6">
        {children}
      </Typography>
    </SectionHeader>
  );
}

/** Section value state that patches the cipher on change (and on init when asked). */
function useSectionValue<V>(
  initial: () => { value: V; emitInitial: boolean },
  patch: (c: CipherView, v: V) => CipherView,
) {
  const container = useCipherFormContainer();
  const [state] = useState(initial);
  const [value, setValue] = useState<V>(state.value);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      if (!state.emitInitial) {
        return;
      }
    }
    container.patchCipher((cipher) => patch(cipher, value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return [value, setValue] as const;
}

/** Sums each date group's `fieldCount` into the section's invalid count. */
function useDateValidity(section: string) {
  const [errors, setErrors] = useState<Record<string, { fieldCount: number } | null>>({});
  const total = Object.values(errors).reduce((count, error) => count + (error?.fieldCount ?? 0), 0);
  useInvalidCount(
    section,
    total,
    Object.values(errors).some((error) => error != null),
  );
  return (field: string) => (error: { fieldCount: number } | null) =>
    setErrors((current) =>
      current[field]?.fieldCount === error?.fieldCount &&
      (current[field] == null) === (error == null)
        ? current
        : { ...current, [field]: error },
    );
}

function textInput<V extends Record<string, unknown>>(
  value: V,
  setValue: (update: (v: V) => V) => void,
  field: keyof V & string,
  disabled: boolean,
) {
  return {
    value: (value[field] as string | null | undefined) ?? "",
    disabled,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const next = event.currentTarget.value;
      setValue((v) => ({ ...v, [field]: next }));
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------------------------

/** React port of `vault-card-details-section`. */
export function CardDetailsSection({ disabled = false }: TypeSectionProps) {
  const { t } = useI18n();
  const container = useCipherFormContainer();
  const events = useService(EventCollectionService);
  const brands = useMemo(() => cardBrandOptions(t), [t]);
  const months = useMemo(() => cardExpirationMonthOptions(t), [t]);
  const [value, setValue] = useSectionValue<CardFormValue>(
    () => ({
      value: initialCardValue(container.getInitialCipherView(), container.config.initialValues),
      emitInitial: true,
    }),
    patchCard,
  );
  const off = disabled || container.formDisabled;

  const logReveal = async (visible: boolean, event: EventType) => {
    const { mode, originalCipher } = container.config;
    if (shouldLogCardReveal(visible, mode) && originalCipher) {
      await events.collect(event, originalCipher.id, false, originalCipher.organizationId);
    }
  };

  return (
    <section className={SECTION_CLASS}>
      <Heading>{cardSectionHeading(value.brand, t)}</Heading>
      <Card>
        <FormField controlId="cardholderName" label={t("cardholderName")}>
          <Input {...textInput(value, setValue, "cardholderName", off)} />
        </FormField>
        <FormField
          controlId="cardNumber"
          label={t("number")}
          suffix={
            <PasswordInputToggle
              data-testid="visibility-for-card-number"
              onToggledChange={(v) =>
                void logReveal(v, EventType.Cipher_ClientToggledCardNumberVisible)
              }
            />
          }
        >
          <Input
            type="password"
            className="tw-font-mono"
            value={value.number ?? ""}
            disabled={off}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              const number = event.currentTarget.value;
              setValue((v) => withCardNumber(v, number));
            }}
          />
        </FormField>
        <FormField controlId="cardBrand" label={t("brand")}>
          <Select<string>
            items={brands}
            value={value.brand ?? null}
            disabled={off}
            onChange={(brand) => setValue((v) => ({ ...v, brand: brand ?? null }))}
          />
        </FormField>
        <div className="tw-flex tw-flex-wrap tw-gap-1">
          <FormField controlId="cardExpMonth" className="tw-flex-1" label={t("expirationMonth")}>
            <Select<string>
              items={months}
              value={value.expMonth ?? null}
              disabled={off}
              onChange={(expMonth) => setValue((v) => ({ ...v, expMonth: expMonth ?? null }))}
            />
          </FormField>
          <FormField controlId="cardExpYear" className="tw-flex-1" label={t("expirationYear")}>
            <Input
              type="number"
              value={value.expYear ?? ""}
              disabled={off}
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                // `type="number"` controls write a number (or null when empty).
                const raw = event.currentTarget.value;
                setValue((v) => ({ ...v, expYear: raw === "" ? null : Number(raw) }));
              }}
            />
          </FormField>
        </div>
        <FormField
          controlId="cardCode"
          label={t("securityCode")}
          disableMargin
          suffix={
            <PasswordInputToggle
              data-testid="visibility-for-card-code"
              onToggledChange={(v) =>
                void logReveal(v, EventType.Cipher_ClientToggledCardCodeVisible)
              }
            />
          }
        >
          <Input
            type="password"
            className="tw-font-mono"
            {...textInput(value, setValue, "code", off)}
          />
        </FormField>
      </Card>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------------------------

/** React port of `vault-identity-section`. */
export function IdentitySection({ disabled = false }: TypeSectionProps) {
  const { t } = useI18n();
  const container = useCipherFormContainer();
  const titles = useMemo(() => identityTitleOptions(t), [t]);
  const [value, setValue] = useSectionValue<IdentityFormValue>(
    () => ({
      value: initialIdentityValue(container.getInitialCipherView(), container.config.initialValues),
      emitInitial: true,
    }),
    patchIdentity,
  );
  const off = disabled || container.formDisabled;

  const field = (
    name: IdentityField,
    label: string,
    options: { last?: boolean; secret?: string } = {},
  ) => (
    <FormField
      label={t(label)}
      disableMargin={options.last}
      suffix={options.secret ? <PasswordInputToggle data-testid={options.secret} /> : undefined}
    >
      <Input
        type={options.secret ? "password" : undefined}
        {...textInput(value, setValue, name, off)}
      />
    </FormField>
  );

  return (
    <>
      <section className={SECTION_CLASS}>
        <Heading>{t("personalDetails")}</Heading>
        <Card>
          <FormField label={t("title")}>
            <Select<string>
              items={titles}
              value={value.title ?? null}
              disabled={off}
              onChange={(title) => setValue((v) => ({ ...v, title: title ?? null }))}
            />
          </FormField>
          {field("firstName", "firstName")}
          {field("middleName", "middleName")}
          {field("lastName", "lastName")}
          {field("username", "username")}
          {field("company", "company", { last: true })}
        </Card>
      </section>
      <section className={SECTION_CLASS}>
        <Heading>{t("identification")}</Heading>
        <Card>
          {field("ssn", "ssn", { secret: "visibility-for-ssn" })}
          {field("passportNumber", "passportNumber", { secret: "visibility-for-passport-number" })}
          {field("licenseNumber", "licenseNumber", { last: true })}
        </Card>
      </section>
      <section className={SECTION_CLASS}>
        <Heading>{t("contactInfo")}</Heading>
        <Card>
          {field("email", "email")}
          {field("phone", "phone", { last: true })}
        </Card>
      </section>
      <section className={SECTION_CLASS}>
        <Heading>{t("address")}</Heading>
        <Card>
          {field("address1", "address1")}
          {field("address2", "address2")}
          {field("address3", "address3")}
          {field("city", "cityTown")}
          {field("state", "stateProvince")}
          {field("postalCode", "zipPostalCodeLabel")}
          {field("country", "country", { last: true })}
        </Card>
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Passport
// ---------------------------------------------------------------------------------------------

/** React port of `vault-passport-section`. */
export function PassportSection({ originalCipherView = null, disabled = false }: TypeSectionProps) {
  const { t } = useI18n();
  const container = useCipherFormContainer();
  const [value, setValue] = useSectionValue<PassportFormValue>(() => {
    const init = initialPassportValue(container.getInitialCipherView(), originalCipherView);
    return { value: init.value, emitInitial: init.prefilled };
  }, patchPassport);
  const off = disabled || container.formDisabled;
  const validity = useDateValidity("passportDetails");

  const text = (name: keyof PassportFormValue & string, label: string, testId: string) => (
    <FormField label={t(label)}>
      <Input data-testid={testId} {...textInput(value, setValue, name, off)} />
    </FormField>
  );
  const secret = (name: keyof PassportFormValue & string, label: string, testId: string) => (
    <FormField label={t(label)} suffix={<PasswordInputToggle />}>
      <Input
        type="password"
        className="tw-font-mono"
        data-testid={testId}
        {...textInput(value, setValue, name, off)}
      />
    </FormField>
  );
  const date = (name: "dateOfBirth" | "issueDate" | "expirationDate", prefix: string) => (
    <DateFieldGroup
      monthLabel={t(`${prefix}Month`)}
      dayLabel={t(`${prefix}Day`)}
      yearLabel={t(`${prefix}Year`)}
      value={value[name]}
      disabled={off}
      touchAllVersion={container.touchAllVersion}
      onValidityChange={validity(name)}
      onChange={(next) => setValue((v) => ({ ...v, [name]: next }))}
    />
  );

  return (
    <section className={SECTION_CLASS}>
      <Heading>{t("passportDetails")}</Heading>
      <Card>
        {text("givenName", "firstName", "given-name")}
        {text("surname", "lastName", "surname")}
        {date("dateOfBirth", "birth")}
        {text("sex", "sex", "sex")}
        {text("birthPlace", "birthPlace", "birth-place")}
        {text("nationality", "nationality", "nationality")}
        {secret("passportNumber", "passportNumber", "passport-number")}
        {text("passportType", "passportType", "passport-type")}
        {secret(
          "nationalIdentificationNumber",
          "nationalIdentificationNumber",
          "national-identification-number",
        )}
        {text("issuingCountry", "issuingCountry", "issuing-country")}
        {text("issuingAuthority", "issuingAuthority", "issuing-authority")}
        {date("issueDate", "issue")}
        {date("expirationDate", "expiration")}
      </Card>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Driver's license
// ---------------------------------------------------------------------------------------------

/** React port of `vault-drivers-license-section`. */
export function DriversLicenseSection({
  originalCipherView = null,
  disabled = false,
}: TypeSectionProps) {
  const { t } = useI18n();
  const container = useCipherFormContainer();
  const [value, setValue] = useSectionValue<DriversLicenseFormValue>(() => {
    const init = initialDriversLicenseValue(container.getInitialCipherView(), originalCipherView);
    return { value: init.value, emitInitial: init.prefilled };
  }, patchDriversLicense);
  const off = disabled || container.formDisabled;
  const validity = useDateValidity("driversLicenseDetails");

  const text = (name: keyof DriversLicenseFormValue & string, label = name, last = false) => (
    <FormField controlId={name} label={t(label)} disableMargin={last}>
      <Input type="text" {...textInput(value, setValue, name, off)} />
    </FormField>
  );
  const date = (name: "dateOfBirth" | "issueDate" | "expirationDate", prefix: string) => (
    <DateFieldGroup
      monthLabel={t(`${prefix}Month`)}
      dayLabel={t(`${prefix}Day`)}
      yearLabel={t(`${prefix}Year`)}
      value={value[name]}
      disabled={off}
      touchAllVersion={container.touchAllVersion}
      onValidityChange={validity(name)}
      onChange={(next) => setValue((v) => ({ ...v, [name]: next }))}
    />
  );

  return (
    <section className={SECTION_CLASS}>
      <Heading>{t("driversLicenseDetails")}</Heading>
      <Card>
        {text("firstName")}
        {text("middleName")}
        {text("lastName")}
        <FormField
          controlId="licenseNumber"
          label={t("licenseNumber")}
          suffix={<PasswordInputToggle />}
        >
          <Input
            type="password"
            className="tw-font-mono"
            {...textInput(value, setValue, "licenseNumber", off)}
          />
        </FormField>
        {date("dateOfBirth", "birth")}
        {text("issuingCountry")}
        {text("issuingState")}
        {text("issuingAuthority")}
        {date("issueDate", "issue")}
        {date("expirationDate", "expiration")}
        {text("licenseClass", "licenseClass", true)}
      </Card>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Bank account
// ---------------------------------------------------------------------------------------------

/** React port of `vault-bank-account-section`. */
export function BankAccountSection({
  originalCipherView = null,
  disabled = false,
}: TypeSectionProps) {
  const { t } = useI18n();
  const container = useCipherFormContainer();
  const accountTypes = useMemo(() => bankAccountTypeOptions(t), [t]);
  const [value, setValue] = useSectionValue<BankAccountFormValue>(() => {
    const init = initialBankAccountValue(container.getInitialCipherView(), originalCipherView);
    return { value: init.value, emitInitial: init.prefilled };
  }, patchBankAccount);
  const off = disabled || container.formDisabled;

  const text = (name: keyof BankAccountFormValue & string, label: string, testId: string) => (
    <FormField label={t(label)}>
      <Input data-testid={testId} {...textInput(value, setValue, name, off)} />
    </FormField>
  );
  const secret = (
    name: keyof BankAccountFormValue & string,
    label: string,
    testId: string,
    toggleTestId?: string,
  ) => (
    <FormField label={t(label)} suffix={<PasswordInputToggle data-testid={toggleTestId} />}>
      <Input
        type="password"
        data-testid={testId}
        inputMode={name === "pin" ? "numeric" : undefined}
        value={value[name]}
        disabled={off}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const raw = event.currentTarget.value;
          const next = name === "pin" ? numericOnly(raw) : raw;
          setValue((v) => ({ ...v, [name]: next }));
        }}
      />
    </FormField>
  );

  return (
    <section className={SECTION_CLASS}>
      <Heading>{t("bankAccountDetails")}</Heading>
      <Card>
        {text("bankName", "bankName", "bank-name")}
        {text("nameOnAccount", "nameOnAccount", "name-on-account")}
        <FormField label={t("bankAccountType")}>
          <Select<string>
            data-testid="account-type"
            items={accountTypes}
            value={value.accountType}
            disabled={off}
            onChange={(accountType) => setValue((v) => ({ ...v, accountType: accountType ?? "" }))}
          />
        </FormField>
        {secret(
          "accountNumber",
          "accountNumber",
          "account-number",
          "toggle-account-number-visibility",
        )}
        {text("routingNumber", "bankRoutingNumber", "routing-number")}
        {text("branchNumber", "branchNumber", "branch-number")}
        {secret("pin", "pin", "pin", "toggle-pin-visibility")}
        {secret("swiftCode", "swiftCode", "swift-code")}
        {secret("iban", "iban", "iban")}
        {text("bankContactPhone", "bankContactPhone", "bank-contact-phone")}
      </Card>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// SSH key
// ---------------------------------------------------------------------------------------------

/** React port of `vault-sshkey-section`. Generates an Ed25519 key for a new cipher. */
export function SshKeySection({ originalCipherView = null }: TypeSectionProps) {
  const { t } = useI18n();
  const container = useCipherFormContainer();
  const sdk = useService(SdkService);
  const sshImport = useService(SshImportPromptService);
  const platform = useService(PlatformUtilsService);
  const [value, setValue] = useState<SshKeyFormValue | null>(() => {
    const view = container.getInitialCipherView()?.sshKey ?? originalCipherView?.sshKey;
    return view ? sshKeyValue(view) : null;
  });
  const showImport = showSshImport(platform.getClientType(), originalCipherView);

  useEffect(() => {
    if (value != null) {
      return;
    }
    let cancelled = false;
    void (async () => {
      await firstValueFrom(sdk.client$);
      const key = generate_ssh_key("Ed25519");
      if (!cancelled) {
        setValue({
          privateKey: key.privateKey,
          publicKey: key.publicKey,
          keyFingerprint: key.fingerprint,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // `setValue` in `ngOnInit` (prefill or generated) and every import emit.
  useEffect(() => {
    if (value != null) {
      container.patchCipher((cipher) => patchSshKey(cipher, value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const importFromClipboard = async () => {
    const key = await sshImport.importSshKeyFromClipboard();
    if (key != null) {
      setValue(sshKeyValue(key));
    }
  };
  const off = container.formDisabled;

  return (
    <section className={SECTION_CLASS}>
      <Heading>{t("typeSshKey")}</Heading>
      <Card>
        <FormField
          controlId="privateKey"
          label={t("sshPrivateKey")}
          readOnly
          suffix={[
            <PasswordInputToggle key="toggle" data-testid="toggle-privateKey-visibility" />,
            ...(showImport
              ? [
                  <IconButton
                    key="import"
                    type="button"
                    icon="bwi-import"
                    data-testid="import-privateKey"
                    label={t("importSshKeyFromClipboard")}
                    onClick={() => void importFromClipboard()}
                  />,
                ]
              : []),
          ]}
        >
          <Input type="password" readOnly disabled={off} value={value?.privateKey ?? ""} />
        </FormField>
        <FormField controlId="publicKey" label={t("sshPublicKey")} readOnly>
          <Input readOnly disabled={off} value={value?.publicKey ?? ""} />
        </FormField>
        <FormField controlId="keyFingerprint" label={t("sshFingerprint")} readOnly>
          <Input readOnly disabled={off} value={value?.keyFingerprint ?? ""} />
        </FormField>
      </Card>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------------------------

/**
 * The type section the Angular `cipher-form` template renders for `cipherType`, or `null` for a
 * type without one here (Secure Note has none).
 */
export function renderBuiltInTypeSection(
  cipherType: CipherType | null | undefined,
  mode: string,
  originalCipherView: CipherView | null,
): ReactNode {
  const disabled = mode === "partial-edit";
  switch (cipherType) {
    case CipherType.Login:
      return <LoginDetailsSection />;
    case CipherType.Identity:
      return <IdentitySection disabled={disabled} originalCipherView={originalCipherView} />;
    case CipherType.Card:
      return <CardDetailsSection disabled={disabled} originalCipherView={originalCipherView} />;
    case CipherType.SshKey:
      return <SshKeySection originalCipherView={originalCipherView} />;
    case CipherType.BankAccount:
      return <BankAccountSection disabled={disabled} originalCipherView={originalCipherView} />;
    case CipherType.DriversLicense:
      return <DriversLicenseSection disabled={disabled} originalCipherView={originalCipherView} />;
    case CipherType.Passport:
      return <PassportSection disabled={disabled} originalCipherView={originalCipherView} />;
    default:
      return null;
  }
}
