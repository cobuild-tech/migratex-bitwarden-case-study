import { ChangeEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  BehaviorSubject,
  catchError,
  concat,
  debounceTime,
  defer,
  distinctUntilChanged,
  EMPTY,
  filter,
  firstValueFrom,
  map,
  Observable,
  of,
  scan,
  switchMap,
} from "rxjs";

import { SecretsManagerAlt } from "@bitwarden/assets/svg";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { singleOrganizationPolicyApplies$ } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { OrganizationCreateRequest } from "@bitwarden/common/admin-console/models/request/organization-create.request";
import { OrganizationKeysRequest } from "@bitwarden/common/admin-console/models/request/organization-keys.request";
import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { InitiationPath, PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { DiscountTierType } from "@bitwarden/common/billing/enums/discount-tier-type.enum";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { SubscriptionDiscount } from "@bitwarden/common/billing/models/response/subscription-discount.response";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { Cart, CartSummaryComponent, Discount } from "@bitwarden/pricing";
import {
  Button,
  Callout,
  Checkbox,
  ControlState,
  ErrorSummary,
  FormControl,
  FormControlGroup,
  FormField,
  Input,
  RadioButton,
  Section,
  SubmitForm,
  Svg,
  ToastService,
  Typography,
  useControlState,
  ValidatorFn,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useService } from "@bitwarden/react-core";

import { PreviewInvoiceClient, SubscriberBillingClient } from "../../app/billing/clients";
import { DEFAULT_TRIAL_LENGTH_DAYS } from "../../app/billing/constants";
import { PremiumOrgUpgradeService } from "../../app/billing/individual/upgrade/premium-org-upgrade-payment/services/premium-org-upgrade.service";
import { tokenizablePaymentMethodToLegacyEnum } from "../../app/billing/payment/types";
import { InvoicePreviewService } from "../../app/billing/services/invoice-preview.service";
import { SubscriptionDiscountService } from "../../app/billing/services/subscription-discount.service";
import { OrganizationSelfHostingLicenseUploaderComponent } from "../../app/billing/shared/self-hosting-license-uploader/organization-self-hosting-license-uploader.component";
import { AngularComponentHost } from "../angular-component-host";

import { formatDollars } from "./billing-format";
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
import {
  additionalStoragePriceMonthly,
  additionalStorageTotal,
  changedProduct,
  createRequestFields,
  emptyForm,
  familiesSponsorshipDiscount,
  legacyCart,
  organizationPurchase,
  passwordManagerSeatTotal,
  paymentDescription,
  PlansContext,
  PlansForm,
  plansErrors,
  plansValidators,
  previewSkipped,
  ProrationPreview,
  seatPriceMonthly,
  seatsFieldRequired,
  selectableProducts,
  selectablePlans,
  selectedPlan as findSelectedPlan,
  selectedSecretsManagerPlan as findSelectedSecretsManagerPlan,
  showTaxIdField,
  teamsStarterPlanIsAvailable,
  withSponsorshipDiscount,
  initialForm,
} from "./organization-plans-logic";
import { useLocale } from "./subscription-cards";

export type OrganizationPlansProps = {
  initialPlan?: PlanType;
  initialProductTier?: ProductTierType;
  enableSecretsManagerByDefault?: boolean;
  /** Custom trial length from the URL; overrides the plan's `trialPeriodDays`. */
  trialLength?: number;
  /** Recorded on the create request; drives Stripe's `trialInitiationPath` metadata. */
  initiationPath?: InitiationPath;
  acceptingSponsorship?: boolean;
  showFree?: boolean;
  showCancel?: boolean;
  onSuccess?: (args: { organizationId: string }) => void;
  onCanceled?: () => void;
};

type CostState = {
  previewCart: Cart | null;
  previewFailed: boolean;
  previewInvoice: ProrationPreview | null;
  estimatedTax: number;
};

const INITIAL_COST: CostState = {
  previewCart: null,
  previewFailed: false,
  previewInvoice: null,
  estimatedTax: 0,
};

type CostInputs = {
  key: string;
  ctx: PlansContext;
  form: PlansForm;
  address: BillingAddressFields;
  couponIds: string[];
  upgradingFromPremium: boolean;
  preview: boolean;
};

const COST_DEBOUNCE_MS = 1000;
const PAYMENT_VALIDATION_FAILED = "Payment method validation failed";

/** `billingFormGroup.controls.billingAddress.invalid`: country and postal code are required. */
const addressValid = (fields: BillingAddressFields) => !!fields.country && !!fields.postalCode;

const numberValue = (event: ChangeEvent<HTMLInputElement>) =>
  event.currentTarget.value === "" ? null : event.currentTarget.valueAsNumber;

/**
 * React port of `OrganizationPlansComponent` for organization creation. Self-hosted builds render
 * the Angular license uploader, as the Angular component did.
 */
export function OrganizationPlans({
  initialPlan = PlanType.Free,
  initialProductTier = ProductTierType.Free,
  enableSecretsManagerByDefault = false,
  trialLength,
  initiationPath = InitiationPath.NewOrganizationCreationInProduct,
  acceptingSponsorship = false,
  showFree = true,
  showCancel = false,
  onSuccess,
  onCanceled,
}: OrganizationPlansProps) {
  const { t } = useI18n();
  const locale = useLocale();
  const navigate = useNavigate();
  const api = useService(ApiService);
  const accounts = useService(AccountService);
  const config = useService(ConfigService);
  const policies = useService(PolicyService);
  const platform = useService(PlatformUtilsService);
  const profile = useService(BillingAccountProfileStateService);
  const discounts = useService(SubscriptionDiscountService);
  const invoicePreview = useService(InvoicePreviewService);
  const previewInvoiceClient = useService(PreviewInvoiceClient);
  const billing = useService(SubscriberBillingClient);
  const premiumUpgrade = useService(PremiumOrgUpgradeService);
  const organizationApi = useService(OrganizationApiServiceAbstraction);
  const sync = useService(SyncService);
  const messaging = useService(MessagingService);
  const toast = useService(ToastService);
  const log = useService(LogService);

  const [selfHosted] = useState(() => platform.isSelfHost());
  const vfo1 = useObservable(
    useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]),
    false,
  );
  const premiumToOrgFlag = useObservable(
    useMemo(
      () => config.getFeatureFlag$(FeatureFlag.PM29593_PremiumToOrganizationUpgrade),
      [config],
    ),
    false,
  );
  const previewFlag = useObservable(
    useMemo(
      () =>
        config.getFeatureFlag$(FeatureFlag.PM36631_PreviewDrivenCart).pipe(distinctUntilChanged()),
      [config],
    ),
    false,
  );
  const hasPremiumPersonally = useObservable(
    useMemo(
      () =>
        accounts.activeAccount$.pipe(
          filter(Boolean),
          switchMap((account) => profile.hasPremiumPersonally$(account.id)),
        ),
      [accounts, profile],
    ),
    false,
  );
  const singleOrgPolicy = useObservable(
    useMemo(
      () =>
        accounts.activeAccount$.pipe(
          filter(Boolean),
          switchMap((account) => singleOrganizationPolicyApplies$(account.id, policies)),
        ),
      [accounts, policies],
    ),
    false,
  );
  const eligibleDiscounts = useObservable<SubscriptionDiscount[]>(
    useMemo(
      () =>
        discounts
          .getEligibleDiscountsForTier$(DiscountTierType.Families)
          .pipe(catchError(() => of([]))),
      [discounts],
    ),
    [],
  );

  const [ctx, setCtx] = useState<PlansContext>();
  const [form, setForm] = useState<PlansForm>(() => emptyForm(initialPlan, initialProductTier));
  const [touchAll, setTouchAll] = useState(0);
  const [paymentFields, setPaymentFields] = useState<PaymentMethodFields>(emptyPaymentMethod);
  const [address, setAddress] = useState<BillingAddressFields>(emptyBillingAddress);
  const paymentRef = useRef<EnterPaymentMethodHandle>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      let passwordManagerPlans: PlanResponse[] = [];
      let secretsManagerPlans: PlanResponse[] = [];
      if (!selfHosted) {
        const plans = await api.getPlans();
        passwordManagerPlans = plans.data.filter((plan) => !!plan.PasswordManager);
        secretsManagerPlans = plans.data.filter((plan) => !!plan.SecretsManager);
      }
      const account = await firstValueFrom(accounts.activeAccount$);
      if (!active) {
        return;
      }
      const context = { passwordManagerPlans, secretsManagerPlans, acceptingSponsorship, showFree };
      setCtx(context);
      setForm(
        initialForm(context, {
          initialPlan,
          initialProductTier,
          enableSecretsManagerByDefault,
          selfHosted,
          accountEmail: account?.email,
        }),
      );
    })();
    return () => {
      active = false;
    };
    // The initial inputs only seed the form, as in Angular.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, api, selfHosted]);

  const plan = ctx ? findSelectedPlan(ctx, form) : undefined;
  const smPlan = ctx ? findSelectedSecretsManagerPlan(ctx, form) : undefined;
  const upgradingFromPremium = hasPremiumPersonally && premiumToOrgFlag && !acceptingSponsorship;
  const sponsoredPlanLayout = acceptingSponsorship && vfo1;
  const singleOrgPolicyBlock = singleOrgPolicy;
  const families = !acceptingSponsorship && form.productTier === ProductTierType.Families;
  const couponIds = useMemo(
    () => (families ? eligibleDiscounts.map((d) => d.stripeCouponId) : []),
    [eligibleDiscounts, families],
  );
  const cartDiscounts = useMemo<Discount[] | undefined>(
    () =>
      families
        ? eligibleDiscounts
            .map((discount) => discounts.mapToCartDiscount(discount))
            .filter((discount): discount is Discount => !!discount)
        : undefined,
    [discounts, eligibleDiscounts, families],
  );

  const costInputs = useMemo<CostInputs | null>(
    () =>
      ctx
        ? {
            key: JSON.stringify([form, address, couponIds, upgradingFromPremium, previewFlag]),
            ctx,
            form,
            address,
            couponIds,
            upgradingFromPremium,
            preview: previewFlag,
          }
        : null,
    [address, couponIds, ctx, form, previewFlag, upgradingFromPremium],
  );
  const costInputs$ = useMemo(() => new BehaviorSubject<CostInputs | null>(null), []);
  useEffect(() => costInputs$.next(costInputs), [costInputs$, costInputs]);
  const cost$ = useMemo(
    () =>
      costInputs$.pipe(
        filter((inputs): inputs is CostInputs => inputs != null),
        debounceTime(COST_DEBOUNCE_MS),
        distinctUntilChanged((a, b) => a.key === b.key),
        switchMap((inputs): Observable<Partial<CostState>> => {
          const selected = findSelectedPlan(inputs.ctx, inputs.form);
          const billingAddress = getBillingAddressFromFields(inputs.address);
          const sponsored = inputs.ctx.acceptingSponsorship;
          if (!inputs.preview) {
            const reset = of<Partial<CostState>>({ previewCart: null, previewFailed: false });
            if (!addressValid(inputs.address) || selected?.type === PlanType.Free) {
              return reset;
            }
            return concat(
              reset,
              defer(async (): Promise<Partial<CostState>> => {
                // `refreshSalesTax`
                if (inputs.upgradingFromPremium) {
                  const proration = await previewInvoiceClient.previewProrationForPremiumUpgrade(
                    inputs.form.productTier,
                    { country: billingAddress.country, postalCode: billingAddress.postalCode },
                  );
                  return {
                    previewInvoice: {
                      tax: proration.tax,
                      total: proration.total,
                      credit: proration.credit,
                      newPlanProratedMonths: proration.newPlanProratedMonths,
                      newPlanProratedAmount: proration.newPlanProratedAmount,
                    },
                  };
                }
                const storage = inputs.form.additionalStorage ?? 0;
                const purchase = (additionalStorage: number, sponsoredPurchase: boolean) =>
                  organizationPurchase(
                    inputs.ctx,
                    inputs.form,
                    additionalStorage,
                    sponsoredPurchase,
                  );
                if (sponsored && storage > 0) {
                  // Tax on storage only: tax(base + storage) - tax(base). PM-27585.
                  const [base, full] = await Promise.all([
                    previewInvoiceClient.previewTaxForOrganizationSubscriptionPurchase(
                      purchase(0, false),
                      billingAddress,
                    ),
                    previewInvoiceClient.previewTaxForOrganizationSubscriptionPurchase(
                      purchase(storage, false),
                      billingAddress,
                    ),
                  ]);
                  return { estimatedTax: full.tax - base.tax };
                }
                const amounts =
                  await previewInvoiceClient.previewTaxForOrganizationSubscriptionPurchase(
                    purchase(storage, sponsored),
                    billingAddress,
                    inputs.couponIds,
                  );
                return { estimatedTax: amounts.tax };
              }).pipe(
                catchError((error: unknown) => {
                  log.error("Tax preview failed:", error);
                  return EMPTY;
                }),
              ),
            );
          }
          // `refreshPreviewCart`
          if (previewSkipped(selected)) {
            return of({ previewCart: null, previewFailed: false });
          }
          if (!addressValid(inputs.address)) {
            return EMPTY;
          }
          return defer(() => {
            if (inputs.upgradingFromPremium) {
              return invoicePreview.previewPremiumOrgUpgradeCart(
                {
                  targetProductTierType: selected!.productTier,
                  billingAddress: {
                    country: billingAddress.country,
                    postalCode: billingAddress.postalCode,
                  },
                },
                selected!.name,
              );
            }
            const purchase = organizationPurchase(
              inputs.ctx,
              inputs.form,
              inputs.form.additionalStorage ?? 0,
              sponsored,
            );
            return invoicePreview.previewOrganizationCheckoutCart({
              purchase: inputs.couponIds.length
                ? { ...purchase, coupons: inputs.couponIds }
                : purchase,
              billingAddress,
            });
          }).pipe(
            map((cart): Partial<CostState> => ({
              previewCart: withSponsorshipDiscount(cart, familiesSponsorshipDiscount(inputs.ctx)),
              previewFailed: false,
            })),
            catchError((error: unknown) => {
              log.error("Invoice preview failed:", error);
              toast.showToast({ variant: "error", message: t("invoicePreviewErrorMessage") });
              return of<Partial<CostState>>({ previewCart: null, previewFailed: true });
            }),
          );
        }),
        scan((state, patch) => ({ ...state, ...patch }), INITIAL_COST),
      ),
    [costInputs$, invoicePreview, log, previewInvoiceClient, t, toast],
  );
  const cost = useObservable(cost$, INITIAL_COST);

  const seatsRequired = seatsFieldRequired(plan, upgradingFromPremium);
  const errors = plansErrors(form, seatsRequired);
  const formValid = Object.keys(errors).length === 0;

  const patch = (next: Partial<PlansForm>) => setForm((current) => ({ ...current, ...next }));
  const patchSm = (next: Partial<PlansForm["secretsManager"]>) =>
    setForm((current) => ({ ...current, secretsManager: { ...current.secretsManager, ...next } }));

  const finish = async (organizationId: string) => {
    if (!acceptingSponsorship) {
      void navigate(`/organizations/${organizationId}`);
    }
    onSuccess?.({ organizationId });
    // TODO carried over from Angular: no one appears to listen to this message.
    messaging.send("organizationCreated", { organizationId });
  };

  const tokenize = async () => {
    const paymentMethod = await paymentRef.current?.tokenize();
    if (!paymentMethod) {
      throw new Error(PAYMENT_VALIDATION_FAILED);
    }
    return paymentMethod;
  };

  const upgradeFromPremiumToOrganization = async (account: Account) => {
    const billingAddress = getBillingAddressFromFields(address);
    const tier = premiumUpgrade.SubscriptionTierIdFromProductTier(form.productTier);
    const paymentMethod = await tokenize();
    await billing.updatePaymentMethod({ type: "account", data: account }, paymentMethod, {
      country: address.country,
      postalCode: address.postalCode,
    });
    return await premiumUpgrade.upgradeToOrganization(account, form.name, tier, billingAddress);
  };

  const createCloudHosted = async (account: Account) => {
    const encryption = await premiumUpgrade.generateOrganizationEncryptionData(account.id);
    const request = new OrganizationCreateRequest(
      encryption.key,
      new OrganizationKeysRequest(
        encryption.orgKeys[0],
        encryption.orgKeys[1].encryptedString as string,
      ),
      encryption.collectionCt,
    );
    request.name = form.name;
    request.billingEmail = form.billingEmail;
    Object.assign(
      request,
      createRequestFields({ ctx: ctx!, form, initiationPath, couponIds, trialLength }),
    );
    if (plan!.type !== PlanType.Free) {
      const paymentMethod = await tokenize();
      const billingAddress = getBillingAddressFromFields(address);
      request.paymentToken = paymentMethod.token;
      request.paymentMethodType = tokenizablePaymentMethodToLegacyEnum(paymentMethod.type);
      request.billingAddressPostalCode = billingAddress.postalCode ?? "";
      request.billingAddressCountry = billingAddress.country ?? "";
      request.taxIdNumber = billingAddress.taxId?.value ?? "";
      request.billingAddressLine1 = billingAddress.line1 ?? "";
      request.billingAddressLine2 = billingAddress.line2 ?? "";
      request.billingAddressCity = billingAddress.city ?? "";
      request.billingAddressState = billingAddress.state ?? "";
    }
    return (await organizationApi.create(request)).id;
  };

  const submit = async () => {
    setTouchAll((value) => value + 1);
    if (!ctx || !plan || !formValid || cost.previewFailed || singleOrgPolicyBlock) {
      return;
    }
    if (plan.type !== PlanType.Free) {
      // `billingFormGroup.markAllAsTouched()` + `invalid`
      const paymentValid = paymentRef.current?.validate() ?? true;
      if (!addressValid(address) || !paymentValid) {
        return;
      }
    }
    try {
      const account = (await firstValueFrom(accounts.activeAccount$))!;
      const organizationId =
        upgradingFromPremium && plan.type !== PlanType.Free
          ? await upgradeFromPremiumToOrganization(account)
          : await createCloudHosted(account);
      toast.showToast({
        variant: "success",
        title: t("organizationCreated"),
        message: t("organizationReadyToGo"),
      });
      await sync.fullSync(true);
      await finish(organizationId);
    } catch (error: unknown) {
      if (error instanceof Error && error.message === PAYMENT_VALIDATION_FAILED) {
        return;
      }
      if (error instanceof ErrorResponse && error.message === "billingTaxIdTypeInferenceError") {
        toast.showToast({ variant: "error", message: t("billingTaxIdTypeInferenceError") });
        return;
      }
      if (premiumUpgrade.isBankAccountNotSupportedError(error)) {
        toast.showToast({
          variant: "error",
          message: t("unverifiedBankAccountNotSupportedForUpgrade"),
        });
        return;
      }
      if (discounts.isDiscountExpiredError(error)) {
        discounts.refresh();
        toast.showToast({ variant: "warning", message: t("discountExpiredOnPurchase") });
        return;
      }
      throw error;
    }
  };

  const onLicenseFileUploaded = (organizationId: string) => {
    toast.showToast({
      variant: "success",
      title: t("organizationCreated"),
      message: t("organizationReadyToGo"),
    });
    void finish(organizationId);
  };

  const loading = !ctx;
  const sectionProps = (block = true) => ({
    disableMargin: sponsoredPlanLayout,
    className: sponsoredPlanLayout && block ? "tw-block tw-mb-6" : undefined,
  });

  const cart =
    cost.previewCart ??
    (ctx
      ? legacyCart({
          ctx,
          form,
          upgradingFromPremium,
          previewInvoice: cost.previewInvoice,
          estimatedTax: cost.estimatedTax,
          cartDiscounts,
        })
      : null);
  const description = paymentDescription({
    acceptingSponsorship,
    vfo1,
    plan,
    trialLength,
    upgradingFromPremium,
    defaultTrialLength: DEFAULT_TRIAL_LENGTH_DAYS,
  });

  return (
    <>
      {loading && (
        <>
          <i
            className="bwi bwi-spinner bwi-spin tw-text-muted"
            title={t("loading")}
            aria-hidden="true"
          ></i>
          <span className="tw-sr-only">{t("loading")}</span>
        </>
      )}
      {selfHosted && (
        <AngularComponentHost
          component={OrganizationSelfHostingLicenseUploaderComponent}
          outputs={{ onLicenseFileUploaded: (id: string) => onLicenseFileUploaded(id) }}
        />
      )}
      {ctx && !selfHosted && (
        <SubmitForm onSubmit={submit} className={sponsoredPlanLayout ? "tw-pt-2" : "tw-pt-6"}>
          <Section {...sectionProps()}>
            <OrganizationInformation form={form} patch={patch} touchAll={touchAll} vfo1={vfo1} />
          </Section>
          <Section {...sectionProps()}>
            <Typography as="h2" variant="h2">
              {t(
                acceptingSponsorship
                  ? vfo1
                    ? "sponsoredPlanDetails"
                    : "chooseYourPlan"
                  : vfo1
                    ? "choosePlan"
                    : "chooseYourPlan",
              )}
            </Typography>
            <FormControlGroup
              as="bit-radio-group"
              block
              name="productTier"
              value={form.productTier}
              onChange={(value) =>
                setForm((current) =>
                  changedProduct(ctx, { ...current, productTier: value as ProductTierType }),
                )
              }
            >
              {selectableProducts(ctx, form).map((product, index) => (
                <ProductOption
                  key={index}
                  product={product}
                  ctx={ctx}
                  trialLength={trialLength}
                  upgradingFromPremium={upgradingFromPremium}
                  acceptingSponsorship={acceptingSponsorship}
                  sponsoredPlanLayout={sponsoredPlanLayout}
                  vfo1={vfo1}
                  locale={locale}
                />
              ))}
            </FormControlGroup>
          </Section>
          {form.productTier !== ProductTierType.Free && plan && (
            <Section disableMargin={sponsoredPlanLayout}>
              {seatsRequired && (
                <Section {...sectionProps()}>
                  <Typography as="h2" variant="h2">
                    {t("users")}
                  </Typography>
                  <div className="tw-grid tw-grid-cols-12 tw-gap-4">
                    <NumberField
                      className="tw-col-span-6"
                      label={t("userSeats")}
                      hint={t("userSeatsHowManyDesc")}
                      placeholder={t("userSeatsDesc")}
                      value={form.additionalSeats}
                      onChange={(additionalSeats) => patch({ additionalSeats })}
                      validators={plansValidators.additionalSeatsRequired}
                      touchAll={touchAll}
                    />
                  </div>
                </Section>
              )}
              {!upgradingFromPremium && (
                <Section {...sectionProps()}>
                  <Typography as="h2" variant="h2">
                    {t("addons")}
                  </Typography>
                  {plan.PasswordManager.hasAdditionalSeatsOption &&
                    !!plan.PasswordManager.baseSeats && (
                      <div className="tw-grid tw-grid-cols-12 tw-gap-4">
                        <NumberField
                          className="tw-col-span-6"
                          label={t("additionalUserSeats")}
                          hint={t(
                            "userSeatsAdditionalDesc",
                            plan.PasswordManager.baseSeats,
                            formatDollars(seatPriceMonthly(plan), locale),
                          )}
                          placeholder={t("userSeatsDesc")}
                          value={form.additionalSeats}
                          onChange={(additionalSeats) => patch({ additionalSeats })}
                          validators={plansValidators.additionalSeats}
                          touchAll={touchAll}
                        />
                      </div>
                    )}
                  <div className="tw-grid tw-grid-cols-12 tw-gap-4">
                    <NumberField
                      className="tw-col-span-6"
                      label={t("additionalStorageGb")}
                      hint={t(
                        "additionalStorageIntervalDesc",
                        `${plan.PasswordManager.baseStorageGb} GB`,
                        formatDollars(additionalStoragePriceMonthly(plan), locale),
                        t("month"),
                      )}
                      placeholder={t("additionalStorageGbDesc")}
                      value={form.additionalStorage}
                      onChange={(additionalStorage) => patch({ additionalStorage })}
                      validators={plansValidators.additionalStorage}
                      touchAll={touchAll}
                      step={1}
                    />
                  </div>
                </Section>
              )}
              <Section disableMargin={sponsoredPlanLayout}>
                {plan.PasswordManager.hasPremiumAccessOption && (
                  <div className="tw-grid tw-grid-cols-12 tw-gap-4">
                    <FormControl
                      className="tw-col-span-6"
                      label={t("premiumAccess")}
                      hint={t("premiumAccessDesc", formatDollars(3.33, locale), t("month"))}
                    >
                      <Checkbox
                        checked={form.premiumAccessAddon}
                        onChange={(event) =>
                          patch({ premiumAccessAddon: event.currentTarget.checked })
                        }
                      />
                    </FormControl>
                  </div>
                )}
              </Section>
              {!upgradingFromPremium && (
                <Section {...sectionProps()}>
                  <Typography as="h2" variant="h2">
                    {t("summary")}
                  </Typography>
                  <FormControlGroup
                    as="bit-radio-group"
                    name="plan"
                    value={form.plan}
                    onChange={(value) => patch({ plan: value as PlanType })}
                  >
                    {selectablePlans(ctx, form.productTier).map((option) => (
                      <RadioButton
                        key={option.type}
                        id={`interval${option.type}`}
                        value={option.type}
                        label={t(option.isAnnual ? "annually" : "monthly")}
                        hint={
                          <IntervalBreakdown
                            plan={option}
                            form={form}
                            acceptingSponsorship={acceptingSponsorship}
                            locale={locale}
                          />
                        }
                      />
                    ))}
                  </FormControlGroup>
                </Section>
              )}
            </Section>
          )}
          <Section disableMargin={sponsoredPlanLayout}>
            {smPlan && !upgradingFromPremium && (
              <SecretsManagerSubscribe
                plan={smPlan}
                value={form.secretsManager}
                onChange={patchSm}
                touchAll={touchAll}
                vfo1={vfo1}
                locale={locale}
              />
            )}
          </Section>
          {form.productTier !== ProductTierType.Free && (
            <Section {...sectionProps()}>
              <Typography as="h2" variant="h2">
                {t("paymentInformation")}
              </Typography>
              <Typography
                as="p"
                variant="body2"
                className="tw-text-muted tw-italic tw-mb-3 tw-block"
              >
                {description.intervalKey
                  ? t(description.key, t(description.intervalKey))
                  : t(description.key, description.arg)}
              </Typography>
              <EnterPaymentMethod
                ref={paymentRef}
                value={paymentFields}
                onChange={setPaymentFields}
                showBankAccount={!upgradingFromPremium}
              />
              <div className="tw-my-4">
                <EnterBillingAddress
                  value={address}
                  onChange={setAddress}
                  scenario={{ type: "checkout", supportsTaxId: showTaxIdField(form.productTier) }}
                />
              </div>
              <div id="price" className="tw-my-4">
                {cost.previewFailed && (
                  <Callout type="danger" data-testid="invoice-preview-error">
                    {t("invoicePreviewErrorMessage")}
                  </Callout>
                )}
                {cart && (
                  <div className={cost.previewFailed ? "tw-hidden" : undefined}>
                    <AngularComponentHost
                      component={CartSummaryComponent}
                      inputs={{ cart, showDiscountBadges: true }}
                    />
                  </div>
                )}
              </div>
            </Section>
          )}
          {singleOrgPolicyBlock && (
            <Section {...sectionProps()}>
              <Callout type="danger" title={t("error")}>
                {t("singleOrgBlockCreateMessage")}
              </Callout>
            </Section>
          )}
          <Section {...sectionProps()}>
            <Button
              type="submit"
              buttonType="primary"
              formButton
              disabled={!formValid || cost.previewFailed}
            >
              {t("submit")}
            </Button>
            {showCancel && (
              <Button
                type="button"
                buttonType="secondary"
                formButton
                onClick={() => onCanceled?.()}
              >
                {t("cancel")}
              </Button>
            )}
            <ErrorSummaryFor errors={errors} touchAll={touchAll} />
          </Section>
        </SubmitForm>
      )}
    </>
  );
}

