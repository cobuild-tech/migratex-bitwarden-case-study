import { createContext, ReactNode, useContext } from "react";

import { DialogRef } from "./dialog-ref";

type DialogScopeValue = {
  ref: DialogRef<unknown, unknown>;
  data: unknown;
  isStacked: boolean;
  closeDrawerStack?: () => Promise<boolean>;
  declarePushWidth?: (widthRem: number) => void;
  drawerPushMode?: boolean;
};
const DialogContext = createContext<DialogScopeValue | null>(null);

/** Supplies the imperative ref and data to dialog content, including Angular-hosted React dialogs. */
export function DialogScope({
  dialogRef,
  data,
  isStacked = false,
  closeDrawerStack,
  declarePushWidth,
  drawerPushMode,
  children,
}: {
  dialogRef: DialogRef<unknown, unknown>;
  data: unknown;
  isStacked?: boolean;
  closeDrawerStack?: () => Promise<boolean>;
  /** Angular-hosted drawers report their width so Angular's layout can push, as `bit-dialog` does. */
  declarePushWidth?: (widthRem: number) => void;
  /** Whether the hosting layout pushes the drawer beside main content (capped width) or overlays it. */
  drawerPushMode?: boolean;
  children?: ReactNode;
}) {
  return (
    <DialogContext.Provider
      value={{
        ref: dialogRef,
        data,
        isStacked,
        closeDrawerStack,
        declarePushWidth,
        drawerPushMode,
      }}
    >
      {children}
    </DialogContext.Provider>
  );
}

export function useDialogStack() {
  const value = useContext(DialogContext);
  if (!value) throw new Error("useDialogStack must be used inside a dialog.");
  return {
    isStacked: value.isStacked,
    closeDrawerStack: value.closeDrawerStack,
    declarePushWidth: value.declarePushWidth,
    drawerPushMode: value.drawerPushMode,
  };
}

export function useDialogRef<R = unknown, D = unknown>(): DialogRef<R, D> {
  const value = useContext(DialogContext);
  if (!value) {
    throw new Error("useDialogRef must be used inside a dialog.");
  }
  return value.ref as DialogRef<R, D>;
}

export function useDialogData<D = unknown>(): D {
  const value = useContext(DialogContext);
  if (!value) {
    throw new Error("useDialogData must be used inside a dialog.");
  }
  return value.data as D;
}
