import { ChangeEvent, useEffect, useMemo, useState } from "react";

import { BillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/billing-api.service.abstraction";
import { PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  Button,
  Callout,
  Dialog,
  DialogService,
  FormControl,
  FormControlGroup,
  FormField,
  Input,
  RadioInput,
  Select,
  SubmitForm,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import {
  AnnualUpgradeOfferResponseModel,
  OrganizationBillingClient,
} from "../../app/billing/clients/organization-billing.client";

import { formatDollars } from "./billing-format";
import { useLocale } from "./subscription-cards";

export type OffboardingSurveyDialogData =
  | { type: "User" }
  | { type: "Organization"; id: string; plan: PlanType; productTier: ProductTierType };
export const OffboardingSurveyDialogResultType = {
  Closed: "closed",
  Submitted: "submitted",
} as const;
export type OffboardingSurveyDialogResultType =
  (typeof OffboardingSurveyDialogResultType)[keyof typeof OffboardingSurveyDialogResultType];

const MAX_FEEDBACK_LENGTH = 400;

const BUSINESS_REASONS: { value: string; labelKey: string; hintKey: string | null }[] = [
  {
    value: "missing_features",
    labelKey: "cancelSurveyMissingFeaturesLabel",
    hintKey: "cancelSurveyMissingFeaturesHintV2",
  },
  {
    value: "switched_service",
    labelKey: "cancelSurveyTooComplexLabel",
    hintKey: "cancelSurveyTooComplexHintV2",
  },
  {
    value: "too_complex",
    labelKey: "cancelSurveyNotEnoughValueLabelV2",
    hintKey: "cancelSurveyNotEnoughValueHintV2",
  },
  {
    value: "unused",
    labelKey: "cancelSurveyNotEnoughUsageLabel",
    hintKey: "cancelSurveyNotEnoughUsageHintV2",
  },
  {
    value: "too_expensive",
    labelKey: "cancelSurveyNeedsChangedLabel",
    hintKey: "cancelSurveyNeedsChangedHintV2",
  },
  {
    value: "customer_service",
    labelKey: "cancelSurveyPoorServiceLabel",
    hintKey: "cancelSurveyPoorServiceHint",
  },
  { value: "other", labelKey: "other", hintKey: null },
];

/**
 * The business-reason values are legacy backend cancellation codes that do not line up with their
 * labels: "too_complex" is the "Cost was too high" option, where the annual-upgrade offer attaches.
 */
export const ANNUAL_OFFER_REASON_VALUE = "too_complex";

const FAMILY_PLANS: PlanType[] = [
  PlanType.FamiliesAnnually,
  PlanType.FamiliesAnnually2019,
  PlanType.FamiliesAnnually2025,
];

const BUSINESS_TIERS: ProductTierType[] = [
  ProductTierType.Teams,
  ProductTierType.Enterprise,
  ProductTierType.TeamsStarter,
];

/** `isBusinessPlan` */
export const isBusinessSurvey = (data: OffboardingSurveyDialogData) =>
  data.type === "Organization" && BUSINESS_TIERS.includes(data.productTier);

/** The i18n key of the `too_expensive` option in the non-business reason list. */
export const switchingReasonKey = (data: OffboardingSurveyDialogData) =>
  data.type === "User"
    ? "switchToFreePlan"
    : FAMILY_PLANS.includes(data.plan)
      ? "switchToFreeOrg"
      : "tooExpensive";

/** React port of `OffboardingSurveyComponent` (`app-cancel-subscription-form`). */
export function OffboardingSurveyDialog() {
  const data = useDialogData<OffboardingSurveyDialogData>();
  const ref = useDialogRef<OffboardingSurveyDialogResultType>();
  const { t } = useI18n();
  const locale = useLocale();
  const billing = useService(BillingApiServiceAbstraction);
  const organizationBilling = useService(OrganizationBillingClient);
  const config = useService(ConfigService);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const [reason, setReason] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [otherFeedback, setOtherFeedback] = useState("");
  const [cancellationLoading, setCancellationLoading] = useState(false);
  const [offer, setOffer] = useState<AnnualUpgradeOfferResponseModel | null>(null);
  const [redeemLoading, setRedeemLoading] = useState(false);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const isBusiness = isBusinessSurvey(data);
  const organizationId = data.type === "Organization" ? data.id : null;

  // `loadAnnualUpgradeOffer`: best-effort, behind the flag (the endpoint 404s when it is off).
  useEffect(() => {
    if (organizationId == null) {
      return;
    }
    let active = true;
    void (async () => {
      if (!(await config.getFeatureFlag(FeatureFlag.PM38333_AnnualBillingSavings))) {
        return;
      }
      try {
        const loaded = await organizationBilling.getAnnualUpgradeOffer(
          organizationId as OrganizationId,
        );
        if (active) {
          setOffer(loaded);
        }
      } catch (error) {
        log.error(error);
      }
    })();
    return () => {
      active = false;
    };
  }, [config, log, organizationBilling, organizationId]);

  const reasons = useMemo(
    () => [
      { value: "missing_features", label: t("missingFeatures") },
      { value: "switched_service", label: t("movingToAnotherTool") },
      { value: "too_complex", label: t("tooDifficultToUse") },
      { value: "unused", label: t("notUsingEnough") },
      { value: "too_expensive", label: t(switchingReasonKey(data)) },
      { value: "other", label: t("other") },
    ],
    [data, t],
  );

  // Whole-dollar amounts show no cents, fractional amounts two decimals.
  const formatCurrency = (amount: number) =>
    formatDollars(amount, locale, Number.isInteger(amount) ? "1.0-0" : "1.2-2");

  const switchToAnnualBilling = async () => {
    if (organizationId == null) {
      return;
    }
    setRedeemLoading(true);
    setRedeemError(null);
    try {
      await organizationBilling.redeemAnnualUpgradeOffer(organizationId as OrganizationId);
      toast.showToast({
        variant: "success",
        title: undefined,
        message: t("switchedToAnnualBilling"),
      });
      await ref.close(OffboardingSurveyDialogResultType.Submitted);
    } catch (error) {
      log.error(error);
      setRedeemError(t("unexpectedError"));
    } finally {
      setRedeemLoading(false);
    }
  };

  const submit = async () => {
    if (feedback.length > MAX_FEEDBACK_LENGTH || otherFeedback.length > MAX_FEEDBACK_LENGTH) {
      return;
    }
    const parts = reason === "other" ? [otherFeedback, feedback] : [feedback];
    const request = { reason: reason!, feedback: parts.filter(Boolean).join("\n") };
    setCancellationLoading(true);
    try {
      if (data.type === "Organization") {
        await billing.cancelOrganizationSubscription(data.id, request);
      } else {
        await billing.cancelPremiumUserSubscription(request);
      }
      toast.showToast({ variant: "success", title: undefined, message: t("canceledSubscription") });
      await ref.close(OffboardingSurveyDialogResultType.Submitted);
    } finally {
      setCancellationLoading(false);
    }
  };

  return (
    <SubmitForm onSubmit={submit}>
      <Dialog
        titleContent={<span className="tw-font-medium">{t("helpUsImprove")}</span>}
        footer={
          <>
            <Button
              type="submit"
              buttonType="primary"
              formButton
              disabled={!reason || redeemLoading}
            >
              {t("completeCancellation")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => void ref.close(OffboardingSurveyDialogResultType.Closed)}
            >
              {t("close")}
            </Button>
          </>
        }
      >
        {isBusiness ? (
          <>
            <FormControlGroup
              block
              value={reason ?? undefined}
              onChange={(value) => setReason(value as string)}
            >
              {BUSINESS_REASONS.map(({ value, labelKey, hintKey }) => (
                <FormControl
                  key={value}
                  label={t(labelKey)}
                  hint={hintKey ? t(hintKey) : undefined}
                >
                  <RadioInput value={value} />
                </FormControl>
              ))}
            </FormControlGroup>
            {offer && reason === ANNUAL_OFFER_REASON_VALUE && (
              <div data-testid="annual-upgrade-offer" className="tw-mt-3">
                <Callout
                  type="info"
                  icon={null}
                  title={t("switchToAnnualAndSave", formatCurrency(offer.savings))}
                >
                  <div>
                    <div className="tw-flex tw-mb-1">
                      <span className="tw-text-muted tw-min-w-52">
                        {t("currentCostMonthlyBilling")}
                      </span>
                      <span className="tw-font-medium">
                        {formatCurrency(offer.currentAnnualCost)}
                      </span>
                    </div>
                    <div className="tw-flex">
                      <span className="tw-text-muted tw-min-w-52">{t("annualBillingCost")}</span>
                      <span className="tw-font-medium">{formatCurrency(offer.newAnnualCost)}</span>
                    </div>
                  </div>
                  <p className="tw-text-muted tw-text-xs tw-mt-2">{t("annualSwitchDisclaimer")}</p>
                  {redeemError && <p className="tw-text-danger">{redeemError}</p>}
                  <Button
                    type="button"
                    buttonType="primary"
                    formButton
                    action={switchToAnnualBilling}
                    loading={redeemLoading}
                    disabled={cancellationLoading}
                  >
                    {t("switchToAnnualBilling")}
                  </Button>
                </Callout>
              </div>
            )}
          </>
        ) : (
          <FormField label={t("selectCancellationReason")}>
            <Select
              value={reason ?? undefined}
              onChange={(value) => setReason(value ?? null)}
              items={reasons}
            />
          </FormField>
        )}
        {reason === "other" && (
          <FormField className="-tw-mt-1">
            <Input
              value={otherFeedback}
              maxLength={MAX_FEEDBACK_LENGTH}
              placeholder={t("cancelSurveyOtherPlaceholder")}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setOtherFeedback(event.currentTarget.value)
              }
            />
          </FormField>
        )}
        <FormField label={t("additionalDetails")}>
          <Input
            as="textarea"
            rows={3}
            maxLength={MAX_FEEDBACK_LENGTH}
            value={feedback}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
              setFeedback(event.currentTarget.value)
            }
          />
        </FormField>
      </Dialog>
    </SubmitForm>
  );
}

export function openOffboardingSurvey(
  dialogs: Pick<DialogService, "open">,
  data: OffboardingSurveyDialogData,
) {
  return dialogs.open<OffboardingSurveyDialogResultType, OffboardingSurveyDialogData>(
    OffboardingSurveyDialog,
    { data },
  );
}
