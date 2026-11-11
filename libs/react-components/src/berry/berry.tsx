import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

export type BerryVariant =
  "primary" | "subtle" | "success" | "warning" | "danger" | "accentPrimary" | "contrast";

export type BerryProps = HostAttributes & {
  variant?: BerryVariant;
  /** Values at or above `10^maxDigits` display as `(10^maxDigits - 1)+`. */
  maxDigits?: number;
  value?: number;
  type?: "status" | "count";
  className?: string;
};

const variantClass: Record<BerryVariant, string> = {
  primary: "tw-bg-bg-brand",
  subtle: "tw-bg-bg-contrast",
  success: "tw-bg-bg-success",
  warning: "tw-bg-bg-warning",
  danger: "tw-bg-bg-danger",
  accentPrimary: "tw-bg-fg-accent-primary-strong",
  contrast: "tw-bg-bg-primary",
};

export function berryContent(
  type: "status" | "count",
  value: number | undefined,
  maxDigits: number | undefined,
): string | undefined {
  if (type === "status" || !value || value < 0) {
    return undefined;
  }
  if (maxDigits && value >= 10 ** maxDigits) {
    return `${(10 ** maxDigits - 1).toLocaleString()}+`;
  }
  return `${value.toLocaleString()}`;
}

/** A compact indicator of status or a count, attached to another element. */
export function Berry({
  variant = "primary",
  maxDigits,
  value,
  type = "count",
  className,
  ...rest
}: BerryProps) {
  const content = berryContent(type, value, maxDigits);
  const padding = (content?.toString().length ?? 0) > 2 ? "tw-px-1.5 tw-py-0.5" : "";
  const typeClasses = {
    status: ["tw-h-2", "tw-w-2"],
    count: ["tw-h-4", "tw-min-w-4", padding],
  };

  return (
    <bit-berry
      {...rest}
      className={cx(
        className,
        "tw-inline-flex tw-items-center tw-justify-center tw-align-middle tw-text-xxs tw-rounded-full",
        typeClasses[type],
        variantClass[variant],
        variant === "contrast" ? "tw-text-fg-heading" : "tw-text-fg-contrast",
        !content && type === "count" && "!tw-hidden",
      )}
    >
      {(type === "status" || content) && content}
    </bit-berry>
  );
}
