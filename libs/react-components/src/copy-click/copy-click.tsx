import { cloneElement, MouseEvent, ReactElement } from "react";

import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { useI18n, useOptionalService, useService } from "@bitwarden/react-core";

import { ToastService } from "../toast/toast-service";
import { ToastVariant } from "../toast/toast";

/**
 * Receives copy events for customized behavior. The React token for `COPY_CLICK_LISTENER`; the
 * bridge resolves it to whatever the Angular injector provides for that token.
 */
export abstract class CopyClickListener {
  abstract onCopy(value: string): void;
}

export type CopyClickOptions = {
  /** `appCopyClick`: the value to copy. */
  value: string;
  /** The toast reads "`<valueLabel>` copied" instead of the default message. */
  valueLabel?: string;
  /**
   * Show a toast after copying: `true` (or `""`) for success, or a variant. Omitted: no toast.
   */
  showToast?: ToastVariant | "" | true;
};

/** `[appCopyClick]` as a hook: returns the click handler. */
export function useCopyClick({ value, valueLabel, showToast }: CopyClickOptions) {
  const platformUtilsService = useService(PlatformUtilsService);
  const toastService = useService(ToastService);
  const copyListener = useOptionalService(CopyClickListener);
  const { t } = useI18n();

  return () => {
    platformUtilsService.copyToClipboard(value);
    copyListener?.onCopy(value);

    if (showToast !== undefined) {
      const message = valueLabel ? t("valueCopied", valueLabel) : t("copySuccessful");
      toastService.showToast({
        variant: showToast === "" || showToast === true ? "success" : showToast,
        message,
      });
    }
  };
}

export type CopyClickProps = CopyClickOptions & {
  children: ReactElement<{ onClick?: (event: MouseEvent<HTMLElement>) => void }>;
};

/** `[appCopyClick]` on any element: `<CopyClick value={x} showToast><button>…</button></CopyClick>`. */
export function CopyClick({ children, ...options }: CopyClickProps) {
  const copy = useCopyClick(options);
  const onClick = children.props.onClick;
  return cloneElement(children, {
    onClick: (event: MouseEvent<HTMLElement>) => {
      onClick?.(event);
      copy();
    },
  });
}
