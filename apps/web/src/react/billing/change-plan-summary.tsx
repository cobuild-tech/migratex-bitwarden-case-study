import { ReactNode } from "react";

import { PlanInterval } from "@bitwarden/common/billing/enums";
import { OrganizationSubscriptionResponse } from "@bitwarden/common/billing/models/response/organization-subscription.response";
import { PlanResponse } from "@bitwarden/common/billing/models/response/plan.response";
import { Hint, IconButton, Typography } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import { formatDollars } from "./billing-format";
import { ChangePlanPricing } from "./change-plan-logic";

type SummaryProps = {
  selected: PlanResponse;
  subscription: OrganizationSubscriptionResponse;
  useSecretsManager: boolean;
  /** The toggle's `selectedInterval`, which picks the annual or monthly layout. */
  interval: PlanInterval;
  /** `selectedPlanInterval`: `"year"` or `"month"`. */
  intervalKey: "year" | "month";
  pricing: ChangePlanPricing;
  acceptingSponsorship: boolean;
  smTrial: boolean;
  estimatedTax: number;
  estimatedTotal?: number;
  locale: string;
};

function Row({ label, amount, last }: { label: ReactNode; amount?: ReactNode; last?: boolean }) {
  return (
    <Typography
      as="p"
      variant="body2"
      className={`${last ? "tw-mb-1" : "tw-mb-0"} tw-flex tw-justify-between`}
    >
      <span>{label}</span>
      {amount != null && <span>{amount}</span>}
    </Typography>
  );
}

/**
 * The legacy (non-preview) cost summary of the change-plan dialog: the total line with its
 * disclosure, then the Password Manager / Secrets Manager breakdown in the annual or monthly
 * layout, ordered SM-first during a Secrets Manager trial.
 */
export function ChangePlanLegacySummary(
  props: SummaryProps & { open: boolean; onToggle: () => void },
) {
  const { t } = useI18n();
  const { pricing, intervalKey, locale } = props;
  const total = props.estimatedTotal ?? pricing.total;
  return (
    <>
      <div className="tw-mt-4">
        <p className="tw-text-lg tw-mb-1">
          <span className="tw-font-medium">
            {t("total")}: {formatDollars(total, locale)} USD
          </span>
          <span className="tw-text-xs tw-font-light"> / {t(intervalKey)}</span>
          <IconButton
            type="button"
            icon={props.open ? "bwi-angle-down" : "bwi-angle-up"}
            size="small"
            label={t(props.open ? "hidePricingSummary" : "showPricingSummary")}
            onClick={props.onToggle}
          />
        </p>
      </div>
      {props.open && (
        <>
          <div className="tw-flex tw-flex-wrap tw-gap-4">
            <Hint className="tw-w-1/2">
              {props.smTrial ? (
                <>
                  <SecretsManagerRows {...props} trial />
                  <PasswordManagerRows {...props} trial />
                </>
              ) : (
                <>
                  <PasswordManagerRows {...props} trial={false} />
                  <SecretsManagerRows {...props} trial={false} />
                </>
              )}
            </Hint>
          </div>
          <div className="tw-flex tw-flex-wrap tw-gap-4 tw-mt-4">
            <Hint className="tw-w-1/2">
              <p className="tw-flex tw-justify-between tw-border-0 tw-border-solid tw-border-t tw-border-secondary-300 tw-pt-2 tw-mb-0">
                <span className="tw-font-medium">{t("estimatedTax")}</span>
                <span>{formatDollars(props.estimatedTax, locale)}</span>
              </p>
            </Hint>
          </div>
          <div className="tw-flex tw-flex-wrap tw-gap-4 tw-mt-4">
            <Hint className="tw-w-1/2">
              <p className="tw-flex tw-justify-between tw-border-0 tw-border-solid tw-border-t tw-border-secondary-300 tw-pt-2 tw-mb-0">
                <span className="tw-font-medium">{t("total")}</span>
                <span>
                  {formatDollars(total, locale)}
                  <span className="tw-text-xs tw-font-medium"> / {t(intervalKey)}</span>
                </span>
              </p>
            </Hint>
          </div>
        </>
      )}
    </>
  );
}

