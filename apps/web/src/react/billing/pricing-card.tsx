import { ReactNode, useMemo } from "react";
import { of } from "rxjs";

import {
  Badge,
  BadgeVariant,
  Button,
  ButtonType,
  Card,
  Icon,
  Typography,
} from "@bitwarden/react-components";
import type { BitwardenIcon } from "@bitwarden/react-components/shared/icon";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { formatDollars } from "./billing-format";

export type PricingCardProps = {
  /** Content of `<ng-content select="[slot=title]">`. */
  title?: ReactNode;
  tagline: string;
  price?: {
    amount: number;
    cadence: "month" | "monthly" | "year" | "annually";
    showPerUser?: boolean;
  };
  button?: {
    type: ButtonType;
    text: string;
    disabled?: boolean;
    icon?: { type: BitwardenIcon; position: "before" | "after" };
  };
  features?: string[];
  activeBadge?: { text: string; variant?: BadgeVariant };
  onButtonClick?: () => void;
  /** Locale for the price. Defaults to the app locale, as the Angular `CurrencyPipe` does. */
  locale?: string;
};

/**
 * React port of `billing-pricing-card` (`libs/pricing`). The Angular component stays for the
 * org plan pages (u21).
 */
export function PricingCard({
  title,
  tagline,
  price,
  button,
  features,
  activeBadge,
  onButtonClick,
  locale,
}: PricingCardProps) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const locale$ = useMemo(() => i18n.locale$ ?? of(""), [i18n]);
  const appLocale = useObservable(locale$, "");
  return (
    <Card className="tw-size-full tw-flex tw-flex-col">
      <div className="tw-flex tw-items-center tw-justify-between tw-mb-2">
        {title}
        {activeBadge && (
          <Badge variant={activeBadge.variant || "primary"} className="tw-ml-3">
            {activeBadge.text}
          </Badge>
        )}
      </div>

      <div className="tw-mb-6 tw-h-6">
        <Typography
          as="p"
          variant="helper"
          className="tw-text-muted tw-m-0 tw-leading-relaxed tw-line-clamp-2"
        >
          {tagline}
        </Typography>
      </div>

      {price && (
        <div className="tw-mb-6">
          <div className="tw-flex tw-items-baseline tw-gap-1 tw-flex-wrap">
            {/* No decimals for whole numbers ($5), two when present ($120.50). */}
            <span className="tw-text-3xl tw-font-medium tw-leading-none tw-m-0">
              {formatDollars(
                price.amount,
                locale ?? appLocale,
                price.amount % 1 === 0 ? "1.0-0" : "1.2-2",
              )}
            </span>
            <Typography as="span" variant="helper" className="tw-text-muted">
              / {t(price.cadence)}
              {price.showPerUser && <> {t("perUser")}</>}
            </Typography>
          </div>
        </div>
      )}

      {button && (
        <div className="tw-mb-6 tw-h-12">
          <Button
            buttonType={button.type}
            block
            disabled={button.disabled}
            onClick={() => onButtonClick?.()}
            type="button"
          >
            {button.icon && button.icon.position === "before" && (
              <Icon name={button.icon.type} className="tw-me-2" />
            )}
            {button.text}
            {button.icon && (button.icon.position === "after" || !button.icon.position) && (
              <Icon name={button.icon.type} className="tw-ms-2" />
            )}
          </Button>
        </div>
      )}

      <div className="tw-flex-grow">
        {features && features.length > 0 && (
          <ul className="tw-list-none tw-p-0 tw-m-0">
            {features.map((feature) => (
              <li key={feature} className="tw-flex tw-items-start tw-gap-2 tw-mb-2 last:tw-mb-0">
                <Icon name="bwi-check" className="tw-text-primary-600 tw-mt-0.5 tw-flex-shrink-0" />
                <Typography as="span" variant="helper" className="tw-text-muted tw-leading-relaxed">
                  {feature}
                </Typography>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
