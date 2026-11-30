import { ChangeEvent } from "react";

import { Maybe } from "@bitwarden/pricing/types/maybe";
import {
  BitForm,
  Button,
  Dialog,
  FormField,
  Input,
  ToastService,
  Typography,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { MAX_STORAGE_GB } from "@bitwarden/subscription/types/storage";

import { AccountBillingClient } from "../../app/billing/clients/account-billing.client";
import { AdjustAccountSubscriptionStorageDialogParams } from "../../app/billing/individual/subscription/adjust-account-subscription-storage-dialog.types";

import { formatDollars } from "./billing-format";
import { useLocale } from "./subscription-cards";

export type AdjustStorageDialogResult = "closed" | "submitted";

/** `maxValidatorValue`: the most GB that can be added, or the GB that can be removed. */
export function maxStorageAdjustment(params: AdjustAccountSubscriptionStorageDialogParams): number {
  const existing = params.existing;
  if (params.type === "add") {
    const maxPurchasable = params.provided ? MAX_STORAGE_GB - params.provided : MAX_STORAGE_GB;
    return existing ? maxPurchasable - existing : maxPurchasable;
  }
  return existing ? existing : 0;
}

/**
 * React port of `AdjustAccountSubscriptionStorageDialogComponent`. Open it with
 * `DialogService.open(AdjustStorageDialog, { data })`; it closes with `"submitted"` after the
 * storage update, or `"closed"` on cancel.
 */
export function AdjustStorageDialog() {
  const { t } = useI18n();
  const params = useDialogData<AdjustAccountSubscriptionStorageDialogParams>();
  const ref = useDialogRef<AdjustStorageDialogResult>();
  const accountBilling = useService(AccountBillingClient);
  const toast = useService(ToastService);
  const locale = useLocale();

  // Angular reads `maxValidatorValue()` once, when the form group is built.
  const form = useBitForm<{ amount: number | null }>({
    mode: "all",
    defaultValues: { amount: 1 },
  });
  const amount = useBitField({
    control: form.control,
    name: "amount",
    validators: [
      Validators.required,
      Validators.min(1),
      Validators.max(maxStorageAdjustment(params)),
    ],
  });

  const content =
    params.type === "add"
      ? { title: t("addStorage"), body: t("storageAddNote"), label: t("gbStorageAdd") }
      : {
          title: t("removeStorage"),
          body: t("whenYouRemoveStorage"),
          label: t("gbStorageRemove"),
        };
  const price: Maybe<number> = params.type === "add" ? params.price : undefined;
  const term: Maybe<string> =
    params.type === "add"
      ? params.cadence === "annually"
        ? t("year")
        : params.cadence === "monthly"
          ? t("month")
          : undefined
      : undefined;
  const value = amount.field.value;
  const invalid = amount.control.status === "INVALID";

  const submit = async () => {
    form.markAllAsTouched();
    const valid = await form.trigger();
    const current = form.getValues("amount");
    if (!valid || !current) {
      return;
    }
    if (params.type === "add") {
      await accountBilling.updateSubscriptionStorage(current + (params.existing ?? 0));
    } else {
      await accountBilling.updateSubscriptionStorage(params.existing - current);
    }
    toast.showToast({
      variant: "success",
      title: "",
      message: t("adjustedStorage", current),
    });
    await ref.close("submitted");
  };

  const hint =
    params.type === "add" ? (
      <>
        <strong>{t("total")}</strong> {value ?? ""} GB &times; {formatDollars(price, locale)} ={" "}
        {formatDollars((price ?? 0) * (value ?? 0), locale)} /{" "}
        {/* Quirk kept: `term()` is already translated and the template pipes it through i18n again. */}
        {t(term ?? "")}
      </>
    ) : undefined;

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        title={content.title}
        footer={
          <>
            <Button formButton type="submit" buttonType="primary" disabled={invalid}>
              {t("submit")}
            </Button>
            <Button
              formButton
              type="button"
              buttonType="secondary"
              onClick={(): void => void ref.close("closed")}
            >
              {t("cancel")}
            </Button>
          </>
        }
      >
        <Typography as="p" variant="body1">
          {content.body}
        </Typography>
        <div className="tw-grid tw-grid-cols-12">
          <FormField
            className="tw-col-span-7"
            label={content.label}
            hint={hint}
            control={amount.control}
          >
            <Input
              type="number"
              {...amount.field}
              value={value ?? ""}
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                // Angular's number accessor yields null for an empty field.
                const parsed = event.currentTarget.valueAsNumber;
                amount.field.onChange(Number.isNaN(parsed) ? null : parsed);
              }}
            />
          </FormField>
        </div>
      </Dialog>
    </BitForm>
  );
}