function PasswordManagerRows(props: SummaryProps & { trial: boolean }) {
  const { t } = useI18n();
  const { selected, subscription, pricing, intervalKey, locale, trial } = props;
  const pm = selected.PasswordManager;
  const annual = props.interval === PlanInterval.Annually;
  const dollars = (value: number) => formatDollars(value, locale);
  // The trial layout shows the subscription's seats; the regular one the plan-aware count.
  const seats = trial ? subscription.seats : pricing.passwordManagerSeats;
  const baseAmount = props.acceptingSponsorship ? (
    <>
      <span className="tw-line-through">{dollars(pm.basePrice)}</span> {t("freeWithSponsorship")}
    </>
  ) : (
    dollars(pm.basePrice)
  );
  return (
    <>
      {props.useSecretsManager && (
        <p className={trial ? "tw-font-medium tw-mt-3 tw-mb-0" : "tw-font-medium tw-mb-1"}>
          {t("passwordManager")}
        </p>
      )}
      {!!pm.basePrice &&
        (annual ? (
          <Row
            last={!trial}
            label={
              <>
                {seats} {t("members")} &times;{" "}
                {dollars(selected.isAnnual ? pm.basePrice / 12 : pm.basePrice)} /{t(intervalKey)}
              </>
            }
            amount={baseAmount}
          />
        ) : (
          <Row
            label={
              <>
                {t("basePrice")}: {dollars(pm.basePrice)} {t("monthAbbr")}
              </>
            }
            amount={dollars(pm.basePrice)}
          />
        ))}
      {pm.hasAdditionalSeatsOption && (
        <Row
          label={
            <>
              {!!pm.baseSeats && <span>{t("additionalUsers")}:</span>} {annual ? seats || 0 : seats}
              &nbsp;
              {!pm.baseSeats && <span>{t("members")}</span>} &times; {dollars(pm.seatPrice)} /
              {t(intervalKey)}
            </>
          }
          amount={trial ? t("freeForOneYear") : dollars(pricing.passwordManagerSeatTotal)}
        />
      )}
      {!trial && pm.hasAdditionalStorageOption && pricing.storageGb > 0 && (
        <Row
          label={
            <>
              {pricing.storageGb} {t("additionalStorageGbMessage")} &times;{" "}
              {dollars(pm.additionalStoragePricePerGb)} /{t(intervalKey)}
            </>
          }
          amount={dollars(pricing.additionalStorageTotal)}
        />
      )}
    </>
  );
}

function SecretsManagerRows(props: SummaryProps & { trial: boolean }) {
  const { t } = useI18n();
  const { selected, subscription, pricing, intervalKey, locale, trial } = props;
  const sm = selected.SecretsManager;
  const annual = props.interval === PlanInterval.Annually;
  const dollars = (value: number) => formatDollars(value, locale);
  const serviceAccountsLabel = t("serviceAccounts");
  return (
    <>
      {props.useSecretsManager && (
        <p className={trial ? "tw-font-medium tw-mt-2 tw-mb-0" : "tw-font-medium tw-mt-3 tw-mb-1"}>
          {t("secretsManager")}
        </p>
      )}
      {!!sm?.basePrice &&
        props.useSecretsManager &&
        (annual ? (
          <Row
            last
            label={
              <>
                {subscription.smSeats} {t("members")} &times;{" "}
                {dollars(selected.isAnnual ? sm.basePrice / 12 : sm.basePrice)} /{t(intervalKey)}
              </>
            }
          />
        ) : (
          <Row
            label={
              <>
                {t("basePrice")}: {dollars(sm.basePrice)} {t("monthAbbr")}
              </>
            }
            amount={dollars(sm.basePrice)}
          />
        ))}
      {!!sm?.hasAdditionalSeatsOption && props.useSecretsManager && (
        <Row
          label={
            <>
              {!!sm.baseSeats && <span>{t("additionalUsers")}:</span>}{" "}
              {annual ? subscription.smSeats || 0 : subscription.smSeats}&nbsp;
              {!sm.baseSeats && <span>{t("members")}</span>} &times; {dollars(sm.seatPrice)} /
              {t(intervalKey)}
            </>
          }
          amount={dollars(pricing.secretsManagerSeatTotal)}
        />
      )}
      {!!sm?.hasAdditionalServiceAccountOption && pricing.serviceAccounts > 0 && (
        <Row
          label={
            <>
              {pricing.serviceAccounts} {/* Only the regular annual layout lowercases the label. */}
              {annual && !trial
                ? serviceAccountsLabel.toLowerCase()
                : serviceAccountsLabel} &times; {dollars(sm.additionalPricePerServiceAccount)} /
              {t(intervalKey)}
            </>
          }
          amount={dollars(pricing.serviceAccountTotal)}
        />
      )}
    </>
  );
}
