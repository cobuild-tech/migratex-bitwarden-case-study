import { ReactNode, useState } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { Badge, IconButton } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { Cart, CartItem } from "@bitwarden/pricing/types/cart";
import { CartDiscount, getAmount, getLabel } from "@bitwarden/pricing/types/discount";

type Row = { label: string; amount: number };

export type CartSummaryProps = {
  cart: Cart;
  hidePricingTerm?: boolean;
  showDiscountBadges?: boolean;
  header?: (values: { total: number; amountDue: number }) => ReactNode;
  /** Initial `isExpanded` (Angular callers set the signal after view init). */
  defaultExpanded?: boolean;
};

const extendedCost = (item?: CartItem) => (item ? item.quantity * item.cost : 0);

/** The summary's `total$`: subtotal less item and cart discounts and credit, plus tax. */
export function cartTotal(cart: Cart): number {
  if (cart.total != null) {
    return cart.total;
  }
  const pm = cart.passwordManager;
  const sm = cart.secretsManager;
  const pc = cart.privilegedControls;
  const itemDiscount = (item?: CartItem) =>
    item?.discounts?.reduce(
      (sum, discount) => sum + (discount.amount ?? getAmount(discount, extendedCost(item))),
      0,
    ) ?? 0;
  const items = [
    pm.seats,
    pm.additionalStorage,
    sm?.seats,
    sm?.additionalServiceAccounts,
    pc?.seats,
  ];
  const proration = [
    ...(pm.prorationCharges ?? []),
    ...(sm?.prorationCharges ?? []),
    ...(pc?.prorationCharges ?? []),
  ].reduce((sum, item) => sum + item.cost, 0);
  const subtotal =
    items.reduce((sum, item) => sum + extendedCost(item) - itemDiscount(item), 0) + proration;
  let running = subtotal;
  for (const discount of cart.discounts ?? []) {
    running -= discount.amount ?? getAmount(discount, running);
  }
  return running - (cart.credit?.value ?? 0) + cart.estimatedTax;
}

