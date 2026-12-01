import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { catchError, distinctUntilChanged, Observable, of } from "rxjs";

import { PremiumInterestStateService } from "@bitwarden/angular/billing/services/premium-interest/premium-interest-state.service.abstraction";
import { Account } from "@bitwarden/common/auth/abstractions/account.service";
import { SubscriptionPricingServiceAbstraction } from "@bitwarden/common/billing/abstractions/subscription-pricing.service.abstraction";
import { DiscountTierType } from "@bitwarden/common/billing/enums/discount-tier-type.enum";
import { SubscriptionDiscount } from "@bitwarden/common/billing/models/response/subscription-discount.response";
import {
  PersonalSubscriptionPricingTier,
  PersonalSubscriptionPricingTierId,
  PersonalSubscriptionPricingTierIds,
  SubscriptionCadenceIds,
} from "@bitwarden/common/billing/types/subscription-pricing-tier";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/logging";
import { Cart } from "@bitwarden/pricing/types/cart";
import { Discount } from "@bitwarden/pricing/types/discount";
import {
  Button,
  ButtonType,
  Callout,
  Dialog,
  DialogRef,
  DialogService,
  FormField,
  IconButton,
  Input,
  Link,
  SubmitForm,
  ToastService,
  Typography,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useService } from "@bitwarden/react-core";

import { DEFAULT_TRIAL_LENGTH_DAYS } from "../../app/billing/constants";
import {
  PlanDetails,
  UpgradePaymentService,
} from "../../app/billing/individual/upgrade/upgrade-payment/services/upgrade-payment.service";
import {
  BillingAddress,
  NonTokenizablePaymentMethods,
  NonTokenizedPaymentMethod,
  TokenizedPaymentMethod,
} from "../../app/billing/payment/types";
import { InvoicePreviewService } from "../../app/billing/services/invoice-preview.service";
import { SubscriptionDiscountService } from "../../app/billing/services/subscription-discount.service";

import { CartSummary, cartTotal } from "./cart-summary";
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
import { PricingCard, PricingCardProps } from "./pricing-card";

export const UnifiedUpgradeDialogStatus = {
  Closed: "closed",
  UpgradedToPremium: "upgradedToPremium",
  UpgradedToFamilies: "upgradedToFamilies",
} as const;
export type UnifiedUpgradeDialogStatus =
  (typeof UnifiedUpgradeDialogStatus)[keyof typeof UnifiedUpgradeDialogStatus];

export const UnifiedUpgradeDialogStep = {
  PlanSelection: "planSelection",
  Payment: "payment",
} as const;
export type UnifiedUpgradeDialogStep =
  (typeof UnifiedUpgradeDialogStep)[keyof typeof UnifiedUpgradeDialogStep];

export type UnifiedUpgradeDialogResult = {
  status: UnifiedUpgradeDialogStatus;
  organizationId?: string | null;
};

/**
 * Parameters for the unified upgrade dialog. To open it on a specific step pass `initialStep`, and a
 * `selectedPlan` when the step is `Payment`.
 */
export type UnifiedUpgradeDialogData = {
  account: Account;
  initialStep?: UnifiedUpgradeDialogStep | null;
  selectedPlan?: PersonalSubscriptionPricingTierId | null;
  /** i18n key replacing the plan-selection title. */
  planSelectionStepTitleOverride?: string | null;
  hideContinueWithoutUpgradingButton?: boolean;
  /** Premium upgrades go to subscription settings, Families upgrades to the organization vault. */
  redirectOnCompletion?: boolean;
};

export const UpgradePaymentStatus = {
  Back: "back",
  Closed: "closed",
  UpgradedToPremium: "upgradedToPremium",
  UpgradedToFamilies: "upgradedToFamilies",
} as const;
export type UpgradePaymentStatus = (typeof UpgradePaymentStatus)[keyof typeof UpgradePaymentStatus];
export type UpgradePaymentResult = {
  status: UpgradePaymentStatus;
  organizationId: string | null;
};