/** `<bit-error-summary [formGroup]>`: counts the touched controls with errors. */
function ErrorSummaryFor({
  errors,
  touchAll,
}: {
  errors: Record<string, unknown>;
  touchAll: number;
}) {
  const controls = Object.fromEntries(
    Object.entries(errors).map(([name, value]) => [
      name,
      {
        status: "INVALID",
        touched: touchAll > 0,
        dirty: false,
        errors: value as Record<string, unknown>,
        required: false,
        requiredTrue: false,
      } satisfies ControlState,
    ]),
  );
  return <ErrorSummary controls={controls} />;
}

function NumberField({
  label,
  hint,
  placeholder,
  value,
  onChange,
  validators,
  touchAll,
  className,
  step,
}: {
  label: string;
  hint: ReactNode;
  placeholder?: string;
  value: number | null;
  onChange: (value: number | null) => void;
  validators: ValidatorFn[];
  touchAll: number;
  className?: string;
  step?: number;
}) {
  const { state, markAsTouched } = useControlState({
    value,
    validators,
    touchAllVersion: touchAll,
  });
  return (
    <FormField className={className} label={label} hint={hint} control={state}>
      <Input
        type="number"
        step={step}
        placeholder={placeholder}
        value={value ?? ""}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(numberValue(event))}
        onBlur={markAsTouched}
      />
    </FormField>
  );
}