/** React port of pricing's `billing-cart-summary`. */
export function CartSummary({
  cart,
  hidePricingTerm = false,
  showDiscountBadges = false,
  header,
  defaultExpanded = true,
}: CartSummaryProps) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const currency = (value: number) =>
    new Intl.NumberFormat(i18n.translationLocale, {
      style: "currency",
      currency: "USD",
    }).format(value);
  const term = t(cart.cadence === "annually" ? "year" : "month");
  const hideTerm = hidePricingTerm || (cart.hidePricingTerm ?? false);
  const lineRows = (item?: CartItem): Row[] =>
    item?.discounts?.map((discount) => ({
      label: getLabel(i18n, discount),
      amount: discount.amount ?? getAmount(discount, item.quantity * item.cost),
    })) ?? [];
  const extended = (item?: CartItem) => (item ? item.quantity * item.cost : 0);
  const pm = cart.passwordManager;
  const sm = cart.secretsManager;
  const pc = cart.privilegedControls;
  const itemDiscounts = [
    ...lineRows(pm.seats),
    ...lineRows(pm.additionalStorage),
    ...lineRows(sm?.seats),
    ...lineRows(sm?.additionalServiceAccounts),
    ...lineRows(pc?.seats),
  ];
  const subtotal =
    extended(pm.seats) +
    extended(pm.additionalStorage) +
    extended(sm?.seats) +
    extended(sm?.additionalServiceAccounts) +
    extended(pc?.seats) +
    [
      ...(pm.prorationCharges ?? []),
      ...(sm?.prorationCharges ?? []),
      ...(pc?.prorationCharges ?? []),
    ].reduce((sum, item) => sum + item.cost, 0) -
    itemDiscounts.reduce((sum, row) => sum + row.amount, 0);
  let running = subtotal;
  const discounts: Row[] = (cart.discounts ?? []).map((discount) => {
    const amount = discount.amount ?? getAmount(discount, running);
    running -= amount;
    return { label: getLabel(i18n, discount), amount };
  });
  const credit = cart.credit?.value ?? 0;
  const computedTotal =
    subtotal - discounts.reduce((sum, row) => sum + row.amount, 0) - credit + cart.estimatedTax;
  const total = cart.total ?? computedTotal;
  const amountDue = cart.amountDue ?? total;
  const hasCartDiscounts = discounts.some((discount) => discount.amount > 0);

  const Line = ({ item, testId }: { item?: CartItem; testId: string }) => {
    if (!item) return null;
    return (
      <>
        <div className="tw-flex tw-justify-between" id={testId}>
          <div className="tw-text-muted tw-font-normal">
            {item.quantity} {t(item.translationKey, ...(item.translationParams ?? []))}
            {!item.hideBreakdown && (
              <>
                {" x "}
                {currency(item.cost)}
                {!hideTerm && ` / ${term}`}
              </>
            )}
          </div>
          <div className="tw-text-muted tw-font-normal" data-testid={`${testId}-total`}>
            {currency(extended(item))}
          </div>
        </div>
        {lineRows(item)
          .filter((row) => row.amount > 0)
          .map((row, index) => (
            <div
              key={`${row.label}-${index}`}
              className="tw-flex tw-justify-between tw-text-success-600"
            >
              <div className="tw-pl-4">{row.label}</div>
              <div>-{currency(row.amount)}</div>
            </div>
          ))}
      </>
    );
  };
  const Proration = ({ items = [] }: { items?: CartItem[] }) => (
    <>
      {items.map((item, index) => (
        <div
          key={`${item.translationKey}-${index}`}
          className="tw-flex tw-justify-between tw-text-muted"
        >
          <div>{t(item.translationKey)}</div>
          <div>{currency(item.cost)}</div>
        </div>
      ))}
    </>
  );

  return (
    <div className="tw-size-full">
      <div className="tw-flex tw-items-center tw-pb-2 tw-gap-2">
        <div className="tw-flex tw-items-center">
          {header ? (
            header({ total, amountDue })
          ) : (
            <>
              <h2
                id="purchase-summary-heading"
                className="!tw-m-0 tw-text-lg tw-font-semibold"
                data-testid="purchase-summary-heading-total"
              >
                {t((cart.appliedBalance ?? 0) > 0 ? "amountDue" : "total")}:{" "}
                {currency((cart.appliedBalance ?? 0) > 0 ? amountDue : total)} USD
              </h2>
              {!hideTerm && <span className="tw-text-muted">&nbsp;/ {term}</span>}
            </>
          )}
        </div>
        <IconButton
          type="button"
          size="small"
          icon={expanded ? "bwi-angle-up" : "bwi-angle-down"}
          label={t(expanded ? "Collapse purchase details" : "Expand purchase details")}
          aria-expanded={expanded}
          aria-controls="purchase-summary-details"
          data-testid="toggle-purchase-summary-details"
          onClick={() => setExpanded((value) => !value)}
        />
        {showDiscountBadges &&
          (cart.discounts ?? []).map((discount: CartDiscount, index) => (
            <Badge key={`${discount.label ?? discount.type}-${index}`} variant="success">
              {getLabel(i18n, discount)}
            </Badge>
          ))}
      </div>
      {expanded && (
        <div id="purchase-summary-details" className="tw-pb-2">
          {(pm.seats || pm.additionalStorage || pm.prorationCharges?.length) && (
            <section id="password-manager" className="tw-border-b tw-border-secondary-100 tw-pb-2">
              <h3 className="tw-text-muted tw-font-semibold">{t("passwordManager")}</h3>
              <Line item={pm.seats} testId="password-manager" />
              <Proration items={pm.prorationCharges} />
              <Line item={pm.additionalStorage} testId="additional-storage" />
            </section>
          )}
          {sm && (
            <section id="secrets-manager" className="tw-border-b tw-border-secondary-100 tw-py-2">
              <h3 className="tw-text-muted tw-font-semibold">{t("secretsManager")}</h3>
              <Line item={sm.seats} testId="secrets-manager-seats" />
              <Line item={sm.additionalServiceAccounts} testId="additional-service-accounts" />
              <Proration items={sm.prorationCharges} />
            </section>
          )}
          {pc && (
            <section
              id="privileged-controls"
              className="tw-border-b tw-border-secondary-100 tw-py-2"
            >
              <h3 className="tw-text-muted tw-font-semibold">{t("privilegedControls")}</h3>
              <Line item={pc.seats} testId="privileged-controls-seats" />
              <Proration items={pc.prorationCharges} />
            </section>
          )}
          {hasCartDiscounts && (
            <SummaryRow label={t("subtotal")} value={currency(subtotal)} testId="subtotal-amount" />
          )}
          {discounts
            .filter((row) => row.amount > 0)
            .map((row, index) => (
              <SummaryRow
                key={`${row.label}-${index}`}
                label={row.label}
                value={`-${currency(row.amount)}`}
                success
                testId="discount-amount"
              />
            ))}
          {credit > 0 && (
            <SummaryRow
              label={t(cart.credit!.translationKey, ...(cart.credit!.translationParams ?? []))}
              value={`-${currency(credit)}`}
              testId="credit-amount"
            />
          )}
          <SummaryRow
            label={t("estimatedTax")}
            value={currency(cart.estimatedTax)}
            testId="estimated-tax"
          />
          <SummaryRow
            label={t("total")}
            value={`${currency(total)}${hideTerm ? "" : ` / ${term}`}`}
            testId="final-total"
          />
          {(cart.appliedBalance ?? 0) > 0 && (
            <>
              <SummaryRow
                label={t("appliedBalance")}
                value={`-${currency(cart.appliedBalance!)}`}
                testId="applied-balance-amount"
              />
              <SummaryRow label={t("amountDue")} value={currency(amountDue)} testId="amount-due" />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function SummaryRow({
  label,
  value,
  testId,
  success = false,
}: {
  label: string;
  value: string;
  testId: string;
  success?: boolean;
}) {
  return (
    <div
      className={`tw-flex tw-justify-between tw-pt-2 ${success ? "tw-text-success-600" : "tw-text-muted"}`}
    >
      <div>{label}</div>
      <div data-testid={testId}>{value}</div>
    </div>
  );
}
