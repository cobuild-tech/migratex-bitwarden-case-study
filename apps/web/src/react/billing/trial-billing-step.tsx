import { useEffect, useMemo, useRef, useState } from "react";
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  debounceTime,
  EMPTY,
  filter,
  from,
  of,
  startWith,
  switchMap,
} from "rxjs";

import { DiscountTierType } from "@bitwarden/common/billing/enums/discount-tier-type.enum";
import { SubscriptionDiscount } from "@bitwarden/common/billing/models/response/subscription-discount.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { Discount, getLabel } from "@bitwarden/pricing/types/discount";
import {
  Badge,
  Button,
  FormControlGroup,
  RadioButton,
  SubmitForm,
  ToastService,
} from "@bitwarden/react-components";
import { formatCurrency, useI18n, useObservable, useService } from "@bitwarden/react-core";

import { SubscriptionDiscountService } from "../../app/billing/services/subscription-discount.service";
import {
  Cadence,
  Cadences,
  Prices,
  Trial,
  TrialBillingStepService,
} from "../../app/billing/trial-initiation/trial-billing-step/trial-billing-step.service";

import { formatDollars } from "./billing-format";
import {
  BillingAddressFields,
  emptyBillingAddress,
  EnterBillingAddress,
} from "./enter-billing-address";
import {
  emptyPaymentMethod,
  EnterPaymentMethod,
  EnterPaymentMethodHandle,
  PaymentMethodFields,
} from "./enter-payment-method";
import { useLocale } from "./subscription-cards";
import { cadenceDescription } from "./trial-initiation-logic";

/** `OrganizationCreatedEvent` */
export type OrganizationCreatedEvent = { organizationId: string; planDescription: string };

type Costs = { tax: number; total: number };
const INITIAL_COSTS: Costs = { tax: 0, total: 0 };
const COST_DEBOUNCE_MS = 500;
const NO_DISCOUNTS: SubscriptionDiscount[] = [];

/** `billingAddress.invalid`: country and postal code are required. */
const addressValid = (fields: BillingAddressFields) => !!fields.country && !!fields.postalCode;

/** Angular `CurrencyPipe` with the code `"USD $"`: an unknown code is its own symbol. */
function formatUsd(value: number | null | undefined, locale: string): string {
  if (value == null) {
    return "";
  }
  try {
    return formatCurrency(value, locale || "en-US", "USD $", "USD $");
  } catch {
    return formatCurrency(value, "en-US", "USD $", "USD $");
  }
}

/**
 * React port of `TrialBillingStepComponent` (`app-trial-billing-step`): cadence, payment method,
 * billing address, the no-trial price/tax preview, and the paid trial purchase.
 */
