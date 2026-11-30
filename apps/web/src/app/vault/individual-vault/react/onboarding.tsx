import { ReactNode, useState } from "react";

import { BitwardenIcon } from "@bitwarden/components/shared/icon";
import { Accordion, Badge, Button, cx } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import { onboardingInitiallyOpen } from "./vault-onboarding-data";

export type OnboardingTaskProps = {
  title: string;
  subtitle?: string;
  completed?: boolean;
  /** `[route]`: renders the CTA as a link (hash URL, e.g. `#/tools/import`). */
  href?: string;
  ctaText?: string;
  ctaIcon?: BitwardenIcon;
  disabled?: boolean;
  onCtaClick?: () => void;
  children?: ReactNode;
};

/** React port of `OnboardingTaskComponent` (`app-onboarding-task`). */
export function OnboardingTask({
  title,
  subtitle,
  completed = false,
  href,
  ctaText,
  ctaIcon,
  disabled = false,
  onCtaClick,
  children,
}: OnboardingTaskProps) {
  const { t } = useI18n();
  const icon = ctaIcon ? <i className={`bwi bwi-fw ${ctaIcon}`} aria-hidden="true"></i> : null;
  let cta: ReactNode = null;
  if (completed) {
    cta = <Badge variant="success">{t("completed")}</Badge>;
  } else if (ctaText) {
    cta = href ? (
      <Button as="a" buttonType="primary" href={href}>
        {icon}
        {ctaText}
      </Button>
    ) : (
      <Button buttonType="primary" disabled={disabled} onClick={() => onCtaClick?.()}>
        {icon}
        {ctaText}
      </Button>
    );
  }

  return (
    <div
      role="listitem"
      className="tw-block tw-py-4 -tw-mx-4 tw-px-4 tw-border-b tw-border-solid tw-border-border-base first:tw-pt-0"
    >
      <div className="tw-flex tw-items-start tw-gap-4">
        <div className="tw-flex-1 tw-min-w-0">
          <div
            className={cx(
              "tw-text-base tw-font-medium",
              completed ? "tw-text-fg-inactive" : "tw-text-fg-heading",
            )}
          >
            {title}
          </div>
          {subtitle && !completed && <div className="tw-text-sm tw-text-fg-body">{subtitle}</div>}
          {!completed && children && <div className="tw-text-sm tw-text-fg-body">{children}</div>}
        </div>
        <div className="tw-shrink-0">{cta}</div>
      </div>
    </div>
  );
}

export type OnboardingProps = {
  title: string;
  subtitle?: string;
  startIcon?: BitwardenIcon;
  /** Completion of each task, in order (Angular reads it from `contentChildren`). */
  completed: readonly boolean[];
  onDismiss?: () => void;
  /** `OnboardingTask` elements. */
  children?: ReactNode;
};

/** React port of `OnboardingComponent` (`app-onboarding`). */
export function Onboarding({
  title,
  subtitle,
  startIcon,
  completed,
  onDismiss,
  children,
}: OnboardingProps) {
  const { t } = useI18n();
  // Read once, the way `ngAfterContentInit` sets it.
  const [open, setOpen] = useState(() => onboardingInitiallyOpen(completed));
  const amountCompleted = completed.filter(Boolean).length;

  return (
    <Accordion
      title={title}
      subtitle={subtitle}
      startIcon={startIcon}
      open={open}
      onOpenChange={setOpen}
      end={
        completed.length > 0 ? (
          <Badge variant="primary" startIcon="bwi-clock">
            {t("onboardingTasksComplete", String(amountCompleted), String(completed.length))}
          </Badge>
        ) : (
          <i className="bwi bwi-spinner bwi-spin" aria-hidden="true"></i>
        )
      }
    >
      <div className="tw-flex tw-flex-col" role="list">
        {children}
      </div>
      <div className="tw-pt-4 tw-text-center">
        <Button buttonType="subtleGhost" size="small" onClick={() => onDismiss?.()}>
          {t("dismissThisChecklist")}
        </Button>
      </div>
    </Accordion>
  );
}