function TextField({
  label,
  type,
  value,
  onChange,
  validators,
  touchAll,
  className,
}: {
  label: string;
  type: "text" | "email";
  value: string;
  onChange: (value: string) => void;
  validators: ValidatorFn[];
  touchAll: number;
  className?: string;
}) {
  const { state, markAsTouched } = useControlState({
    value,
    validators,
    touchAllVersion: touchAll,
  });
  return (
    <FormField className={className} label={label} control={state}>
      <Input
        type={type}
        value={value}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.currentTarget.value)}
        onBlur={markAsTouched}
      />
    </FormField>
  );
}

/** React port of `OrganizationInformationComponent` (`app-org-info`) for the creation flow. */
function OrganizationInformation({
  form,
  patch,
  touchAll,
  vfo1,
}: {
  form: PlansForm;
  patch: (next: Partial<PlansForm>) => void;
  touchAll: number;
  vfo1: boolean;
}) {
  const { t } = useI18n();
  const name = (
    <TextField
      className={vfo1 ? undefined : "tw-w-1/2"}
      label={t(vfo1 ? "vaultName" : "organizationName")}
      type="text"
      value={form.name}
      onChange={(value) => patch({ name: value })}
      validators={plansValidators.name}
      touchAll={touchAll}
    />
  );
  const billingEmail = (
    <TextField
      className={vfo1 ? undefined : "tw-w-1/2"}
      label={t("billingEmail")}
      type="email"
      value={form.billingEmail}
      onChange={(value) => patch({ billingEmail: value })}
      validators={plansValidators.billingEmail}
      touchAll={touchAll}
    />
  );
  if (vfo1) {
    return (
      <>
        {name}
        {billingEmail}
      </>
    );
  }
  return (
    <>
      <h2>{t("generalInformation")}</h2>
      <div className="tw-flex tw-w-full tw-space-x-4">
        {name}
        {billingEmail}
      </div>
    </>
  );
}

