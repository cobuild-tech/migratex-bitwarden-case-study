import { ChangeEvent, FormEvent, useRef, useState } from "react";

import { ProductTierType } from "@bitwarden/common/billing/enums";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import {
  Button,
  Callout,
  CalloutTypes,
  Dialog,
  DialogRef,
  DialogService,
  FormControl,
  FormControlGroup,
  FormField,
  Input,
  RadioInput,
  SubmitForm,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { SubscriberBillingClient } from "../../app/billing/clients/subscriber-billing.client";
import { BillingAddress, MaskedPaymentMethod } from "../../app/billing/payment/types";
import { BitwardenSubscriber } from "../../app/billing/types";
import { TaxIdWarningType, TaxIdWarningTypes } from "../../app/billing/warnings/types";
import {
  BillingAddressFields,
  emptyBillingAddress,
  EnterBillingAddress,
  getBillingAddressFromFields,
} from "./enter-billing-address";
import {
  emptyPaymentMethod,
  EnterPaymentMethod,
  EnterPaymentMethodHandle,
  PaymentMethodFields,
} from "./enter-payment-method";

export type EditBillingAddressDialogData = {
  subscriber: BitwardenSubscriber;
  billingAddress: BillingAddress | null;
  taxIdWarning?: TaxIdWarningType;
};
export type EditBillingAddressDialogResult =
  { type: "cancelled" } | { type: "error" } | { type: "success"; billingAddress: BillingAddress };

const supportsTaxId = (subscriber: BitwardenSubscriber) =>
  subscriber.type === "provider" ||
  (subscriber.type === "organization" &&
    [ProductTierType.TeamsStarter, ProductTierType.Teams, ProductTierType.Enterprise].includes(
      subscriber.data.productTierType,
    ));

export function EditBillingAddressDialog() {
  const data = useDialogData<EditBillingAddressDialogData>();
  const ref = useDialogRef<EditBillingAddressDialogResult>();
  const { t } = useI18n();
  const billing = useService(SubscriberBillingClient);
  const toast = useService(ToastService);
  const [address, setAddress] = useState<BillingAddressFields>(() =>
    data.billingAddress
      ? {
          ...emptyBillingAddress(),
          ...data.billingAddress,
          taxId: data.billingAddress.taxId?.value ?? null,
        }
      : emptyBillingAddress(),
  );
  const valid = !!address.country && !!address.postalCode;
  const warning =
    data.taxIdWarning === TaxIdWarningTypes.Missing
      ? ["missingTaxIdCalloutTitle", "missingTaxIdCalloutDescription"]
      : data.taxIdWarning === TaxIdWarningTypes.FailedVerification
        ? ["unverifiedTaxIdCalloutTitle", "unverifiedTaxIdCalloutDescription"]
        : null;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    const result = await billing.updateBillingAddress(
      data.subscriber,
      getBillingAddressFromFields(address),
    );
    if (result.type === "success") {
      toast.showToast({ variant: "success", title: "", message: t("billingAddressUpdated") });
      await ref.close({ type: "success", billingAddress: result.value });
    } else {
      toast.showToast({ variant: "error", title: "", message: result.message });
      await ref.close({ type: "error" });
    }
  };
  return (
    <form onSubmit={(event) => void submit(event)}>
      <Dialog
        title={t("editBillingAddress")}
        footer={
          <>
            <Button type="submit" buttonType="primary" disabled={!valid}>
              {t("save")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => void ref.close({ type: "cancelled" })}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        {warning && supportsTaxId(data.subscriber) && (
          <Callout type="warning" title={t(warning[0])}>
            {t(warning[1])}
          </Callout>
        )}
        <EnterBillingAddress
          scenario={{
            type: "update",
            existing: data.billingAddress ?? undefined,
            supportsTaxId: supportsTaxId(data.subscriber),
            taxIdWarning: data.taxIdWarning,
          }}
          value={address}
          onChange={setAddress}
        />
      </Dialog>
    </form>
  );
}

export type ChangePaymentMethodDialogData = { subscriber: BitwardenSubscriber };
export type ChangePaymentMethodDialogResult =
  | { type: "cancelled" }
  | { type: "error" }
  | { type: "success"; paymentMethod: MaskedPaymentMethod };

export function ChangePaymentMethodDialog() {
  const data = useDialogData<ChangePaymentMethodDialogData>();
  const ref = useDialogRef<ChangePaymentMethodDialogResult>();
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const billing = useService(SubscriberBillingClient);
  const toast = useService(ToastService);
  const input = useRef<EnterPaymentMethodHandle>(null);
  const [fields, setFields] = useState<PaymentMethodFields>(emptyPaymentMethod);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!input.current?.validate()) return;
    const paymentMethod = await input.current.tokenize();
    if (!paymentMethod) return;
    const address = fields.type === "payPal" ? null : fields.billingAddress;
    const result = await billing.updatePaymentMethod(data.subscriber, paymentMethod, address);
    if (result.type === "success") {
      toast.showToast({ variant: "success", title: "", message: i18n.t("paymentMethodUpdated") });
      await ref.close({ type: "success", paymentMethod: result.value });
    } else {
      toast.showToast({ variant: "error", title: "", message: result.message });
      await ref.close({ type: "error" });
    }
  };
  return (
    <form onSubmit={(event) => void submit(event)}>
      <Dialog
        title={t("changePaymentMethod")}
        footer={
          <>
            <Button type="submit" buttonType="primary">
              {t("save")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => void ref.close({ type: "cancelled" })}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        <EnterPaymentMethod
          ref={input}
          value={fields}
          onChange={setFields}
          showBankAccount={data.subscriber.type !== "account"}
          includeBillingAddress
        />
      </Dialog>
    </form>
  );
}

