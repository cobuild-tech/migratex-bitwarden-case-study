import { cx } from "../shared/cx";

export type FieldContainerSize = "base" | "large";

/** The classes `[bitFieldContainer]` puts on its host: the field's bordered box. */
export function fieldContainerClasses({
  size = "base",
  hasError = false,
  readOnly = false,
}: {
  size?: FieldContainerSize;
  hasError?: boolean;
  readOnly?: boolean;
}): string {
  return cx([
    "tw-group/form-field",
    "tw-flex",
    "tw-w-full",
    "tw-border",
    "tw-rounded-xl",
    "tw-border-solid",
    "tw-border-border-strong",
    "tw-bg-bg-secondary",
    "tw-placeholder-fg-body-subtle",
    "has-[:is(input,textarea):disabled]:tw-border-border-base",
    "tw-transition-colors",
    "has-[:focus-visible]:tw-border-border-brand",
    "has-[.tw-test-focus-visible]:tw-border-border-brand",
    "has-[:focus-visible]:tw-ring-border-brand",
    "has-[.tw-test-focus-visible]:tw-ring-border-brand",
    "has-[:focus-visible]:tw-ring-1",
    "has-[.tw-test-focus-visible]:tw-ring-1",
    "tw-relative",
    "has-[select]:after:tw-pointer-events-none",
    "has-[select]:after:tw-absolute",
    // spacing here to match visual spacing used by ng-select arrow
    "has-[select]:after:tw-end-[calc(theme(spacing.3)_+_2px)]",
    "has-[select]:after:tw-top-[calc(50%_-_1px)]",
    "has-[select]:after:tw-rotate-[45deg]",
    "has-[select]:after:-tw-translate-y-1/2",
    "has-[select]:after:tw-size-2",
    "has-[select]:after:tw-border-fg-heading",
    "has-[select]:after:tw-border-r-[2px]",
    "has-[select]:after:tw-border-b-[2px]",
    "has-[select]:after:tw-rounded-[2px]",
    ...(size === "large" ? ["tw-text-base/6", "tw-min-h-12"] : ["tw-text-sm/5", "tw-min-h-10"]),
    ...(hasError
      ? [
          "!tw-ring-border-danger",
          "tw-ring-1",
          "!tw-border-border-danger",
          "has-[:focus-visible]:!tw-border-border-brand",
          "has-[.tw-test-focus-visible]:!tw-border-border-brand",
          "has-[:focus-visible]:!tw-ring-border-brand",
          "has-[.tw-test-focus-visible]:!tw-ring-border-brand",
        ]
      : []),
    ...(readOnly
      ? [
          "tw-bg-transparent",
          "tw-border-transparent",
          "has-[:focus-visible]:!tw-border-border-focus",
          "has-[.tw-test-focus-visible]:!tw-border-border-focus",
          "has-[:focus-visible]:!tw-ring-border-focus",
          "has-[.tw-test-focus-visible]:!tw-ring-border-focus",
        ]
      : [
          "[&:not(:has(:focus-visible)):not(:has(:is(input,textarea):disabled)):hover]:tw-bg-bg-quaternary",
          "[&:not(:has(:focus-visible)):not(:has(.tw-test-focus-visible)):not(:has(:is(input,textarea):disabled)).tw-test-hover]:tw-bg-bg-quaternary",
        ]),
  ]);
}
