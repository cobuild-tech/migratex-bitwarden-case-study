import { MouseEvent, useEffect } from "react";

import { FunctionReturningAwaitable, useAsyncAction } from "./async-action";
import { useSubmitForm } from "./submit-form";

export type AsyncButtonProps = {
  loading?: boolean;
  /** `undefined` and `false` differ inside a `SubmitForm` with `formButton`, as in Angular. */
  disabled?: boolean;
  /** `[bitAction]`: runs on click and shows the loading state until it settles. */
  action?: FunctionReturningAwaitable;
  /** `bitFormButton`: follows the surrounding `SubmitForm`'s loading and disabled state. */
  formButton?: boolean;
  type?: "button" | "submit" | "reset";
};

/**
 * Combines a button's own `loading`/`disabled` with `bitAction` and `bitFormButton`, the way
 * those directives write into `ButtonLikeAbstraction`'s `loading` and `disabled` models.
 */
export function useButtonState({ loading, disabled, action, formButton, type }: AsyncButtonProps) {
  const form = useSubmitForm();
  const inForm = formButton && form != null;

  const asyncAction = useAsyncAction(action);

  const setActionLoading = form?.setActionLoading;
  const actionInForm = inForm && action != null;
  useEffect(() => {
    if (actionInForm && setActionLoading) {
      setActionLoading(asyncAction.loading);
    }
    // Only follow changes of the action's loading state, like the `loading$` subscription.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asyncAction.loading, actionInForm]);

  let effectiveLoading = !!loading || asyncAction.loading;
  let effectiveDisabled = !!disabled;

  if (inForm) {
    if (type === "submit") {
      effectiveLoading = effectiveLoading || form.loading;
    }
    if (disabled !== false) {
      // The `disabled$` subscription, which also covers the `loading$` one: loading disables.
      effectiveDisabled = !!disabled || form.disabled;
    } else if (type !== "submit") {
      effectiveDisabled = form.loading;
    }
  }

  // `bitAction` skips the click while the form's submit is disabled or the button is.
  const blocked = (inForm && action != null && form.disabled) || effectiveDisabled;
  const onActionClick = action
    ? (_event: MouseEvent<HTMLElement>) => asyncAction.run(blocked)
    : undefined;

  return {
    loading: effectiveLoading,
    disabled: effectiveDisabled,
    /** `disabledAttr`: aria-disabled while disabled or loading. */
    disabledAttr: effectiveDisabled || effectiveLoading,
    onActionClick,
  };
}