export type RequirePaymentMethodDialogData = {
  subscriber: BitwardenSubscriber;
  callout: { type: CalloutTypes; title: string; message: string };
};
/** `SubmitPaymentMethodDialogResult` */
export type RequirePaymentMethodDialogResult = ChangePaymentMethodDialogResult;

/** `RequirePaymentMethodDialogComponent.open`: the dialog cannot be dismissed without saving. */
export function openRequirePaymentMethodDialog(
  dialogService: DialogService,
  data: RequirePaymentMethodDialogData,
): DialogRef<RequirePaymentMethodDialogResult, RequirePaymentMethodDialogData> {
  return dialogService.open<RequirePaymentMethodDialogResult, RequirePaymentMethodDialogData>(
    RequirePaymentMethodDialog,
    { data, disableClose: true },
  );
}

/** React port of `RequirePaymentMethodDialogComponent`. */
export function RequirePaymentMethodDialog() {
  const data = useDialogData<RequirePaymentMethodDialogData>();
  const ref = useDialogRef<RequirePaymentMethodDialogResult>();
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const billing = useService(SubscriberBillingClient);
  const toast = useService(ToastService);
  const input = useRef<EnterPaymentMethodHandle>(null);
  const [fields, setFields] = useState<PaymentMethodFields>(emptyPaymentMethod);
  const submit = async () => {
    if (!input.current?.validate()) return;
    const paymentMethod = await input.current.tokenize();
    if (!paymentMethod) return;
    const address = fields.type === "payPal" ? null : fields.billingAddress;
    const result = await billing.updatePaymentMethod(data.subscriber, paymentMethod, address);
    if (result.type === "success") {
      toast.showToast({ variant: "success", title: "", message: i18n.t("paymentMethodUpdated") });
      await ref.close({ type: "success", paymentMethod: result.value });
    } else {
      toast.showToast({ variant: "error", title: "", message: result.message });
      await ref.close({ type: "error" });
    }
  };
  return (
    <SubmitForm onSubmit={submit}>
      <Dialog
        titleContent={<span className="tw-font-medium">{t("addPaymentMethod")}</span>}
        footer={
          <Button type="submit" buttonType="primary" formButton>
            {t("save")}
          </Button>
        }
      >
        <Callout type={data.callout.type} title={data.callout.title}>
          {data.callout.message}
        </Callout>
        <EnterPaymentMethod
          ref={input}
          value={fields}
          onChange={setFields}
          includeBillingAddress
        />
      </Dialog>
    </SubmitForm>
  );
}