function ProductOption({
  product,
  ctx,
  trialLength,
  upgradingFromPremium,
  acceptingSponsorship,
  sponsoredPlanLayout,
  vfo1,
  locale,
}: {
  product: PlanResponse;
  ctx: PlansContext;
  trialLength: number | undefined;
  upgradingFromPremium: boolean;
  acceptingSponsorship: boolean;
  sponsoredPlanLayout: boolean;
  vfo1: boolean;
  locale: string;
}) {
  const { t } = useI18n();
  const pm = product.PasswordManager;
  const tier = product.productTier;
  const effectiveTrial = trialLength ?? product.trialPeriodDays;
  const showTrialOffer = tier !== ProductTierType.Free && !!effectiveTrial && !upgradingFromPremium;
  const trial = showTrialOffer && <li>{t("xDayFreeTrial", effectiveTrial)}</li>;
  const monthly = (value: number) => formatDollars(product.isAnnual ? value / 12 : value, locale);

  let features: ReactNode;
  if (tier === ProductTierType.Enterprise) {
    features = (
      <ul className="tw-pl-0 tw-list-inside tw-mb-0">
        <li>{t("includeAllTeamsFeatures")}</li>
        {product.hasSelfHost && <li>{t("onPremHostingOptional")}</li>}
        {product.hasSso && <li>{t("includeSsoAuthentication")}</li>}
        {product.hasPolicies && <li>{t("includeEnterprisePolicies")}</li>}
        {trial}
      </ul>
    );
  } else if (tier === ProductTierType.Teams && teamsStarterPlanIsAvailable(ctx, tier)) {
    features = (
      <ul className="tw-pl-0 tw-list-inside tw-mb-0">
        <li>{t("includeAllTeamsStarterFeatures")}</li>
        <li>{t("chooseMonthlyOrAnnualBilling")}</li>
        <li>{t("abilityToAddMoreThanNMembers", 10)}</li>
        {trial}
      </ul>
    );
  } else {
    features = (
      <ul className="tw-pl-0 tw-list-inside tw-mb-0">
        {tier === ProductTierType.Free && <li>{t("limitedUsers", pm.maxSeats)}</li>}
        {tier !== ProductTierType.Free &&
          tier !== ProductTierType.TeamsStarter &&
          !!pm.maxSeats && <li>{t("addShareLimitedUsers", pm.maxSeats)}</li>}
        {!pm.maxSeats && <li>{t("addShareUnlimitedUsers")}</li>}
        {!!pm.maxCollections && (
          <li>{t(vfo1 ? "limitedSharedFolders" : "limitedCollections", pm.maxCollections)}</li>
        )}
        {!!pm.maxAdditionalSeats && <li>{t("addShareLimitedUsers", pm.maxAdditionalSeats)}</li>}
        {!pm.maxCollections && (
          <li>{t(vfo1 ? "createUnlimitedSharedFolders" : "createUnlimitedCollections")}</li>
        )}
        {!!pm.baseStorageGb && <li>{t("gbEncryptedFileStorage", `${pm.baseStorageGb} GB`)}</li>}
        {product.hasGroups && <li>{t("controlAccessWithGroups")}</li>}
        {product.hasApi && <li>{t("trackAuditLogs")}</li>}
        {product.hasDirectory && <li>{t("syncUsersFromDirectory")}</li>}
        {product.hasSelfHost && <li>{t("onPremHostingOptional")}</li>}
        {product.usersGetPremium && <li>{t("usersGetPremium")}</li>}
        {tier !== ProductTierType.Free && <li>{t("priorityCustomerSupport")}</li>}
        {trial}
      </ul>
    );
  }

  return (
    <div className={sponsoredPlanLayout ? undefined : "tw-mb-3"}>
      <RadioButton
        value={tier}
        label={t(product.nameLocalizationKey)}
        hint={
          <span className="tw-text-sm">
            {t(product.descriptionLocalizationKey, "1")}
            {features}
          </span>
        }
      />
      {tier !== ProductTierType.Free && !sponsoredPlanLayout && (
        <span className="tw-pl-4">
          {!!pm.basePrice && !acceptingSponsorship && (
            <>
              {monthly(pm.basePrice)} /{t("month")}, {t("includesXUsers", pm.baseSeats)}
              {pm.hasAdditionalSeatsOption && (
                <>
                  {" "}
                  {t("additionalUsers").toLowerCase()} {monthly(pm.seatPrice)} /{t("month")}
                </>
              )}
            </>
          )}
        </span>
      )}
      {!pm.basePrice && pm.hasAdditionalSeatsOption && (
        <span className="tw-pl-4">
          {t("costPerUser", monthly(pm.seatPrice))} /{t("month")}
        </span>
      )}
      {tier === ProductTierType.Free && <span className="tw-pl-4">{t("freeForever")}</span>}
    </div>
  );
}

