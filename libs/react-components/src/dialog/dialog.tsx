import {
  AnimationEvent,
  ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { useI18n } from "@bitwarden/react-core";

import { IconButton } from "../icon-button/icon-button";
import { queryForAutofocusDescendents } from "../input/autofocus";
import { cx } from "../shared/cx";
import { Spinner } from "../spinner/spinner";
import { useDialogRef, useDialogStack } from "./dialog-context";

export type DialogSize = "small" | "default" | "large";

const dialogWidths: Record<DialogSize, string> = {
  small: "md:tw-max-w-sm",
  default: "md:tw-max-w-xl",
  large: "md:tw-max-w-3xl",
};
const drawerWidths: Record<DialogSize, string> = {
  small: "md:tw-max-w-sm",
  default: "md:tw-max-w-lg",
  large: "md:tw-max-w-2xl",
};
const drawerWidthRem: Record<DialogSize, number> = { small: 24, default: 32, large: 42 };

export type DialogProps = {
  title?: string;
  subtitle?: string;
  /** Extra title content after the title and subtitle, Angular's `[bitDialogTitle]` slot. */
  titleContent?: ReactNode;
  size?: DialogSize;
  background?: "default" | "alt";
  loading?: boolean;
  disableAnimations?: boolean;
  headerStart?: ReactNode;
  headerEnd?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
};

/** React port of `<bit-dialog>`; lifecycle and close semantics come from DialogHost/DialogRef. */
export function Dialog({
  title,
  subtitle,
  titleContent,
  size = "default",
  background = "default",
  loading = false,
  disableAnimations = false,
  headerStart,
  headerEnd,
  children,
  footer,
}: DialogProps) {
  const ref = useDialogRef();
  const { isStacked, closeDrawerStack, declarePushWidth, drawerPushMode = true } = useDialogStack();
  const { t } = useI18n();
  const titleId = useId();
  const header = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [scrolledTop, setScrolledTop] = useState(false);
  const [scrolledBottom, setScrolledBottom] = useState(false);

  useEffect(() => {
    if (ref.isDrawer) declarePushWidth?.(drawerWidthRem[size] ?? 32);
  }, [declarePushWidth, ref.isDrawer, size]);

  useEffect(() => {
    // Angular's `AutofocusFallbackDirective`, which runs after the CDK trap's auto-capture: keep
    // an element that took focus on mount (`autoFocus`), else an explicit `cdkFocusInitial`, else
    // the dialog header. Applied a frame after the host `FocusTrap` captures focus.
    const root = header.current?.closest("[role=dialog]");
    const active = document.activeElement as HTMLElement | null;
    const autofocused =
      root != null && active != null && active !== root && root.contains(active) ? active : null;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        // Content that mounts after the first render (e.g. once async data loads) can still take
        // focus with `autoFocus` before this runs; Angular's fallback never overrides it.
        const current = document.activeElement as HTMLElement | null;
        const lateAutofocused = current != null && body.current?.contains(current) ? current : null;
        const initial = body.current?.querySelector<HTMLElement>("[cdkFocusInitial]");
        // Angular's fallback stands down when the content has an autofocus field.
        const marked =
          body.current != null
            ? (queryForAutofocusDescendents(body.current)[0] as HTMLElement | undefined)
            : undefined;
        (autofocused ?? lateAutofocused ?? marked ?? initial ?? header.current)?.focus();
      });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const onScroll = () => {
    const el = body.current;
    if (!el) return;
    setScrolledTop(el.scrollTop > 0);
    setScrolledBottom(el.scrollTop + el.clientHeight < el.scrollHeight);
  };
  useLayoutEffect(() => {
    onScroll();
    const observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(onScroll);
    if (body.current) observer?.observe(body.current);
    return () => observer?.disconnect();
  });
  return (
    <bit-dialog
      className={cx(
        "tw-flex tw-flex-col",
        ref.isDrawer
          ? // Drawers fill their grid track; the cap applies only in push mode, as in `bit-dialog`.
            ["tw-h-full tw-w-full", drawerPushMode && drawerWidths[size]]
          : ["tw-w-screen md:tw-p-4 tw-max-h-[90vh]", dialogWidths[size]],
        !disableAnimations &&
          !ref.isDrawer &&
          (size === "small"
            ? "tw-animate-slide-down"
            : "tw-animate-slide-up md:tw-animate-slide-down"),
      )}
      onAnimationEnd={(event: AnimationEvent<HTMLElement>) => {
        if (!ref.isDrawer)
          event.currentTarget.classList.remove(
            "tw-animate-slide-down",
            "tw-animate-slide-up",
            "md:tw-animate-slide-down",
          );
      }}
    >
      <section
        className={cx(
          "tw-flex tw-w-full tw-flex-col tw-self-center tw-overflow-hidden tw-border tw-border-solid tw-border-secondary-100 tw-bg-background tw-text-main",
          ref.isDrawer
            ? "tw-h-full tw-border-t-0"
            : "tw-rounded-t-xl md:tw-rounded-xl tw-shadow-lg",
        )}
        aria-labelledby={titleId}
        aria-modal={ref.ariaModal}
        role="dialog"
        // `bit-dialog`'s `(keydown.esc)` host listener. Drawers pop only the top entry (the X button
        // still closes the stack). Needed when bridged, where no React host wrapper handles Escape.
        onKeyDown={(event) => {
          if (event.key !== "Escape" || ref.disableClose) return;
          void ref.close();
          event.stopPropagation();
        }}
      >
        <header
          className={cx(
            // Angular's header carries both its base padding and the variant padding; the
            // stylesheet's rule order decides which wins (12px/24px for a dialog), so keep both.
            "tw-flex tw-justify-between tw-items-center tw-gap-2 tw-border-0 tw-border-b tw-border-solid tw-py-3 tw-ps-6 tw-pe-4",
            ref.isDrawer
              ? "tw-px-6 tw-py-4 has-[[biticonbutton]]:tw-pe-4"
              : "tw-p-4 has-[[biticonbutton]]:tw-pe-2",
            scrolledTop ? "tw-border-secondary-100" : "tw-border-transparent",
          )}
        >
          {ref.isDrawer && isStacked && (
            <IconButton
              icon="bwi-angle-left"
              label={t("back")}
              type="button"
              onClick={() => void ref.close()}
            />
          )}
          {headerStart}
          <h2
            id={titleId}
            ref={header}
            tabIndex={-1}
            className="tw-flex-1 tw-text-main tw-mb-0 tw-line-clamp-2 tw-text-ellipsis tw-break-words focus-visible:tw-outline-none !tw-text-xl tw-font-medium"
          >
            {title}
            {/* The space Angular's template whitespace renders, so the title reads "Title subtitle". */}
            {subtitle && (
              <>
                {" "}
                <span className="tw-text-muted tw-font-normal tw-text-sm">{subtitle}</span>
              </>
            )}
            {titleContent}
          </h2>
          <div className="tw-flex tw-items-center tw-justify-center">
            {headerEnd}
            {!ref.disableClose && (
              <IconButton
                icon="bwi-close"
                label={t("close")}
                type="button"
                onClick={() =>
                  void (ref.isDrawer && closeDrawerStack ? closeDrawerStack() : ref.close())
                }
              />
            )}
          </div>
        </header>
        <div
          className={cx(
            "tw-relative tw-flex-1 tw-flex tw-flex-col tw-overflow-hidden",
            loading && "tw-min-h-60",
            background === "alt" ? "tw-bg-background-alt" : "tw-bg-background",
          )}
        >
          {loading && (
            <div className="tw-absolute tw-flex tw-size-full tw-items-center tw-justify-center">
              <Spinner />
            </div>
          )}
          <div
            ref={body}
            className={cx(
              "tw-py-2 tw-px-6",
              !footer && "tw-pb-4",
              loading ? "tw-invisible tw-overflow-y-hidden" : "tw-overflow-y-auto",
              background === "alt" && "tw-py-4",
            )}
            tabIndex={0}
            onScroll={onScroll}
          >
            {children}
          </div>
        </div>
        {footer && (
          <>
            <div
              className={cx(
                "tw-border-0 tw-border-t tw-border-solid",
                scrolledTop || scrolledBottom ? "tw-border-secondary-100" : "tw-border-transparent",
              )}
              data-chromatic="ignore"
            />
            <footer
              className={cx(
                // Same as the header: Angular's base footer padding is kept next to the variant's.
                "tw-flex tw-flex-row tw-items-center tw-gap-2 tw-bg-background tw-py-5 tw-ps-6 tw-pe-4",
                ref.isDrawer ? "tw-px-6 tw-py-4" : "tw-p-4 has-[[biticonbutton]]:tw-pe-2",
              )}
            >
              {footer}
            </footer>
          </>
        )}
      </section>
    </bit-dialog>
  );
}