type AddAccountCreditDialogData = { subscriber: BitwardenSubscriber };
type AddAccountCreditDialogResult = "cancelled" | "error" | "launched";

declare const process: {
  env: { PAYPAL_CONFIG?: { businessId?: string; buttonAction?: string } };
};

export function AddAccountCreditDialog() {
  const { subscriber } = useDialogData<AddAccountCreditDialogData>();
  const ref = useDialogRef<AddAccountCreditDialogResult>();
  const { t } = useI18n();
  const billing = useService(SubscriberBillingClient);
  const config = useService(ConfigService);
  const platform = useService(PlatformUtilsService);
  const toast = useService(ToastService);
  const cloudRegion = useObservable(config.cloudRegion$, "US");
  const payPalForm = useRef<HTMLFormElement>(null);
  const [paymentMethod, setPaymentMethod] = useState<"payPal" | "bitPay">("payPal");
  const [amount, setAmount] = useState("0.00");
  const numericAmount = Number.parseFloat(amount);
  const valid = Number.isFinite(numericAmount) && numericAmount > 0;
  const paypal = process.env.PAYPAL_CONFIG ?? {};
  const subject = subscriber.type === "account" ? subscriber.data.email : subscriber.data.name;
  const custom = `${subscriber.type === "account" ? "user" : subscriber.type}_id:${subscriber.data.id},account_credit:1,region:${cloudRegion}`;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    if (paymentMethod === "bitPay") {
      const result = await billing.addCreditWithBitPay(subscriber, {
        amount: numericAmount,
        redirectUrl: window.location.href,
      });
      if (result.type === "success") {
        platform.launchUri(result.value);
        await ref.close("launched");
      } else {
        toast.showToast({ variant: "error", title: "", message: result.message });
        await ref.close("error");
      }
      return;
    }
    payPalForm.current?.submit();
    await ref.close("launched");
  };

  return (
    <>
      <form onSubmit={(event) => void submit(event)}>
        <Dialog
          title={t("addCredit")}
          footer={
            <>
              <Button type="submit" buttonType="primary" disabled={!valid}>
                {t("submit")}
              </Button>
              <Button
                type="button"
                buttonType="secondary"
                onClick={(): void => {
                  void ref.close("cancelled");
                }}
              >
                {t("cancel")}
              </Button>
            </>
          }
        >
          <p>{t("creditDelayed")}</p>
          <FormControlGroup
            value={paymentMethod}
            onChange={(value: unknown) => setPaymentMethod(value as "payPal" | "bitPay")}
          >
            <FormControl inline label="PayPal">
              <RadioInput value="payPal" />
            </FormControl>
            <FormControl inline label="Bitcoin">
              <RadioInput value="bitPay" />
            </FormControl>
          </FormControlGroup>
          <FormField label={t("amount")} required>
            <Input
              value={amount}
              onChange={(event: ChangeEvent<HTMLInputElement>) => setAmount(event.target.value)}
              onBlur={() => valid && setAmount(numericAmount.toFixed(2))}
            />
          </FormField>
        </Dialog>
      </form>
      <form ref={payPalForm} action={paypal.buttonAction} method="post" target="_top">
        <input type="hidden" name="cmd" value="_xclick" />
        <input type="hidden" name="business" value={paypal.businessId} />
        <input type="hidden" name="button_subtype" value="services" />
        <input type="hidden" name="no_note" value="1" />
        <input type="hidden" name="no_shipping" value="1" />
        <input type="hidden" name="rm" value="1" />
        <input type="hidden" name="return" value={window.location.href} />
        <input type="hidden" name="cancel_return" value={window.location.href} />
        <input type="hidden" name="currency_code" value="USD" />
        <input
          type="hidden"
          name="image_url"
          value="https://bitwarden.com/images/paypal-banner.png"
        />
        <input type="hidden" name="bn" value="PP-BuyNowBF:btn_buynow_LG.gif:NonHosted" />
        <input type="hidden" name="amount" value={numericAmount} />
        <input type="hidden" name="custom" value={custom} />
        <input type="hidden" name="item_name" value="Bitwarden Account Credit" />
        <input type="hidden" name="item_number" value={subject} />
      </form>
    </>
  );
}