export function TrialBillingStep({
  trial,
  onSteppedBack,
  onOrganizationCreated,
}: {
  trial: Trial;
  onSteppedBack: () => void;
  onOrganizationCreated: (event: OrganizationCreatedEvent) => void;
}) {
  const { t } = useI18n();
  const toast = useService(ToastService);
  const i18n = useService(I18nService);
  const log = useService(LogService);
  const trialBillingStep = useService(TrialBillingStepService);
  const discounts = useService(SubscriptionDiscountService);
  const locale = useLocale();
  const { product, tier } = trial;

  // `ngOnInit` reads `trial()` once for the prices.
  const prices = useObservable<Prices | null>(
    useMemo(() => trialBillingStep.getPrices$(product, tier), [trialBillingStep, product, tier]),
    null,
  );

  // `discountTierType` → `eligibleDiscounts`
  const eligibleDiscounts = useObservable<SubscriptionDiscount[]>(
    useMemo(
      () =>
        tier === "families"
          ? discounts
              .getEligibleDiscountsForTier$(DiscountTierType.Families)
              .pipe(catchError(() => of([])))
          : of([]),
      [discounts, tier],
    ),
    NO_DISCOUNTS,
  );
  const cartDiscounts = useMemo(
    () =>
      eligibleDiscounts
        .map((discount) => discounts.mapToCartDiscount(discount))
        .filter((discount): discount is Discount => discount !== null),
    [discounts, eligibleDiscounts],
  );
  const couponIds = useMemo(
    () => eligibleDiscounts.map((discount) => discount.stripeCouponId),
    [eligibleDiscounts],
  );

  const [cadence, setCadence] = useState<Cadence>(Cadences.Annually);
  const [paymentFields, setPaymentFields] = useState<PaymentMethodFields>(emptyPaymentMethod);
  const [address, setAddress] = useState<BillingAddressFields>(emptyBillingAddress);
  const paymentRef = useRef<EnterPaymentMethodHandle>(null);

  // `selectionCosts$`: `combineLatest` of cadence, the last *valid* billing address and the
  // discounts, debounced. Only subscribed (through `| async`) when there is no trial.
  const cadence$ = useMemo(() => new BehaviorSubject<Cadence>(Cadences.Annually), []);
  const address$ = useMemo(
    () => new BehaviorSubject<BillingAddressFields>(emptyBillingAddress()),
    [],
  );
  const coupons$ = useMemo(() => new BehaviorSubject<string[]>([]), []);
  useEffect(() => cadence$.next(cadence), [cadence$, cadence]);
  useEffect(() => address$.next(address), [address$, address]);
  useEffect(() => coupons$.next(couponIds), [coupons$, couponIds]);
  const priced = trial.length === 0;
  const costs$ = useMemo(
    () =>
      priced
        ? combineLatest([cadence$, address$.pipe(filter(addressValid)), coupons$]).pipe(
            debounceTime(COST_DEBOUNCE_MS),
            switchMap(([selectedCadence, billingAddress, coupons]) =>
              from(
                trialBillingStep.getCosts(product, tier, selectedCadence, billingAddress, coupons),
              ).pipe(
                // Angular let the error end the stream; a failure keeps the last estimate.
                catchError((error: unknown) => {
                  log.error("Tax preview failed:", error);
                  return EMPTY;
                }),
              ),
            ),
            startWith(INITIAL_COSTS),
          )
        : of(INITIAL_COSTS),
    [address$, cadence$, coupons$, log, priced, product, tier, trialBillingStep],
  );
  const costs = useObservable(costs$, INITIAL_COSTS);

  // `selectionPrice$` filters out a missing (e.g. Families monthly) price.
  const selectionPrice = prices?.[cadence] || null;

  const submit = async () => {
    // `formGroup.markAllAsTouched()` + `invalid`
    const paymentValid = paymentRef.current?.validate() ?? true;
    if (!addressValid(address) || !paymentValid) {
      return;
    }
    const paymentMethod = await paymentRef.current!.tokenize();
    if (!paymentMethod) {
      return;
    }
    try {
      const organization = await trialBillingStep.startTrial(
        trial,
        cadence,
        address,
        paymentMethod,
        couponIds,
      );
      toast.showToast({
        variant: "success",
        title: t("organizationCreated"),
        message: t("organizationReadyToGo"),
      });
      // Parity quirk: Angular's `firstValueFrom(selectionDescription$)` resubscribes to
      // `valueChanges.pipe(startWith(Annually))`, so the description is always the annual one.
      onOrganizationCreated({
        organizationId: organization.id,
        planDescription: cadenceDescription(prices!.annually, Cadences.Annually, t),
      });
    } catch (error: unknown) {
      if (discounts.isDiscountExpiredError(error)) {
        discounts.refresh();
        toast.showToast({ variant: "warning", title: "", message: t("discountExpiredOnPurchase") });
      } else {
        throw error;
      }
    }
  };

  if (!prices) {
    return (
      <>
        <i
          className="bwi bwi-spinner bwi-spin tw-text-muted"
          title={t("loading")}
          aria-hidden="true"
        ></i>
        <span className="tw-sr-only">{t("loading")}</span>
      </>
    );
  }

  const priceLabel =
    trial.product === "passwordManager" ? "passwordManagerPlanPrice" : "secretsManagerPlanPrice";
  return (
    <SubmitForm onSubmit={submit}>
      <div className="tw-container tw-mb-3">
        <div className="tw-mb-6">
          <div className="tw-mb-3 tw-flex tw-items-center">
            <h2 className="!tw-m-0 tw-text-base tw-font-medium">{t("billingPlanLabel")}</h2>
            <div className="tw-flex tw-gap-1 tw-ml-2" data-testid="discount-badges">
              {cartDiscounts
                .filter((discount) => discount.value > 0)
                .map((discount, index) => (
                  <Badge key={index}>{getLabel(i18n, discount)}</Badge>
                ))}
            </div>
          </div>
          <FormControlGroup
            as="bit-radio-group"
            name="cadence"
            value={cadence}
            onChange={(value) => setCadence(value as Cadence)}
          >
            <div className="tw-mb-1 tw-items-center">
              <RadioButton
                id="annual-cadence-button"
                value={Cadences.Annually}
                label={`${t("annual")} - ${formatDollars(prices.annually, locale)} /${t("yr")}`}
              />
            </div>
            {!!prices.monthly && (
              <div className="tw-mb-1 tw-items-center">
                <RadioButton
                  id="monthly-cadence-button"
                  value={Cadences.Monthly}
                  label={`${t("monthly")} - ${formatDollars(prices.monthly, locale)} /${t("monthAbbr")}`}
                />
              </div>
            )}
          </FormControlGroup>
        </div>
        <div className="tw-mb-4">
          <h2 className="tw-mb-3 tw-text-base tw-font-medium">{t("paymentType")}</h2>
          <EnterPaymentMethod ref={paymentRef} value={paymentFields} onChange={setPaymentFields} />
          <EnterBillingAddress
            value={address}
            onChange={setAddress}
            scenario={{ type: "checkout", supportsTaxId: trial.tier !== "families" }}
          />
          {priced && (
            <div id="price" className="tw-my-4" data-testid="trial-price">
              <div className="tw-text-muted tw-text-base">
                {t(priceLabel)}: {formatUsd(selectionPrice, locale)}
                <div>
                  {t("estimatedTax")}: {formatUsd(costs.tax, locale)}
                </div>
              </div>
              <hr className="tw-my-1 tw-grid tw-grid-cols-3 tw-ml-0" />
              <p className="tw-text-lg">
                <strong>{t("total")}: </strong>
                {formatUsd(costs.total, locale)}/{t(cadence === "annually" ? "year" : "month")}
              </p>
            </div>
          )}
        </div>
        <div className="tw-flex tw-space-x-2">
          <Button buttonType="primary" type="submit" formButton>
            {t(trial.length > 0 ? "startTrial" : "submit")}
          </Button>
          <Button type="button" buttonType="secondary" onClick={onSteppedBack}>
            {t("back")}
          </Button>
        </div>
      </div>
    </SubmitForm>
  );
}