function IntervalBreakdown({
  plan,
  form,
  acceptingSponsorship,
  locale,
}: {
  plan: PlanResponse;
  form: PlansForm;
  acceptingSponsorship: boolean;
  locale: string;
}) {
  const { t } = useI18n();
  const pm = plan.PasswordManager;
  const dollars = (value: number) => formatDollars(value, locale);
  const seats = form.additionalSeats || 0;
  const storage = form.additionalStorage || 0;
  const seatsLabel = <span>{t(pm.baseSeats ? "additionalUsers" : "users")}:</span>;
  const line = (children: ReactNode) => (
    <Typography as="p" variant="body2" className="tw-mb-0">
      {children}
    </Typography>
  );
  if (plan.isAnnual) {
    return (
      <>
        {!!pm.basePrice &&
          line(
            <>
              {t("basePrice")}: {dollars(pm.basePrice / 12)} &times; 12 {t("monthAbbr")} ={" "}
              {acceptingSponsorship ? (
                <>
                  <span className="tw-line-through">{dollars(pm.basePrice)}</span>{" "}
                  {t("freeWithSponsorship")}
                </>
              ) : (
                <>
                  {dollars(pm.basePrice)} /{t("year")}
                </>
              )}
            </>,
          )}
        {pm.hasAdditionalSeatsOption &&
          line(
            <>
              {seatsLabel} {seats} &times; {dollars(pm.seatPrice / 12)} &times; 12 {t("monthAbbr")}{" "}
              = {dollars(passwordManagerSeatTotal(plan, form.additionalSeats))} /{t("year")}
            </>,
          )}
        {pm.hasAdditionalStorageOption &&
          line(
            <>
              {t("additionalStorageGb")}: {storage} &times;{" "}
              {dollars(pm.additionalStoragePricePerGb / 12)} &times; 12 {t("monthAbbr")} ={" "}
              {dollars(additionalStorageTotal(plan, form.additionalStorage))} /{t("year")}
            </>,
          )}
      </>
    );
  }
  return (
    <>
      {!!pm.basePrice &&
        line(
          <>
            {t("basePrice")}: {dollars(pm.basePrice)} {t("monthAbbr")} = {dollars(pm.basePrice)} /
            {t("month")}
          </>,
        )}
      {pm.hasAdditionalSeatsOption &&
        line(
          <>
            {seatsLabel} {seats} &times; {dollars(pm.seatPrice)} {t("monthAbbr")} ={" "}
            {dollars(passwordManagerSeatTotal(plan, form.additionalSeats))} /{t("month")}
          </>,
        )}
      {pm.hasAdditionalStorageOption &&
        line(
          <>
            {t("additionalStorageGb")}: {storage} &times; {dollars(pm.additionalStoragePricePerGb)}{" "}
            {t("monthAbbr")} = {dollars(additionalStorageTotal(plan, form.additionalStorage))} /
            {t("month")}
          </>,
        )}
    </>
  );
}

