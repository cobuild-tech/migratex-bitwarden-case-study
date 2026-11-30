import { lastValueFrom } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import {
  Badge,
  Button,
  DialogService,
  Link,
  Section,
  ToastService,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { SubscriberBillingClient } from "../../app/billing/clients/subscriber-billing.client";
import {
  BillingAddress,
  getCardBrandIcon,
  MaskedPaymentMethod,
} from "../../app/billing/payment/types";
import { BitwardenSubscriber } from "../../app/billing/types";
import { TaxIdWarningType, TaxIdWarningTypes } from "../../app/billing/warnings/types";
import {
  AddAccountCreditDialog,
  ChangePaymentMethodDialog,
  ChangePaymentMethodDialogData,
  ChangePaymentMethodDialogResult,
  EditBillingAddressDialog,
  EditBillingAddressDialogData,
  EditBillingAddressDialogResult,
} from "./payment-dialogs";

export function DisplayPaymentMethod({
  subscriber,
  paymentMethod,
  hideHeader = false,
  onUpdated,
}: {
  subscriber: BitwardenSubscriber;
  paymentMethod: MaskedPaymentMethod | null;
  hideHeader?: boolean;
  onUpdated?: (value: MaskedPaymentMethod) => void;
}) {
  const { t } = useI18n();
  const dialogs = useService(DialogService);
  const change = async () => {
    const result = await lastValueFrom(
      dialogs.open<ChangePaymentMethodDialogResult, ChangePaymentMethodDialogData>(
        ChangePaymentMethodDialog,
        { data: { subscriber } },
      ).closed,
    );
    if (result?.type === "success") onUpdated?.(result.paymentMethod);
  };
  const icon = getCardBrandIcon(paymentMethod);
  return (
    <Section>
      {!hideHeader && <h2>{t("paymentMethod")}</h2>}
      {!paymentMethod ? (
        <p>{t("noPaymentMethod")}</p>
      ) : paymentMethod.type === "bankAccount" ? (
        <>
          {paymentMethod.hostedVerificationUrl && (
            <p>
              {t("verifyBankAccountWithStripe")}{" "}
              <Link href={paymentMethod.hostedVerificationUrl} target="_blank" rel="noreferrer">
                {t("verifyNow")}
              </Link>
            </p>
          )}
          <p>
            <i className="bwi bwi-fw bwi-billing" /> {paymentMethod.bankName}, *
            {paymentMethod.last4} {paymentMethod.hostedVerificationUrl && `- ${t("unverified")}`}
          </p>
        </>
      ) : paymentMethod.type === "card" ? (
        <p className="tw-flex tw-items-center tw-gap-2">
          <i className={`bwi bwi-fw ${icon ? `credit-card-icon ${icon}` : "bwi-credit-card"}`} />{" "}
          {paymentMethod.brand}, *{paymentMethod.last4}, {paymentMethod.expiration}
        </p>
      ) : (
        <p>
          <i className="bwi bwi-fw bwi-paypal tw-text-primary-600" /> {paymentMethod.email}
        </p>
      )}
      <Button
        type="button"
        buttonType="secondary"
        onClick={(): void => {
          void change();
        }}
      >
        {t(paymentMethod ? "changePaymentMethod" : "addPaymentMethod")}
      </Button>
    </Section>
  );
}

const formatAddress = (address: BillingAddress) =>
  [address.line1, address.line2, address.city, address.state, address.postalCode, address.country]
    .filter(Boolean)
    .join(", ");

export function DisplayBillingAddress({
  subscriber,
  billingAddress,
  taxIdWarning,
  onUpdated,
}: {
  subscriber: BitwardenSubscriber;
  billingAddress: BillingAddress | null;
  taxIdWarning?: TaxIdWarningType;
  onUpdated?: (value: BillingAddress) => void;
}) {
  const { t } = useI18n();
  const dialogs = useService(DialogService);
  const edit = async () => {
    const result = await lastValueFrom(
      dialogs.open<EditBillingAddressDialogResult, EditBillingAddressDialogData>(
        EditBillingAddressDialog,
        { data: { subscriber, billingAddress, taxIdWarning } },
      ).closed,
    );
    if (result?.type === "success") onUpdated?.(result.billingAddress);
  };
  const nonAccount = subscriber.type !== "account";
  return (
    <Section>
      <h2>
        {t("billingAddress")}{" "}
        {nonAccount && taxIdWarning === TaxIdWarningTypes.Missing && (
          <Badge variant="warning">{t("missingTaxId")}</Badge>
        )}
      </h2>
      {billingAddress ? (
        <>
          <p>{formatAddress(billingAddress)}</p>
          {billingAddress.taxId && (
            <p className="tw-flex tw-items-center tw-gap-2">
              {t("taxId", billingAddress.taxId.value)}{" "}
              {nonAccount && taxIdWarning === TaxIdWarningTypes.PendingVerification && (
                <Badge variant="secondary">{t("pendingVerification")}</Badge>
              )}{" "}
              {nonAccount && taxIdWarning === TaxIdWarningTypes.FailedVerification && (
                <Badge variant="warning">{t("unverified")}</Badge>
              )}
            </p>
          )}
        </>
      ) : (
        <p>{t("noBillingAddress")}</p>
      )}
      <Button
        type="button"
        buttonType="secondary"
        onClick={(): void => {
          void edit();
        }}
      >
        {t(billingAddress ? "editBillingAddress" : "addBillingAddress")}
      </Button>
    </Section>
  );
}

export function DisplayAccountCredit({
  subscriber,
  credit,
}: {
  subscriber: BitwardenSubscriber;
  credit: number | null;
}) {
  const { t } = useI18n();
  const billing = useService(SubscriberBillingClient);
  const dialogs = useService(DialogService);
  const i18n = useService(I18nService);
  const toast = useService(ToastService);
  const add = async () => {
    if (subscriber.type !== "account" && !(await billing.getBillingAddress(subscriber))) {
      toast.showToast({
        variant: "error",
        title: "",
        message: i18n.t("billingAddressRequiredToAddCredit"),
      });
    }
    dialogs.open(AddAccountCreditDialog, { data: { subscriber } });
  };
  return (
    <Section>
      <h2>
        {t("accountCredit")}:{" "}
        {(credit ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD" })}
      </h2>
      <p>{t("availableCreditAppliedToInvoice")}</p>
      <Button
        type="button"
        buttonType="secondary"
        onClick={(): void => {
          void add();
        }}
      >
        {t("addCredit")}
      </Button>
    </Section>
  );
}