const FROM_MARKETING_DEFAULT = "premium";
const TAX_DEBOUNCE_MS = 1000;
const NO_DISCOUNTS: SubscriptionDiscount[] = [];

/** Opens the unified upgrade dialog (`UnifiedUpgradeDialogComponent.open`). */
export function openUnifiedUpgradeDialog(
  dialogService: DialogService,
  data: UnifiedUpgradeDialogData,
): DialogRef<UnifiedUpgradeDialogResult, UnifiedUpgradeDialogData> {
  return dialogService.open<UnifiedUpgradeDialogResult, UnifiedUpgradeDialogData>(
    UnifiedUpgradeDialog,
    { data },
  );
}

/** React port of `UnifiedUpgradeDialogComponent`: plan selection, then payment. */
export function UnifiedUpgradeDialog() {
  const params = useDialogData<UnifiedUpgradeDialogData>();
  const ref = useDialogRef<UnifiedUpgradeDialogResult>();
  const navigate = useNavigate();
  const premiumInterest = useService(PremiumInterestStateService);
  const [step, setStep] = useState<UnifiedUpgradeDialogStep>(
    params.initialStep ?? UnifiedUpgradeDialogStep.PlanSelection,
  );
  const [selectedPlan, setSelectedPlan] = useState<PersonalSubscriptionPricingTierId | null>(
    params.selectedPlan ?? null,
  );
  const [hasPremiumInterest, setHasPremiumInterest] = useState(false);

  // Record premium interest when the dialog opens and clear it, so no conclusion point has to.
  useEffect(() => {
    let active = true;
    void (async () => {
      const interested = await premiumInterest.getPremiumInterest(params.account.id);
      if (interested && active) {
        setHasPremiumInterest(true);
        await premiumInterest.clearPremiumInterest(params.account.id);
      }
    })();
    return () => {
      active = false;
    };
  }, [params.account.id, premiumInterest]);

  const close = (result: UnifiedUpgradeDialogResult): void => {
    void ref.close(result);
  };

  const onPlanSelected = (planId: PersonalSubscriptionPricingTierId) => {
    setSelectedPlan(planId);
    setStep(UnifiedUpgradeDialogStep.Payment);
  };

  const previousStep = () => {
    // Opened directly on the payment step: going back closes instead of showing plan selection.
    if (step === UnifiedUpgradeDialogStep.Payment && params.initialStep == null) {
      setStep(UnifiedUpgradeDialogStep.PlanSelection);
      setSelectedPlan(null);
    } else {
      close({ status: UnifiedUpgradeDialogStatus.Closed });
    }
  };

  const onComplete = async (result: UpgradePaymentResult) => {
    const status: UnifiedUpgradeDialogStatus =
      result.status === UpgradePaymentStatus.UpgradedToPremium
        ? UnifiedUpgradeDialogStatus.UpgradedToPremium
        : result.status === UpgradePaymentStatus.UpgradedToFamilies
          ? UnifiedUpgradeDialogStatus.UpgradedToFamilies
          : UnifiedUpgradeDialogStatus.Closed;

    close({ status, organizationId: result.organizationId });

    // Marketing-initiated premium upgrades go to the vault, ignoring `redirectOnCompletion`.
    if (status === UnifiedUpgradeDialogStatus.UpgradedToPremium && hasPremiumInterest) {
      await navigate(["/vault"]);
      return;
    }

    if (params.redirectOnCompletion && status !== UnifiedUpgradeDialogStatus.Closed) {
      await navigate([
        status === UnifiedUpgradeDialogStatus.UpgradedToFamilies
          ? `/organizations/${result.organizationId}/vault`
          : "/settings/subscription/user-subscription",
      ]);
    }
  };

  if (step === UnifiedUpgradeDialogStep.PlanSelection) {
    return (
      <UpgradeAccount
        dialogTitleMessageOverride={params.planSelectionStepTitleOverride ?? null}
        hideContinueWithoutUpgradingButton={params.hideContinueWithoutUpgradingButton ?? false}
        onPlanSelected={onPlanSelected}
        onCloseClicked={() => close({ status: UnifiedUpgradeDialogStatus.Closed })}
      />
    );
  }
  if (selectedPlan == null) {
    return null;
  }
  return (
    <UpgradePayment
      selectedPlanId={selectedPlan}
      account={params.account}
      fromMarketing={hasPremiumInterest ? FROM_MARKETING_DEFAULT : null}
      onGoBack={previousStep}
      onComplete={(result) => void onComplete(result)}
    />
  );
}

