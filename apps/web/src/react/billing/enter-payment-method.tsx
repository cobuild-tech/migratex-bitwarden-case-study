import { ChangeEvent, forwardRef, useEffect, useId, useImperativeHandle, useState } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import {
  Callout,
  FormControl,
  FormControlGroup,
  FormField,
  Input,
  RadioInput,
  Select,
  ToastService,
  Typography,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { BraintreeService } from "../../app/billing/services/braintree.service";
import { StripeService } from "../../app/billing/services/stripe.service";
import {
  AccountCreditPaymentMethod,
  isTokenizablePaymentMethod,
  selectableCountries,
  TokenizablePaymentMethod,
  TokenizedPaymentMethod,
} from "../../app/billing/payment/types";

export type PaymentMethodOption = TokenizablePaymentMethod | AccountCreditPaymentMethod;
export type PaymentMethodFields = {
  type: PaymentMethodOption;
  bankAccount: {
    routingNumber: string;
    accountNumber: string;
    accountHolderName: string;
    accountHolderType: "" | "company" | "individual";
  };
  billingAddress: { country: string; postalCode: string };
};

export type EnterPaymentMethodHandle = {
  tokenize: () => Promise<TokenizedPaymentMethod | null>;
  validate: () => boolean;
};

export const emptyPaymentMethod = (): PaymentMethodFields => ({
  type: "card",
  bankAccount: {
    routingNumber: "",
    accountNumber: "",
    accountHolderName: "",
    accountHolderType: "",
  },
  billingAddress: { country: "", postalCode: "" },
});

export const EnterPaymentMethod = forwardRef<
  EnterPaymentMethodHandle,
  {
    value?: PaymentMethodFields;
    onChange?: (value: PaymentMethodFields) => void;
    showBankAccount?: boolean;
    showPayPal?: boolean;
    showAccountCredit?: boolean;
    hasEnoughAccountCredit?: boolean;
    includeBillingAddress?: boolean;
  }
>(function EnterPaymentMethod(
  {
    value,
    onChange,
    showBankAccount = true,
    showPayPal = true,
    showAccountCredit = false,
    hasEnoughAccountCredit = true,
    includeBillingAddress = false,
  },
  ref,
) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const log = useService(LogService);
  const stripe = useService(StripeService);
  const braintree = useService(BraintreeService);
  const toast = useService(ToastService);
  const [internal, setInternal] = useState(emptyPaymentMethod);
  const [bankTouched, setBankTouched] = useState(false);
  const fields = value ?? internal;
  const instanceId = useId().replaceAll(":", "");
  const showBillingDetails = includeBillingAddress && fields.type !== "payPal";
  const bankVisible =
    showBankAccount && (!includeBillingAddress || fields.billingAddress.country === "US");

  const update = (next: PaymentMethodFields) => {
    if (value === undefined) setInternal(next);
    onChange?.(next);
  };
  const patch = (next: Partial<PaymentMethodFields>) => update({ ...fields, ...next });

  useEffect(() => {
    stripe.loadStripe(
      instanceId,
      {
        cardNumber: `#stripe-card-number-${instanceId}`,
        cardExpiry: `#stripe-card-expiry-${instanceId}`,
        cardCvc: `#stripe-card-cvc-${instanceId}`,
      },
      true,
    );
    if (showPayPal) braintree.loadBraintree(`#braintree-container-${instanceId}`, false);
    return () => stripe.unloadStripe(instanceId);
  }, [braintree, instanceId, showPayPal, stripe]);

  useEffect(() => {
    if (includeBillingAddress && fields.billingAddress.country === "") {
      patch({ billingAddress: { ...fields.billingAddress, country: "US" } });
      return;
    }
    if (!bankVisible && fields.type === "bankAccount") patch({ type: "card" });
    // Mirrors the Angular form enable/disable transitions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bankVisible, includeBillingAddress]);

  useEffect(() => {
    if (fields.type === "card") stripe.mountElements(instanceId);
    if (fields.type === "payPal") braintree.createDropin();
  }, [braintree, fields.type, instanceId, stripe]);

  const bankValid = Object.values(fields.bankAccount).every(Boolean);
  useImperativeHandle(ref, () => ({
    validate: () => {
      if (fields.type !== "bankAccount") return true;
      setBankTouched(true);
      return bankValid;
    },
    tokenize: async () => {
      if (!isTokenizablePaymentMethod(fields.type)) {
        throw new Error(`Attempted to tokenize a non-tokenizable payment method: ${fields.type}`);
      }
      try {
        let token: string;
        if (fields.type === "bankAccount") {
          setBankTouched(true);
          if (!bankValid)
            throw new Error("Attempted to tokenize invalid bank account information.");
          const secret = await stripe.createSetupIntent("bankAccount");
          token = await stripe.setupBankAccountPaymentMethod(
            secret,
            fields.bankAccount,
            includeBillingAddress ? fields.billingAddress : undefined,
          );
        } else if (fields.type === "card") {
          const secret = await stripe.createSetupIntent("card");
          token = await stripe.setupCardPaymentMethod(
            instanceId,
            secret,
            includeBillingAddress ? fields.billingAddress : undefined,
          );
        } else {
          token = await braintree.requestPaymentMethod();
        }
        return { type: fields.type, token };
      } catch (error) {
        if (!error) return null;
        log.error(error);
        if (fields.type === "card") {
          if (
            typeof error === "object" &&
            "message" in error &&
            typeof error.message === "string"
          ) {
            toast.showToast({ variant: "error", title: "", message: error.message });
          }
          return null;
        }
        if (fields.type === "payPal" && error === "No payment method is available.") {
          toast.showToast({ variant: "error", title: "", message: i18n.t("clickPayWithPayPal") });
          return null;
        }
        throw error;
      }
    },
  }));

  const bankField = (key: keyof PaymentMethodFields["bankAccount"], label: string) => (
    <FormField
      label={t(label)}
      required
      disableMargin
      control={
        bankTouched && !fields.bankAccount[key]
          ? {
              status: "INVALID",
              touched: true,
              dirty: false,
              errors: { required: true },
              required: true,
              requiredTrue: false,
            }
          : undefined
      }
    >
      <Input
        value={fields.bankAccount[key]}
        onChange={(event: ChangeEvent<HTMLInputElement>) =>
          patch({ bankAccount: { ...fields.bankAccount, [key]: event.currentTarget.value } })
        }
      />
    </FormField>
  );

  return (
    <div>
      {showBillingDetails && <Typography variant="h5">{t("paymentMethod")}</Typography>}
      <FormControlGroup
        value={fields.type}
        onChange={(type) => patch({ type: type as PaymentMethodOption })}
      >
        <div className="tw-mb-4 tw-text-lg">
          <FormControl inline label={t("creditCard")}>
            <RadioInput value="card" />
          </FormControl>
          {bankVisible && (
            <FormControl inline label={t("bankAccount")}>
              <RadioInput value="bankAccount" />
            </FormControl>
          )}
          {showPayPal && (
            <FormControl inline label={t("payPal")}>
              <RadioInput value="payPal" />
            </FormControl>
          )}
          {showAccountCredit && (
            <FormControl inline label={t("accountCredit")}>
              <RadioInput value="accountCredit" />
            </FormControl>
          )}
        </div>
      </FormControlGroup>

      {fields.type === "card" && (
        <div className="tw-grid tw-grid-cols-2 tw-gap-4 tw-mb-4">
          <div>
            <label htmlFor={`stripe-card-number-${instanceId}`}>{t("cardNumberLabel")} *</label>
            <div id={`stripe-card-number-${instanceId}`} className="tw-stripe-form-control" />
          </div>
          <div className="tw-flex tw-items-end">
            <img
              src="../../../images/cards.png"
              alt="Visa, MasterCard, Discover, AmEx, JCB, Diners Club, UnionPay"
              className="tw-max-w-full"
            />
          </div>
          <div>
            <label htmlFor={`stripe-card-expiry-${instanceId}`}>{t("expiration")} *</label>
            <div id={`stripe-card-expiry-${instanceId}`} className="tw-stripe-form-control" />
          </div>
          <div>
            <label htmlFor={`stripe-card-cvc-${instanceId}`}>{t("securityCodeSlashCVV")} *</label>
            <div id={`stripe-card-cvc-${instanceId}`} className="tw-stripe-form-control" />
          </div>
        </div>
      )}
      {fields.type === "bankAccount" && (
        <>
          <Callout type="warning" title={t("verifyBankAccount")}>
            {t("requiredToVerifyBankAccountWithStripe")}
          </Callout>
          <div className="tw-grid tw-grid-cols-2 tw-gap-4 tw-mb-4">
            {bankField("routingNumber", "routingNumber")}
            {bankField("accountNumber", "accountNumber")}
            {bankField("accountHolderName", "accountHolderName")}
            <FormField label={t("bankAccountType")} required disableMargin>
              <Select
                value={fields.bankAccount.accountHolderType}
                onChange={(accountHolderType) =>
                  patch({
                    bankAccount: {
                      ...fields.bankAccount,
                      accountHolderType: accountHolderType ?? "",
                    },
                  })
                }
                items={[
                  { value: "" as const, label: `-- ${t("select")} --` },
                  { value: "company" as const, label: t("bankAccountTypeCompany") },
                  { value: "individual" as const, label: t("bankAccountTypeIndividual") },
                ]}
              />
            </FormField>
          </div>
        </>
      )}
      {fields.type === "payPal" && (
        <div className="tw-mb-3">
          <div id={`braintree-container-${instanceId}`} className="tw-mb-1 tw-content-center" />
          <small className="tw-text-muted">{t("paypalClickSubmit")}</small>
        </div>
      )}
      {fields.type === "accountCredit" && (
        <Callout type={hasEnoughAccountCredit ? "info" : "warning"}>
          {t(hasEnoughAccountCredit ? "makeSureEnoughCredit" : "notEnoughAccountCredit")}
        </Callout>
      )}

      {showBillingDetails && (
        <>
          <Typography variant="h5" className="tw-pt-4">
            {t("billingAddress")}
          </Typography>
          <div className="tw-grid tw-grid-cols-12 tw-gap-4">
            <div className="tw-col-span-6">
              <FormField label={t("country")} disableMargin>
                <Select
                  value={fields.billingAddress.country}
                  onChange={(country) =>
                    patch({ billingAddress: { ...fields.billingAddress, country: country ?? "" } })
                  }
                  items={selectableCountries.map((country) => ({
                    value: country.value,
                    label: country.name,
                    disabled: country.disabled,
                  }))}
                />
              </FormField>
            </div>
            <div className="tw-col-span-6">
              <FormField label={t("zipPostalCodeLabel")} disableMargin>
                <Input
                  value={fields.billingAddress.postalCode}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    patch({
                      billingAddress: {
                        ...fields.billingAddress,
                        postalCode: event.currentTarget.value,
                      },
                    })
                  }
                  autoComplete="postal-code"
                />
              </FormField>
            </div>
          </div>
        </>
      )}
    </div>
  );
});