/** React port of `SecretsManagerSubscribeComponent` (`sm-subscribe`) as the plans form uses it. */
function SecretsManagerSubscribe({
  plan,
  value,
  onChange,
  touchAll,
  vfo1,
  locale,
}: {
  plan: PlanResponse;
  value: PlansForm["secretsManager"];
  onChange: (next: Partial<PlansForm["secretsManager"]>) => void;
  touchAll: number;
  vfo1: boolean;
  locale: string;
}) {
  const { t } = useI18n();
  const sm = plan.SecretsManager;
  const free = plan.productTier === ProductTierType.Free;
  const monthly = (price: number) => formatDollars(plan.isAnnual ? price / 12 : price, locale);
  const planName = (() => {
    switch (plan.productTier) {
      case ProductTierType.Free:
        return t(vfo1 ? "freePlanWithSharedVault" : "free2PersonOrganization");
      case ProductTierType.Teams:
      case ProductTierType.TeamsStarter:
        return t("planNameTeams");
      case ProductTierType.Enterprise:
        return t("planNameEnterprise");
      default:
        return undefined;
    }
  })();
  return (
    <div>
      <Typography as="h3" variant="h3">
        {t("moreFromBitwarden")}
      </Typography>
      <div className="tw-rounded-t tw-bg-background-alt3 tw-p-5">
        <div className="tw-w-72">
          <Svg content={SecretsManagerAlt} />
        </div>
      </div>
      <div className="tw-rounded-b tw-border-x tw-border-b tw-border-t-0 tw-border-solid tw-border-secondary-300 tw-p-5">
        <Typography as="h4" variant="h4">
          {t("secretsManagerForPlan", planName)}
        </Typography>
        <div className="tw-text-muted">
          {t("secretsManagerForPlanDesc")}
          <ul>
            {free && <li>{t("limitedUsers", sm.maxSeats)}</li>}
            <li>{t("unlimitedSecrets")}</li>
            <li>{free ? t("projectsIncluded", sm.maxProjects) : t("unlimitedProjects")}</li>
            <li>{t("machineAccountsIncluded", sm.baseServiceAccount)}</li>
            {!free && (
              <li>
                {t("additionalMachineAccountCost", monthly(sm.additionalPricePerServiceAccount))}
              </li>
            )}
          </ul>
        </div>
        <div className="tw-mb-5">
          {free ? (
            <span>{t("freeForever")}</span>
          ) : (
            <span>
              {t("costPerUser", monthly(sm.seatPrice))} /{t("month")}
            </span>
          )}
        </div>
        <FormControl label={t("subscribeToSecretsManager")}>
          <Checkbox
            checked={value.enabled}
            onChange={(event) => onChange({ enabled: event.currentTarget.checked })}
          />
        </FormControl>
        {value.enabled && (
          <>
            {sm.hasAdditionalSeatsOption && (
              <div className="tw-w-1/2">
                <NumberField
                  label={t("userSeats")}
                  hint={t("userSeatsHowManyDesc")}
                  value={value.userSeats}
                  onChange={(userSeats) => onChange({ userSeats })}
                  validators={plansValidators.smUserSeats}
                  touchAll={touchAll}
                />
              </div>
            )}
            {sm.hasAdditionalServiceAccountOption && (
              <div className="tw-w-1/2">
                <NumberField
                  label={t("additionalMachineAccounts")}
                  hint={`${t("includedMachineAccounts", sm.baseServiceAccount)} ${t(
                    "addAdditionalMachineAccounts",
                    monthly(sm.additionalPricePerServiceAccount),
                  )}`}
                  value={value.additionalServiceAccounts}
                  onChange={(additionalServiceAccounts) => onChange({ additionalServiceAccounts })}
                  validators={plansValidators.smServiceAccounts}
                  touchAll={touchAll}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
