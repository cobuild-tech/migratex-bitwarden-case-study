import {
  Children,
  isValidElement,
  ReactElement,
  ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { cx } from "../shared/cx";

export type StepProps = {
  label: string;
  subLabel?: ReactNode;
  children: ReactNode;
  completed?: boolean;
  editable?: boolean;
};
export function Step(_props: StepProps): null {
  void _props;
  return null;
}

export type StepperProps = {
  children: ReactNode;
  selectedIndex?: number;
  defaultSelectedIndex?: number;
  onSelectedIndexChange?: (index: number) => void;
  orientation?: "horizontal" | "vertical";
  className?: string;
};
const BREAKPOINTS = new Map([
  [2, 600],
  [3, 768],
  [4, 900],
]);

export function Stepper({
  children,
  selectedIndex,
  defaultSelectedIndex = 0,
  onSelectedIndexChange,
  orientation = "vertical",
  className,
}: StepperProps) {
  const steps = Children.toArray(children).filter(
    (child): child is ReactElement<StepProps> => isValidElement(child) && child.type === Step,
  );
  const [internal, setInternal] = useState(defaultSelectedIndex);
  const [resolvedOrientation, setResolvedOrientation] = useState(orientation);
  const controlled = selectedIndex != null;
  const current = Math.min(Math.max(selectedIndex ?? internal, 0), Math.max(0, steps.length - 1));
  const host = useRef<HTMLElement>(null);
  const id = `bit-stepper-${useId().replace(/:/g, "")}-`;
  useEffect(() => {
    if (orientation !== "horizontal" || !host.current || typeof ResizeObserver === "undefined") {
      setResolvedOrientation(orientation);
      return;
    }
    const observer = new ResizeObserver(([entry]) =>
      setResolvedOrientation(
        entry.contentRect.width < (BREAKPOINTS.get(steps.length) ?? 450)
          ? "vertical"
          : "horizontal",
      ),
    );
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [orientation, steps.length]);
  const select = (index: number) => {
    const disabled =
      index !== current && (index !== current + 1 || !steps[current]?.props.completed);
    if (disabled) return;
    if (!controlled) setInternal(index);
    onSelectedIndexChange?.(index);
  };
  const marker = (step: StepProps, index: number, disabled: boolean) => (
    <>
      {step.completed ? (
        <span className="tw-me-3.5 tw-size-9 tw-rounded-full tw-bg-primary-600 tw-font-medium tw-leading-9 tw-text-contrast">
          <i className="bwi bwi-fw bwi-check" aria-hidden="true" />
        </span>
      ) : (
        <span
          className={cx(
            "tw-me-3.5 tw-size-9 tw-rounded-full tw-font-medium tw-leading-9",
            current === index
              ? "tw-bg-primary-600 tw-text-contrast"
              : !disabled && step.editable
                ? "tw-bg-secondary-300 tw-text-main"
                : "tw-bg-transparent tw-text-muted",
          )}
        >
          {index + 1}
        </span>
      )}
      <div className="tw-leading-snug tw-text-left">
        <p className={cx("tw-m-0", disabled && "tw-text-muted")}>{step.label}</p>
        {step.subLabel && (
          <p className="tw-m-0 tw-mt-1 tw-text-muted tw-text-sm">{step.subLabel}</p>
        )}
      </div>
    </>
  );
  return (
    <bit-stepper ref={host} className={className}>
      {resolvedOrientation === "horizontal" ? (
        <div role="tablist" className="tw-flex tw-gap-8 tw-justify-between">
          {steps.map((step, i) => {
            const disabled =
              i !== current && (i !== current + 1 || !steps[current]?.props.completed);
            return (
              <button
                key={step.key ?? i}
                type="button"
                role="tab"
                disabled={disabled}
                aria-selected={current === i}
                aria-controls={`${id}${i}`}
                onClick={() => select(i)}
                className="tw-flex tw-p-3 tw-items-center tw-border-none tw-bg-transparent tw-shrink-0"
              >
                {marker(step.props, i, disabled)}
              </button>
            );
          })}
        </div>
      ) : (
        steps.map((step, i) => {
          const disabled = i !== current && (i !== current + 1 || !steps[current]?.props.completed);
          return (
            <div key={step.key ?? i}>
              <button
                type="button"
                disabled={disabled}
                id={`${id}accordion${i}`}
                aria-expanded={current === i}
                aria-controls={`${id}${i}`}
                onClick={() => select(i)}
                className="tw-flex tw-p-3 tw-w-full tw-items-center tw-border-none tw-bg-transparent"
              >
                {marker(step.props, i, disabled)}
              </button>
              <div
                id={`${id}${i}`}
                role="region"
                aria-labelledby={`${id}accordion${i}`}
                hidden={current !== i}
                className="tw-ms-7 tw-border-solid tw-border-0 tw-border-s tw-border-secondary-300"
              >
                {current === i && <div className="tw-ps-8 tw-py-2">{step.props.children}</div>}
              </div>
            </div>
          );
        })
      )}
      {resolvedOrientation === "horizontal" &&
        steps.map((step, i) => (
          <div key={step.key ?? i} role="tabpanel" id={`${id}${i}`} hidden={current !== i}>
            {current === i && step.props.children}
          </div>
        ))}
    </bit-stepper>
  );
}