type CardDetails = Pick<PricingCardProps, "tagline" | "price" | "button" | "features"> & {
  title: string;
};

/** React port of `UpgradeAccountComponent` (`app-upgrade-account`): the plan selection step. */
export function UpgradeAccount({
  dialogTitleMessageOverride = null,
  hideContinueWithoutUpgradingButton = false,
  onPlanSelected,
  onCloseClicked,
}: {
  dialogTitleMessageOverride?: string | null;
  hideContinueWithoutUpgradingButton?: boolean;
  onPlanSelected: (plan: PersonalSubscriptionPricingTierId) => void;
  onCloseClicked: () => void;
}) {
  const { t } = useI18n();
  const pricing = useService(SubscriptionPricingServiceAbstraction);
  const toast = useService(ToastService);
  // `ngOnInit`: one subscription for the component's lifetime.
  const plans = useObservable<PersonalSubscriptionPricingTier[] | null>(
    useMemo(
      () =>
        pricing.getPersonalSubscriptionPricingTiers$().pipe(
          catchError(() => {
            toast.showToast({ variant: "error", title: "", message: t("unexpectedError") });
            return of([] as PersonalSubscriptionPricingTier[]);
          }),
        ),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [pricing],
    ),
    null,
  );

  const cardDetails = (
    tier: PersonalSubscriptionPricingTier,
    buttonType: ButtonType,
  ): CardDetails => ({
    title: tier.name,
    tagline: tier.description,
    price: tier.passwordManager.annualPrice
      ? { amount: tier.passwordManager.annualPrice / 12, cadence: SubscriptionCadenceIds.Monthly }
      : undefined,
    button: {
      text: t(
        tier.id === PersonalSubscriptionPricingTierIds.Families
          ? "startFreeFamiliesTrial"
          : "upgradeToPremium",
      ),
      type: buttonType,
    },
    features: tier.passwordManager.features.map((feature) => feature.value),
  });

  if (plans == null) {
    return null;
  }
  const premiumTier = plans.find((tier) => tier.id === PersonalSubscriptionPricingTierIds.Premium);
  const familiesTier = plans.find(
    (tier) => tier.id === PersonalSubscriptionPricingTierIds.Families,
  );
  const cards: [PersonalSubscriptionPricingTierId, CardDetails][] = [];
  if (premiumTier) {
    cards.push([PersonalSubscriptionPricingTierIds.Premium, cardDetails(premiumTier, "primary")]);
  }
  if (familiesTier) {
    cards.push([
      PersonalSubscriptionPricingTierIds.Families,
      cardDetails(familiesTier, "secondary"),
    ]);
  }

  return (
    <section
      className="tw-w-screen tw-max-h-screen tw-min-w-[332px] md:tw-max-w-4xl tw-overflow-y-auto tw-self-center tw-bg-background tw-rounded-xl tw-shadow-lg tw-border-secondary-100 tw-border-solid tw-border"
      tabIndex={0}
    >
      <header className="tw-flex tw-items-center tw-justify-end tw-pl-6 tw-pt-3 tw-pr-2">
        <IconButton
          type="button"
          icon="bwi-close"
          buttonType="primaryGhost"
          label={t("close")}
          autoFocus
          onClick={onCloseClicked}
        />
      </header>
      <div className="tw-px-14 tw-pb-8">
        <div className="tw-flex tw-text-center tw-flex-col tw-pb-4">
          <h1 className="tw-font-medium tw-text-[32px]">
            {t(dialogTitleMessageOverride || "individualUpgradeWelcomeMessage")}
          </h1>
          <Typography as="p" variant="body1" className="tw-text-muted">
            {t("individualUpgradeDescriptionMessage")}
          </Typography>
        </div>

        <div className="tw-grid tw-grid-cols-1 sm:tw-grid-cols-2 tw-gap-5 tw-mb-4">
          {cards.map(([planId, details]) => (
            <div key={planId} className="tw-w-full tw-min-w-[216px] tw-max-w-[456px]">
              <PricingCard
                title={
                  <Typography as="h3" variant="h3" className="tw-m-0">
                    {details.title}
                  </Typography>
                }
                tagline={details.tagline}
                price={details.price}
                button={details.button}
                features={details.features}
                onButtonClick={() => onPlanSelected(planId)}
              />
            </div>
          ))}
        </div>
        <div className="tw-text-center tw-w-full">
          <Typography as="p" variant="helper" className="tw-text-muted tw-italic">
            {t("individualUpgradeTaxInformationMessage")}
          </Typography>
          {!hideContinueWithoutUpgradingButton && (
            <Link as="button" linkType="primary" type="button" onClick={onCloseClicked}>
              {t("continueWithoutUpgrading")}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

/** Angular form validity of the bank-account group: every field is required when it is shown. */
const paymentFieldsValid = (fields: PaymentMethodFields) =>
  fields.type !== "bankAccount" || Object.values(fields.bankAccount).every(Boolean);

/** Checkout billing-address group: country and postal code are required. */
const addressValid = (fields: BillingAddressFields) => !!fields.country && !!fields.postalCode;

/** React port of `UpgradePaymentComponent` (`app-upgrade-payment`): the payment step. */
export function UpgradePayment({
  selectedPlanId,
  account,
  fromMarketing = null,
  onGoBack,
  onComplete,
}: {
  selectedPlanId: PersonalSubscriptionPricingTierId;
  account: Account;
  fromMarketing?: string | null;
  onGoBack: () => void;
  onComplete: (result: UpgradePaymentResult) => void;
}) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const toast = useService(ToastService);
  const log = useService(LogService);
  const config = useService(ConfigService);
  const pricing = useService(SubscriptionPricingServiceAbstraction);
  const upgradePayment = useService(UpgradePaymentService);
  const discountsService = useService(SubscriptionDiscountService);
  const invoicePreview = useService(InvoicePreviewService);
  const ref = useDialogRef();
  const navigate = useNavigate();
  const paymentRef = useRef<EnterPaymentMethodHandle>(null);

  const isFamiliesPlan = selectedPlanId === PersonalSubscriptionPricingTierIds.Families;
  const [organizationName, setOrganizationName] = useState("");
  const [paymentFields, setPaymentFields] = useState<PaymentMethodFields>(emptyPaymentMethod);
  const [address, setAddress] = useState<BillingAddressFields>(emptyBillingAddress);
  const [previewCart, setPreviewCart] = useState<Cart | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [estimatedTax, setEstimatedTax] = useState(0);

  const vfo1 = useObservable(
    useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]),
    false,
  );
  const previewDrivenCart = useObservable(
    useMemo(
      () =>
        config.getFeatureFlag$(FeatureFlag.PM36631_PreviewDrivenCart).pipe(distinctUntilChanged()),
      [config],
    ),
    null,
  );
  const eligibleDiscounts = useObservable(
    useMemo(
      () =>
        discountsService
          .getEligibleDiscountsForTier$(
            isFamiliesPlan ? DiscountTierType.Families : DiscountTierType.Premium,
          )
          .pipe(catchError(() => of(NO_DISCOUNTS))),
      [discountsService, isFamiliesPlan],
    ),
    NO_DISCOUNTS,
  );
  const cartDiscounts = useMemo(
    () =>
      eligibleDiscounts
        .map((discount) => discountsService.mapToCartDiscount(discount))
        .filter((discount): discount is Discount => !!discount),
    [discountsService, eligibleDiscounts],
  );
  const couponIds = useMemo(
    () => eligibleDiscounts.map((discount) => discount.stripeCouponId),
    [eligibleDiscounts],
  );
  const accountCredit = useObservable(upgradePayment.accountCredit$, null);
  const userIsOwnerOfFreeOrg = useObservable(upgradePayment.userIsOwnerOfFreeOrg$, false);
  const adminConsoleRoute = useObservable<string | null>(
    useMemo(
      (): Observable<string | null> =>
        isFamiliesPlan && userIsOwnerOfFreeOrg
          ? upgradePayment.adminConsoleRouteForOwnedOrganization$
          : of(null),
      [isFamiliesPlan, upgradePayment, userIsOwnerOfFreeOrg],
    ),
    null,
  );

  // `ngOnInit`: resolve the selected tier, or close when it no longer exists.
  const plans = useObservable<PersonalSubscriptionPricingTier[] | null>(
    useMemo(
      () =>
        pricing.getPersonalSubscriptionPricingTiers$().pipe(
          catchError(() => {
            toast.showToast({ variant: "error", title: t("error"), message: t("unexpectedError") });
            return of([] as PersonalSubscriptionPricingTier[]);
          }),
        ),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [pricing],
    ),
    null,
  );
  const selectedPlan = useMemo<PlanDetails | null>(() => {
    const details = plans?.find((plan) => plan.id === selectedPlanId);
    return details ? { tier: selectedPlanId, details } : null;
  }, [plans, selectedPlanId]);
  useEffect(() => {
    if (plans != null && selectedPlan == null) {
      onComplete({ status: UpgradePaymentStatus.Closed, organizationId: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans, selectedPlan]);

  const formValid =
    (!isFamiliesPlan || organizationName !== "") &&
    paymentFieldsValid(paymentFields) &&
    addressValid(address);
  const latest = useRef({ formValid, selectedPlan, couponIds });
  useEffect(() => {
    latest.current = { formValid, selectedPlan, couponIds };
  }, [formValid, selectedPlan, couponIds]);

  // `estimatedTax$`: billing address or discounts change, debounced, then either the
  // preview-driven cart or the legacy sales-tax preview.
  useEffect(() => {
    if (previewDrivenCart == null) {
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      const billingAddress = getBillingAddressFromFields(address);
      const coupons = latest.current.couponIds;
      if (!previewDrivenCart) {
        setPreviewCart(null);
        setPreviewFailed(false);
        const plan = latest.current.selectedPlan;
        if (
          !latest.current.formValid ||
          !plan ||
          !billingAddress.country ||
          !billingAddress.postalCode
        ) {
          setEstimatedTax(0);
          return;
        }
        upgradePayment.calculateEstimatedTax(plan, billingAddress, coupons).then(
          (tax) => active && setEstimatedTax(tax),
          (error: unknown) => {
            log.error("Tax calculation failed:", error);
            toast.showToast({ variant: "error", title: "", message: t("taxCalculationError") });
            if (active) {
              setEstimatedTax(0);
            }
          },
        );
        return;
      }

      setEstimatedTax(0);
      if (!addressValid(address)) {
        setPreviewCart(null);
        setPreviewFailed(false);
        return;
      }
      const request: Promise<Cart> = isFamiliesPlan
        ? invoicePreview.previewFamiliesPurchaseCart({
            purchase: {
              tier: "families",
              cadence: "annually",
              passwordManager: { seats: 1, additionalStorage: 0, sponsored: false },
              ...(coupons.length ? { coupons } : {}),
            },
            billingAddress,
          })
        : invoicePreview.previewPremiumPurchaseCart({
            additionalStorage: 0,
            billingAddress: {
              country: billingAddress.country,
              postalCode: billingAddress.postalCode,
            },
            ...(coupons.length ? { coupons } : {}),
          });
      request.then(
        (cart) => {
          if (active) {
            setPreviewCart(cart);
            setPreviewFailed(false);
          }
        },
        (error: unknown) => {
          log.error("Invoice preview failed:", error);
          toast.showToast({
            variant: "error",
            title: "",
            message: t("invoicePreviewErrorMessage"),
          });
          if (active) {
            setPreviewCart(null);
            setPreviewFailed(true);
          }
        },
      );
    }, TAX_DEBOUNCE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, eligibleDiscounts, previewDrivenCart]);

  const cart = useMemo<Cart>(() => {
    if (previewCart) {
      return previewCart;
    }
    if (!selectedPlan) {
      return {
        passwordManager: { seats: { translationKey: "", cost: 0, quantity: 0 } },
        cadence: "annually",
        estimatedTax: 0,
      };
    }
    return {
      passwordManager: {
        seats: {
          translationKey: isFamiliesPlan ? "familiesMembership" : "premiumMembership",
          cost: selectedPlan.details.passwordManager.annualPrice ?? 0,
          quantity: 1,
        },
      },
      cadence: "annually",
      estimatedTax: estimatedTax ?? 0,
      discounts: cartDiscounts.length > 0 ? cartDiscounts : undefined,
    };
  }, [cartDiscounts, estimatedTax, isFamiliesPlan, previewCart, selectedPlan]);

  const hasEnoughAccountCredit =
    paymentFields.type !== NonTokenizablePaymentMethods.accountCredit ||
    (accountCredit ? accountCredit >= cartTotal(cart) : false);

  const getPaymentMethod = async (): Promise<
    NonTokenizedPaymentMethod | TokenizedPaymentMethod | null
  > => {
    if (paymentFields.type === NonTokenizablePaymentMethods.accountCredit) {
      return { type: NonTokenizablePaymentMethods.accountCredit };
    }
    return (await paymentRef.current?.tokenize()) ?? null;
  };

  const processUpgrade = async (plan: PlanDetails): Promise<UpgradePaymentResult> => {
    const billingAddress: BillingAddress = getBillingAddressFromFields(address);
    if (!billingAddress.country || !billingAddress.postalCode) {
      throw new Error("Billing address is incomplete");
    }
    if (isFamiliesPlan && !organizationName) {
      throw new Error("Organization name is required");
    }
    const paymentMethod = await getPaymentMethod();
    if (!paymentMethod) {
      throw new Error("Payment method is required");
    }
    const isTokenizedPayment = "token" in paymentMethod;
    if (!isTokenizedPayment && isFamiliesPlan) {
      throw new Error("Tokenized payment is required for families plan");
    }
    if (isFamiliesPlan) {
      const response = await upgradePayment.upgradeToFamilies(
        account,
        plan,
        paymentMethod as TokenizedPaymentMethod,
        { organizationName, billingAddress },
        couponIds,
      );
      return { status: UpgradePaymentStatus.UpgradedToFamilies, organizationId: response.id };
    }
    await upgradePayment.upgradeToPremium(paymentMethod, billingAddress, couponIds, fromMarketing);
    return { status: UpgradePaymentStatus.UpgradedToPremium, organizationId: null };
  };

  const submit = async () => {
    if (!formValid || !(paymentRef.current?.validate() ?? false)) {
      return;
    }
    if (previewFailed) {
      return;
    }
    if (!selectedPlan) {
      throw new Error("No plan selected");
    }
    try {
      const result = await processUpgrade(selectedPlan);
      if (result.status === UpgradePaymentStatus.UpgradedToFamilies) {
        toast.showToast({ variant: "success", title: "", message: i18n.t("familiesUpdated") });
      } else if (result.status === UpgradePaymentStatus.UpgradedToPremium) {
        toast.showToast({ variant: "success", title: "", message: i18n.t("premiumUpdated") });
      }
      onComplete(result);
    } catch (error: unknown) {
      log.error("Upgrade failed:", error);
      if (discountsService.isDiscountExpiredError(error)) {
        discountsService.refresh();
        toast.showToast({
          variant: "warning",
          title: "",
          message: i18n.t("discountExpiredOnPurchase"),
        });
        return;
      }
      toast.showToast({ variant: "error", title: "", message: i18n.t("upgradeErrorMessage") });
    }
  };

  const loading = selectedPlan == null;
  const upgradeToMessage = selectedPlan
    ? t(isFamiliesPlan ? "startFreeFamiliesTrial" : "upgradeToPremium")
    : "";

  return (
    <SubmitForm onSubmit={submit}>
      <Dialog
        titleContent={<span className="tw-font-medium">{upgradeToMessage}</span>}
        size="large"
        loading={loading}
        footer={
          <>
            <Button
              type="submit"
              buttonType="primary"
              formButton
              disabled={loading || !formValid || previewFailed || !hasEnoughAccountCredit}
            >
              {t("upgrade")}
            </Button>
            <Button type="button" buttonType="secondary" disabled={loading} onClick={onGoBack}>
              {t("back")}
            </Button>
          </>
        }
      >
        <section>
          {isFamiliesPlan && (
            <>
              {userIsOwnerOfFreeOrg && (
                <div className="tw-pb-2">
                  <Callout type="info">
                    {t("formWillCreateNewFamiliesOrgMessage")}{" "}
                    <Link
                      as="button"
                      type="button"
                      linkType="primary"
                      endIcon="bwi-angle-right"
                      onClick={() => {
                        void ref.close();
                        if (adminConsoleRoute) {
                          void navigate([adminConsoleRoute]);
                        }
                      }}
                    >
                      {t("upgradeNow")}
                    </Link>
                  </Callout>
                </div>
              )}
              <div className="tw-pb-4">
                <FormField
                  label={t(vfo1 ? "vaultName" : "organizationName")}
                  required
                  disableMargin
                  hint={t("organizationNameDescription")}
                >
                  <Input
                    type="text"
                    required
                    value={organizationName}
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      setOrganizationName(event.currentTarget.value)
                    }
                  />
                </FormField>
              </div>
            </>
          )}
          <div className="tw-pb-8 !tw-mx-0">
            <Typography as="h5" variant="h5">
              {t("paymentMethod")}
            </Typography>
            <EnterPaymentMethod
              ref={paymentRef}
              value={paymentFields}
              onChange={setPaymentFields}
              showBankAccount={isFamiliesPlan}
              showAccountCredit={!isFamiliesPlan}
              includeBillingAddress={false}
              hasEnoughAccountCredit={hasEnoughAccountCredit}
            />
            <Typography as="h5" variant="h5" className="tw-pt-4 tw-pb-2">
              {t("billingAddress")}
            </Typography>
            <EnterBillingAddress
              scenario={CHECKOUT_SCENARIO}
              value={address}
              onChange={setAddress}
            />
          </div>
        </section>

        <section>
          {previewFailed && (
            <Callout type="danger" data-testid="invoice-preview-error">
              {t("invoicePreviewErrorMessage")}
            </Callout>
          )}
          <div className={previewFailed ? "tw-hidden" : undefined}>
            <CartSummary cart={cart} showDiscountBadges defaultExpanded={false} />
          </div>
          {isFamiliesPlan && !previewFailed && (
            <Typography as="p" variant="helper" className="tw-italic tw-text-muted !tw-mb-0">
              {t("paymentChargedWithTrialSpecificLength", DEFAULT_TRIAL_LENGTH_DAYS)}
            </Typography>
          )}
        </section>
      </Dialog>
    </SubmitForm>
  );
}

const CHECKOUT_SCENARIO = { type: "checkout", supportsTaxId: false } as const;
