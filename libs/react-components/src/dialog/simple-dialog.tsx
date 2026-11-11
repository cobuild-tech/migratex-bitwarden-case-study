import { FormEvent, ReactNode, useEffect, useId, useRef, useState } from "react";

import { useI18n } from "@bitwarden/react-core";

import { Button } from "../button/button";
import { cx } from "../shared/cx";
import { useDialogData, useDialogRef } from "./dialog-context";

export interface Translation {
  key: string;
  placeholders?: Array<string | number>;
}
export type SimpleDialogType = "primary" | "success" | "info" | "warning" | "danger";
export type SimpleDialogOptions = {
  title: string | Translation;
  content: string | Translation;
  type: SimpleDialogType;
  icon?: string;
  acceptButtonText?: string | Translation;
  cancelButtonText?: string | Translation | null;
  hideIcon?: boolean;
  disableClose?: boolean;
  acceptAction?: () => Promise<void>;
};

const DEFAULT_ICON: Record<SimpleDialogType, string> = {
  primary: "bwi-business",
  success: "bwi-star",
  info: "bwi-info-circle",
  warning: "bwi-exclamation-triangle",
  danger: "bwi-error",
};
const DEFAULT_COLOR: Record<SimpleDialogType, string> = {
  primary: "tw-text-primary-600",
  success: "tw-text-success",
  info: "tw-text-info",
  warning: "tw-text-warning",
  danger: "tw-text-danger",
};

export function SimpleDialog({
  title,
  content,
  icon,
  hideIcon = false,
  footer,
}: {
  title: ReactNode;
  content: ReactNode;
  icon?: ReactNode;
  hideIcon?: boolean;
  footer: ReactNode;
}) {
  const titleId = useId();
  const root = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLHeadingElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Angular's `AutofocusFallbackDirective` on `bit-simple-dialog`: keep an element that took focus
    // on mount (`autoFocus`), else focus the first footer button, else the header. Applied after the
    // host's focus capture (React `FocusTrap`, or the CDK container when bridged).
    const active = document.activeElement as HTMLElement | null;
    const autofocused =
      root.current != null &&
      active != null &&
      root.current.contains(active) &&
      active !== root.current
        ? active
        : null;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const firstButton = footerRef.current?.querySelector<HTMLElement>("button");
        (autofocused ?? firstButton ?? header.current)?.focus();
      });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      ref={root}
      className="tw-my-4 tw-pb-6 tw-pt-8 tw-flex tw-max-h-screen tw-w-96 tw-max-w-90vw tw-flex-col tw-overflow-hidden tw-rounded-3xl tw-border tw-border-solid tw-border-secondary-100 tw-shadow-lg tw-bg-text-contrast tw-text-main tw-animate-dialog-fade-in"
      aria-labelledby={titleId}
      // Angular's CDK container gives simple dialogs these; the React host's wrapper is presentational.
      aria-modal="true"
      role="dialog"
    >
      <div className="tw-flex tw-px-6 tw-flex-col tw-items-center tw-gap-2 tw-text-center">
        {!hideIcon &&
          (icon ?? (
            <i
              className="bwi bwi-exclamation-triangle tw-text-3xl tw-text-warning"
              aria-hidden="true"
            />
          ))}
        <h1
          ref={header}
          id={titleId}
          tabIndex={-1}
          className="tw-w-full tw-text-main tw-break-words focus-visible:tw-outline-none tw-text-xl tw-font-semibold"
        >
          {title}
        </h1>
      </div>
      <div
        className="tw-overflow-y-auto tw-px-6 tw-mb-6 tw-text-center tw-text-base tw-break-words"
        tabIndex={0}
      >
        {content}
      </div>
      <div ref={footerRef} className="tw-flex tw-flex-col tw-gap-2 tw-px-6">
        {footer}
      </div>
    </div>
  );
}

export function ConfigurableSimpleDialog() {
  const options = useDialogData<SimpleDialogOptions>();
  const ref = useDialogRef<boolean, SimpleDialogOptions>();
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const translate = (value: string | Translation) =>
    typeof value === "string"
      ? value
      : t(
          value.key,
          ...((value.placeholders ?? []).slice(0, 3) as [
            string | number,
            string | number,
            string | number,
          ]),
        );
  const [labels] = useState(() => ({
    title: translate(options.title),
    content: translate(options.content),
    accept: translate(options.acceptButtonText ?? { key: "yes" }),
    cancel:
      options.cancelButtonText === null
        ? null
        : translate(
            options.cancelButtonText ??
              (options.acceptButtonText !== undefined ? { key: "cancel" } : { key: "no" }),
          ),
  }));
  const accept = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    try {
      await options.acceptAction?.();
      if (!options.disableClose) await ref.close(true);
    } finally {
      setLoading(false);
    }
  };
  return (
    <form onSubmit={(event) => void accept(event)}>
      <SimpleDialog
        title={labels.title}
        content={labels.content}
        hideIcon={options.hideIcon}
        icon={
          <i
            className={cx(
              "bwi tw-text-3xl",
              options.icon ?? DEFAULT_ICON[options.type],
              DEFAULT_COLOR[options.type],
            )}
            aria-hidden="true"
          />
        }
        footer={
          <>
            <Button
              type="submit"
              loading={loading}
              buttonType={options.type === "danger" ? "danger" : "primary"}
            >
              {labels.accept}
            </Button>
            {labels.cancel != null && (
              <Button
                type="button"
                formButton
                disabled={loading}
                onClick={(): void => {
                  void ref.close(false);
                }}
              >
                {labels.cancel}
              </Button>
            )}
          </>
        }
      />
    </form>
  );
}
