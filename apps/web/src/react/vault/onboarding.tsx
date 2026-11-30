import { Children, isValidElement, ReactElement, ReactNode, useState } from "react";

import { BitwardenIcon } from "@bitwarden/react-components";
import { Accordion, Badge, Button, cx, Icon } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

export type OnboardingTaskProps = {
  completed?: boolean;
  title: string;
  subtitle?: string;
  /** A hash href (`#/...`); Angular's `[routerLink]`. */
  href?: string;
  ctaText?: string;
  ctaIcon?: BitwardenIcon;
  isDisabled?: boolean;
  onCtaClick?: () => void;
  children?: ReactNode;
};

/** `app-onboarding-task` (apps/web/src/app/vault/components/onboarding). */
export function OnboardingTask({
  completed = false,
  title,
  subtitle,
  href,
  ctaText,
  ctaIcon,
  isDisabled = false,
  onCtaClick,
  children,
}: OnboardingTaskProps) {
  const { t } = useI18n();
  const icon = ctaIcon && <i className={`bwi bwi-fw ${ctaIcon}`} aria-hidden="true"></i>;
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
          {!completed && <div className="tw-text-sm tw-text-fg-body">{children}</div>}
        </div>
        <div className="tw-shrink-0">
          {completed ? (
            <Badge variant="success">{t("completed")}</Badge>
          ) : ctaText ? (
            href ? (
              <Button as="a" buttonType="primary" href={href}>
                {icon} {ctaText}
              </Button>
            ) : (
              <Button buttonType="primary" disabled={isDisabled} onClick={() => onCtaClick?.()}>
                {icon} {ctaText}
              </Button>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** `app-onboarding`: counts its `OnboardingTask` children like Angular's `contentChildren`. */
export function Onboarding({
  title,
  subtitle,
  startIcon,
  onDismiss,
  children,
}: {
  title: string;
  subtitle?: string;
  startIcon?: BitwardenIcon;
  onDismiss: () => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const tasks = Children.toArray(children).filter(
    (child): child is ReactElement<OnboardingTaskProps> =>
      isValidElement(child) && child.type === OnboardingTask,
  );
  const amountCompleted = tasks.filter((task) => task.props.completed).length;
  // Angular decides once, in ngAfterContentInit.
  const [open, setOpen] = useState(() => amountCompleted <= 1);
  return (
    <Accordion
      title={title}
      subtitle={subtitle}
      startIcon={startIcon}
      open={open}
      onOpenChange={setOpen}
      end={
        tasks.length > 0 ? (
          <Badge as="bit-badge" variant="primary" startIcon="bwi-clock">
            {t("onboardingTasksComplete", amountCompleted, tasks.length)}
          </Badge>
        ) : (
          <Icon name="bwi-spinner" className="bwi-spin" />
        )
      }
    >
      <div className="tw-flex tw-flex-col" role="list">
        {children}
      </div>
      <div className="tw-pt-4 tw-text-center">
        <Button buttonType="subtleGhost" size="small" onClick={onDismiss}>
          {t("dismissThisChecklist")}
        </Button>
      </div>
    </Accordion>
  );
}
