import { ReactNode } from "react";

import { cx } from "@bitwarden/react-components";

import { isStepDisabled, StepperState } from "./trial-initiation-logic";

export type VerticalStepDefinition = {
  label: string;
  subLabel?: string;
  /** `CdkStep.editable`: whether a later step may move back to this one. */
  editable?: boolean;
  /** `app-vertical-step[applyBorder]` */
  applyBorder?: boolean;
  /** `app-vertical-step[addSubLabelSpacing]` */
  addSubLabelSpacing?: boolean;
  /** Only rendered while the step is selected, as the step's `ng-template`. */
  content: ReactNode;
};

/**
 * React port of the trial-initiation `app-vertical-stepper` / `app-vertical-step` /
 * `app-vertical-step-content` markup. Selection follows the linear `CdkStepper` rules in
 * `selectStep`; the owner keeps the state so it can call `next()`/`previous()` from handlers.
 */
export function VerticalStepper({
  steps,
  state,
  onSelectStep,
}: {
  steps: VerticalStepDefinition[];
  state: StepperState;
  onSelectStep: (index: number) => void;
}) {
  return (
    <div>
      <ul className="tw-flex tw-list-none tw-flex-col tw-flex-wrap tw-p-5">
        {steps.map((step, i) => {
          const selected = state.selectedIndex === i;
          const isLast = i === steps.length - 1;
          return (
            <li key={i}>
              <VerticalStepContent
                step={step}
                stepNumber={i + 1}
                selected={selected}
                completed={state.interacted[i]}
                disabled={isStepDisabled(state, i)}
                onSelectStep={() => onSelectStep(i)}
              />
              {selected && (
                <div className="tw-inline-block tw-pl-7">
                  <div
                    className={cx(
                      "tw-inline-block tw-w-11/12 tw-pl-7",
                      (step.applyBorder ?? true) &&
                        "tw-border-0 tw-border-l tw-border-solid tw-border-secondary-300",
                      step.addSubLabelSpacing && "tw-pt-6",
                    )}
                  >
                    {step.content}
                  </div>
                </div>
              )}
              {!isLast && !selected && (
                <div className="tw-ml-8 tw-h-6 tw-border-0 tw-border-l tw-border-solid tw-border-secondary-300"></div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** `app-vertical-step-content` */
function VerticalStepContent({
  step,
  stepNumber,
  selected,
  completed,
  disabled,
  onSelectStep,
}: {
  step: VerticalStepDefinition;
  stepNumber: number;
  selected: boolean;
  completed: boolean;
  disabled: boolean;
  onSelectStep: () => void;
}) {
  const editable = step.editable ?? true;
  return (
    <div className="tw-m-2.5 tw-h-16 tw-text-center">
      <button
        type="button"
        onClick={onSelectStep}
        disabled={disabled}
        className={cx(
          "tw-flex tw-w-full tw-items-center tw-border-none tw-bg-transparent",
          !disabled && editable && "hover:tw-bg-secondary-100",
        )}
        aria-expanded={selected}
      >
        {!completed && (
          <span
            className={cx(
              "tw-mr-3.5 tw-w-9 tw-rounded-full tw-font-medium tw-leading-9",
              selected && "tw-bg-primary-600 tw-text-contrast",
              !selected && !disabled && editable && "tw-bg-secondary-300 tw-text-main",
              disabled && "tw-bg-transparent tw-text-muted",
            )}
          >
            {stepNumber}
          </span>
        )}
        {completed && (
          <span className="tw-mr-3.5 tw-w-9 tw-rounded-full tw-bg-primary-600 tw-font-medium tw-leading-9 tw-text-contrast">
            <i className="bwi bwi-fw bwi-check tw-p-1" aria-hidden="true"></i>
          </span>
        )}
        <div
          className={cx(
            "tw-txt-main tw-mt-3.5 tw-h-12 tw-text-left tw-leading-snug",
            selected && "tw-font-medium",
          )}
        >
          <p className={cx("main-label text tw-mb-1 tw-text-main", !step.subLabel && "tw-mt-1")}>
            {step.label}
          </p>
          <p className="sub-label small tw-text-muted">{step.subLabel}</p>
        </div>
      </button>
    </div>
  );
}
