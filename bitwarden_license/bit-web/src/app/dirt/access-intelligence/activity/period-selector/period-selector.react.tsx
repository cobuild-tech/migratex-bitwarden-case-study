import { useMemo, useState } from "react";

import { Icon, Menu, MenuItem, MenuTrigger } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import { DEFAULT_TIME_PERIOD, PERIOD_OPTIONS, TimePeriod } from "./period-selector.types";

/**
 * React port of `<>`. Like Angular it owns its selection (no input) and
 * reports changes through `onSelectedPeriodChange`.
 */
export function PeriodSelector({
  onSelectedPeriodChange,
}: {
  onSelectedPeriodChange?: (period: TimePeriod) => void;
}) {
  const { t } = useI18n();
  const [selectedPeriod, setSelectedPeriod] = useState<TimePeriod>(DEFAULT_TIME_PERIOD);
  const periodOptions = useMemo(
    () => PERIOD_OPTIONS.map((o) => ({ value: o.value, label: t(o.labelKey) })),
    [t],
  );
  const selectedLabel =
    periodOptions.find((o) => o.value === selectedPeriod)?.label ?? periodOptions[0].label;

  const selectPeriod = (period: TimePeriod) => {
    setSelectedPeriod(period);
    onSelectedPeriodChange?.(period);
  };

  return (
    <>
      <MenuTrigger
        menu={
          <Menu ariaLabel={t("timePeriod")}>
            {periodOptions.map((option) => (
              <MenuItem
                key={option.value}
                type="button"
                onClick={() => selectPeriod(option.value)}
                aria-current={option.value === selectedPeriod ? "true" : undefined}
              >
                <span className="tw-flex tw-w-full tw-items-center tw-justify-between">
                  <span className="tw-w-5">
                    {option.value === selectedPeriod && (
                      <Icon name="bwi-check" aria-hidden="true" />
                    )}
                  </span>
                  {option.label}
                </span>
              </MenuItem>
            ))}
          </Menu>
        }
      >
        <button
          type="button"
          className="tw-inline-flex tw-items-center tw-gap-1.5 tw-rounded-full tw-border tw-border-solid tw-border-secondary-300 tw-bg-background tw-px-3 tw-py-1 tw-text-sm tw-text-muted hover:tw-border-secondary-700 hover:tw-bg-secondary-100 focus-visible:tw-ring-2 focus-visible:tw-ring-primary-600 focus-visible:tw-ring-offset-1"
          aria-label={t("timePeriod")}
        >
          <span>{selectedLabel}</span>
          <Icon name="bwi-angle-down" className="tw-mt-0.5" />
        </button>
      </MenuTrigger>
    </>
  );
}
